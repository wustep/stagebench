# Implementation plan — Phase 2: piano library and working effects

Variant: Stage 4 73 (73 hammer-action keys, E1–E7). Builds on the sealed Phase 1 artifact.

Assigned specs: `inputs/specs/nord-stage-4.visual.json`, `inputs/specs/nord-stage-4.piano.json` and
`inputs/specs/nord-stage-4.effects.json`. The manual (pp. 23–26, 48–53) settles behaviour the specs
only summarise.

## Phase 2 hard gates

- [ ] Grand, Upright, and Electric are bundled recorded sample sets that are audibly distinct, work offline, and have complete redistributable provenance.
- [ ] Every functional piano and effect control measurably changes rendered audio and agrees with its panel feedback.
- [ ] Each effect unit and type processes real audio with working bypass and dry/wet.
- [ ] One AudioContext feeds layer buses, ordered effects, master gain/limiter, and one destination.
- [ ] The Phase 1 surface, keybed, and input behavior remain regression-free.

Assigned specs: `nord-stage-4.visual.json`, `nord-stage-4.piano.json`, `nord-stage-4.effects.json`

## Approach

1. **One sound state** (`src/state/sound.ts`): everything audible, in panel units.
2. **One binding table** (`src/panel/bindings.ts`): the only route from a control to that state. A
   control with no binding keeps a position nothing else reads.
3. **One note lifecycle** (`src/audio/noteEngine.ts`, kept from Phase 1). Each key is one engine voice;
   the piano (`src/audio/piano.ts`) builds it from parts owned by layer (unison, string resonance).
4. **One graph** (`src/audio/mixer.ts`) that follows the state, with click-free effect slots.
5. **Evidence**: rendered-audio suites on the real samples and graph, UI suites on fakes, a real
   Chromium check, a randomized stress run, canonical captures and a pixel comparison with Phase 1.

## Signal graph

```
 keys / pointer / computer keyboard / MIDI (notes, CC64, bend)
                    |
               NoteEngine --- sustain (only while SUSTPED is on)
                    |
      Piano: per layer -> unison parts, sympathetic strings, pitch bend
                    |                                   |
              layer A bus                          layer B bus
                    |                                   |
   Timbre EQ -> Mod 1 -> Mod 2 -> Delay -> Amp Sim/EQ/Filter -> Compressor -> Reverb   (per layer)
                    |
               Layer level ---- direct ------------------+
                    |                                    |
                    +---- To Rotary -> shared Rotary ----+
                                                         |
                                         Master Level -> soft-knee limiter -> destination
```

The layer level sits at the end of each chain, ahead of the shared Rotary's input. The rotor is linear,
so for a static level this equals "Rotary, then level"; only the Rotary's drive stage sees the level,
which is how the manual describes it (p. 53).

## Sample provenance

Only `inputs/samples/` is used. `scripts/build-samples.mjs` cuts each bundled file from exactly one pack
recording (trim, fade, gain, re-encode; no pitch or time changes) and writes `IMPLEMENTATION_DETAILS.json`.

| Model | Pack source | Files | Dynamics | License |
| --- | --- | ---: | --- | --- |
| Grand (Salamander C5) | salamander-grand-v3 | 104 | 4 | CC BY 3.0 |
| Upright (Kawai) | upright-piano-kw | 58 | 2 | CC0 1.0 |
| Electric (Rhodes Mk I) | learman-rhodes-gm | 15 | 1, looped | CC0 1.0 |
| Electric (Wurlitzer EP200) | greg-sullivan-e-pianos | 42 | up to 4 | CC BY 3.0 |
| Grand (CP80) | greg-sullivan-e-pianos | 81 | up to 4 | CC BY 3.0 |

Clav, Digital and Misc are synthesized at run time (`src/audio/synth.ts`), as are the reverb impulse
responses. They are declared as generated, never as recordings.

## Deliberately not done

- Organ, Synth and Program sections (Phase 3), including the Organ and Synth FX focus buttons and the
  Rotary's ORGAN button: they move and change nothing.
- Master Clock sync (needs the Phase 3 clock), and everything the specs exclude: effect variations,
  Chorale, delay feedback effects and Analog mode, Pump/Wah pedal modes, close mic and stop angle,
  pedal noise, half-pedaling, size classes, INFO, presets, KB zones, morphs.
- Soft and sostenuto pedals (optional): not claimed, and MIDI CC66/67 are ignored.

## Deviations from the instrument

- Layer buttons: click switches a layer on, then focuses it, then switches it off. The hardware uses a
  simultaneous press and a long press, which a mouse cannot do.
- Shift latches for one press; Shift-click does the same.
- Changing the delay time glides for a few tens of milliseconds, so ringing repeats bend briefly.
- The amp, speaker, rotary, resonance and reverb models are approximations built from Web Audio nodes.
- Upright, Rhodes, Wurlitzer and CP80 are stretched further than the grand between roots; the pack's
  highest Wurlitzer recording is G#6, eight semitones below the top key.

## Phase 1 record

Phase 1 delivered the complete surface, one note lifecycle for every input, one recorded grand voice and
its cleanup. Its gates, as sealed:

- [ ] The exact keybed count and range for the assigned variant are modeled and playable.
- [ ] The complete visible control surface is present with the documented section geometry, and Program and Synth are the only primary OLED locations.
- [ ] The piano voice supports pointer, touch, computer keyboard, MIDI, velocity, release, sustain, polyphony, and cleanup.
- [ ] Every visible panel control moves or presses accessibly but truthfully does nothing else.
- [ ] Canonical desktop and narrow captures are complete with a written visual audit.
