# Phase 3 implementation plan

Variant: Stage 4 73 (73 keys, E to E, hammer action).

Assigned specs: `specs/nord-stage-4.visual.json`, `specs/nord-stage-4.piano.json`, `specs/nord-stage-4.effects.json`,
`specs/nord-stage-4.programs.json`, `specs/nord-stage-4.organ.json` and `specs/nord-stage-4.synth.json`. Also read:
Phase 3 of `specs/benchmark-phases.json`, the manual's Organ, Synth and Program chapters, and `samples/README.md`.
The Phase 2 and Phase 1 plans are kept at the end; where they differ, this one holds.

## Phase 3 hard gates

- [ ] Program save/load round-trips all supported state across the 32 slots and 8 Live slots.
- [ ] Splits, crossfades, scenes, morphs, and layer routing are editable from the panel and observable in audio.
- [ ] B3, Vox, Farf, and Pipe organ engines and the required Synth source categories are audibly distinct, not renamed copies of one oscillator.
- [ ] Organ and Synth route through the Phase 2 graph with no separate AudioContext.
- [ ] All inherited visual, piano, effects, and input behavior remains regression-free.

Assigned specs: `nord-stage-4.visual.json`, `nord-stage-4.piano.json`, `nord-stage-4.effects.json`, `nord-stage-4.programs.json`, `nord-stage-4.organ.json`, `nord-stage-4.synth.json`

## Canonical state

`SoundState` stays the only truth. What a program stores is one branch of it, `ProgramSound`; the rest is
performance and panel state that no program touches.

| Part | Content | Stored |
| --- | --- | --- |
| `piano`, `organ`, `synth` | Section on, SUSTPED, PSTICK, focus, and per layer: on, level, octave, zones and the whole sound | Yes |
| `fx` | Six chains: organ (shared by its layers), piano A and B, synth A, B and C; focus, group, global | Yes |
| `rotary` | Organ routing, speed, stop mode, drive | Yes |
| `split` | On, and for Low, Mid and High: position (0 to 10 or none) and crossfade (0, 6 or 12) | Yes |
| `scene` | Which scene is active, and the on switches of the other one | Yes |
| `morph` | Per source: destination to end value, such as `organ.A.drawbar.8` to 6 | Yes |
| `clock`, `clockSync`, `transpose` | BPM, keyboard sync, on and semitones | Yes |
| `master`, `bend`, `wheel`, `pedal` | Where the hands and feet are | No |
| `desk` | Display page, store in progress, name being typed, morph being assigned, solo, undo | No |
| `library` | 32 programs, 8 Live slots, the loaded place | Each slot under its own storage key |

- **Edited mark.** Computed, not remembered: E shows exactly while the program branch differs from the stored one.
- **Storage.** One versioned JSON text per slot. Reading takes only what fits the shape and words of the current
  state and fills the rest from the factory program, so damaged storage cannot stop the instrument.
- **Morphs** are applied between the state and the engine: the engine plays `morphed(state)`, and the panel shows
  both the setting and the range.

## Signal path

```
keys, MIDI, computer keys --> LayeredNotes: zones, crossfade gain, octave, transpose, KB Hold
     |                             |                                   |
 piano A, B (Phase 2)      organ A, B: contacts --> vibrato     synth A, B, C: voices --> gate
     |                             \-- one shared chain --/             |  (arpeggiator schedules voices)
 own chain each                    |                             own chain each
     +-----------------------------+-----------------------------------+--> rotary lanes (when routed)
                                                                       +--> Master Level --> limiter --> output
```

All of it is one `AudioContext` and one connection to its destination. A layer's bus is built when it is first heard.

- **B3, Vox, Farf** are synthesized from different things: tonewheel sines shared by all keys, with foldback, a
  key click and a driven preamp; bright divider tones with a flute and reed mixture; and filtered registers that
  switch on and off. **Pipe 1 and Pipe 2** play the two recorded ranks of the pack, one recording per
  drawbar pitch, looped in memory. **B3 Bass** reuses the B3 engine with two drawbars, as documented.
- **Synth voices** are native oscillators; Sync is a phase ramp through a waveshaper, because Web Audio has no
  hard sync. Everything that moves pitch goes through one detune sum.
- **Arpeggiator and Gate** hand steps to the audio clock 0.1 s ahead. The step clock owns no timer, so live playing
  and offline tests run the same code.

## Control-binding audit

Every one of the 146 controls is either in `BINDINGS` or in `UNSUPPORTED_CONTROLS`, which the page prints under
"Not supported". Three checks hold this together: no control may be in both or neither (`tests/system.test.tsx`);
every bound control has to change the rendered sound and its own readout (`tests/controls-audio*.test.ts`, cases in
`tests/controlCases.ts`); and the browser check operates each one with a mouse. The one bound control that changes
no sound is Prog View, which chooses what the display shows.

| Section | Controls | Bound | Not supported |
| --- | --- | --- | --- |
| Performance | 7 | 7 | |
| Organ | 24 | 23 | PRESET/SYNC |
| Piano | 14 | 14 | |
| Program | 28 | 22 | A.T. morph, three Preset Library buttons, Section Edit, Mon/Copy |
| Synth | 40 | 39 | Mode (Samples, Extern) |
| Layer Effects | 33 | 32 | Delay effects |

Second functions left out are listed on the page too: Shift menus, Num Pad, Aux KB, Extern, Variations and so on.
All of them are excluded or optional in the specs. Shift with a button whose second function is left out does
nothing, rather than the button's first function.

## Decisions

- **Startup is program 1.1, Concert Grand**, with Organ, Synth and all effects off, so the first note is the plain piano.
- **Buttons to hold.** The morph buttons assign while held, and latch on a tap because a mouse has one pointer.
  Split, Mst Clk and Transp open their page while held; it stays until Shift/Exit.
- **Naming** works from the dial and soft buttons, and from the computer keyboard.
- **Focus** says what the panel is looking at. It is restored with a program but does not count as an edit.
- **Vibrato** offers On, Delay and Wheel. The panel's Pedal and Aftertouch positions are optional and skipped.
- **Solo and Undo** are optional in the spec; both work.

## Inherited assertions that changed

No test was removed. These said that Phase 3 controls do nothing, or listed the controls of Phase 2:

| Test | Then | Now |
| --- | --- | --- |
| `controls.test.tsx`, decorative list | Organ, Synth, Program and three more | Exactly `UNSUPPORTED_CONTROLS` |
| `controls.test.tsx`, one control at a time | Nothing else may move | Also allows what a program, a display page or a layer button brings along |
| `controls-audio.test.ts` | One file | Cases in `controlCases.ts`, run by three files |
| `fallback.test.tsx`, synthesized clavinet | Waited 2.5 s | Waits for the status itself |

## Order of work

1. State: organ, synth, split, scene, morph, clock, programs; storage; bindings; displays.
2. Notes per layer with zones; one bus interface; the effect chain taken out of the piano layer.
3. Organ engine; synth engine; arpeggiator.
4. Factory programs; levels matched across them.
5. Rendered-audio tests, system tests, browser check, captures, provenance, regression pass.

---

# Phase 2 implementation plan

Variant: Stage 4 73 (73 keys, E to E, hammer action).

Assigned specs: `specs/nord-stage-4.visual.json`, `specs/nord-stage-4.piano.json` and
`specs/nord-stage-4.effects.json`. Also read: Phase 2 of `specs/benchmark-phases.json`, the manual's Piano and
Layer Effects chapters, and `samples/README.md`. The Phase 1 plan is kept at the end.

## Phase 2 hard gates

- [ ] Grand, Upright, and Electric are bundled recorded sample sets that are audibly distinct, work offline, and have complete redistributable provenance.
- [ ] Every functional piano and effect control measurably changes rendered audio and agrees with its panel feedback.
- [ ] Each effect unit and type processes real audio with working bypass and dry/wet.
- [ ] One AudioContext feeds layer buses, ordered effects, master gain/limiter, and one destination.
- [ ] The Phase 1 surface, keybed, and input behavior remain regression-free.

Assigned specs: `nord-stage-4.visual.json`, `nord-stage-4.piano.json`, `nord-stage-4.effects.json`

## Architecture

One immutable `SoundState` (`src/state/sound.ts`) is the only truth. Panel controls are views of it through
`src/state/bindings.ts`; a control without a binding is decorative. Every change goes panel → state → engine,
so the panel cannot show a setting the engine does not have.

```
pointer, touch, computer keys, MIDI          panel controls
            |                                      |
     LayeredNotes (keys, pedal,              SoundState (canonical)
     one note lifecycle per layer)                 |
            |                                      | diffed by SoundEngine.apply
            v                                      v
 +------------------------- one AudioContext ---------------------------------+
 |                                                                            |
 |  layer A voices --+-- String Res --+                                       |
 |                   +----------------+--> timbre EQ                          |
 |     --> Mod 1 --> Mod 2 --> Delay --> Amp/EQ --> Comp --> Reverb           |
 |     --> Rotary lane (To Rotary only) --> layer A level --+                 |
 |                                                          |                 |
 |  layer B: the same chain, own settings --> layer B level-+                 |
 |                                                          v                 |
 |           shared rotors, speed, drive          Master Level gain           |
 |                                                          v                 |
 |                                                 soft limiter --> output    |
 +----------------------------------------------------------------------------+
Delay:  in --> line --> filter --+--> wet
               ^                 |
               +--- feedback <---+     (each repeat is filtered once more)
```

- **A bypassed unit is a wire.** Each position in the chain is a `Slot`. Off, it holds no processor. Switching
  on, off or to another type crossfades over a few milliseconds and then takes the old processor down.
- **Rotary.** The spec wants one shared speaker and also the layer fader after it. So rotors, speed and drive
  exist once, and each routed layer passes through a lane that those rotors turn.
- **Native nodes only.** A Web Audio loop cannot be shorter than 128 frames, which is too long for flanger and
  phaser feedback; both write the feedback out as a few repeated passes.

## Sample provenance

| Panel type | Models | Source |
| --- | --- | --- |
| Grand | Concert Grand | `salamander-grand-v3`, 30 roots, 4 dynamics, CC BY 3.0 |
| Grand | Electric Grand | `greg-sullivan-e-pianos` (Yamaha CP80), 4 dynamics, CC BY 3.0 |
| Upright | Parlor Upright | `upright-piano-kw`, 30 roots, 2 dynamics, CC0 |
| Electric | Tine EP Mk I | `learman-rhodes-gm`, 15 roots, 1 dynamic, CC0 |
| Electric | Reed EP T | `greg-sullivan-e-pianos` (Hohner Pianet T), 2 dynamics, CC BY 3.0 |
| Clav, Digital, Misc | nine models | Synthesized in the browser; never described as recordings |

`scripts/build-samples.mjs` cuts, fades and encodes each file and rewrites `audio.files` in
`IMPLEMENTATION_DETAILS.json`. Level and tuning corrections stay in `src/audio/sets/*.json` and are applied at
playback, so each bundled file remains a plain cut of the one recording it names.

## Decisions

- **All effect units start off**, though the photo shows several lit: the first note is then the plain piano.
  The Piano section and Layer Effects start on, layer A on, layer B off. Knob positions are the photo's.
- **Layer buttons.** A mouse cannot press two buttons at once. Pressing a layer that is off adds and focuses it,
  pressing an unfocused one focuses it, and pressing the focused one or holding either turns it off.
- **Shift.** The Shift button of Layer Effects latches; the Shift key works too. Functions printed with ▽ are
  also reached by holding the button. The Program section's own Shift stays decorative.
- **To Rotary, LP24 and HP24** are types of the Amp unit, as on the panel. "EQ only" is a seventh position with no
  arrow lit.
- **Master Clock** belongs to the Program section, so synchronized rates follow a fixed 120 BPM for now. Tapping
  sets a free time and leaves the clock.
- **Organ and Synth focus** edit real settings that nothing plays through yet; the page says so.
- **Approximations.** String Res is tuned filters for held notes and a computed open-string response under the
  pedal. The Rhodes and the upright get part of their velocity response from a filter, because the pack has only
  one or two dynamics.
- **Unsupported**, listed on the page: Variations and Chorale, Delay effects and Analog mode, Mod 1 pedal mode,
  Rotary close mic and stop angle, pedal noise and half-pedaling, soft and sostenuto pedals, Info and List views.

## Order of work

1. Generalize the sample script and bank; cut the four new sets; synthesis for the other types.
2. Split the Phase 1 voice into notes per layer, layer buses and one master.
3. Canonical state and bindings; Piano section controls.
4. Effect units in signal order; focus, group, global; rotary.
5. Rendered-audio tests, browser check, visual comparison with Phase 1, captures, provenance.

## Testing

Audio tests render the shipped engine offline through a real Web Audio implementation (`tests/rig.ts`) and
compare levels, bands and differences with tolerances. `tests/controls-audio.test.ts` operates every functional
control and requires both the sound and the readout to change. `scripts/browser-check.mjs` repeats the essentials
in Chromium with live audio.

---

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
