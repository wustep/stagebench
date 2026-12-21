# Implementation plan — Phase 3: the whole instrument

Variant: Stage 4 73 (73 hammer-action keys, E1–E7). Builds on the sealed Phase 2 artifact.

Assigned specs: `inputs/specs/nord-stage-4.visual.json`, `inputs/specs/nord-stage-4.piano.json`,
`inputs/specs/nord-stage-4.effects.json`, `inputs/specs/nord-stage-4.programs.json`,
`inputs/specs/nord-stage-4.organ.json` and `inputs/specs/nord-stage-4.synth.json`. The manual (pp. 13,
18–45) settles behaviour the specs only summarise.

## Phase 3 hard gates

- [ ] Program save/load round-trips all supported state across the 32 slots and 8 Live slots.
- [ ] Splits, crossfades, scenes, morphs, and layer routing are editable from the panel and observable in audio.
- [ ] B3, Vox, Farf, and Pipe organ engines and the required Synth source categories are audibly distinct, not renamed copies of one oscillator.
- [ ] Organ and Synth route through the Phase 2 graph with no separate AudioContext.
- [ ] All inherited visual, piano, effects, and input behavior remains regression-free.

Assigned specs: `nord-stage-4.visual.json`, `nord-stage-4.piano.json`, `nord-stage-4.effects.json`, `nord-stage-4.programs.json`, `nord-stage-4.organ.json`, `nord-stage-4.synth.json`

### Where each gate is checked

| Gate | Evidence |
| --- | --- |
| Program round-trip | `tests/programs.test.tsx` (every field, all 32 + 8 slots, reload) |
| Splits, scenes, morphs, routing | `tests/performance.test.tsx` (panel operation and rendered audio) |
| Distinct engines and sources | `tests/organ.audio.test.ts`, `tests/synth.audio.test.ts` |
| One AudioContext | `tests/system.test.tsx`; `evidence/stage3-browser-check.json` |
| Regression | all Phase 1–2 suites; `regression.phase1` / `.phase2` in `tests/feature-matrix.json` |

## Order of work

1. This plan.
2. Canonical serializable program state, Store / Store As / Live, dirty lifecycle.
3. Splits, zones, crossfades, scenes, morphs, master clock, transpose, Panic.
4. Organ, then Synth.
5. Binding audit, regression pass, rendered-audio tests, browser checks, captures, provenance.

## Architecture

- **One state** (`src/state/sound.ts`). `SoundState` = the stored program plus performance positions.
- **Effective state** (`src/state/effective.ts`): stored values → morphs → master-clock sync → Solo. Audio
  engines read this; the panel and storage keep the stored values.
- **One binding table** (`src/panel/bindings.ts` with `organBindings`, `synthBindings`, `programBindings`):
  the only route from a control to the state.
- **Note lifecycle**: every input feeds one sink that drives the piano and organ note engines and the synth
  performer, each with its own SUSTPED routing.
- **One graph** (`src/audio/mixer.ts`): six effect buses in one `AudioContext`.

## Canonical program state (`ProgramData`)

All values are JSON. Knob positions are 0–10, choices are indices.

| Path | Content |
| --- | --- |
| `piano` | `on`, `sustPed`, `pstick`, `focus`; `layers[2]`: `on`, `level`, `octave`, `zone [from,to]`, `type`, `models[6]`, `timbre`, `kbTouch`, `dynComp`, `unison`, `acoustics` |
| `organ` | `on`, `sustPed`, `pstick`, `focus`, `vibType`, `percussion {on,soft,fast,third}`; `layers[2]`: `on`, `level`, `octave`, `zone`, `model`, `drawbars[9]` (0–8), `vib` |
| `synth` | `on`, `sustPed`, `pstick`, `focus`; `layers[3]`: `on`, `level`, `octave`, `zone`, `wave`, `oscCtrl`, `coarse`, `fine`, `oscEnv`, `filter`, `amp`, `lfo`, `voice`, `arp` |
| `focus` | section whose layer the effect controls edit |
| `fx` | `on`, `group`, `synthGroup`, `global {delay,comp,reverb}`, `chains[6]` (`mod1`, `mod2`, `delay`, `amp`, `comp`, `reverb`) |
| `rotary` | `drive`, `fast`, `stopMode`, `organ` (routing) |
| `split` | `on`, `points[3] {on, note, width 0/6/12}` |
| `scene` | `active` (I or II), `other` (layer on/off flags of the scene not showing) |
| `morph` | `wheel`, `pedal`: destination key (such as `organ.0.bar.3`, `fx.1.delay.mix`) → end value |
| `clock` | `bpm` (30–300), `keyboardSync` |
| `transpose` | `on`, `semitones` (±6) |

Outside programs: `masterLevel`, pitch stick, wheel and pedal positions, Solo, Shift, display menus, and the
`bank` itself (32 programs, 8 Live, current slot, one undo). The bank is saved in `localStorage` under
`stage-study-programs-v1`; saved data is accepted field by field and anything misshapen keeps the factory
value.

**Dirty lifecycle.** `E` shows while the sound differs from the stored slot. Selecting a program loads it and
keeps the discarded edits for one Undo. In Live Mode every edit is written to the slot, so it is never dirty.
Store auditions the destination while it is chosen; Shift/Exit restores the unstored sound.

## Signal graph

```
 keys / pointer / computer keyboard / MIDI (notes, CC64, CC1, CC11, bend)
          |                        |                          |
   piano NoteEngine         organ NoteEngine           synth performer (poly/mono/legato,
   (2 layers)               (2 layers)                  hold, arpeggiator/gate; 3 layers)
          |                        |                          |
     bus A   bus B              organ bus              bus A   bus B   bus C
          \______\__________________|__________________________/______/
                 each bus: [Timbre EQ, piano only] -> Mod 1 -> Mod 2 -> Delay -> Amp/EQ/Filter
                           -> Compressor -> Reverb -> layer level
                                      |                          |
                                   direct               To Rotary -> shared Rotary
                                      \__________________________/
                              Master Level -> soft-knee limiter (ceiling 0.98) -> destination
```

The two organ layers share one chain, as on the instrument; their levels are applied before it.

## Control-binding audit plan

1. Every control id from the hardware layout is in the binding table or in `src/panel/unsupported.ts`, never
   neither and never both (`hardware.bindings` test).
2. Every bound control is operated and must change instrument state, not only the message line.
3. Every Shift function is operated and must change state (or raise Panic).
4. `scripts/control-audit.mjs` writes `evidence/stage3-control-audit.md`, one row per control.
5. Excluded controls are listed in the app under "About & credits".

Result: 137 bound, 1 bound with a limit (Synth Mode is locked to Analog), 8 excluded: A.T. morph source,
three preset-library buttons, Section Edit, Monitor/Copy, organ drawbar preset, delay feedback effect.

## Sound sources and provenance

- **Piano**: unchanged from Phase 2; recorded sets cut from `inputs/samples/` by `scripts/build-samples.mjs`.
- **Organ** (`src/audio/organ.ts`): synthesized. Per model and registration an additive `PeriodicWave`; B3
  percussion and key click, pipe chiff, delay-line vibrato/chorus. The pack's pipe-organ recordings are not used.
- **Synth** (`src/audio/synthVoice.ts`, `synthesizer.ts`): synthesized with Web Audio nodes.
- No new audio files are bundled. `IMPLEMENTATION_DETAILS.json` declares both as generated.

## Deviations and limits

Controls and behaviour:

- Layer buttons: click switches a layer on, then focuses it, then switches it off. A section switched on from
  one of its layer buttons brings only that layer.
- Shift latches for one press; Shift-click does the same. Split editing opens by holding SPLIT or Shift+SPLIT.
- A morph source is held (touch, or a key held on the button) or double-tapped to latch. With a mouse or when
  moving keyboard focus, latch it.
- The clock and transpose screens stay open until Shift/Exit or a press of another button; while open, the
  Program dial sets their value.
- Scenes store which layers sound. Scene II of a new program starts as a copy of Scene I.
- Vibrato cycles Off, Wheel, Delayed, On, Pedal; there is no aftertouch.
- LP M is included; LP+HP, Samples mode, Sub Osc and the other optional oscillator categories are not.
- Vox drawbar 8 is the 1' rank and drawbar 9 the filtered/unfiltered mix. Farf drawbars switch in past half
  way; their LEDs show the drawbar's position.
- Pitch stick: on by default for organ and synth, off for piano (PSTICK).

Sound (approximations built from Web Audio nodes, not models of the circuits):

- Organ: no tonewheel leakage or wear; percussion decays are fixed fast/slow times.
- Synth: oscillator sync is emulated by crossfading five waveforms; unison and Multi/Super are detuned stacks.
- Arpeggiator: the first step sounds 30 ms after the first key so a chord can gather. Unsynced rate is
  40–400 BPM, one step per beat.
- At most 40 voices per piano and organ engine and 16 per synth layer.
- A very dense stack drives the master soft clipper hard; it stays below full scale but is audibly limited.
- Phase 2 limits still apply (stretched Upright/Rhodes/Wurlitzer/CP80 roots, approximate amp, rotary and
  reverb, no soft/sostenuto pedal, no effect variations).

Not claimed: everything the specs list as excluded, alphabetic sort, program categories, multi-view program
display, percussion poly mode, FM inharmonic algorithms.

## Changes to inherited behaviour and tests

- Organ, Synth and Program controls are no longer decorative. One test in `interaction.test.tsx` now expects
  exactly the excluded list to be decorative, and one in `phase2.ui.test.tsx` expects the Organ and Synth FX
  focus buttons to work.
- The program display now shows program, menus and clock in addition to the piano layer.
- The master soft clipper's ceiling moved from 1.0 to 0.98; it is unchanged below 0.7.
- Test fakes gained the few Web Audio methods the organ and synth use.

## Phase 2 record

Phase 2 delivered six piano types on two layers, the layer effects, the shared Rotary and Master Level. Its
gates, as sealed:

- [ ] Grand, Upright, and Electric are bundled recorded sample sets that are audibly distinct, work offline, and have complete redistributable provenance.
- [ ] Every functional piano and effect control measurably changes rendered audio and agrees with its panel feedback.
- [ ] Each effect unit and type processes real audio with working bypass and dry/wet.
- [ ] One AudioContext feeds layer buses, ordered effects, master gain/limiter, and one destination.
- [ ] The Phase 1 surface, keybed, and input behavior remain regression-free.

The layer level sits at the end of each chain, ahead of the shared Rotary's input. The rotor is linear, so for
a static level this equals "Rotary, then level"; only the Rotary's drive stage sees the level (manual p. 53).

| Model | Pack source | Files | Dynamics | License |
| --- | --- | ---: | --- | --- |
| Grand (Salamander C5) | salamander-grand-v3 | 104 | 4 | CC BY 3.0 |
| Upright (Kawai) | upright-piano-kw | 58 | 2 | CC0 1.0 |
| Electric (Rhodes Mk I) | learman-rhodes-gm | 15 | 1, looped | CC0 1.0 |
| Electric (Wurlitzer EP200) | greg-sullivan-e-pianos | 42 | up to 4 | CC BY 3.0 |
| Grand (CP80) | greg-sullivan-e-pianos | 81 | up to 4 | CC BY 3.0 |

Clav, Digital, Misc and the reverb impulses are synthesized at run time and declared as generated.

## Phase 1 record

Phase 1 delivered the complete surface, one note lifecycle for every input, one recorded grand voice and
its cleanup. Its gates, as sealed:

- [ ] The exact keybed count and range for the assigned variant are modeled and playable.
- [ ] The complete visible control surface is present with the documented section geometry, and Program and Synth are the only primary OLED locations.
- [ ] The piano voice supports pointer, touch, computer keyboard, MIDI, velocity, release, sustain, polyphony, and cleanup.
- [ ] Every visible panel control moves or presses accessibly but truthfully does nothing else.
- [ ] Canonical desktop and narrow captures are complete with a written visual audit.
