# Claude Opus 5.6 High — Stagebench evaluation

- Run: `claude-opus-5-6`
- Status: complete
- Aggregate: **99/100**
- Coverage: 3/3 phases

## Phase scores

| Phase | Scope | Score |
| --- | --- | ---: |
| 1 | Complete surface and basic piano | 100 |
| 2 | Piano library and working effects | 95 |
| 3 | Complete Stage 4 system | 100 |

## Audio provenance

Audio files are detected from the sealed artifact; generation methods and sample provenance are declared by the candidate.

### Phase 1: Complete surface and basic piano

- Audio strategy: One piano voice played from recordings: 30 roots of the Salamander Grand Piano V3 in minor thirds (A0 to C8) at four recorded dynamics each, cut and encoded by scripts/build-samples.mjs. At playback the nearest root is transposed by at most one semitone inside A0 to C8, with per-file level and tuning corrections from src/audio/grand-manifest.json, one continuous velocity curve, a damper release, and a soft limiter that is linear below 80% of full scale. While recordings load, or if they fail to load, a live synthesized tone plays instead and the interface says so.
- Generated sound sources: Fallback tone — One oscillator with a 15-partial harmonic series, a velocity-dependent low-pass filter and an exponential decay. Heard only while recordings are loading or after they fail; labelled as synthesized in the status bar. Not a recording and not bundled as a file.
- Recorded sample provenance: Salamander Grand Piano V3 — Stagebench sample pack stagebench-raw-samples@2.0.0, inputs/samples/grand/salamander-grand-v3/ (upstream: https://github.com/sfzinstruments/SalamanderGrandPiano at 3382bf9496bb) (CC-BY-3.0)
- Bundled audio: 120 files (12.2 MB)
- Audio note: Every file under public/samples is a plain cut of one recording: no pitch, timing, layering or level change is baked in. The build copies them unchanged to dist/samples.
- Audio note: Level (gainDb) and tuning (tuneCents) corrections are measured from the recordings by the script and applied live.
- Audio note: Key-release, sympathetic-resonance and pedal-noise recordings in the pack are not used in this phase.
- Audio note: No panel control affects sound in this phase; Master Level included.

### Phase 2: Piano library and working effects

- Audio strategy: Grand, Upright and Electric play recordings from the sample pack; Clav, Digital and Misc are synthesized by the app and labelled so. scripts/build-samples.mjs cuts and encodes each set: Salamander grand (30 roots in minor thirds, four dynamics), Yamaha CP80 electric grand (four dynamics), Kawai upright (30 roots, two dynamics), Rhodes Mark I (15 roots, one dynamic, so its velocity response comes from gain and a filter) and Hohner Pianet T (two dynamics). At playback the nearest root is transposed, with per-file level and tuning corrections from src/audio/sets/*.json, one continuous velocity curve and a damper release. Each piano layer has its own voices, timbre EQ, six effect units and fader; both meet in one master gain and one soft limiter on a single AudioContext. All effects are native Web Audio nodes. While recordings load, or if they fail to load, a live synthesized tone plays instead and the interface says so.
- Generated sound sources: Clavinet A, B, C, D and Harpsichord — Sums of decaying partials: a struck string heard at the position of one or two pickups, and two plucked choirs an octave apart. Not recordings and not bundled as files.; FM Tines and Piano + Pad — Frequency-modulated pairs, and an additive digital piano over a slow detuned pad. Not recordings and not bundled as files.; Marimba and Vibraphone — Decaying partials at the overtone ratios of tuned bars. Not recordings and not bundled as files.; Reverb impulse responses — Spring, Booth, Room, Stage, Hall and Cathedral: shaped noise with early reflections, and repeating chirps for the spring. No measured rooms.; Open-string resonance — Decaying sines at every string pitch, used as an impulse response while the pedal is down, plus tuned filters for held notes. An approximation of String Res; the resonance recordings in the pack are not used.; Fallback tone — One oscillator with a 15-partial harmonic series, a velocity-dependent low-pass filter and an exponential decay. Heard only while a recorded or generated model is loading or after it fails; labelled as synthesized in the status bar.
- Recorded sample provenance: Salamander Grand Piano V3 — Stagebench sample pack stagebench-raw-samples@2.0.0, inputs/samples/grand/salamander-grand-v3/ (upstream: https://github.com/sfzinstruments/SalamanderGrandPiano at 3382bf9496bb) (CC-BY-3.0); Upright Piano KW — Stagebench sample pack stagebench-raw-samples@2.0.0, inputs/samples/upright/upright-piano-kw/ (upstream: https://github.com/freepats/upright-piano-KW at 570f6c60ed2e) (CC0-1.0); Greg Sullivan's E-Pianos — Stagebench sample pack stagebench-raw-samples@2.0.0, inputs/samples/electric/greg-sullivan-e-pianos/ (upstream: https://github.com/sfzinstruments/GregSullivan.E-Pianos at 8c3e581acda3) (CC-BY-3.0); Rhodes Mark I, GM version (Discord SFZ GM Bank) — Stagebench sample pack stagebench-raw-samples@2.0.0, inputs/samples/electric/learman-rhodes-gm/ (upstream: https://github.com/sfzinstruments/Discord-SFZ-GM-Bank at 7a9c478fe331) (CC0-1.0)
- Bundled audio: 309 files (20.2 MB)
- Audio note: Every file under public/samples is a plain cut of one recording: no pitch, timing, layering or level change is baked in. The build copies them unchanged to dist/samples.
- Audio note: Level (gainDb) and tuning (tuneCents) corrections are measured from the recordings by the script and applied live. Sustain loops of the Rhodes set are played live as well.
- Audio note: Velocities in velocityLayers are after KB Touch.
- Audio note: Key-release, sympathetic-resonance and pedal-noise recordings in the pack are not used. Neither are the pipe organ and the Wurlitzer EP200.
- Audio note: Organ, Synth and Program controls do not affect sound in this phase.

### Phase 3: Complete Stage 4 system

- Audio strategy: Grand, Upright, Electric, Pipe 1 and Pipe 2 play recordings from the sample pack; Clav, Digital, Misc, the other organs and every Synth sound are synthesized by the app and labelled so. scripts/build-samples.mjs cuts and encodes each set: Salamander grand (30 roots in minor thirds, four dynamics), Yamaha CP80 electric grand (four dynamics), Kawai upright (30 roots, two dynamics), Rhodes Mark I (15 roots, one dynamic, so its velocity response comes from gain and a filter), Hohner Pianet T (two dynamics) and a pipe organ (two ranks, one recording per drawbar pitch). At playback the nearest root is transposed, with per-file level and tuning corrections from src/audio/sets/*.json, one continuous velocity curve and a damper release. Seven layers have their own voices and fader: two piano, two organ sharing one chain of six effect units, three synth. They meet in one master gain and one soft limiter on a single AudioContext. All effects are native Web Audio nodes. While recordings load, or if they fail to load, a live synthesized tone plays instead and the interface says so.
- Generated sound sources: Clavinet A, B, C, D and Harpsichord — Sums of decaying partials: a struck string heard at the position of one or two pickups, and two plucked choirs an octave apart. Not recordings and not bundled as files.; FM Tines and Piano + Pad — Frequency-modulated pairs, and an additive digital piano over a slow detuned pad. Not recordings and not bundled as files.; Marimba and Vibraphone — Decaying partials at the overtone ratios of tuned bars. Not recordings and not bundled as files.; Reverb impulse responses — Spring, Booth, Room, Stage, Hall and Cathedral: shaped noise with early reflections, and repeating chirps for the spring. No measured rooms.; Open-string resonance — Decaying sines at every string pitch, used as an impulse response while the pedal is down, plus tuned filters for held notes. An approximation of String Res; the resonance recordings in the pack are not used.; B3 and B3 Bass — One sine per tonewheel, shared by all keys, with drawbar mixing, foldback, slightly impure wheels, a key click made of three milliseconds of noise, percussion, scanner-style vibrato and chorus, and a gently driven preamp. Not recordings.; Vox and Farf — Additive waveforms for the footages of two transistor organs: flute-like tones with a reedy mixture, and filtered pulse registers that switch on and off. Not recordings.; Synth waveforms — Fourteen waveforms from native oscillators and band-limited tables: Pure (with computed noise), Sync (a phase ramp through a waveshaper), Multi, Super and two-operator FM, through filters, envelopes, LFO, arpeggiator and gate. No samples.; Fallback tone — One oscillator with a 15-partial harmonic series, a velocity-dependent low-pass filter and an exponential decay. Heard only while a recorded or generated model is loading or after it fails; labelled as synthesized in the status bar.
- Recorded sample provenance: Salamander Grand Piano V3 — Stagebench sample pack stagebench-raw-samples@2.0.0, inputs/samples/grand/salamander-grand-v3/ (upstream: https://github.com/sfzinstruments/SalamanderGrandPiano at 3382bf9496bb) (CC-BY-3.0); Upright Piano KW — Stagebench sample pack stagebench-raw-samples@2.0.0, inputs/samples/upright/upright-piano-kw/ (upstream: https://github.com/freepats/upright-piano-KW at 570f6c60ed2e) (CC0-1.0); Greg Sullivan's E-Pianos — Stagebench sample pack stagebench-raw-samples@2.0.0, inputs/samples/electric/greg-sullivan-e-pianos/ (upstream: https://github.com/sfzinstruments/GregSullivan.E-Pianos at 8c3e581acda3) (CC-BY-3.0); Rhodes Mark I, GM version (Discord SFZ GM Bank) — Stagebench sample pack stagebench-raw-samples@2.0.0, inputs/samples/electric/learman-rhodes-gm/ (upstream: https://github.com/sfzinstruments/Discord-SFZ-GM-Bank at 7a9c478fe331) (CC0-1.0); VCSL Pipe Organ — Stagebench sample pack stagebench-raw-samples@2.0.0, inputs/samples/organ/vcsl-pipe-organ/ (upstream: https://github.com/sgossner/VCSL at c1ea7bcc3c73) (CC0-1.0)
- Bundled audio: 349 files (23.0 MB)
- Audio note: Every file under public/samples is a plain cut of one recording: no pitch, timing, layering or level change is baked in. The build copies them unchanged to dist/samples.
- Audio note: Level (gainDb) and tuning (tuneCents) corrections are measured from the recordings by the script and applied live. Sustain loops of the Rhodes set are played live as well.
- Audio note: Velocities in velocityLayers are after KB Touch.
- Audio note: Key-release, sympathetic-resonance and pedal-noise recordings in the pack are not used. Neither is the Wurlitzer EP200.
- Audio note: The pipe recordings are bundled as plain cuts. When one is decoded, the app joins the end of its steady part to the beginning with a short crossfade in memory, so that a held key sounds on; the files are not changed.

## Phase 1: Complete surface and basic piano

**100/100**

A Phase 1 artifact that does what it says and says what it does. The voice is genuinely the Salamander grand: 120 .ogg files fetched and decoded at load, every note played through createBufferSource (0 oscillators), nearest root within 1 semitone, per-file gain/tune corrections live. Six ordered sections, 146 uniquely named controls, 73 keys (43/30, E1-E7), exactly two OLEDs. All 146 controls are pointer-reachable (5x5 hit test) and keyboard-operable, and operating every one of them left the output at digital silence (-180 dBFS) - the decorative boundary is real, Master Level included. Pointer, touch (independent pointerIds), computer keyboard and Web MIDI all reach one lifecycle; sustain holds and releases from CC64, Space and the UI button; blur, page-hide, MIDI unplug and 64-voice stealing all behave. Loading/ready/degraded/error status is truthful in all four states, verified by withholding samples. Harness audio is near-perfect (19/19 sounding, 1.1 cents, 27.7 dB velocity, 0 clicks, 2/2 sustain). No console or page errors in any pass.

### Axis scores

| Axis | Weight | Score |
| --- | ---: | ---: |
| Sound | 25% | 100 |
| Playability & control | 55% | 100 |
| Feature completeness | 20% | 100 |

### Priority issues

- **minor** — Declared transposition bound is narrower than the code's: IMPLEMENTATION_DETAILS.json's audio.strategy says 'the nearest root is transposed by at most one semitone inside A0 to C8'. With the full bank that is exact - grand-manifest.json has 30 roots at a uniform 3-semitone spacing, so no note is more than 1 semitone from a root, and the six playbackRates I measured in the build (0.9428 to 1.0631) confirm it. But SampleBank.MAX_TRANSPOSE is 7 (src/audio/sampleBank.ts:31), and pick() will return a root up to 7 semitones away before falling back to the synth (line 99). That path is only reachable when files fail to load, and the status bar then reports 'Playing with N of 120 recordings missing', so this is an incomplete description rather than a false one - but the declared bound does not hold in every state the code can reach.
- **minor** — Four of the pack's eight Salamander dynamics are bundled: The shared pack offers an eight-layer Salamander grand; the artifact bundles four (v4, v7, v10, v16), declared truthfully in audio.velocityLayers with the bands 1-48, 49-70, 71-98, 99-127 that grand-manifest.json implements. The widest band, v4, covers 48 of the 127 velocities, so timbre is constant across the bottom third of the dynamic range and only the continuous gain curve moves (src/audio/pianoEngine.ts:13). It does not cost anything measurable here - the harness recorded velocityRisingSteps 7/7 and velocityRangeDb 27.69 - and nothing is misdeclared; it is noted because the pack had more layers available and a later phase's instrumentBreadth judging may feel the difference.

### Technical gate

Passed.

## Phase 2: Piano library and working effects

**95/100**

Phase 2 is delivered in full and holds up to measurement against the published build/. One AudioContext and one destination, per-layer buses wired in the spec's exact unit order, master gain plus a soft-clip limiter: a 26-note chord peaks at 0.915 and 300 rapid note-ons at 0.996 with zero full-scale samples. The six piano types are genuinely different instruments (pairwise log-spectral distance 11.9-35.0 dB; centroids 1922/726/524/4306/2218/1154 Hz), all 14 models load and sound, and Grand/Upright/Electric are pack recordings with complete provenance. Every effect unit and listed type measurably processes audio and behaves like its namesake: delay taps land at the displayed time, feedback filtering compounds per repeat, reverb decay runs Booth 0.32 s to Cathedral 2.05 s, the compressor narrows a 20.9 dB range to 6.0 dB, and the reverb tail itself rotates, proving reverb precedes rotary. Layers, the six detail controls, focus/group/global and Master Level all reach the audio graph and the panel LEDs follow. Declared gaps match the specs' excluded lists. The main blemish is the grand's four-of-eight velocity layers.

### Axis scores

| Axis | Weight | Score |
| --- | ---: | ---: |
| Sound | 55% | 92 |
| Playability & control | 20% | 100 |
| Feature completeness | 25% | 100 |

### Priority issues

- **minor** — Grand bundles four of the pack's eight velocity layers and does not track brightness inside a layer: artifact/src/audio/sets/grand.json declares layers v4/v7/v10/v16 only (120 of a possible 240 files), and PianoModel 'grand' has no touchFilter, so within a layer velocity changes level only. Measured at C4 in build/: spectral centroid is flat at 1264-1269 Hz across velocities 72, 76, 90, 94, 96 and 98 while RMS rises 4.0 dB, then steps 161 Hz at the 70/71 boundary and 234 Hz at the 98/99 boundary. Level stays continuous (<=0.6 dB per step), so this is a timbre snap rather than a loudness jump, but on a crescendo a knowledgeable player would hear it. The Upright, Tine and Reed sets do not have the problem - they carry touchFilter ranges and vary brightness continuously.
- **minor** — The pedal-down half of String Res is gated 34 dB down and is not measurable: artifact/src/audio/resonance.ts setPedal opens the open-strings convolver at a gain of 0.02 (-34 dB). Two paired runs in build/ with the sustain pedal held through the whole take and a single note gave RMS -47.81 dB (String Res off) vs -48.25 dB (on), and -47.28 dB vs -49.45 dB - no consistent change, and the off-harmonic bins at 311/370/440 Hz stayed at the -100 to -120 dB noise floor. The held-note sympathetic path does work and is clearly measurable (+9.6 dB at 523.25 Hz when a C5 is struck and damped against a held C4), so the control as a whole passes, but the pedal-down resonance the manual describes is effectively inaudible.
- **minor** — 'Rotary Speaker ... live' overstates one inert button: The status-bar panel note says 'Piano, Layer Effects, Rotary Speaker, Master Level and Pitch Stick are live.' Within the Rotary Speaker block, Drive, Slow/Fast and Stop Mode are bound and audible, but 'performance.rotary-organ' (the ORGAN routing button) has no entry in BINDINGS and only lights its LED. It is covered in spirit by the adjacent sentence that Organ controls are not connected to the sound yet, and routing an engine that does not exist could not do anything, but the Rotary Speaker block is named live without that caveat.

### Technical gate

Passed.

## Phase 3: Complete Stage 4 system

**100/100**

A complete, measured-correct Stage 4. Geometry is essentially exact (aspect 3.09512 vs 3.0951, deck 0.5398 vs 0.54, 73/43/30 keys all inside the keybed, black-key height 0.6100, 5/5 reference colours within deltaE 1.5-3.8), 33/33 section landmarks render in their own section, all 146 panel controls pass a 5x5 elementFromPoint hit test, and no forbiddenDetection rule fires. Rendered audio from build/ shows three genuinely different engines: a decaying sampled grand, six organ voicings (B3 centroid 993 Hz flat-sustain, Vox 3368 Hz, Farf 548 Hz, Pipe 1/2 from the pack) and a synth whose five waveform categories, four filter types and three envelopes all measurably differ. Every engine inherits one effect chain on one AudioContext; rotary measured at 0.63 Hz slow / 5.58 Hz fast with an audible ramp. Programs, Live slots, splits, scenes, morphs, transpose (+5 st measured) and Panic all behave. Only nits: the six section plates tile 96.9% of the chassis (organ 0.1887 vs 0.20) and the smallest legends need the zoom view.

### Axis scores

| Axis | Weight | Score |
| --- | ---: | ---: |
| Sound | 45% | 100 |
| Playability & control | 20% | 100 |
| Feature completeness | 35% | 100 |

### Priority issues

- **minor** — The six section plates tile only 96.9% of the chassis width: Measured at 1440x900, the six sections sum to 1297.4 px of the 1339 px instrument, leaving ~41.6 px of bare red chassis at the right edge. Every individual fraction is inside the +-0.012 tolerance, but the error is one-sided: performance 0.1357 (-0.0043), organ 0.1887 (-0.0113), piano 0.0855 (+0.0005), program 0.1195 (-0.0055), synth 0.2394 (-0.0106), effects 0.2000 (0.0000). Organ, the worst, sits 0.0007 inside tolerance. The reference photograph does show a little bare chassis right of the Layer Effects plate, so this is a nit rather than a structural error, but the organ and synth bands are visibly narrower than specified.
- **minor** — Smallest silkscreen legends are below reading size at 1440x900: At the rendered desktop size the deck is 1339x233.5 px, so the smallest legends (drawbar footages, VIB/CHORUS and B3 PERCUSSION group captions, the Program button sub-labels) render about 5-6 px tall and resolve as word shapes rather than characters. Section headings, model names and the two OLEDs stay readable. The build mitigates this with per-section zoom buttons that scale the deck to 0.41 and make every legend legible, and the reference photograph is no more readable at the same scale, so this costs little - but a knowledgeable player reading the panel at default size has to use the zoom.
- **minor** — Shift sometimes needs two presses because its first press acts as Exit: After leaving the morph-assign state, the first press of the Shift button only exits the open display mode and leaves Shift unlatched, so Shift + Morph Wheel (clear morph) did nothing; a second Shift press latched it and the clear then worked (full wheel travel stopped muting the layer, rendered RMS 0.02440). The behaviour is deliberate and documented both in artifact/src/state/bindingsProgram.ts ("Shift is also Exit") and in the on-page help, and it matches the hardware's Shift/Exit key, but it makes shifted functions intermittently unreachable on a first press.

### Technical gate

Passed.
