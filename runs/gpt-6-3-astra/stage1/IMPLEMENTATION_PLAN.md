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
