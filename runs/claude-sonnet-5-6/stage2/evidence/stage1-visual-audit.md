# Phase 1 visual audit — Stage 4 73

Compared against `inputs/reference/nord-stage-4-73.jpg` cropped to the variant's measured instrument
bounds. Canonical captures: `stage1-desktop.png` (1440×900), `stage1-narrow.png` (390×844),
`stage1-capture.json`. DOM measurements and audio figures: `stage1-browser-check.json`
(`node scripts/browser-check.mjs`).

## Measured bounds and ratios

| Measure | Target | 1440×900 | 390×844 |
| --- | --- | --- | --- |
| Instrument box | — | x 43.2, y 167.3, 1353.6 × 437.3 | x 11.7, y 248.3, 366.6 × 118.4 |
| Width / viewport | 0.88–0.97 (desktop) | 0.940 | 0.940 |
| Aspect ratio | 3.0951 | 3.0951 | 3.0953 |
| Deck / height | 0.54 ± 0.025 | 0.540 | 0.540 |
| Keys (total / white / black) | 73 / 43 / 30 | 73 / 43 / 30 | 73 / 43 / 30 |
| White key width | — | 29.6 px | 8 px |
| Black key length | 0.61 | 0.61 | 0.61 |
| Page scroll, either axis | none | none | none |
| Controls rendered / unreachable | — | 146 / 0 | 146 / 0 |

"Unreachable" means no probed point (centre and four offsets) lands on the control itself.

## Section widths (fraction of instrument width)

| Section | Visual spec | Rendered | Difference |
| --- | --- | --- | --- |
| Performance | 0.140 | 0.136 | −0.004 |
| Organ | 0.200 | 0.190 | −0.011 |
| Piano | 0.085 | 0.084 | −0.001 |
| Program / morph | 0.125 | 0.121 | −0.005 |
| Synth | 0.250 | 0.239 | −0.011 |
| Layer effects | 0.200 | 0.189 | −0.011 |

Boundaries follow the panel edges in the photograph. The remaining 4.2% on the right is the end cheek,
which belongs to no section.

The phase prompt lists 13 / 21 / 15 / 9 / 21 / 21%. The assigned visual spec (v1.5.0) states those
coarser values contradicted the photograph and replaces them; this build follows the spec and photo.

## Landmarks checked by eye against the photo

- Performance: pitch stick, modulation wheel, master level, rotary block and branding on bare red
  chassis, with no dark plate and no display.
- Organ: two layer faders with ladders, model / vibrato / percussion blocks, nine drawbars with LED graphs.
- Piano: two layer faders, acoustics, unison, KB touch, dyn comp, timbre, piano select and model dial.
- Program: morph assign, split / clock / transpose, preset library, one OLED, dial, page buttons,
  eight program buttons, shift.
- Synth: three layer faders, one narrow OLED with three dials, mode, arpeggiator, voice, vibrato, LFO,
  oscillators, filter, amp, unison.
- Effects: focus column, mod 1, mod 2, amp sim / EQ, delay, compressor, reverb.

## Corrections made during the browser pass

- Scale numbers on the light synth plates were white on light grey; now dark.
- Dark section fills covered chassis that is red above the Organ and Synth headers; trimmed.
- Effects header overlapped the Mod 1 frame; split into header and FX-focus tab.
- Section titles were narrower than printed; widened.
- Program OLED text overflowed its glass; smaller type and shorter strings.
- Synth octave buttons overlapped by one unit (found by the overlap test).

## Known deviations

**Deliberate**

- Lamps are dark at power-up although many are lit in the photo, so nothing claims an effect, layer or
  program that does not exist. Exceptions: the piano type lamp shows Grand (the voice that does sound),
  and fader and drawbar ladders show where those controls physically sit.
- Pressing a control lights or moves it, including selectors such as piano type. The sound stays the grand.
- OLEDs show true status (piano load state; synth not implemented) instead of the photo's program content.

**Fidelity limits**

- Materials are flat CSS gradients: no paint texture, moulded bevels or photographic shading.
- Rear connectors, pitch stick, modulation wheel and end cheeks are simplified.
- Fonts are substitutes for the printed faces; small symbols and leader lines are approximated.
- Black keys use the variant spec's 0.61 length; the photo reads slightly longer (about 0.65).
- At 1440×900 the smallest legends are about 3–5 px high, as they would be in the photo at that size.
  "Zoom to inspect" widens the instrument for reading and playing.
- At 390×844 the whole instrument fits but is small (8 px white keys). The zoomed view scrolls sideways
  inside the stage with both ends reachable; drag on bare chassis to pan on touch.

**Audio**

- Four of the source's velocity layers, roots every minor third, cuts of 2.5–8 s: very long held notes
  end sooner than on a real grand.
- No sympathetic resonance, key-release or pedal samples; every key has a damper, including the top octave.
- Output is conservative: in the browser run a single full-velocity C4 peaks near −15 dBFS (mean of
  both channels), leaving headroom for chords. A hard ten-note chord can touch the soft clipper's knee.
- Measured note onsets of 24–36 ms include the recording tap's own buffering; they are an upper bound,
  not the instrument's latency. Offline rendering shows signal within 10 ms of note-on.

## Not verified

- No physical MIDI controller or touch screen was used; MIDI is a stand-in port and touch is
  browser-emulated.
- Only Chromium was run.
- Audio was checked by measuring rendered samples, not by listening.
