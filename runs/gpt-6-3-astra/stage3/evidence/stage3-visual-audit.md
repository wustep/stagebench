# Phase 3 visual and control audit · Stage 4 73

## Fit captures

The reference crop starts at (1292, 410) on nord-stage-4-73.jpg and spans 9013 × 2912 pixels. I compared the production Fit captures with that crop and both earlier phases. The continuous red case, left-side rotary group, six section widths, 54/46 deck split and 73-key E1–E7 bed remain in place. There are 43 white keys and 30 black keys at 61% of white length. Program and Synth retain the two OLED locations. The editor buttons fit on two rows on the phone.

| Production measurement in CSS pixels | Desktop | Narrow |
|---|---:|---:|
| Viewport and document | 1440 × 900 | 390 × 844 |
| Instrument origin | 43.20, 159.83 | 7.80, 240.52 |
| Instrument size | 1353.59 × 437.33 | 374.39 × 120.95 |
| Width share | 94% | 96% |
| Deck height | 236.16 | 65.31 |
| Bed height | 201.16 | 55.63 |
| White key | 29.61 × 195.13 | 8.19 × 53.95 |
| Black key | 18.95 × 119.02 | 5.23 × 32.91 |
| Each OLED | 74.36 × 38.36 | 20.57 × 10.61 |

Both canonical captures show the whole chassis without scrolling. The capture record has no console messages or page errors. The phone's miniature legends remain difficult to read at Fit. Zoom and Pan or the six enlarged editors provide bigger targets. The vector materials, small legends, logo and reflections approximate the photo. The lamps and graphs reflect the current settings. The initial program uses the recorded grand alone, so the initial registrations, fader positions and lit lamps differ from the photo.

## Control inventory

The production center-point check in `scripts/inspect.mjs` reached every panel control at both sizes. The inherited Chromium test exercises pointer and keyboard changes for each one. The registry test in `src/programs.test.ts` checks every ID against the eight explicit exclusions in `src/hardware.ts`. The application also lists unsupported functions in Guide.

| Section | Deck share | Targets | Bound | Binding and feedback |
|---|---:|---:|---:|---|
| Performance | 14% | 8 | 8 | Master, pitch, wheel, rotary power, Organ routing legend, drive, stop mode and slow/fast |
| Organ | 20% | 26 | 25 | Two layers, section, pedal, stick, octave, model selector, scanner, B3 percussion and nine drawbars with ladders |
| Piano | 8.5% | 16 | 16 | Two layers, section, pedal and stick, octave, six types, single-model inspection and response controls |
| Program | 12.5% | 28 | 22 | Eight buttons, pages, dial, numeric view, Store, Live, scenes, Shift, split, clock, transpose, two morph sources and Solo |
| Synth | 25% | 44 | 44 | Three layers, section, octave, pedal and stick, display pages and dials, oscillator, filter, envelopes, voice, LFO, arp and gate |
| Layer Effects | 20% | 36 | 35 | Section bypass, three focus buttons, Shift, six processors, sync and Fast legends |

The seven additional hit areas use printed legends for Organ and Synth SUSTPED and PSTICK, the two Synth MST CLK controls and rotary ORGAN. The 158 targets comprise 109 buttons, 26 knobs, five encoders, seven faders, nine drawbars, one stick and one wheel.

## Program and sound checks

- Program records contain the settings for all seven layers. The E mark and readout compare the editable sound with storage. Live writes immediately. Master Level, wheel, control pedal and bend are performance inputs. Shift + Store opens naming. The native text field supports insertion and deletion. A second Store selects the destination step and a final Store confirms. Shift / Exit restores the source after audition.
- Hold Split for the three ordered points. Active points light above their keys. Shift + octave cycles contiguous zone ranges. The Program editor offers all seven assignments. Routing uses the physical note, followed by transpose and octave. Scene changes exchange only the enable flags. Pressing Solo isolates the current effect target, using the focused manual for Organ.
- Hold a source or double-tap it to latch. The editor and keyboard can latch with a single activation. Assigning previews the endpoint. Green LEDs and colored graph ranges mark assignments. Return to the base value to clear an individual range or use its removal button. Shift + source clears the source. CC1 and CC11 drive the same values as the wheel and virtual pedal.
- Hold MST CLK or Transpose and turn the Program dial. Clock taps average three intervals. Shift + Transpose and the enlarged Panic button reset held inputs, stop worklet voices and clear effect tails. Clock divisions apply to Mod 1, delay, arp and LFO.
- The model selection, scanner, click and percussion are independent per manual. B3 Bass uses B3's 16′ and 8′ ranks. Pipe 2 uses a brighter pipe registration. Farf switches above halfway. Vox uses the two right drawbars for mellow and bright mixtures. Each manual's gain precedes the shared Organ rack.
- The Synth dials change with the selected OLED page. Analog is the single source mode. Waveform returns to selection, then steps through the 14 waves. Shift + Waveform initializes the sound. Shift + Pitch, envelope and Voice access pitch targeting, velocity and priority. Filter Type exposes tracking and drive. LFO and arp use the sample clock. The enlarged Synth editor exposes the same settings.
- Each generated bus feeds the same mixer as the piano. The motor pair drives isolated returns. `scripts/check-stage.mjs` records master-output energy for seven factory programs, the two sides of a split and silence after Panic in `stage3-playback.json`. The browser tests also exercise Store As, Live reload, morphs, scenes, Master, the running arp and cleanup. MIDI testing uses simulated inputs. The capture browser did not grant an input.

## Unsupported

Only the following primary targets use presentation state. They remain keyboard and pointer operable and are identified as unsupported.

| ID | Exclusion |
|---|---|
| `organ-preset` | Physical preset, Drawbar Live and Sync |
| `program-morph-assign-aftertouch` | Aftertouch source |
| `program-organ-preset-library`, `program-piano-preset-library`, `program-synth-preset-library` | Section preset libraries |
| `program-section-edit` | Section Edit and Layer Init |
| `program-monitor-copy` | Monitor, Copy, Paste and Swap |
| `effects-delay-effects-variation` | Delay feedback effects and variations |

Other unavailable legends and optional features are listed below.

- Additional banks, Organize, Num Pad, Aux KB, Extern, system menus, protection, external clock, pedal tap, alternate list views, categories and undo.
- Swell, tonewheel wear, trigger configuration, rotary tuning and poly percussion.
- Sample and MIDI-out Synth modes, extra waveform families and filters, delayed / pedal / aftertouch vibrato, pattern editing, zig-zag, accent, pan, hold exclude and filter / LFO / arp grouping.
- Piano model lists beyond the one model per type, downloads, INFO, sizes, pedal noise, half-pedaling, triple pedal configuration, soft and sostenuto pedals.
- Effect variations, Chorale, Analog delay, Ping Pong, Wah / Pump pedal modes, rotary close mic and stop angle. Reverb precedes Rotary in every mode.

Organ and Synth require AudioWorklet support. In a browser that cannot load the processor the app reports an unavailable engine. Program persistence uses browser storage and reports when changes are session-only.
