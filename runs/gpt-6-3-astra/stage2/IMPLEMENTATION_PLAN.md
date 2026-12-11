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
