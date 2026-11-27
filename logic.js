// Two Timer for LUNA: the LUNA side, no DOM. Classic script: sets globalThis.TwoTimerLuna.
// A and B are sets of insert slots on one track (one plugin each, or a chain). Switching sets
// one side IN and the other bypassed, through LUNA's own bypass, so LUNA's mixer always shows
// what is really playing.
(() => {
  const ADD_ON_ID = 'com.eventfieldaudio.twotimer.luna';
  const SLOT = /^effect_(\d+)$/;

  /** A track's eight insert slots, in mixer order. */
  function slots(track) {
    return (track?.effects?.items ?? []).filter((s) => SLOT.test(s.id)).sort((a, b) => Number(SLOT.exec(a.id)[1]) - Number(SLOT.exec(b.id)[1]));
  }
  const slotNumber = (id) => Number(SLOT.exec(id)?.[1] ?? -1) + 1;

  /** The name to show for a slot's plugin (LUNA leaves the slot's own name empty; the catalog has it). */
  function pluginName(luna, slot) {
    const id = slot?.pluginId?.value;
    if (!id) return '';
    return slot.pluginName?.value || luna?.plugins?.byId?.(id)?.name?.value || id.split('.').pop();
  }

  /**
   * A pairing: { a: [{ slot, pluginId }], b: [...] }. It still holds when every slot has the
   * plugin it had when chosen; anything moved, swapped or removed in LUNA breaks it.
   */
  function check(track, pairing) {
    if (!pairing?.a?.length || !pairing?.b?.length) return { ok: false, reason: 'Choose an A and a B.' };
    const byId = new Map(slots(track).map((s) => [s.id, s]));
    for (const side of ['a', 'b']) {
      for (const want of pairing[side]) {
        const have = byId.get(want.slot)?.pluginId?.value;
        if (have !== want.pluginId) {
          return { ok: false, reason: `Slot ${slotNumber(want.slot)} ${have ? 'holds a different plugin' : 'is empty'} now, so the ${side.toUpperCase()} side was cleared.` };
        }
      }
    }
    return { ok: true };
  }

  /** Which side is playing: 'a', 'b', 'both', 'neither', or undefined while LUNA is still reporting. */
  function playingSide(track, pairing) {
    const byId = new Map(slots(track).map((s) => [s.id, s]));
    const on = (side) => pairing[side].map((p) => byId.get(p.slot)?.in?.value);
    const a = on('a'), b = on('b');
    if ([...a, ...b].some((v) => v === undefined)) return undefined;
    const aOn = a.every(Boolean), bOn = b.every(Boolean), aOff = a.every((v) => !v), bOff = b.every((v) => !v);
    if (aOn && bOff) return 'a';
    if (bOn && aOff) return 'b';
    if (aOff && bOff) return 'neither';
    return 'both';
  }

  /**
   * Play one side: its slots IN, the other side's bypassed. One undo step. With `level`
   * ({ control, base, g }), the level control is set for that side in the same step.
   */
  async function play(session, track, pairing, side, level, timing) {
    // A rehearsal still running would swallow this switch into its cancelled undo step.
    const tw = performance.now();
    await warming;
    if (timing) timing.wait = performance.now() - tw;
    const other = side === 'a' ? 'b' : 'a';
    const byId = new Map(slots(track).map((s) => [s.id, s]));
    const t0 = performance.now();
    let t1 = t0, t2 = t0;
    await session.transaction(`Two Timer: ${side.toUpperCase()}`, async () => {
      t1 = performance.now();
      // Bring the new side in first, then take the old one out, so there is never silence.
      for (const p of pairing[side]) await byId.get(p.slot)?.setIn(true);
      for (const p of pairing[other]) await byId.get(p.slot)?.setIn(false);
      if (level?.control) await level.control.real.set(round(level.base + trims(level.g)[side]));
      t2 = performance.now();
    });
    if (timing) Object.assign(timing, { open: t1 - t0, bypass: t2 - t1, commit: performance.now() - t2 });
  }

  /**
   * Rehearse a switch without changing anything: the same commands, each setting a slot to the
   * state it's already in, inside an undo step that is then cancelled. Done once when a pair is
   * ready, so whatever LUNA sets up on first use is done before you press A or B.
   */
  let warming = Promise.resolve();
  function warm(session, track, pairing) {
    const run = warming.then(() => rehearse(session, track, pairing));
    warming = run.catch(() => undefined);
    return run;
  }
  async function rehearse(session, track, pairing) {
    const byId = new Map(slots(track).map((s) => [s.id, s]));
    const CANCEL = new Error('Two Timer warm-up');
    await session.transaction('Two Timer', async () => {
      for (const p of [...pairing.a, ...pairing.b]) {
        const slot = byId.get(p.slot);
        const on = slot?.in?.value;
        if (on !== undefined) await slot.setIn(on);
      }
      throw CANCEL; // aborts the transaction: nothing is kept, no undo step
    }).catch((error) => { if (error !== CANCEL) throw error; });
  }

  /** The first empty insert slot after `after` (or anywhere, if none after it). */
  function emptySlot(track, after) {
    const list = slots(track);
    const start = list.findIndex((s) => s.id === after);
    const ordered = start >= 0 ? [...list.slice(start + 1), ...list.slice(0, start)] : list;
    return ordered.find((s) => !s.pluginId.value);
  }

  /** Put a plugin into a slot and wait for it to load. */
  async function addPlugin(slot, pluginId) {
    await slot.setPlugin(pluginId);
    await slot.waitForPlugin(15000, pluginId).catch(() => undefined);
    return slot;
  }

  /** Copy a slot's plugin, settings and all, into the next empty slot: the B for a settings comparison. */
  async function duplicate(track, slot) {
    const target = emptySlot(track, slot.id);
    if (!target) throw new Error('This track has no empty insert slot to copy into.');
    await slot.copyTo(target);
    return target;
  }

  /** Keep one side: remove the other side's plugins and leave the winner IN. One undo step. */
  async function keep(session, track, pairing, winner) {
    const loser = winner === 'a' ? 'b' : 'a';
    const byId = new Map(slots(track).map((s) => [s.id, s]));
    await session.transaction(`Two Timer: keep ${winner.toUpperCase()}`, async () => {
      for (const p of pairing[winner]) await byId.get(p.slot)?.setIn(true);
      for (const p of pairing[loser]) await byId.get(p.slot)?.clear();
    });
  }

  /** A blind assignment: which side each of the buttons 1 and 2 plays. */
  function shuffle(random = Math.random) {
    return random() < 0.5 ? { 1: 'a', 2: 'b' } : { 1: 'b', 2: 'a' };
  }

  /** How a run of blind rounds came out: { a, b, rounds, verdict }. */
  function tally(rounds) {
    const a = rounds.filter((r) => r === 'a').length;
    const b = rounds.length - a;
    const total = rounds.length;
    let verdict = '';
    if (total >= 5) {
      // Chance of a split at least this lopsided if you couldn't hear a difference (two-sided).
      const k = Math.max(a, b);
      let tail = 0;
      for (let i = k; i <= total; i++) tail += choose(total, i);
      const p = Math.min(1, (2 * tail) / 2 ** total);
      verdict = p < 0.05 ? `A real preference for ${a > b ? 'A' : 'B'} (chance alone would do this ${Math.round(p * 1000) / 10}% of the time).`
        : 'No clear preference yet: this could be chance.';
    }
    return { a, b, rounds: total, verdict };
  }
  // ---------- level matching ----------
  // g is the level change for B relative to A, in dB. It is only ever applied as a cut to the
  // louder side, so matching never raises the level (and can't push anything into clipping).
  const round = (x) => Math.round(x * 100) / 100;
  const trims = (g) => ({ a: Math.min(0, -g) || 0, b: Math.min(0, g) || 0 });
  const FLOOR = 1e-8; // power below this is silence

  /** The control Two Timer moves to match levels: the track's output trim, or its fader. */
  function levelControl(track, which = 'trim') {
    return which === 'fader' ? track.gain : track.main.controls.get('gain_trim');
  }

  /** Why levels can't be matched on this track right now, or '' if they can. */
  function levelBlocked(track) {
    const mode = track?.automationMode?.value;
    return ['write', 'touch', 'latch'].includes(mode)
      ? `The track's automation is set to ${mode[0].toUpperCase()}${mode.slice(1)}, so level changes would be written as automation. Set it to Read or Off to match levels.`
      : '';
  }

  /** One meter reading (0..1 per channel) as power, averaged over the channels. */
  function power(levels) {
    const v = Array.from(levels ?? []).filter((x) => Number.isFinite(x));
    return v.length ? v.reduce((sum, x) => sum + x * x, 0) / v.length : 0;
  }

  /**
   * How much louder B is than A on the meter's own scale, in dB, from listening segments
   * [{ side, powers }] that alternate A and B. Each neighbouring A/B pair gives one difference,
   * so both sides hear the same stretch of music; the median of those shrugs off a fill or a
   * drop landing on one side. undefined when there isn't enough signal.
   */
  function levelDifference(segments, minPairs = 2) {
    const db = (ps) => (ps.length >= 3 ? 10 * Math.log10(ps.reduce((sum, x) => sum + x, 0) / ps.length) : undefined);
    const diffs = [];
    for (let i = 0; i + 1 < segments.length; i++) {
      const x = segments[i], y = segments[i + 1];
      if (x.side === y.side) continue;
      const dx = db(x.powers), dy = db(y.powers);
      if (dx === undefined || dy === undefined) continue;
      diffs.push(x.side === 'b' ? dx - dy : dy - dx);
    }
    if (diffs.length < minPairs) return undefined;
    diffs.sort((p, q) => p - q);
    const m = diffs.length / 2;
    return diffs.length % 2 ? diffs[Math.floor(m)] : (diffs[m - 1] + diffs[m]) / 2;
  }

  /**
   * The next level change to try, from measurements [{ g, r }] (r: B minus A on the meter with
   * g applied). `slope` is meter dB per real dB: 1 for an ordinary meter. After two tries it is
   * measured, which makes the result right whatever scale LUNA's meter uses.
   */
  function nextGain(points, slope = 1) {
    const last = points[points.length - 1];
    if (points.length >= 2) {
      const prev = points[points.length - 2];
      const s = (last.r - prev.r) / (last.g - prev.g);
      if (Number.isFinite(s) && s > 0.2 && s < 5) slope = s;
    }
    return { g: round(Math.max(-24, Math.min(24, last.g - last.r / slope))), slope };
  }

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  /**
   * Listen to A and B in turn while LUNA plays, `cycles` times each, reading the track's meter,
   * and return levelDifference (B minus A, meter dB) with level change `level.g` applied.
   */
  async function measure(session, track, pairing, level, { cycles = 4, segmentMs = 1500, settleMs = 350, wait = sleep, stopped, onSegment } = {}) {
    const segments = [];
    let current, since = 0;
    const off = track.meter.onChange(() => {
      if (!current || performance.now() - since < settleMs) return;
      const p = power(track.meter.level.value);
      if (p > FLOOR) current.powers.push(p);
    });
    try {
      for (let c = 0; c < cycles; c++) {
        for (const side of ['a', 'b']) {
          if (stopped?.()) throw new Error('Level matching stopped.');
          current = undefined;
          await play(session, track, pairing, side, level);
          current = { side, powers: [] };
          segments.push(current);
          since = performance.now();
          onSegment?.(segments.length, cycles * 2, side);
          await wait(segmentMs);
        }
      }
    } finally {
      current = undefined;
      off();
    }
    return levelDifference(segments);
  }

  /**
   * Find the level change that makes A and B equally loud: measure, correct, measure again,
   * up to `passes` times, until they are within `tolerance` dB. Returns { g, residual, slope,
   * effective }; effective is false when moving the control made no difference on the meter
   * (the caller then tries the other control).
   */
  async function match(session, track, pairing, level, { slope = 1, tolerance = 0.3, passes = 3, onPass, ...options } = {}) {
    const points = [];
    let g = level.g ?? 0;
    for (let i = 0; i < passes; i++) {
      const r = await measure(session, track, pairing, { ...level, g }, options);
      if (r === undefined) throw new Error('Not enough signal to measure. Loop a section with the instrument playing all the way through, and try again.');
      points.push({ g, r });
      onPass?.(i + 1, g, r);
      if (Math.abs(r) <= tolerance) return { g, residual: round(r), slope, effective: true };
      if (points.length >= 2) {
        const [p, q] = points.slice(-2);
        if (Math.abs(q.g - p.g) >= 0.5 && Math.abs(q.r - p.r) < 0.15 * Math.abs(q.g - p.g)) return { g: points[0].g, residual: round(points[0].r), slope, effective: false };
      }
      ({ g, slope } = nextGain(points, slope));
    }
    return { g, residual: round(points[points.length - 1].r), slope, effective: true };
  }

  function choose(n, k) { let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; return r; }

  globalThis.TwoTimerLuna = {
    ADD_ON_ID, slots, slotNumber, pluginName, check, playingSide, play, warm, emptySlot, addPlugin, duplicate, keep, shuffle, tally,
    trims, levelControl, levelBlocked, power, levelDifference, nextGain, measure, match,
  };
})();
