# Phase 3 visual and behaviour audit — Stage 4 73

Canonical captures: `stage3-desktop.png` (1440×900), `stage3-narrow.png` (390×844), `stage3-capture.json`
(no console messages, no page errors). Panel states from the browser check: `stage3-organ.png`,
`stage3-split.png`, `stage3-synth.png`, `stage3-morph.png`, `stage3-store.png`, `stage3-narrow-list.png`.
Control by control: `stage3-control-audit.md`.

## Surface against Phase 2

| Measure | 1440×900 | 390×844 |
| --- | --- | --- |
| Instrument box | x 43.2, y 167.3, 1353.6 × 437.3 | x 11.7, y 211.3, 366.6 × 118.4 |
| Aspect / deck fraction | 3.0951 / 0.540 | 3.0953 / 0.540 |
| Keys / controls / unreachable controls | 73 / 146 / 0 | 73 / 146 / 0 |
| Page scroll, either axis | none | none |

The instrument's size, aspect and key geometry equal Phase 2. At 390 px it sits 37 px higher because the
controls under it gained a Control Pedal slider and a longer status line.

`stage3-visual-regression.{json,png}` (`node scripts/visual-regression.mjs`): 0.64% of the desktop capture
changed (lamps, both displays, the new split-point LEDs, the text under the instrument). The narrow figure,
14.8%, is the vertical shift.

## Intended visible changes

- Organ, Synth and Program controls now show the instrument's state: lamps, drawbar and level graphs,
  selector lamps, keyboard-zone LEDs.
- Split-point LEDs above the keybed (green: hard split, amber: crossfade).
- Green morph LEDs beside assigned knobs and faders; morphed range on fader and drawbar graphs.
- Program display: program number and name, `E`, list, Store, Store As, split, clock and transpose views.
  Synth display: wave, category, envelope curves and the three dial values.
- "Enlarge displays" repeats both displays at a readable size; it opens by itself while a menu is up.

## Behaviour measured in Chromium (`stage3-browser-check.json`)

- One AudioContext; MIDI is requested on load.
- All 14 factory programs sound (−29 to −16 dBFS RMS, peak ≤ 0.41).
- Split program: low and high keys give different sounds. Wheel morph on the filter raises brightness from
  0.025 to 0.154. A Live slot edit and Live Mode survive a reload.
- Heaviest case (all seven layers, all effects, sustained ten-note chord at velocity 127): peak 0.98, audio
  clock 0.999 × wall clock.
- Panic: exact silence with the pedal still down.
- `stage3-stress-check.json`: 1200 random panel actions while playing, no errors, output always finite and
  below full scale, silent after Panic.

## Known weaknesses

- The two displays are tiny at 1440 px, as on the photographed instrument scaled down; read them with
  "Zoom to inspect" or "Enlarge displays". Long lines are cut with an ellipsis.
- Panel legends are unreadable at 390 px without zoom.
- Levels and timbres were measured, not judged by ear: nothing here claims the organ or synth sound like
  the hardware. They are Web Audio approximations.
- Level differences between factory programs reach 13 dB.
- A very dense stack is audibly limited by the master soft clipper.
- A mouse cannot hold a morph button and move another control; double-tap latches instead.
