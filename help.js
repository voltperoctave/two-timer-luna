// Two Timer for LUNA: the Help window's topics. Classic script: sets globalThis.TwoTimerHelp.
(() => {
  const TOPICS = {
    'Welcome': (v) => `
      <img class="help-logo" src="assets/TwoTimerMascot.png" alt="">
      <h1>Welcome to Two Timer</h1>
      <p class="help-version">For LUNA, version ${v}</p>
      <p>Two Timer compares plugins on a track, right in LUNA's insert slots. Put two compressors, two EQs, two whole chains or two settings of the same plugin on a track, then flip between them while LUNA plays. Match their levels so the louder one doesn't win just for being louder, run a blind test that scores your choices, and keep the winner.</p>
      <p>It works with LUNA's own inserts and bypass, so there's nothing to set up: whatever is on your tracks already can be compared.</p>
      <p>EventField Audio is owned by British-Australian composer, producer and multi-instrumentalist James Richmond. The company was created to give a public home to bespoke musical applications first developed for James's own work. Those tools proved useful enough in real projects that they were refined and released for other musicians.</p>`,

    'Get started': () => `
      <h1>Get started</h1>
      <ol>
        <li><b>Click a track in LUNA.</b> Two Timer shows its eight insert slots. <b>Pin</b> keeps it on that track while you click around elsewhere.</li>
        <li><b>Choose A and B.</b> Press <span class="a">A</span> on one slot and <span class="b">B</span> on another. Use <b>+ Add</b> to put a plugin in an empty slot, or <b>Duplicate as B</b> to compare two settings of one plugin.</li>
        <li><b>Loop a section and play it</b> in LUNA, then switch between A and B. The <b>Level</b> readout shows which is louder and by how much: even them up with the plugins' output controls.</li>
        <li><b>Switch</b> with the big <span class="a">A</span> and <span class="b">B</span> buttons, the keyboard or a footswitch.</li>
        <li>Not sure? Press <b>Blind test</b>.</li>
        <li>When you've decided, press <b>Keep A</b> or <b>Keep B</b>.</li>
      </ol>`,

    'Choosing A and B': () => `
      <h1>Choosing A and B</h1>
      <p>Each slot with a plugin has an <span class="a">A</span> and a <span class="b">B</span> button. Press one to put that slot on that side; press it again to take it off. The slot is outlined in orange for A and teal for B.</p>
      <h2>Chains</h2>
      <p>Put several slots on one side to compare whole chains: say a compressor into an EQ as A against a channel strip as B. Every slot on a side is switched together. Slots on neither side are left alone and keep playing as normal.</p>
      <h2>+ Add</h2>
      <p>Click <b>+ Add</b> on an empty slot to pick a plugin from everything LUNA has, with a search box. If you've marked A and not B yet, the new plugin becomes B.</p>
      <h2>Duplicate as B</h2>
      <p>Copies a plugin, settings and all, into the next empty slot as B. Change B's settings, then compare the two. This is the quickest way to answer "is this better than what I had?"</p>
      <h2>Open</h2>
      <p>Opens the plugin's own window in LUNA. If nothing is marked yet, opening a plugin's window in LUNA makes it A.</p>
      <p class="help-note">If you move, replace or remove one of the chosen plugins in LUNA, Two Timer clears that side and tells you, rather than switching the wrong thing.</p>`,

    'Switching': () => `
      <h1>Switching</h1>
      <p>The big <span class="a">A</span> and <span class="b">B</span> buttons show which is playing. <b>Switch ⇄</b> flips to the other one. You can also use the keyboard (see Keys) or a MIDI footswitch (see MIDI switch).</p>
      <p>Switching uses LUNA's own bypass: the side you choose is set IN and the other is bypassed. That means LUNA's mixer always shows what you're hearing, and the session plays back exactly as Two Timer left it, even with Two Timer closed.</p>
      <p class="help-note">Each switch is one step in LUNA's undo history, named "Two Timer: A" or "Two Timer: B".</p>`,

    'Level matching': () => `
      <h1>Level matching</h1>
      <p>Louder nearly always sounds better at first, so a plugin that adds a couple of dB can win a comparison it shouldn't. Two Timer shows you how far apart A and B are, so you can even them up.</p>
      <h2>The level readout</h2>
      <p>Turn on <b>Live</b> (it's off unless you turn it on), then switch between A and B while LUNA plays. Two Timer reads the track's meter and shows which is louder and by how much, with a marker on the scale: left of centre, A is louder; right, B is louder; green, they match. It follows your last few switches, so you can turn a plugin's output down, switch again and watch the gap close.</p>
      <p>The best way to match is with the plugins' own output or makeup gain: then what you compare is exactly what you'd keep.</p>
      <h2>Measure</h2>
      <p>For a steadier figure, loop a section where the instrument plays all the way through, start playback and press <b>Measure</b>. Two Timer switches between A and B every second and a half for about twelve seconds, then shows the result. Press <b>Stop</b> or <kbd>Esc</kbd> to cancel; your previous result is kept.</p>
      <p>Music gets louder and quieter by itself. Switching back and forth means A and B each hear every part of the loop, and a fill or a drop that lands on one side is outvoted by the rest.</p>
      <h2>Auto-match</h2>
      <p>Off unless you turn it on. With <b>Auto-match</b> on, after a Measure, the louder side is turned down by the difference on the track's output trim whenever it plays. Nothing is ever turned up, and your fader stays where you put it.</p>
      <p class="help-note">LUNA smooths level changes, so with Auto-match on you may hear the level settle just after a switch. If that bothers you, leave Auto-match off and match with the plugins' outputs instead.</p>
      <p class="help-note">The readout uses LUNA's level meter, which is close to but not the same as a loudness meter: trust it to a few tenths of a dB. Auto-match won't turn on while the track's automation is set to Write, Touch or Latch, because the changes would be recorded as automation.</p>`,

    'Blind test': () => `
      <h1>Blind test</h1>
      <p>Press <b>Blind test</b> and the buttons become <b>X</b> and <b>Y</b>. Which is A and which is B is hidden, and the insert list stops showing which slot is IN.</p>
      <ol>
        <li>Listen to X and Y as often as you like.</li>
        <li>Press <b>I prefer X</b> or <b>I prefer Y</b>.</li>
        <li>A and B are shuffled behind X and Y again, and the next round starts.</li>
      </ol>
      <p>Press <b>Reveal</b> to see how often you chose A and B. After five or more rounds, Two Timer tells you whether your choices show a real preference or could just be chance. Nine out of ten is a real preference; seven out of ten could easily be chance.</p>
      <p>Even up the levels first, with the plugins' outputs or Auto-match. If A and B are more than half a dB apart when you start, Two Timer warns you, because the louder one will tend to win. The level readout is hidden during the test, since it would give the game away.</p>
      <p class="help-note">LUNA's mixer still shows which plugin is IN, so look away from it during the test. The result is saved with the session when you end the test.</p>`,

    'Keeping the winner': () => `
      <h1>Keeping the winner</h1>
      <p><b>Keep A</b> removes B's plugins from the track and leaves A playing; <b>Keep B</b> does the opposite. It's one undo step, so Undo in LUNA brings everything back.</p>
      <p>If Auto-match was turning the side you keep down, it stays turned down on the track's trim: you keep it at the level you chose it at.</p>`,

    'MIDI switch': () => `
      <h1>MIDI switch</h1>
      <p>Switch from a footswitch, pad or key on any MIDI controller LUNA can see. It's handy when you're comparing with your hands on an instrument.</p>
      <ol>
        <li>Click <b>MIDI switch</b>.</li>
        <li>Press the footswitch, pad or key you want to use.</li>
      </ol>
      <p>Each press flips between A and B (or X and Y in a blind test). Click the button again to turn it off. The setting is saved with the session.</p>`,

    'Keys': () => `
      <h1>Keys</h1>
      <table>
        <tr><td><kbd>A</kbd> <kbd>B</kbd></td><td>Play A or B</td></tr>
        <tr><td><kbd>X</kbd> <kbd>Y</kbd></td><td>Play X or Y in a blind test</td></tr>
        <tr><td><kbd>1</kbd> <kbd>2</kbd></td><td>The left and right buttons, either way</td></tr>
        <tr><td><kbd>Tab</kbd> or <kbd>T</kbd></td><td>Switch to the other one</td></tr>
        <tr><td><kbd>Space</kbd></td><td>Play and stop LUNA, as soon as the window opens</td></tr>
      </table>
      <p>The keys work when the Two Timer window is in front.</p>`,

    'Good to know': () => `
      <h1>Good to know</h1>
      <h2>Switching is a bypass, not a crossfade</h2>
      <p>LUNA switches the plugins IN and out, so you may hear a small click as you flip, and a bypassed reverb or delay stops its tail. Judge the sound between switches rather than at the moment of switching.</p>
      <h2>CPU</h2>
      <p>Both sides stay loaded, so you're paying for both plugins while you compare. Keep A or Keep B frees the loser.</p>
      <h2>Undo</h2>
      <p>Each switch adds a step to LUNA's undo history. Measure adds several, because it switches back and forth while it measures.</p>
      <h2>One track at a time</h2>
      <p>Two Timer works on the track it's following. Each track keeps its own A and B, match and blind results, so you can move between tracks and come back.</p>`,

    'Saving': () => `
      <h1>Saving</h1>
      <p>Your A and B choices on each track, measured levels, the Live and Auto-match settings, blind test results and the MIDI switch are saved with the LUNA session, and are there the next time you open it. The plugins themselves, their settings and which are IN are saved by LUNA as usual.</p>`,

    'Licence & terms': () => `
      <h1>Licence and terms</h1>
      <p>Two Timer for LUNA is copyright 2026 James Richmond (EventField Audio). All rights reserved. You may use it free of charge in your own work, including music you release or sell. You may not copy, modify, redistribute or sell the software or its source code without written permission.</p>
      <p>It includes the LUNA Builder SDK from Universal Audio (Apache License 2.0) and the Space Grotesk and IBM Plex Mono fonts (SIL Open Font License).</p>
      <p>Two Timer is provided on an "as is" and "as available" basis. To the fullest extent permitted by applicable law, EventField Audio and James Richmond disclaim all express, implied and statutory warranties, including merchantability, fitness for a particular purpose, accuracy, availability, title and non-infringement.</p>
      <p>Use is entirely at your own risk. Keep backups of your sessions. To the fullest extent permitted by law, EventField Audio and James Richmond will not be liable for direct, indirect, incidental, special, consequential, exemplary or punitive loss, including loss of data, revenue, profit, opportunity or goodwill, arising from use of or inability to use the software.</p>
      <p>These terms do not exclude rights or liabilities that cannot legally be excluded. They are general product terms and not a substitute for legal advice in your jurisdiction.</p>`,
  };
  globalThis.TwoTimerHelp = { TOPICS };
})();
