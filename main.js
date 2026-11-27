// Two Timer for LUNA: the window. LUNA side: logic.js.
(() => {
  const T = globalThis.TwoTimerLuna;
  const V = globalThis.TWO_TIMER ?? { version: '?', stage: '' };
  const $ = (id) => document.getElementById(id);
  $('ver').textContent = `${V.version}${V.stage ? ` ${V.stage}` : ''}`;

  let luna, session, track, store;
  let pinned = false;
  let busy = false;
  const state = { pairings: {}, midi: null, results: {}, match: {}, slope: 1, auto: false, live: false }; // saved with the session
  // match[trackId] = { g, control: 'trim'|'fader', applied, at }: see Level matching
  let matching;       // { stop } while a measurement runs
  let blind;          // { map: {1:'a'|'b', 2:...}, rounds: ['a'|'b'], showing }
  let learning = false;
  let picking;        // { slot, side? }
  const status = (text, error = false) => { $('status').textContent = text; $('status').classList.toggle('error', error); };
  const fail = (error) => status(error?.message ?? String(error), true);
  const guard = (fn) => async (...args) => {
    if (busy) return;
    busy = true; render();
    try { await fn(...args); } catch (error) { fail(error); } finally { busy = false; render(); }
  };

  // ---------- the pairing for the current track ----------

  const pairing = () => (track ? (state.pairings[track.id] ??= { a: [], b: [] }) : { a: [], b: [] });
  const ready = () => pairing().a.length > 0 && pairing().b.length > 0;
  function sideOf(slotId) {
    const p = pairing();
    return p.a.some((x) => x.slot === slotId) ? 'a' : p.b.some((x) => x.slot === slotId) ? 'b' : undefined;
  }
  function mark(slot, side) {
    const p = pairing();
    const was = sideOf(slot.id);
    p.a = p.a.filter((x) => x.slot !== slot.id);
    p.b = p.b.filter((x) => x.slot !== slot.id);
    if (was !== side && slot.pluginId.value) p[side].push({ slot: slot.id, pluginId: slot.pluginId.value });
    p[side].sort((x, y) => T.slotNumber(x.slot) - T.slotNumber(y.slot));
    endBlind();
    forgetMatch().catch(fail);
    save();
    render();
  }
  const describe = (side) => pairing()[side]
    .map((x) => T.pluginName(luna, T.slots(track).find((s) => s.id === x.slot))).filter(Boolean).join(' → ');

  // ---------- drawing ----------

  let frame;
  function render() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(draw);
  }
  function draw() {
    setTimeout(warmUp, 0);
    $('track-name').textContent = track ? track.name.value || 'Untitled track' : 'No track';
    $('track-note').textContent = !session ? 'Open a session in LUNA' : !track ? 'Click a track in LUNA' : pinned ? 'Pinned' : 'Following LUNA';
    $('pin').classList.toggle('on', pinned);
    $('pin').textContent = pinned ? 'Pinned' : 'Pin';
    $('pin').disabled = !track;

    // A slot changed in LUNA under the pairing: clear the side it broke.
    if (track && (pairing().a.length || pairing().b.length)) {
      const p = pairing();
      for (const side of ['a', 'b']) {
        if (!p[side].length) continue;
        const ok = p[side].every((x) => T.slots(track).find((s) => s.id === x.slot)?.pluginId.value === x.pluginId);
        if (!ok) { p[side] = []; endBlind(); save(); status(`A plugin on the ${side.toUpperCase()} side was moved or removed in LUNA, so ${side.toUpperCase()} was cleared.`, true); }
      }
    }

    const list = $('slots');
    list.replaceChildren(...(track ? T.slots(track) : []).map((slot) => {
      const row = document.createElement('div');
      const side = sideOf(slot.id);
      row.className = `slot${side ? ` in-${side}` : ''}`;
      const n = document.createElement('span'); n.className = 'n'; n.textContent = T.slotNumber(slot.id);
      const name = document.createElement('span');
      const plugin = T.pluginName(luna, slot);
      name.className = `name${plugin ? '' : ' empty'}`;
      name.textContent = plugin || 'Empty';
      if (slot.editorOpen?.value) { const eye = document.createElement('span'); eye.className = 'eye'; eye.textContent = '● open'; eye.title = 'Its window is open in LUNA'; name.append(eye); }
      const st = document.createElement('span');
      const isIn = slot.in?.value;
      st.className = `state ${plugin ? (isIn === false ? 'off' : 'on') : ''}`;
      st.textContent = plugin ? (isIn === false ? 'OFF' : 'IN') : '';
      const pick = (s) => {
        const b = document.createElement('button');
        b.className = `pick ${s}${side === s ? ' on' : ''}`;
        b.textContent = s.toUpperCase();
        b.disabled = !plugin || busy || !!blind;
        b.title = side === s ? `Take slot ${T.slotNumber(slot.id)} off ${s.toUpperCase()}` : `Put slot ${T.slotNumber(slot.id)} on the ${s.toUpperCase()} side`;
        b.onclick = () => mark(slot, s);
        return b;
      };
      const acts = document.createElement('span'); acts.className = 'acts';
      if (plugin) {
        const dup = document.createElement('button');
        dup.textContent = 'Duplicate as B';
        dup.title = 'Copy this plugin, settings and all, into the next empty slot as B: compare two settings of the same plugin';
        dup.disabled = busy || !!blind;
        dup.onclick = guard(async () => {
          const copy = await T.duplicate(track, slot);
          await settle();
          const p = pairing();
          if (!sideOf(slot.id)) mark(slot, 'a');
          p.b = [{ slot: copy.id, pluginId: copy.pluginId.value }];
          save();
          status(`Copied ${plugin} into slot ${T.slotNumber(copy.id)} as B. Change B's settings, then compare.`);
        });
        const open = document.createElement('button');
        open.textContent = 'Open';
        open.title = 'Open its window in LUNA';
        open.onclick = guard(() => slot.openEditor());
        acts.append(open, dup);
      } else {
        const add = document.createElement('button');
        add.textContent = '+ Add';
        add.title = 'Put a plugin in this slot';
        add.disabled = busy || !!blind;
        add.onclick = () => openPicker(slot, pairing().a.length && !pairing().b.length ? 'b' : pairing().a.length ? undefined : 'a');
        acts.append(add);
      }
      row.append(n, name, st, pick('a'), pick('b'), acts);
      return row;
    }));

    // Compare panel.
    const now = track && ready() ? T.playingSide(track, pairing()) : undefined;
    const shown = (button) => (blind ? blind.map[button] : button === 1 ? 'a' : 'b');
    $('play-a').textContent = blind ? 'X' : 'A';
    $('play-b').textContent = blind ? 'Y' : 'B';
    $('vote-1').textContent = 'I prefer X';
    $('vote-2').textContent = 'I prefer Y';
    const m = rec();
    $('match').textContent = matching ? 'Stop' : 'Measure';
    $('match').classList.toggle('stop', !!matching);
    $('match').disabled = !ready() || (busy && !matching) || !!blind;
    $('live-on').textContent = state.live ? 'Live: on' : 'Live: off';
    $('live-on').classList.toggle('on', state.live);
    $('live-on').disabled = !track || !!blind;
    $('match-on').textContent = state.auto ? 'Auto-match: on' : 'Auto-match: off';
    $('match-on').classList.toggle('on', state.auto);
    $('match-on').disabled = busy || !!blind || !track;
    const lr = levelReadout();
    $('match-text').textContent = lr.text;
    $('match-from').textContent = lr.from ?? '';
    $('match-text').classList.toggle('busy', !!lr.busy);
    $('progress').hidden = !matching;
    if (matching) $('progress').firstElementChild.style.width = `${Math.round(matching.progress * 100)}%`;
    const showScale = lr.heard !== undefined && !blind && !matching;
    $('scale').hidden = !showScale;
    if (showScale) {
      const x = Math.max(-6, Math.min(6, lr.heard));
      $('scale-mark').style.left = `${50 + (x / 6) * 50}%`;
      $('scale-mark').classList.toggle('ok', Math.abs(lr.heard) < 0.3);
    }
    $('play-a').classList.toggle('on', now === shown(1));
    $('play-b').classList.toggle('on', now === shown(2));
    $('label-a').textContent = blind ? '' : describe('a') || 'Mark a slot A';
    $('label-b').textContent = blind ? '' : describe('b') || 'Mark a slot B, or Add / Duplicate one';
    for (const id of ['play-a', 'play-b', 'toggle']) $(id).disabled = busy || !ready() || !!matching;
    $('keep-a').disabled = $('keep-b').disabled = busy || !ready() || !!blind;
    $('blind').disabled = busy || !ready() || !!matching;
    $('blind').textContent = blind ? 'Blind test on' : 'Blind test';
    document.body.classList.toggle('blind', !!blind);
    $('blind-panel').hidden = !blind;
    $('learn').textContent = learning ? 'Press the footswitch…' : state.midi ? `MIDI switch: ${midiLabel(state.midi)}` : 'MIDI switch: off';
    if (blind) {
      $('round').textContent = `Round ${blind.rounds.length + 1}`;
      for (const id of ['vote-1', 'vote-2']) $(id).disabled = busy;
      $('reveal').disabled = !blind.rounds.length;
      const r = T.tally(blind.rounds);
      const res = $('result');
      if (!blind.showing) res.textContent = blind.rounds.length ? `${blind.rounds.length} choice${blind.rounds.length === 1 ? '' : 's'} made. Reveal when you're done.` : '';
      else {
        res.innerHTML = '';
        const line = document.createElement('div');
        line.textContent = `You chose A ${r.a} time${r.a === 1 ? '' : 's'} and B ${r.b} time${r.b === 1 ? '' : 's'} (A: ${describe('a')}; B: ${describe('b')}).`;
        const bar = document.createElement('div'); bar.className = 'bar';
        const ra = document.createElement('div'); ra.className = 'ra'; ra.style.width = `${(r.a / r.rounds) * 100}%`;
        const rb = document.createElement('div'); rb.className = 'rb'; rb.style.width = `${(r.b / r.rounds) * 100}%`;
        bar.append(ra, rb);
        const verdict = document.createElement('div'); verdict.className = 'muted';
        verdict.textContent = r.verdict || 'Make at least five choices for a verdict.';
        res.append(line, bar, verdict);
      }
    }
  }

  // ---------- switching ----------

  const playSide = guard(async (side) => {
    if (!ready()) return;
    const timing = {};
    const t0 = performance.now();
    await T.play(session, track, pairing(), side, level(), timing);
    noteApplied(side);
    const t1 = performance.now();
    await settle();
    // A slow switch says where the time went (LUNA's undo step, the bypass itself, or LUNA
    // catching up afterwards), to help track down slowness on a particular system.
    const total = performance.now() - t0;
    if (total > 800) {
      const s = (ms) => `${(ms / 1000).toFixed(1)} s`;
      status(`That switch took ${s(total)}: waiting ${s(timing.wait ?? 0)}, opening the undo step ${s(timing.open ?? 0)}, bypass ${s(timing.bypass ?? 0)}, committing ${s(timing.commit ?? 0)}, LUNA catching up ${s(performance.now() - t1)}.`);
    } else if (/^That switch took/.test($('status').textContent)) status(''); // a quick switch clears the old timing
  });

  // Rehearse once per pair, quietly, so the first real switch is as quick as the rest.
  const warmed = new Set();
  function warmUp() {
    if (!track || !ready() || busy || blind) return;
    const key = `${session?.id}/${track.id}/${JSON.stringify(pairing())}`;
    if (warmed.has(key)) return;
    warmed.add(key);
    T.warm(session, track, pairing()).catch(() => warmed.delete(key));
  }

  // ---------- level matching ----------
  // Two Timer always reads the track's meter while LUNA plays and you switch, and shows how far
  // apart A and B are, so you can even them up with the plugins' own output controls. Measure
  // does the switching for you for a steadier figure. Auto-match (off unless you turn it on)
  // turns the louder side down on the track's output trim as you switch.

  const rec = () => (track ? state.match[track.id] : undefined);
  /** The level change for the next switch: the auto-match when it's on, or none (taking off any left behind). */
  function level() {
    const m = rec();
    if (!m || T.levelBlocked(track)) return undefined;
    const g = state.auto ? m.g : 0;
    if (!g && !m.applied) return undefined;
    const control = T.levelControl(track, m.control);
    const now = Number(control.real.value ?? 0);
    return { control, base: now - (m.applied ?? 0), g };
  }
  function noteApplied(side) {
    const m = rec();
    if (!m) return;
    m.applied = state.auto ? T.trims(m.g)[side] : 0;
    save();
  }
  /** Drop the match for this track, putting the level control back where the user had it. */
  async function forgetMatch() {
    const m = rec();
    if (!m) return;
    delete state.match[track.id];
    live.segments = [];
    save();
    if (m.applied) {
      const control = T.levelControl(track, m.control);
      await control.real.set(Math.round((Number(control.real.value ?? 0) - m.applied) * 100) / 100);
    }
  }

  // Live: segments of meter readings, one per stretch of listening to A or B.
  const live = { segments: [], diff: undefined, pairs: 0 };
  let meterOff = () => {};
  let liveTimer;
  function watchMeter() {
    meterOff(); meterOff = () => {};
    live.segments = []; live.diff = undefined;
    if (!track || !state.live) return; // only reads the meter when Live is on
    meterOff = track.meter.onChange(() => {
      if (matching || !session?.transport?.playing?.value || !ready()) return;
      const side = T.playingSide(track, pairing());
      if (side !== 'a' && side !== 'b') return;
      const now = performance.now();
      let seg = live.segments[live.segments.length - 1];
      if (!seg || seg.side !== side) {
        seg = { side, since: now, powers: [] };
        live.segments.push(seg);
        if (live.segments.length > 9) live.segments.shift();
      }
      if (now - seg.since < 350) return; // let the switch settle
      const p = T.power(track.meter.level.value);
      if (p > 1e-8) seg.powers.push(p);
      if (!liveTimer) liveTimer = setTimeout(updateLive, 250);
    });
  }
  function updateLive() {
    liveTimer = undefined;
    // The last few switches only, so the figure follows you as you adjust a plugin.
    const recent = live.segments.slice(-5).filter((sg) => sg.powers.length >= 8);
    const d = T.levelDifference(recent, 1);
    let pairs = 0;
    for (let k = 0; k + 1 < recent.length; k++) if (recent[k].side !== recent[k + 1].side) pairs++;
    if (d !== undefined) { live.diff = d / (state.slope || 1); live.pairs = pairs; }
    render();
  }

  const sideName = (x) => (blind ? (blind.map[1] === x ? 'X' : 'Y') : x.toUpperCase());
  /** What the level readout says, and where its marker sits (B minus A, dB, as heard). */
  function levelReadout() {
    const m = rec();
    if (matching) return { text: matching.text, busy: true };
    if (blind) return { text: state.auto && m ? `Auto-match is on: levels are matched for the blind test.` : 'Level readout hidden during the blind test.' };
    const heard = live.diff ?? (m ? (state.auto ? 0 : -m.g) : undefined);
    if (heard === undefined) return { text: state.live ? 'Play a section in LUNA and switch between A and B: the level difference shows here.' : 'Press Measure with LUNA playing to see how far apart A and B are, or turn on Live to watch it as you switch.' };
    const louder = heard > 0 ? 'B' : 'A', quieter = heard > 0 ? 'A' : 'B', by = Math.abs(heard).toFixed(1);
    let text = Math.abs(heard) < 0.3 ? 'A and B are the same level (within 0.3 dB).'
      : `${louder} is ${by} dB louder than ${quieter}. Turn ${louder}'s output down ${by} dB to match${state.auto ? '' : ', or turn on Auto-match'}.`;
    if (state.auto && m && Math.abs(m.g) >= 0.05) text = `Auto-match is turning ${m.g < 0 ? 'B' : 'A'} down ${Math.abs(m.g).toFixed(1)} dB. ${Math.abs(heard) < 0.3 ? 'They now sound the same level.' : `Still ${by} dB apart: press Measure again.`}`;
    const from = live.diff !== undefined ? `Live, from your last ${live.pairs} switch${live.pairs === 1 ? '' : 'es'}.` : `Measured${m?.at ? ` ${new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}.`;
    return { text, from, heard };
  }

  const startMatch = async () => {
    if (matching) { matching.stopped = true; matching.text = 'Stopping…'; render(); return; }
    if (!ready()) return;
    const blocked = state.auto ? T.levelBlocked(track) : '';
    if (blocked) return status(blocked, true);
    if (!session.transport.playing.value) return status('Start playback first: loop a section where the instrument plays all the way through, then press Measure.', true);
    const startedOn = T.playingSide(track, pairing());
    const old = rec();
    const which = old?.control ?? 'trim';
    const control = T.levelControl(track, which);
    await control.load?.().catch(() => undefined);
    // Measure the plugins as they are: any auto-match cut comes off while measuring.
    const base = Number(control.real.value ?? 0) - (old?.applied ?? 0);
    matching = { stopped: false, text: 'Measuring…', progress: 0 };
    busy = true; render();
    let result;
    try {
      result = await T.measure(session, track, pairing(), { control, base, g: 0 }, {
        stopped: () => matching.stopped,
        onSegment: (n, total, side) => { matching.text = `Measuring: listening to ${sideName(side)} (${n} of ${total}). Esc or Stop to cancel.`; matching.progress = (n - 1) / total; render(); },
      });
      if (result === undefined) throw new Error('Not enough signal to measure. Loop a section with the instrument playing all the way through, and try again.');
    } catch (error) {
      result = undefined;
      if (!/stopped/i.test(error.message)) fail(error); else status('Measuring stopped. The previous result is kept.');
    } finally {
      if (old) old.applied = 0; // measure() left the control at base
      matching = undefined;
      busy = false;
    }
    if (result !== undefined) {
      state.match[track.id] = { g: Math.round((-result / (state.slope || 1)) * 100) / 100, control: which, applied: 0, at: Date.now() };
      live.segments = []; live.diff = undefined;
      save();
      const by = Math.abs(result).toFixed(1);
      status(Math.abs(result) < 0.3 ? 'Measured: A and B are the same level.' : `Measured: ${result > 0 ? 'B' : 'A'} is ${by} dB louder.`);
    }
    await playSide(startedOn === 'b' ? 'b' : 'a').catch(fail);
    render();
  };
  $('match').onclick = startMatch;
  $('live-on').onclick = () => {
    state.live = !state.live;
    try { localStorage.setItem('twotimer.live', state.live ? '1' : '0'); } catch { /* fine */ }
    save();
    watchMeter();
    render();
    status(state.live ? 'Live level readout on: switch between A and B while LUNA plays.' : 'Live level readout off.');
  };
  addEventListener('keydown', (event) => { if (event.key === 'Escape' && matching) { event.preventDefault(); startMatch(); } });
  $('match-on').onclick = guard(async () => {
    if (!state.auto) {
      const blocked = T.levelBlocked(track);
      if (blocked) return status(blocked, true);
    }
    state.auto = !state.auto;
    try { localStorage.setItem('twotimer.auto', state.auto ? '1' : '0'); } catch { /* fine */ }
    save();
    live.segments = []; live.diff = undefined;
    const side = T.playingSide(track, pairing());
    if (rec() && (side === 'a' || side === 'b')) { await T.play(session, track, pairing(), side, level()); noteApplied(side); }
    status(state.auto ? (rec() ? 'Auto-match on: the louder side is turned down as you switch.' : 'Auto-match on. Press Measure (with LUNA playing) to set it.') : 'Auto-match off: you hear A and B as they are.');
  });

  const pressed = (button) => !matching && playSide(blind ? blind.map[button] : button === 1 ? 'a' : 'b');
  function toggle() {
    if (matching) return undefined;
    const now = T.playingSide(track, pairing());
    return playSide(now === 'a' ? 'b' : 'a');
  }
  $('play-a').onclick = () => pressed(1);
  $('play-b').onclick = () => pressed(2);
  $('toggle').onclick = () => ready() && toggle();
  addEventListener('keydown', (event) => {
    // Space plays and stops LUNA from here too. Two Timer handles it itself: when the window has
    // just opened LUNA doesn't always get the key, and a browser would otherwise use Space to
    // press whichever button was clicked last.
    if (event.code === 'Space' && !event.metaKey && !event.ctrlKey && !event.altKey && !event.target.closest?.('input')) {
      event.preventDefault();
      if (!event.repeat) {
        hideSplash();
        const s = luna?.sessions?.current?.();
        if (s) s.ready().then(() => s.transport.toggle()).catch(fail);
      }
      return;
    }
    if (event.target.closest?.('input') || $('help').open) return;
    if (!$('splash').hidden) { hideSplash(); if (event.key !== 'Tab') return; }
    const k = event.key.toLowerCase();
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (k === '1' || (blind ? k === 'x' : k === 'a')) { event.preventDefault(); pressed(1); }
    else if (k === '2' || (blind ? k === 'y' : k === 'b')) { event.preventDefault(); pressed(2); }
    else if (k === 't' || k === 'tab') { event.preventDefault(); if (ready()) toggle(); }
  });

  // Keep one: remove the other side's plugins.
  for (const side of ['a', 'b']) {
    $(`keep-${side}`).onclick = guard(async () => {
      const other = side === 'a' ? 'b' : 'a';
      if (!confirm(`Keep ${side.toUpperCase()} (${describe(side)}) and remove ${other.toUpperCase()} (${describe(other)}) from the track? You can undo it in LUNA.`)) return;
      const m = rec();
      // Keep what you heard: if the winner was being turned down to match, that stays on the
      // track's trim (or fader); the louder loser's cut is taken off.
      const heard = state.auto && m ? T.trims(m.g)[side] : 0;
      await T.keep(session, track, pairing(), side);
      if (m) {
        const control = T.levelControl(track, m.control);
        const base = Number(control.real.value ?? 0) - (m.applied ?? 0);
        if (Math.abs(base + heard - Number(control.real.value ?? 0)) > 0.01) await control.real.set(Math.round((base + heard) * 100) / 100);
        delete state.match[track.id];
      }
      state.pairings[track.id] = { a: [], b: [] };
      save();
      await settle();
      status(`Kept ${side.toUpperCase()}. Removed ${other.toUpperCase()} (Undo in LUNA brings it back).${heard ? ` It stays ${Math.abs(heard).toFixed(1)} dB down on the track's ${m.control === 'fader' ? 'fader' : 'trim'}, the level you compared it at.` : ''}`);
    });
  }

  // ---------- blind test ----------

  async function startBlind() {
    blind = { map: T.shuffle(), rounds: [], showing: false };
    render();
    await playSide(blind.map[1]);
    const m = rec();
    const apart = live.diff ?? (m ? -m.g : undefined);
    const fair = (state.auto && m) || (apart !== undefined && Math.abs(apart) < 0.5);
    status(fair ? 'Blind test: X is playing. Switch with X and Y (or Tab, or your MIDI switch), then choose.'
      : `Blind test: X is playing. ${apart === undefined ? 'Levels haven\'t been checked' : `A and B are ${Math.abs(apart).toFixed(1)} dB apart`}, so the louder one may win. For a fair test, end it and even them up first.`, !fair);
  }
  function endBlind() {
    if (!blind) return;
    if (blind.rounds.length && track) { state.results[track.id] = T.tally(blind.rounds); save(); }
    blind = undefined;

  }
  $('blind').onclick = () => (blind ? (endBlind(), render()) : startBlind());
  $('blind-end').onclick = () => { endBlind(); render(); status('Blind test ended.'); };
  $('reveal').onclick = () => { blind.showing = true; render(); };
  for (const n of [1, 2]) {
    $(`vote-${n}`).onclick = async () => {
      blind.rounds.push(blind.map[n]);
      blind.showing = false;
      blind.map = T.shuffle();
      await playSide(blind.map[1]);
      status(`Noted. Round ${blind.rounds.length + 1}: shuffled again, X is playing.`);
      render();
    };
  }

  // ---------- adding a plugin ----------

  let searchTimer;
  function openPicker(slot, side) {
    picking = { slot, side };
    $('picker').hidden = false;
    $('picker-title').textContent = `Slot ${T.slotNumber(slot.id)}${side ? ` (becomes ${side.toUpperCase()})` : ''}: choose a plugin`;
    $('search').value = '';
    $('search').focus();
    search();
  }
  function closePicker() { picking = undefined; $('picker').hidden = true; }
  $('picker-close').onclick = closePicker;
  $('search').oninput = () => { clearTimeout(searchTimer); searchTimer = setTimeout(search, 200); };
  $('search').onkeydown = (event) => { if (event.key === 'Escape') closePicker(); };
  async function search() {
    if (!picking) return;
    const rows = await picking.slot.validPlugins({ search: $('search').value.trim() || undefined }).catch((error) => { fail(error); return []; });
    $('results').replaceChildren(...rows.slice(0, 200).map((row) => {
      const b = document.createElement('button');
      const name = document.createElement('span'); name.textContent = `${row.favorite ? '★ ' : ''}${row.name}`;
      const maker = document.createElement('span'); maker.className = 'maker'; maker.textContent = row.manufacturer;
      b.append(name, maker);
      b.onclick = guard(async () => {
        const { slot, side } = picking;
        closePicker();
        status(`Loading ${row.name}…`);
        await T.addPlugin(slot, row.pluginId);
        await settle();
        if (side) mark(slot, side);
        status(`${row.name} is in slot ${T.slotNumber(slot.id)}${side ? ` as ${side.toUpperCase()}` : ''}.`);
      });
      return b;
    }));
    if (!rows.length) $('results').textContent = 'No plugins match.';
  }

  // ---------- MIDI switch ----------

  const midiLabel = (m) => `${m.type === 'note' ? 'note' : 'CC'} ${m.number} (ch ${m.channel + 1})`;
  $('learn').onclick = () => {
    if (state.midi && !learning) { state.midi = null; save(); render(); status('MIDI switch off.'); return; }
    learning = !learning;
    render();
    if (learning) status('Press the footswitch, pad or key you want to switch with.');
  };
  let lastMidi = 0;
  async function startMidi() {
    await luna.midiDevices?.load?.();
    const input = new Luna.MidiInput(luna);
    input.listen('all', (m) => {
      const down = (m.type === 'note_on' && m.data2 > 0) || (m.type === 'control_change' && m.data2 >= 64);
      if (!down) return;
      const me = { type: m.type === 'note_on' ? 'note' : 'cc', channel: m.channel, number: m.data1 };
      if (learning) { learning = false; state.midi = me; save(); render(); status(`MIDI switch set: ${midiLabel(me)}.`); return; }
      const s = state.midi;
      if (!s || s.type !== me.type || s.channel !== me.channel || s.number !== me.number) return;
      if (performance.now() - lastMidi < 150) return; // footswitch bounce
      lastMidi = performance.now();
      if (ready()) toggle();
    });
  }

  // ---------- saving with the session ----------

  let saveTimer;
  function save() {
    if (!store) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      try {
        const value = JSON.parse(JSON.stringify(state));
        if (store.value('state', 'v1').value === undefined) await store.add('state', 'v1', value);
        else await store.set('state', 'v1', value);
      } catch { /* a LUNA without session storage: it just isn't kept */ }
    }, 500);
  }
  async function restore() {
    const saved = store?.value('state', 'v1').value;
    state.pairings = saved?.pairings ?? {};
    state.midi = saved?.midi ?? null;
    state.results = saved?.results ?? {};
    state.match = saved?.match ?? {};
    let auto = saved?.auto;
    if (auto === undefined) { try { auto = localStorage.getItem('twotimer.auto') === '1'; } catch { auto = false; } }
    state.auto = !!auto;
    let liveOn = saved?.live;
    if (liveOn === undefined) { try { liveOn = localStorage.getItem('twotimer.live') === '1'; } catch { liveOn = false; } }
    state.live = !!liveOn;
    watchMeter();
    let slope = Number(saved?.slope);
    if (!(slope > 0)) { try { slope = Number(localStorage.getItem('twotimer.slope')); } catch { slope = 1; } }
    state.slope = slope > 0 ? slope : 1;
  }

  // ---------- LUNA ----------

  const settle = () => luna?.settled?.().catch(() => undefined);
  let trackOffs = [];
  function watchTrack(next) {
    if (next === track) return;
    trackOffs.forEach((off) => off()); trackOffs = [];
    if (matching) matching.stopped = true;
    endBlind(); closePicker();
    track = next;
    if (!track) { watchMeter(); return render(); }
    track.effects.load?.().then(render).catch(() => undefined);
    track.main?.controls?.load?.().catch(() => undefined);
    const watch = () => {
      trackOffs.forEach((off) => off()); trackOffs = [];
      for (const slot of T.slots(track)) {
        for (const prop of [slot.pluginId, slot.in, slot.editorOpen, slot.pluginName]) if (prop?.onChange) trackOffs.push(prop.onChange(onSlotChange));
      }
      trackOffs.push(track.name.onChange(render));
      if (track.automationMode?.onChange) trackOffs.push(track.automationMode.onChange(render));
      trackOffs.push(track.effects.onChange(() => { watch(); render(); }));
    };
    watch();
    watchMeter();
    render();
  }
  // A plugin window opened in LUNA becomes A, when nothing is marked yet.
  function onSlotChange() {
    if (track && !pairing().a.length && !pairing().b.length && !blind) {
      const open = T.slots(track).find((s) => s.editorOpen?.value && s.pluginId.value);
      if (open) { mark(open, 'a'); status(`${T.pluginName(luna, open)} (its window is open in LUNA) is A. Now Add, Duplicate or mark a B.`); }
    }
    render();
  }

  async function connect() {
    for (let i = 0; i < 40 && !luna; i++) {
      try { luna = await Luna.connect(); } catch { await new Promise((r) => setTimeout(r, 3000)); }
    }
    if (!luna) return status('Could not connect to LUNA.', true);
    Luna.bindShortcuts?.(luna); // LUNA's own keys (Space to play) work in this window too
    await luna.plugins?.load?.().catch(() => undefined);
    startMidi().catch(() => { /* no MIDI inputs: the switch just isn't offered */ $('learn').disabled = true; $('learn').title = 'No MIDI inputs in LUNA'; });
    let gen = 0;
    let off = () => {};
    const bind = async () => {
      const mine = ++gen;
      const current = luna.sessions.current();
      if (current && current === session) return;
      off(); off = () => {};
      session = undefined; store = undefined; watchTrack(undefined);
      if (!current) return render();
      await current.ready().catch(() => undefined);
      if (mine !== gen) return;
      session = current;
      maybeSplash(session.id);
      try {
        await session.storage.load();
        store = session.storage.context(T.ADD_ON_ID);
        await store.load().catch(() => undefined);
        await restore();
      } catch { store = undefined; }
      const follow = () => { if (!pinned) watchTrack(session.focusedTrack.value ?? undefined); };
      off = session.focusedTrack.onChange(follow);
      follow();
      status(track ? '' : 'Click a track in LUNA to compare plugins on it.');
    };
    await luna.sessions.ready().catch(() => undefined);
    luna.sessions.focused.onChange(bind);
    luna.sessions.items.onChange(bind);
    await bind();
  }
  $('pin').onclick = () => {
    pinned = !pinned;
    if (!pinned && session) watchTrack(session.focusedTrack.value ?? undefined);
    render();
  };
  // A button keeps focus after a click, and browsers press it on Space's keyup: stop that too.
  addEventListener('keyup', (event) => { if (event.code === 'Space' && !event.target.closest?.('input')) event.preventDefault(); });
  // Take the keyboard as soon as the window opens.
  addEventListener('load', () => window.focus());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { endBlind(); save(); } });

  // ---------- splash and help ----------

  const SPLASH_MS = 6500; // how long the splash stays up if nobody clicks it
  function hideSplash() {
    const el = $('splash');
    if (el.hidden || el.classList.contains('out')) return;
    if (el.classList.contains('pending')) { splashDecided = true; el.classList.add('quick'); } // dismissed before it showed
    el.classList.add('out');
    setTimeout(() => { el.hidden = true; el.classList.remove('quick'); }, el.classList.contains('quick') ? 200 : 450);
  }
  $('splash-version').textContent = `Version ${V.version}${V.stage ? ` ${V.stage}` : ''}`;
  $('splash').onclick = hideSplash;
  // Once per session: the first time Two Timer opens with a session, not every time the window
  // opens. (LUNA closes the page with the window, so this is remembered in local storage.)
  let splashDecided = false;
  function maybeSplash(sessionId) {
    if (splashDecided) return;
    splashDecided = true;
    let last;
    try { last = JSON.parse(localStorage.getItem('twotimer.splash') ?? 'null'); } catch { last = null; }
    const fresh = !last || last.session !== sessionId || Date.now() - last.at > 8 * 3600e3;
    try { localStorage.setItem('twotimer.splash', JSON.stringify({ session: sessionId, at: fresh ? Date.now() : last.at })); } catch { /* fine */ }
    const el = $('splash');
    if (!fresh) { el.classList.add('quick'); hideSplash(); return; }
    el.classList.remove('pending', 'out'); el.hidden = false; // the animation starts now
    setTimeout(hideSplash, SPLASH_MS);
  }
  setTimeout(() => maybeSplash('none'), 1500); // no session to go by: decide anyway
  $('logo').onclick = () => { const el = $('splash'); el.classList.remove('out', 'quick', 'pending'); el.hidden = false; setTimeout(hideSplash, SPLASH_MS); };

  const HELP = globalThis.TwoTimerHelp?.TOPICS ?? {};
  function showHelp(topic) {
    $('help-text').innerHTML = HELP[topic](`${V.version}${V.stage ? ` ${V.stage}` : ''}`);
    for (const button of $('help-nav').children) button.classList.toggle('on', button.textContent === topic);
    $('help-text').scrollTop = 0;
  }
  for (const topic of Object.keys(HELP)) {
    const button = document.createElement('button');
    button.textContent = topic;
    button.onclick = () => showHelp(topic);
    $('help-nav').append(button);
  }
  $('help-open').onclick = () => { showHelp('Welcome'); $('help').showModal(); };
  $('help-close').onclick = () => $('help').close();

  render();
  connect();
})();
