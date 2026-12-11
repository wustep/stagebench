# Phase 2 visual audit · Stage 4 73

I compared the two Phase 2 Fit captures against the inherited Phase 1 captures and measurements. The canonical Chromium record has no page errors or console messages at either size. Both views show the entire instrument without page scrolling. The fit view keeps the light background, continuous red case, rear rail and bottom lip.

| CSS measurement | Desktop | Narrow |
| --- | ---: | ---: |
| Viewport and document | 1440 × 900 | 390 × 844 |
| Top left | 43.20, 159.83 | 7.80, 262.02 |
| Instrument | 1353.59 × 437.33 | 374.39 × 120.95 |
| Width share | 94% | 96% |
| Deck height | 236.16 | 65.31 |
| Bed height | 201.16 | 55.63 |
| White key | 29.61 × 195.13 | 8.19 × 53.95 |
| Black key | 18.95 × 119.02 | 5.23 × 32.91 |

The readout and editor buttons below the keys move the instrument up by 34.5 px on desktop and 42.5 px on a phone. Chassis dimensions, the 54/46 split, 3.095 aspect ratio and key geometry are unchanged. The hammer action layout still runs from E1 to E7 with 43 white and 30 black keys. All 73 key targets passed the browser hit test at both sizes.

| Section | Width share | Desktop width | Narrow width | Targets |
| --- | ---: | ---: | ---: | ---: |
| Performance | 14% | 181.92 | 50.31 | 7 |
| Organ | 20% | 259.89 | 71.88 | 24 |
| Piano | 8.5% | 110.45 | 30.55 | 16 |
| Program and morph | 12.5% | 162.44 | 44.92 | 28 |
| Synth | 25% | 324.88 | 89.84 | 40 |
| Layer Effects | 20% | 259.89 | 71.88 | 36 |

The deck retains the left rotary block, nine drawbars, seven faders and two OLED positions. The Program OLED now identifies the focused layer and model. Lamps and level ladders follow the patch. The five new hit targets use existing printed legends for SUSTPED, PSTICK, Mod 1 sync, Delay sync and compressor Fast. All 151 control centers were reachable in both production views using `node scripts/inspect.mjs`. The browser suite also checked keyboard and pointer feedback on each control.

Small printed legends and closely spaced targets remain difficult to use at phone Fit size. Zoom and Pan enlarge the panel, and the expandable controls below the keybed provide larger targets with live values. The vector finishes and abbreviated legends remain approximations. Synth, Organ, Program controls and excluded options stay decorative. The capture browser had no usable MIDI input. Separate Chromium tests used simulated MIDI events and measured the actual Web Audio output.
