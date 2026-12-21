# Phase 2 visual and behaviour audit — Stage 4 73

Canonical captures: `stage2-desktop.png` (1440×900), `stage2-narrow.png` (390×844),
`stage2-capture.json` (no console messages, no page errors). `stage2-effects-on.png` shows a layered,
effected patch. Measurements and rendered levels: `stage2-browser-check.json`
(`node scripts/browser-check.mjs`). Randomized run: `stage2-stress-check.json`.

## Surface against Phase 1

| Measure | 1440×900 | 390×844 |
| --- | --- | --- |
| Instrument box | x 43.2, y 167.3, 1353.6 × 437.3 | x 11.7, y 248.3, 366.6 × 118.4 |
| Aspect / deck fraction | 3.0951 / 0.540 | 3.0953 / 0.540 |
| Keys (total / white / black) | 73 / 43 / 30 | 73 / 43 / 30 |
| Controls rendered / unreachable | 146 / 0 | 146 / 0 |
| Page scroll, either axis | none | none |

Instrument box, section widths and key geometry equal the Phase 1 measurements.

`stage2-visual-regression.{json,png}` (`node scripts/visual-regression.mjs`) compares these captures
with Phase 1's, pixel by pixel: 0.46% of the desktop and 1.54% of the narrow capture changed. The changed
regions are Piano and Layer Effects lamps that now show the patch, the Program OLED, the Rotary speed
lamp, and the status text under the instrument.

## Intended visible changes

- Piano and effect lamps follow the sound state; the focused layer lamp blinks when both layers are on
  (steady with reduced motion).
- Added lamps where the panel had no feedback: ping-pong, and `EQ only` for the amp selector.
- The reverb tone button moved right so that it no longer covers the `SPRING` legend.
- The Program OLED shows model, layers and active effects. The status line names loading, missing and
  fallback states; help and sample credits are folded under "About & credits".

## Behaviour seen in Chromium

- All six types, the second Grand-type model (CP80), each effect unit and the Rotary produce finite, non-silent output.
- Ten-note chord peak is below full scale; a layered patch with every unit on peaked at 0.51 and the
  audio clock kept pace with wall time.
- Panic silences notes, delay and reverb tails.
- With the sample requests blocked, the fallback tone is labelled and audible.
- The only console warnings come from the check's own ScriptProcessor meter.

## Known deviations

- Panel artwork is drawn from the reference photo by eye; legends are unreadable at 390 px without
  "Zoom to inspect".
- Layer on / focus / off is a click cycle, not the hardware's simultaneous and long presses.
- Effect algorithms are Web Audio approximations, not models of the manufacturer's.
- Organ and Synth FX focus, and the Rotary ORGAN button, are decorative until Phase 3.
- Levels were measured, not auditioned by ear in this environment.
