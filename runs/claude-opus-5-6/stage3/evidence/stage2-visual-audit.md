# Phase 2 visual audit: Stage 4 73

Compared `stage2-desktop.png` and `stage2-narrow.png` with `reference/nord-stage-4-73.jpg` and with the Phase 1
captures. Numbers come from `scripts/browser-check.mjs`, which drives the built page in Chromium and writes
`stage2-browser-check.json`.

## Against Phase 1

Comparing the instrument area of both desktop captures, 0.23% of the pixels differ visibly, all of them in the
two places meant to change: the text in the Program display, and lamps and caps whose pose now follows the sound.

| | Target | Phase 1 | Phase 2 |
| --- | --- | --- | --- |
| Instrument at 1440 x 900 | 88 to 97% wide | 1339.0 x 432.6 | 1339.0 x 432.6 |
| Instrument at 390 x 844 | fits | 374.0 x 120.8 | 374.0 x 120.8 |
| Aspect ratio | 3.0951 | 3.0951 | 3.0951 |
| Deck share of height | 54% (±2.5) | 53.98% | 53.98% |
| Keys | 73, E to E | 43 white, 30 black | 43 white, 30 black |
| Controls | | 146 | 146 |
| Overflow or clipping | none | none | none |

Section widths and control counts are unchanged; `stage1-visual-audit.md` lists them. At 1440 x 900 every control
and key can be reached by a pointer, and every control moved when operated. The instrument sits 32 px higher on
the page than in Phase 1, because the notes under it are longer.

## What the panel now shows

`stage2-zoom-piano.png` and `stage2-zoom-effects.png` show the two live sections at reading size.

- **Lamps follow the sound.** Type arrows, layer lamps, focus lamps, MST CLK, FAST, GLOBAL, Ping Pong and Rotary
  read from the same state the audio engine plays from. With both layers on, the focused one's lamp blinks.
- **Program display.** Both piano layers with their model and loading state, and the last control moved with its
  value in units. No text ran out of the window with any of the 14 models.
- **Organ, Synth, Program** look and behave as in Phase 1, and the page says they are not connected to the sound.

## Starting pose that differs from the photo

| Photo | Build | Why |
| --- | --- | --- |
| Several effect units lit | All six off | The first note is the plain piano |
| Piano section off | On, layer A | It is what the keys play |
| FX focus on Synth | On Piano A | The synth has no sound yet |
| Lamps lit for Variation and pedal noise | Off | Those functions are unsupported |

Knob and fader positions are still the photo's.

## Sound in the browser

Recorded from the page's own output while a scripted MIDI device played.

| Check | Result |
| --- | --- |
| 14 piano models | All sound; levels within 8 dB of each other |
| 6 Mod 1, 6 Mod 2, 7 Amp, 6 Reverb types, 4 delay filters, compressor | All sound; bypass returns to the dry level within 1.5 dB |
| Master Level at zero, reverb on | Silent (-120 dB) |
| Velocity 20, 50, 80, 110, 127 | -53.4, -41.7, -34.8, -29.6, -27.2 dB |
| Ten-note chord at velocity 120 | Peak 0.83 of full scale |
| Longest main-thread stall while loading, computing and switching | None over 50 ms |
| Console errors | None |

The offline tests measure the finer differences: `tests/piano-*.test.ts`, `tests/effects-*.test.ts` and
`tests/controls-audio.test.ts`.

## Known deviations

- **Legends are very small at 1440 wide** (about 4 px), as in the photo at that size. The zoom buttons enlarge
  each section.
- **Clav, Digital and Misc are synthesized**, and the status line says so for each model. They are plainer than
  the recorded instruments.
- **The upright and the electric pianos have few recorded dynamics** (two, one and two), so part of their velocity
  response comes from a filter.
- **String Res is an approximation**, not the resonance recordings of the original.
- **Clocked effects follow a fixed 120 BPM**, because Master Clock is a Program control.
- **The capture browser refuses MIDI**, so the canonical screenshots show "Permission denied". With permission
  the line names the connected device.
