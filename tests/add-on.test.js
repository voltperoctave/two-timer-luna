import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const Luna = runInNewContext(read('../vendor/luna.global.js') + '\nLuna', {
  console, TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, Blob, File, setTimeout, clearTimeout, queueMicrotask,
  atob, btoa, structuredClone, performance,
});
globalThis.Luna = Luna;
await import('../logic.js');
const T = globalThis.TwoTimerLuna;

async function setup() {
  const engine = new Luna.MockEngine();
  engine.addSession('s1', { name: 'Mix', focused: true });
  engine.addTrack('s1', 'vox', { trackType: 'audio', name: 'Vocal' });
  engine.addPlugin('com.uaudio.uadx.1176', { name: '1176 Classic' });
  engine.addPlugin('com.uaudio.uadx.la2a', { name: 'LA-2A Gray' });
  engine.addPlugin('com.uaudio.uadx.pultec', { name: 'Pultec EQP-1A' });
  const luna = await Luna.connect({ port_: engine.port() });
  await luna.sessions.ready();
  const session = luna.sessions.current();
  await session.ready();
  await luna.plugins.load?.();
  const track = session.tracks.byId('vox');
  await track.effects.load?.();
  return { engine, luna, session, track };
}

test('lists the eight insert slots, adds plugins and names them from the catalog', async () => {
  const { luna, track } = await setup();
  try {
    const list = T.slots(track);
    assert.deepEqual(Array.from(list, (s) => s.id), Array.from({ length: 8 }, (_, i) => `effect_${i}`));
    await T.addPlugin(list[0], 'com.uaudio.uadx.1176');
    await luna.settled();
    assert.equal(T.pluginName(luna, list[0]), '1176 Classic');
    assert.equal(T.emptySlot(track, 'effect_0').id, 'effect_1');
  } finally { await luna.close(); }
});

test('switches between A and B through LUNA\'s bypass, one undo step each, and keeps the winner', async () => {
  const { engine, luna, session, track } = await setup();
  try {
    const [s0, s1, s2] = T.slots(track);
    await T.addPlugin(s0, 'com.uaudio.uadx.1176');
    await T.addPlugin(s1, 'com.uaudio.uadx.pultec');
    await T.addPlugin(s2, 'com.uaudio.uadx.la2a');
    await luna.settled();
    // A is a chain of two (1176 into Pultec); B is the LA-2A.
    const pairing = { a: [{ slot: 'effect_0', pluginId: 'com.uaudio.uadx.1176' }, { slot: 'effect_1', pluginId: 'com.uaudio.uadx.pultec' }], b: [{ slot: 'effect_2', pluginId: 'com.uaudio.uadx.la2a' }] };
    assert.equal(T.check(track, pairing).ok, true);
    await T.play(session, track, pairing, 'b');
    await engine.settled(); await luna.settled();
    assert.deepEqual([s0.in.value, s1.in.value, s2.in.value], [false, false, true]);
    assert.equal(T.playingSide(track, pairing), 'b');
    await T.play(session, track, pairing, 'a');
    await engine.settled(); await luna.settled();
    assert.equal(T.playingSide(track, pairing), 'a');
    assert.deepEqual(Array.from(engine.transactions).slice(-2), ['begin', 'commit']);

    // Swap a plugin behind its back: the pairing no longer holds.
    await T.addPlugin(s2, 'com.uaudio.uadx.1176');
    await luna.settled();
    assert.equal(T.check(track, pairing).ok, false);
    pairing.b[0].pluginId = 'com.uaudio.uadx.1176';

    await T.keep(session, track, pairing, 'a');
    await engine.settled(); await luna.settled();
    assert.equal(s2.pluginId.value, null);
    assert.equal(s0.pluginId.value, 'com.uaudio.uadx.1176');
    assert.equal(s0.in.value, true);
  } finally { await luna.close(); }
});

test('duplicates a plugin into the next empty slot for a settings comparison', async () => {
  const { luna, track } = await setup();
  try {
    const [s0] = T.slots(track);
    await T.addPlugin(s0, 'com.uaudio.uadx.la2a');
    await luna.settled();
    const copy = await T.duplicate(track, s0);
    await luna.settled();
    assert.equal(copy.id, 'effect_1');
    assert.equal(copy.pluginId.value, 'com.uaudio.uadx.la2a');
  } finally { await luna.close(); }
});

test('blind tests: a fair shuffle, and a verdict only when a preference beats chance', () => {
  assert.deepEqual({ ...T.shuffle(() => 0.1) }, { 1: 'a', 2: 'b' });
  assert.deepEqual({ ...T.shuffle(() => 0.9) }, { 1: 'b', 2: 'a' });
  assert.equal(T.tally(['a', 'b', 'a']).verdict, '');
  assert.match(T.tally(['a', 'b', 'a', 'b', 'a', 'a']).verdict, /chance/);
  assert.match(T.tally(Array(9).fill('b').concat(['a'])).verdict, /real preference for B/);
});

test('level difference pairs neighbouring A/B segments and takes the median', () => {
  const seg = (side, level, n = 5) => ({ side, powers: Array(n).fill(level * level) });
  // B is twice the amplitude of A (+6.02 dB); one loud fill lands on an A segment.
  const d = T.levelDifference([seg('a', 0.25), seg('b', 0.5), seg('a', 0.9), seg('b', 0.5), seg('a', 0.25), seg('b', 0.5)]);
  assert.ok(Math.abs(d - 6.02) < 0.05, `got ${d}`);
  assert.equal(T.levelDifference([seg('a', 0.25), seg('b', 0.5)]), undefined);
  assert.deepEqual({ ...T.trims(-3) }, { a: 0, b: -3 });
  assert.deepEqual({ ...T.trims(2) }, { a: -2, b: 0 });
  assert.equal(T.nextGain([{ g: 0, r: 6 }]).g, -6);
  // A meter that reads half the real dB change: the second step learns the slope.
  const next = T.nextGain([{ g: 0, r: 6 }, { g: -6, r: 3 }]);
  assert.equal(next.g, -12);
  assert.equal(next.slope, 0.5);
});

async function simulate(meterScale) {
  const ctx = await setup();
  const { engine, luna, session, track } = ctx;
  const [s0, s1] = T.slots(track);
  await T.addPlugin(s0, 'com.uaudio.uadx.1176');
  await T.addPlugin(s1, 'com.uaudio.uadx.la2a');
  await luna.settled();
  await track.main.controls.load?.();
  const pairing = { a: [{ slot: 'effect_0', pluginId: 'com.uaudio.uadx.1176' }], b: [{ slot: 'effect_1', pluginId: 'com.uaudio.uadx.la2a' }] };
  const control = T.levelControl(track, 'trim');
  const path = '/sessions/s1/tracks/vox/outputs/main/meters/level';
  // The "audio": A peaks around 0.25, B is 6 dB hotter, both wobble like music.
  let t = 0;
  const timer = setInterval(() => {
    const side = T.playingSide(track, pairing);
    if (side !== 'a' && side !== 'b') return;
    const trim = Number(control.real.value ?? 0);
    const amp = (side === 'a' ? 0.25 : 0.5) * (1 + 0.2 * Math.sin(t++ / 3)) * 10 ** (trim / 20);
    const shown = meterScale(amp);
    engine.setValue(path, 'level', [shown, shown]);
  }, 3);
  return { ...ctx, pairing, control, stop: () => clearInterval(timer) };
}

test('matches levels by trimming the louder side, whatever scale the meter reads in', async () => {
  for (const [name, scale] of [['linear', (a) => a], ['square-root (half the dB)', (a) => Math.sqrt(a)]]) {
    const sim = await simulate(scale);
    try {
      const fast = { cycles: 3, segmentMs: 70, settleMs: 15 };
      const result = await T.match(sim.session, sim.track, sim.pairing, { control: sim.control, base: 0, g: 0 }, fast);
      assert.ok(result.effective, name);
      assert.ok(Math.abs(result.g + 6.02) < 0.5, `${name}: g ${result.g}`);
      // B plays with the cut, A untouched.
      await T.play(sim.session, sim.track, sim.pairing, 'b', { control: sim.control, base: 0, g: result.g });
      await sim.luna.settled();
      assert.ok(Math.abs(sim.control.real.value - result.g) < 0.1, `${name}: trim ${sim.control.real.value}`);
      await T.play(sim.session, sim.track, sim.pairing, 'a', { control: sim.control, base: 0, g: result.g });
      await sim.luna.settled();
      assert.equal(sim.control.real.value, 0);
    } finally { sim.stop(); sim.luna.close?.(); }
  }
});

test('reports a level control that changes nothing, so the fader can be used instead', async () => {
  const sim = await simulate((a) => a);
  try {
    const deaf = { real: { value: 0, set: async () => undefined } };
    const result = await T.match(sim.session, sim.track, sim.pairing, { control: deaf, base: 0, g: 0 }, { cycles: 3, segmentMs: 60, settleMs: 15 });
    assert.equal(result.effective, false);
    sim.track.automationMode.value; // readable
    assert.equal(T.levelBlocked({ automationMode: { value: 'touch' } }).startsWith("The track's automation is set to Touch"), true);
    assert.equal(T.levelBlocked({ automationMode: { value: 'read' } }), '');
  } finally { sim.stop(); sim.luna.close?.(); }
});

test('the warm-up rehearsal changes nothing, and a switch pressed during it still happens', async () => {
  const { luna, session, track } = await setup();
  try {
    const [s0, s1] = T.slots(track);
    await T.addPlugin(s0, 'com.uaudio.uadx.1176');
    await T.addPlugin(s1, 'com.uaudio.uadx.la2a');
    await luna.settled();
    const pairing = { a: [{ slot: 'effect_0', pluginId: 'com.uaudio.uadx.1176' }], b: [{ slot: 'effect_1', pluginId: 'com.uaudio.uadx.la2a' }] };
    await T.play(session, track, pairing, 'a');
    await luna.settled();
    const before = T.playingSide(track, pairing);
    const warmed = T.warm(session, track, pairing);
    const switched = T.play(session, track, pairing, 'b'); // pressed mid-rehearsal
    await warmed;
    await switched;
    await luna.settled();
    assert.equal(before, 'a');
    assert.equal(T.playingSide(track, pairing), 'b');
  } finally { luna.close?.(); }
});
