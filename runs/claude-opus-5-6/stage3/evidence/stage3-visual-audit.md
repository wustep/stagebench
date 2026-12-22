# Phase 3 visual audit: Stage 4 73

Compared `stage3-desktop.png` and `stage3-narrow.png` with `reference/nord-stage-4-73.jpg` and with the Phase 2
captures. Numbers come from `scripts/browser-check.mjs`, which drives the built page in Chromium and writes
`stage3-browser-check.json`.

## Against Phase 2

Comparing the instrument area of both desktop captures, 0.29% of the pixels differ visibly: text in the two
displays, and lamps, caps and graphs whose pose now follows the sound. Keys, Piano and Layer Effects are identical.

| | Target | Phase 2 | Phase 3 |
| --- | --- | --- | --- |
| Instrument at 1440 x 900 | 88 to 97% wide | 1339.0 x 432.6 | 1339.0 x 432.6 |
| Instrument at 390 x 844 | fits | 374.0 x 120.8 | 374.0 x 120.8 |
| Aspect ratio | 3.0951 | 3.0951 | 3.0951 |
| Deck share of height | 54% (±2.5) | 53.98% | 53.98% |
| Keys | 73, E to E | 43 white, 30 black | 43 white, 30 black |
| Controls | | 146 | 146 |
| Overflow or clipping | none | none | none |

Section widths and control counts are unchanged. At 1440 x 900 every control and key can be reached by a pointer,
and every control moved when operated with a mouse. The instrument sits 13 px higher than in Phase 2, because the
notes under it are longer.

## What the panel now shows

`stage3-zoom-organ.png`, `-piano`, `-program`, `-synth` and `-effects` show each section at reading size.

- **Every lamp in Organ, Synth and Program** reads from the state the engine plays from: layers, zones, models,
  vibrato, percussion, sync, priority, split points, scene, store.
- **LED graphs** beside drawbars and faders follow the setting and show the range of a morph.
- **Program display:** number, name, E when edited, the layers that sound, and pages for the list, storing, naming
  (`stage3-naming.png`), split, clock and transpose.
- **Synth display:** the page of the red-framed button last pressed, with the values of the three dials.
- No text ran out of either window in any of the 16 made-up programs.

## Starting pose that differs from the photo

| Photo | Build | Why |
| --- | --- | --- |
| Organ and Synth on, several layers lit | Off; layer A ready in each | The first note is the plain piano |
| Several effect units lit | All off | The same |
| Lamps lit for Variation and pedal noise | Off | Those functions are not supported |
| A split point set, Organ in the upper zones | No split, every layer on all keys | Every key plays the piano |
| Modulation wheel a little up | At rest | A morph must not start part way |

Knob, drawbar and fader positions are still the photo's.

## In the browser

Recorded from the page's own output while a scripted MIDI device played.

| Check | Result |
| --- | --- |
| 16 made-up programs | All sound, -26 to -14 dB; highest peak 0.79 |
| 6 organ models, 14 synth waveforms, 14 piano models, every effect type | All sound |
| Stored program and Live slot after a reload | Name, number and settings are back |
| Split: bass layer below and above the point | -22.4 dB and silent |
| Wheel morph on a level: wheel down and up | -30.3 dB and silent |
| Scene I and II with the only layer off in II | -30.6 dB and silent |
| Arpeggio at 119 BPM, eighth notes | 16 steps, 240 to 255 ms apart (measured in 5 ms windows) |
| Stop all notes with keys and pedal down | Silent (-120 dB) |
| Ten notes at velocity 110 on piano, organ and synth | Keeps up with real time; peak 0.97, held by the limiter |
| Velocity 20, 50, 80, 110, 127 on the grand | -53.6, -41.9, -34.8, -29.6, -27.2 dB |
| Ten-note chord on the grand | Peak 0.83 |
| Longest main-thread stall while playing | None over 50 ms |
| Console errors | None |

## Controls that do nothing but move

These nine are excluded or optional in the specs and are named on the page under "Not supported": Organ PRESET, A.T. morph,
the three Preset Library buttons, Section Edit, Mon/Copy, Synth Mode and Delay effects. The same list names the second
functions that are left out.

## Known deviations

- **Legends are very small at 1440 wide** (about 4 px), as in the photo at that size. The zoom buttons enlarge
  each section.
- **B3, Vox and Farf are synthesized.** They follow the manual's description and were not compared with recordings of the instruments.
- **Pipe notes repeat** the steady part of the recording after about six seconds. Its level wavers slightly.
- **All seven layers with ten notes** is more than one processor core can be counted on for. In the recorded run on a
  shared machine the audio ran at 0.90 of real time, which is heard as dropouts; other runs kept up. One layer per
  section kept up in every recent run.
- **A key change reaches a running arpeggio up to 0.1 s late**, because its steps are scheduled that far ahead.
- **The capture browser refuses MIDI**, so the canonical screenshots show "Permission denied". With permission
  the line names the connected device.
