# Implementation plan — Phase 1: complete surface and basic piano

Variant: Stage 4 73 (73 hammer-action keys, E1–E7).

Assigned specs: `inputs/specs/nord-stage-4.visual.json` and `inputs/specs/nord-stage-4.piano.json`.
The variant entry in `nord-stage-4.variants.json` and the product photo govern layout and materials.

## Phase 1 hard gates

- [ ] The exact keybed count and range for the assigned variant are modeled and playable.
- [ ] The complete visible control surface is present with the documented section geometry, and Program and Synth are the only primary OLED locations.
- [ ] The piano voice supports pointer, touch, computer keyboard, MIDI, velocity, release, sustain, polyphony, and cleanup.
- [ ] Every visible panel control moves or presses accessibly but truthfully does nothing else.
- [ ] Canonical desktop and narrow captures are complete with a written visual audit.

Assigned specs: `nord-stage-4.visual.json`, `nord-stage-4.piano.json`

## Approach

1. **Data first.** `src/hardware/` holds every control, legend and lamp with stable ids, in instrument
   units measured on enlarged crops of the photograph (`frame.ts` converts crop to instrument units).
2. **One renderer.** `src/ui/` draws that data; positions are CSS variables scaled by container width,
   so desktop, narrow and zoomed views are one layout.
3. **Presentation state is separate.** `hardware/model.ts` stores where controls sit. It imports nothing
   from audio, so a panel control cannot reach the sound.
4. **One note lifecycle.** Pointer, multi-touch, computer keyboard, focused key and MIDI all call
   `audio/noteEngine.ts` with a source id. It owns sustain, restrike damping, stealing and panic.
5. **Injectable boundaries.** Audio context, sample fetch, MIDI access and the window are passed in
   (`instrument/controller.ts`), so tests need no device, network or audio output.
6. **Sound.** Recorded grand samples cut by `scripts/build-samples.mjs`, played by `audio/sampler.ts`
   through one master soft clipper; a labelled synthesized tone covers missing samples.
7. **Evidence.** Vitest suites (including offline rendering of the real samples), a real-browser check
   (`scripts/browser-check.mjs`), canonical captures and a written audit.

## Out of scope in this phase

Every panel function: piano models and detail controls, effects, master level, organ, synth, programs,
splits, morphs, pitch bend and modulation. These controls move or press and do nothing else.
