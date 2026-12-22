# Phase 1 visual audit: Stage 4 73

Compared `stage1-desktop.png` and `stage1-narrow.png` with `reference/nord-stage-4-73.jpg`, cropped to the
measured instrument bounds. Numbers come from `scripts/browser-check.mjs`, which measures the built page in
Chromium and writes `stage1-browser-check.json`.

## Measured bounds

| | Target | 1440 x 900 | 390 x 844 |
| --- | --- | --- | --- |
| Instrument box | | 1339.0 x 432.6 at (50.4, 186.3) | 374.0 x 120.8 at (7.8, 28.0) |
| Share of viewport width | 88 to 97% (desktop) | 93.0% | 95.9% |
| Aspect ratio | 3.0951 | 3.0951 | 3.0951 |
| Deck share of height | 54% (±2.5) | 53.98% | 53.98% |
| Page overflow, horizontal and vertical | none | 0, 0 | 0, 0 |
| Clipped | no | no | no |

## Keys

73 keys: 43 white, 30 black, E1 to E7 (MIDI 28 to 100). Black keys are 61.0% of the white key height, as in
the variant spec. White keys tile edge to edge, and black keys are centred on the gaps, as in the photo.

## Sections

| Section | Visual spec | Built | Difference | Controls |
| --- | ---: | ---: | ---: | ---: |
| Performance | 14.0% | 13.57% | -0.43 | 7 |
| Organ | 20.0% | 18.87% | -1.13 | 24 |
| Piano | 8.5% | 8.55% | +0.05 | 14 |
| Program | 12.5% | 11.95% | -0.55 | 28 |
| Synth | 25.0% | 23.94% | -1.06 | 40 |
| Layer Effects | 20.0% | 20.00% | 0 | 33 |

The built boundaries are the gaps between plates in the photo. The remaining 3.1% is the red right end of the
chassis, which holds no controls.

**Spec disagreement to report.** The phase prompt gives widths of 13/21/15/9/21/21%. The
visual spec gives the figures above and says the older ones contradicted the photo. The photo agrees with the
visual spec (Piano, for example, spans about 8.5%, not 15%), so the build follows it.

## Landmarks

All required landmarks are present in their own sections, and none of the forbidden ones are. There are 146
controls. At 1440 x 900 every control and every key can be reached by a pointer, and each control changed
state when it was dragged or pressed. The only displays are in Program and Synth; the Synth one is 23% of its
section's width.

## Colours

Averages over matching areas of the photo and the build:

| Area | Photo | Build |
| --- | --- | --- |
| Deck, middle | `#712029` | `#711e28` |
| Deck, front lip | `#5f1c23` | `#54131b` |
| Top rail highlight | `#ab5d5f` | `#9d4149` |
| End cheek | `#5e131a` | `#5c1017` |
| Section header | `#bcc2d0` | `#b8c0d0` |
| White key | `#d9d9d9` | `#dddddd` |
| Black key face | `#272425` | `#232122` |

## Corrections made while comparing

- The Program display text ran past the bottom of its window; it now fits.
- Titles on group outlines sat too high; they are now centred on the line.
- The label under the first Synth dial was unreadably dark.
- The body ran on below the key slip in the middle; it now ends there and only the cheeks continue.
- FX Focus, Monitor In, Fast and Keep Edits touched their neighbours.
- The deck and header colours were adjusted to the averages above.

## Known deviations

- **Legends are very small at 1440 wide** (about 4 px), as they are in the photo at that size. The buttons under
  the instrument zoom to each section, on both viewports.
- **Displays do not show the photo's program.** Program shows the state of the piano voice; Synth says it is not
  active. Showing "Nord Stage 4" program contents would claim features that do not exist yet.
- **LED graphs follow their own fader or drawbar.** In the photo some graphs show a stored value that differs
  from the cap position.
- **Starting lamp pose is the photo's**, so some lamps are lit for functions that do nothing yet. The page and
  every control's description say the panel is not connected.
- Typefaces are close open alternatives. The fine texture of the painted metal and the slight perspective on
  key sides and plate edges are not reproduced.
- The canonical browser refuses MIDI access, so the captures truthfully show "Permission denied".

## Extra evidence

`stage1-zoom-organ.png` shows the zoomed Organ view after controls had been moved by the check.
