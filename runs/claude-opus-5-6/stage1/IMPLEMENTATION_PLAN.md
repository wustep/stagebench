# Phase 1 implementation plan

Variant: Stage 4 73 (73 keys, E to E, hammer action).

Assigned specs: `specs/nord-stage-4.visual.json` and `specs/nord-stage-4.piano.json` (Phase 1 subset).
Also read: Phase 1 of `specs/benchmark-phases.json`, `specs/nord-stage-4.variants.json`, and the product
photo `reference/nord-stage-4-73.jpg`.

## Phase 1 hard gates

- [ ] The exact keybed count and range for the assigned variant are modeled and playable.
- [ ] The complete visible control surface is present with the documented section geometry, and Program and Synth are the only primary OLED locations.
- [ ] The piano voice supports pointer, touch, computer keyboard, MIDI, velocity, release, sustain, polyphony, and cleanup.
- [ ] Every visible panel control moves or presses accessibly but truthfully does nothing else.
- [ ] Canonical desktop and narrow captures are complete with a written visual audit.

Assigned specs: `nord-stage-4.visual.json`, `nord-stage-4.piano.json`

## Decisions

**Section widths.** The phase prompt and the visual spec disagree: the prompt says 13/21/15/9/21/21%, the
spec says 14/20/8.5/12.5/25/20% and notes that the older figures contradicted the photo. Measuring the
photo supports the spec, and the photo is the authority for layout, so the deck follows the photo. Every
section is within 1.3 points of the spec; `evidence/stage1-visual-audit.md` lists them.

**One coordinate system.** All geometry is in photo pixels relative to the measured instrument bounds
(9013 x 2912). The artwork is laid out once at that size and scaled as a whole, so proportions hold at any
viewport and in the zoomed views.

**Starting pose.** Knobs, faders, drawbars and lamps start as they are in the photo. The page says the panel
is not connected to the sound, every control's description says the same, and the two displays report only
what is running (the piano voice) or that nothing is (the synth).

**Buttons without a lamp** latch like the others, and show it by sitting lower. The pitch stick springs back
when released; from the keyboard it holds its position until focus leaves, so its value can be read.

**Voice.** Recorded grand from the sample pack, cut by `scripts/build-samples.mjs`. The synthesized tone is
only a fallback and is always labelled.

## Structure

| Path | Role |
| --- | --- |
| `src/hardware/` | Typed hardware data: keys, sections, controls, legends, and the panel's presentation state |
| `src/components/` | Chassis, printing, controls, keybed, displays, status bar |
| `src/notes/lifecycle.ts` | The one note lifecycle: holders, sustain, stealing, all-notes-off |
| `src/audio/` | Sample bank and piano engine |
| `src/midi/`, `src/input/` | Web MIDI inputs, computer keyboard |
| `src/environment.ts` | Injectable browser boundary: audio context, decoding, fetching, MIDI, window |
| `src/instrument.ts` | Wires the above together and owns cleanup |

The panel state (`src/hardware/panelState.ts`) is not imported by any note, audio or MIDI module, which is
what keeps the panel decorative in this phase.

## Order of work

1. Measure the photo; normalized key, section and control data with stable IDs.
2. Chassis, legends, accessible controls, keybed.
3. Note lifecycle, sample bank, piano engine, MIDI, computer keyboard.
4. Tests, including offline rendering of the real voice.
5. Browser check, canonical captures, visual audit, provenance.
