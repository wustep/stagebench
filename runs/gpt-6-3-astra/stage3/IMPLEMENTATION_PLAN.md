# Stage 4 73 surface and piano

1. Derive the 73 hammer-action keys and six section positions from the variant and photograph. Use the corrected section proportions in nord-stage-4.visual.json, which explicitly supersede the older figures repeated in the prompt. Keep the entire case in view at fit scale.
2. Place individually named, indexed controls on the deck. Keep their values independent of the sound engine. Add pointer, touch and focusable keyboard interaction, plus inspection at higher magnification.
3. Route all playing inputs through one voice owner with injectable MIDI, timing and audio boundaries. Implement the Phase 1 subset of nord-stage-4.piano.json with one sampled grand and a labeled synthesis fallback.
4. Test signal and interaction, map the feature IDs, run the package gates, exercise in Chromium, capture the two viewports and document measurements and audio provenance.

## Phase 1 hard gates

- [ ] The exact keybed count and range for the assigned variant are modeled and playable.
- [ ] The complete visible control surface is present with the documented section geometry, and Program and Synth are the only primary OLED locations.
- [ ] The piano voice supports pointer, touch, computer keyboard, MIDI, velocity, release, sustain, polyphony, and cleanup.
- [ ] Every visible panel control moves or presses accessibly but truthfully does nothing else.
- [ ] Canonical desktop and narrow captures are complete with a written visual audit.

Assigned specs: `nord-stage-4.visual.json`, `nord-stage-4.piano.json`

# Phase 2 — Piano and Layer Effects

1. Preserve the chassis, deck geometry, controls, input ownership and existing evidence. Extend the note path with two independently releasable voices per strike, buses and a single output.
2. Keep the inherited CC BY Salamander grand cuts. Prepare the Kawai upright at both dynamics and the Rhodes Mark I at all fifteen roots from the two CC0 pack sources. Trim attacks, fade tails, level at decode and encode Vorbis. Declare paths, source files, roots, layers and processing for each cut. Include credits in Guide. Generate Clav, Digital, Misc and emergency piano in memory.
3. Bind each layer's model and performance settings, then implement the ordered effects, targeting, ramps and cleanup. Keep unrelated controls decorative.
4. Verify signal relationships in offline renders, exercise browser input and loading failures, compare both fit views with Phase 1 and capture evidence after the build.

```
Keyboard / touch / MIDI → strike owners → Piano A and B voices
  each → layer bus → Mod 1 → Mod 2 → Delay (filtered feedback)
       → Amp / EQ / Filter → Compressor → Reverb
       → shared Rotary when routed → layer gain
  sum → Master Level → soft limiter → destination
```

## Phase 2 hard gates

- [ ] Grand, Upright, and Electric are bundled recorded sample sets that are audibly distinct, work offline, and have complete redistributable provenance.
- [ ] Every functional piano and effect control measurably changes rendered audio and agrees with its panel feedback.
- [ ] Each effect unit and type processes real audio with working bypass and dry/wet.
- [ ] One AudioContext feeds layer buses, ordered effects, master gain/limiter, and one destination.
- [ ] The Phase 1 surface, keybed, and input behavior remain regression-free.

Assigned specs: `nord-stage-4.visual.json`, `nord-stage-4.piano.json`, `nord-stage-4.effects.json`

# Phase 3 — Complete Stage 4 73

1. Preserve all earlier mappings, tests, licensed cuts, evidence and Fit geometry. Extend the patch schema first. Implement the bank, destination audition, cancel, naming, recall, dirty comparison and Live writes at an injectable storage boundary.
2. Route notes by their original key before transposition and octave. Add split editor, scene enable masks, source-specific morph endpoints, clock, performance inputs and Panic.
3. Generate organ ranks and percussion, then synth oscillators, modulation, filters, voices and sequencing in a sample-clock processor. Feed the inherited mixer, with both organ layers feeding one rack. Keep the single master and destination.
4. Audit every stable ID in the hardware inventory against the actual binding registry and explicit exclusions. Check focus, shifted actions, OLED and lamp feedback against the rendered settings. Mirror small targets in the enlarged editor. Publish unsupported legends in Guide and the audit.
5. Test state, rendered signals, cleanup, interactive browser workflows and regression coverage. Update the matrix and provenance, run the four gates and canonical captures, inspect both sizes and document limitations.

## Canonical schema

The versioned bank contains 32 regular and 8 Live records. Each contains a name and one serializable sound patch with section switches and focus, seven parts with enable, level, octave, keyboard zone range and sound settings, a second scene enable mask and current scene, six effect chains, group and global settings, effect target and rotary state. It includes three split positions and widths, morph source and destination endpoints keyed by layer or effect owner, tempo, keyboard sync and transpose. A scene swap exchanges enable flags only. The program excludes Master Level, performance input positions, active notes, tap history, edit gestures, menus and audio resources. An effective projection applies continuous controls to a copy for audio and lamps. Live changes write the base patch automatically. Regular edits compare the base patch with the saved slot.

## Phase 3 hard gates

- [ ] Program save/load round-trips all supported state across the 32 slots and 8 Live slots.
- [ ] Splits, crossfades, scenes, morphs, and layer routing are editable from the panel and observable in audio.
- [ ] B3, Vox, Farf, and Pipe organ engines and the required Synth source categories are audibly distinct, not renamed copies of one oscillator.
- [ ] Organ and Synth route through the Phase 2 graph with no separate AudioContext.
- [ ] All inherited visual, piano, effects, and input behavior remains regression-free.

Assigned specs: `nord-stage-4.visual.json`, `nord-stage-4.piano.json`, `nord-stage-4.effects.json`, `nord-stage-4.programs.json`, `nord-stage-4.organ.json`, `nord-stage-4.synth.json`
