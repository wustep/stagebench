# Phase 1 visual audit · Stage 4 73

The reference is the instrument crop of nord-stage-4-73.jpg, starting at (1292, 410) and measuring 9013 × 2912. Both canonical images show the initial Fit view. The capture record reports zero console messages and zero page errors for both. I measured CSS border boxes in Chromium at device scale 1 with the production build. Run `node scripts/inspect.mjs` after a build to repeat the measurements and a simulated MIDI playback check.

## Bounds and proportions

| Measurement in CSS pixels | Desktop | Narrow |
| --- | ---: | ---: |
| Viewport and document extent | 1440 × 900 | 390 × 844 |
| Instrument top left | 43.20, 194.33 | 7.80, 304.52 |
| Instrument width × height | 1353.59 × 437.33 | 374.39 × 120.95 |
| Width share | 94% | 96% |
| Width / height | 3.095 | 3.095 |
| Deck including rail | 236.16 | 65.31 |
| Keybed including base | 201.16 | 55.63 |
| White key width × height | 29.61 × 195.13 | 8.19 × 53.95 |
| Black key width × height | 18.95 × 119.02 | 5.23 × 32.91 |

The split is 54% / 46%. Key tops extend slightly under the front lip. The full hammer-action layout has 73 keys from E1 to E7 (MIDI 28–100), with 43 whites and 30 blacks. Black keys span 61% of white length. Both ends, the case and the bottom rail fit without page scrolling. At 390 px, use + and Pan to enlarge and traverse the controls. Fit restores the full case.

## Deck

| Section | Share of control span | Desktop width | Narrow width | Inputs |
| --- | ---: | ---: | ---: | ---: |
| Performance | 14% | 181.92 | 50.31 | 7 |
| Organ | 20% | 259.89 | 71.88 | 24 |
| Piano | 8.5% | 110.45 | 30.55 | 14 |
| Program and morph | 12.5% | 162.44 | 44.92 | 28 |
| Synth | 25% | 324.88 | 89.84 | 40 |
| Layer effects | 20% | 259.89 | 71.88 | 33 |

The span includes the exposed red left band and ends at the red margin beyond the effects plate. The rotary block is on the left beside the nine drawbars. Program and Synth each have one 74.36 × 38.36 desktop OLED. Each of the 146 panel controls passed a center-point hit test at both sizes. Browser tests also checked pointer and keyboard state changes at desktop size and key reachability at both sizes.

## Corrections and limitations

- The visual spec explicitly corrects the older fractions repeated in the phase prompt. I used the corrected widths, keeping the narrower Piano selector column and the broader Synth layout visible in the photo. I adjusted the control span after measuring a shortfall in the effects band.
- I reduced the drawbar travel so the caps clear the footer legends and positioned the layer focus buttons over exposed red metal.
- The vector finish, logo, pitch stick, highlights, shadows and small legends approximate the photograph. Some secondary legends are abbreviated. Fine details and touch targets are small at fit scale, especially on a phone.
- The two OLEDs carry static preview labels in place of live program data. Lamps are illustrative. Panel positions give local feedback only. The separate status line reports the actual piano and MIDI state. The capture browser denied or lacked MIDI access. Playback was checked separately through simulated MIDI inputs.
