# Two Timer for LUNA

By EventField Audio. A/B plugins and plugin chains on a track, right in LUNA's inserts: switch
instantly, compare two settings of one plugin, or run a blind test that scores your choices, then
keep the winner.

## Use

1. Open **Add Ons > Windows > Two Timer**, then click a track in LUNA. **Pin** keeps Two Timer on it.
2. Mark insert slots **A** and **B**. Several on one side make a chain. **+ Add** puts a plugin in an
   empty slot; **Duplicate as B** copies a plugin with its settings so you can compare two settings.
3. Loop a section, play it and switch: the **Level** readout shows which side is louder and by how much.
4. Press **A** or **B** (or the A, B, 1, 2, Tab and T keys, or a MIDI footswitch) while LUNA plays.
5. **Blind test** hides which is which (X and Y) and reshuffles after every choice; **Reveal** shows the score.
6. **Keep A** or **Keep B** removes the other side's plugins.

Switching uses LUNA's own bypass, so LUNA's mixer always shows what is playing, and each switch is one
undo step.

## Set up (development)

Needs the LUNA Builder SDK 3.1.2 source in `~/Downloads/luna-builder-sdk-main` (run `npm install` there once).

```sh
cd ~/dev/two-timer-luna
npm install
npm test
npx ua-builder install
```

| File | What it is |
|---|---|
| `logic.js` | The LUNA side, no DOM: slots, switching, duplicating, keeping, level matching, blind-test maths. |
| `main.js`, `index.html` | The window. |
| `help.js` | The Help window's topics. |

## Licence

Copyright (c) 2026 James Richmond (EventField Audio). All rights reserved: see `LICENSE`.
`vendor/luna.global.js` is the LUNA Builder SDK from Universal Audio, under the Apache License 2.0 (see
`vendor/LICENSE` and `vendor/NOTICE`). The fonts in `assets/fonts` are under the SIL Open Font License.
