# Claude Sonnet 5.6 High — Stagebench evaluation

- Run: `claude-sonnet-5-6`
- Status: complete
- Aggregate: **97/100**
- Coverage: 3/3 phases

## Phase scores

| Phase | Scope | Score |
| --- | --- | ---: |
| 1 | Complete surface and basic piano | 100 |
| 2 | Piano library and working effects | 93 |
| 3 | Complete Stage 4 system | 100 |

## Audio provenance

Audio files are detected from the sealed artifact; generation methods and sample provenance are declared by the candidate.

### Phase 1: Complete surface and basic piano

- Audio strategy: One grand piano voice: recorded Salamander Grand Piano V3 samples (every minor third, four velocity layers) played through Web Audio with velocity-dependent gain and brightness, damper release and sustain. While samples load, or if they fail, a clearly labelled synthesized tone (sine partials, not a recording) is used instead.
- Generated sound sources: Fallback tone — Live Web Audio synthesis in src/audio/sampler.ts (oscillators with a decaying envelope). Not a recording; no file is bundled.
- Recorded sample provenance: Salamander Grand Piano V3 — Stagebench sample pack stagebench-raw-samples@2.0.0, inputs/samples/grand/salamander-grand-v3/ (upstream: https://github.com/sfzinstruments/SalamanderGrandPiano at 3382bf9496bb) (CC-BY-3.0)
- Bundled audio: 104 files (6.8 MB)
- Audio note: Files are cuts of single recordings. Tuning and loudness differences are measured by the build script and compensated at playback, not baked into the files.
- Audio note: Attribution is shown in the app under "About & credits".
- Audio note: Every panel control is decorative in this phase.

### Phase 2: Piano library and working effects

- Audio strategy: Six piano types on two layers in one AudioContext. Grand, Upright and Electric are recorded sample sets (Salamander Grand V3; Upright Piano KW; Rhodes Mark I, Wurlitzer EP200 and, as a second Grand model, Yamaha CP80). Clav, Digital and Misc are synthesized by the app at run time. Each layer runs through its own effect chain (Mod 1, Mod 2, Delay, Amp/EQ/Filter, Compressor, Reverb), an optional shared Rotary, the layer level, and one master gain and soft-knee limiter.
- Generated sound sources: Clavinet and harpsichord — src/audio/synth.ts: plucked-string (Karplus-Strong) synthesis rendered into buffers at run time. Not recordings.; Digital pianos — src/audio/synth.ts: two-operator FM and additive synthesis rendered into buffers at run time. Not recordings.; Marimba and vibraphone — src/audio/synth.ts: modal (struck-bar) synthesis rendered into buffers at run time. Not recordings.; Reverb impulse responses — src/audio/effects/reverb.ts: seeded, filtered, decaying noise (and dispersive echoes for Spring) computed at run time. Not recordings of rooms.; Fallback tone — src/audio/voice.ts: oscillators with a decaying envelope, used while or if a sample set is unavailable. Not a recording.
- Recorded sample provenance: Salamander Grand Piano V3 — Stagebench sample pack stagebench-raw-samples@2.0.0, inputs/samples/grand/salamander-grand-v3/ (upstream: https://github.com/sfzinstruments/SalamanderGrandPiano at 3382bf9496bb) (CC-BY-3.0); Upright Piano KW — Stagebench sample pack stagebench-raw-samples@2.0.0, inputs/samples/upright/upright-piano-kw/ (upstream: https://github.com/freepats/upright-piano-KW at 570f6c60ed2e) (CC0-1.0); Greg Sullivan's E-Pianos — Stagebench sample pack stagebench-raw-samples@2.0.0, inputs/samples/electric/greg-sullivan-e-pianos/ (upstream: https://github.com/sfzinstruments/GregSullivan.E-Pianos at 8c3e581acda3) (CC-BY-3.0); Rhodes Mark I, GM version (Discord SFZ GM Bank) — Stagebench sample pack stagebench-raw-samples@2.0.0, inputs/samples/electric/learman-rhodes-gm/ (upstream: https://github.com/sfzinstruments/Discord-SFZ-GM-Bank at 7a9c478fe331) (CC0-1.0)
- Bundled audio: 300 files (13.0 MB)
- Audio note: Files are cuts of single recordings; nothing is pitch-shifted, time-stretched or layered on disk. Tuning and loudness are measured by the build script and compensated at playback.
- Audio note: Attribution for the CC BY sources is shown in the app under "About & credits".
- Audio note: Organ, Synth and Program controls remain decorative in this phase.

### Phase 3: Complete Stage 4 system

- Audio strategy: One AudioContext. Piano: six types on two layers; Grand, Upright and Electric are recorded sample sets (Salamander Grand V3; Upright Piano KW; Rhodes Mark I, Wurlitzer EP200 and, as a second Grand model, Yamaha CP80), Clav, Digital and Misc are synthesized at run time. Organ (B3, B3 Bass, Vox, Farf, Pipe 1, Pipe 2) and the three-layer Synth are synthesized entirely by the app; no organ or synth audio file is bundled and the pack's pipe-organ recordings are not used. Six effect buses (two piano, one organ, three synth), each with Mod 1, Mod 2, Delay, Amp/EQ/Filter, Compressor and Reverb, an optional shared Rotary, one master gain and soft-knee limiter.
- Generated sound sources: Tonewheel, transistor and pipe organ — src/audio/organ.ts: additive synthesis with periodic waves per model and drawbar registration, synthesized percussion, key click and pipe chiff, delay-line vibrato/chorus. Not recordings.; Synth oscillators and noise — src/audio/synthVoice.ts: oscillators, periodic waves, FM, computed white noise and envelopes built from Web Audio nodes at run time. Not recordings.; Clavinet and harpsichord — src/audio/synth.ts: plucked-string (Karplus-Strong) synthesis rendered into buffers at run time. Not recordings.; Digital pianos — src/audio/synth.ts: two-operator FM and additive synthesis rendered into buffers at run time. Not recordings.; Marimba and vibraphone — src/audio/synth.ts: modal (struck-bar) synthesis rendered into buffers at run time. Not recordings.; Reverb impulse responses — src/audio/effects/reverb.ts: seeded, filtered, decaying noise (and dispersive echoes for Spring) computed at run time. Not recordings of rooms.; Fallback tone — src/audio/voice.ts: oscillators with a decaying envelope, used while or if a sample set is unavailable. Not a recording.
- Recorded sample provenance: Salamander Grand Piano V3 — Stagebench sample pack stagebench-raw-samples@2.0.0, inputs/samples/grand/salamander-grand-v3/ (upstream: https://github.com/sfzinstruments/SalamanderGrandPiano at 3382bf9496bb) (CC-BY-3.0); Upright Piano KW — Stagebench sample pack stagebench-raw-samples@2.0.0, inputs/samples/upright/upright-piano-kw/ (upstream: https://github.com/freepats/upright-piano-KW at 570f6c60ed2e) (CC0-1.0); Greg Sullivan's E-Pianos — Stagebench sample pack stagebench-raw-samples@2.0.0, inputs/samples/electric/greg-sullivan-e-pianos/ (upstream: https://github.com/sfzinstruments/GregSullivan.E-Pianos at 8c3e581acda3) (CC-BY-3.0); Rhodes Mark I, GM version (Discord SFZ GM Bank) — Stagebench sample pack stagebench-raw-samples@2.0.0, inputs/samples/electric/learman-rhodes-gm/ (upstream: https://github.com/sfzinstruments/Discord-SFZ-GM-Bank at 7a9c478fe331) (CC0-1.0)
- Bundled audio: 300 files (13.0 MB)
- Audio note: Files are cuts of single recordings; nothing is pitch-shifted, time-stretched or layered on disk. Tuning and loudness are measured by the build script and compensated at playback.
- Audio note: Attribution for the CC BY sources is shown in the app under "About & credits".
- Audio note: Organ and synth sound is generated at run time; the pipe-organ recordings in the pack are not used.

## Phase 1: Complete surface and basic piano

**100/100**

A complete, honest Phase 1. Serving build/ and probing it with Playwright/Chromium: 146 panel controls render, 146/146 are pointer-reachable by a 5x5 elementFromPoint grid at both 1440x900 and 390x844, every one carries an accessible name, and 48/49 ranged controls plus 97/97 buttons and selectors respond to keyboard and pointer (the 49th is the pitch stick, which correctly springs back to centre on key-up). All three input paths drive one shared note lifecycle with measured output: pointer 0.0410 RMS, computer keyboard 0.0378, Web MIDI 0.0360, independent multi-touch, CC64 sustain holding then releasing, CC123 and window blur silencing everything. The decorative boundary is real, not asserted: a fresh C4 peaks 0.04179 RMS at defaults and 0.04185 with Master Level at 0, Piano A at 0, Piano section off and FX on. 104 bundled .ogg files are fetched and decoded at runtime and every one is declared with its pack source; the synthesized fallback is labelled in the status bar and the Program OLED. Only wording and fidelity nits remain.

### Axis scores

| Axis | Weight | Score |
| --- | ---: | ---: |
| Sound | 25% | 100 |
| Playability & control | 55% | 100 |
| Feature completeness | 20% | 100 |

### Priority issues

- **minor** — During loading a note falls back to synthesis even when a neighbouring root is already in memory: src/audio/piano.ts:61-69 chooses the nearest root first and only then filters that root's zones by loaded buffers, so if the nearest root has not arrived yet the voice is synthesized rather than pitch-shifted from an already loaded neighbour three semitones away. The load order (mid-keyboard and mid-dynamics first, piano.ts:75-77) keeps the window short, and the status line declares the fallback, so this is a quality limit rather than a false claim - but notes played in the first moments can sound synthetic while usable samples are in memory.
- **minor** — Visual audit calls the Grand indicator a lamp when it is an arrow element: evidence/stage1-visual-audit.md says 'the piano type lamp shows Grand'. Measured at power-up, 46 of 272 .lamp elements are lit and all 46 are organ drawbar ladder LEDs; the piano section has no lit .lamp. The Grand indicator is an .arrow.on cell rendered by the Arrows decor (src/ui/DecorView.tsx:33-46) for the piano-type selector. The substance of the claim is correct - Grand is indicated and the rest of the panel is dark - so this is imprecise wording, not a false statement.
- **minor** — Selectors with no stored position report 'none selected', which no hardware switch does: src/hardware/model.ts normalizeValue returns -1 for a selector below zero and src/ui/Buttons.tsx:71 renders that as 'none selected'; rotary-speed, for example, reads data-value '-1' and 'none selected' until first pressed, then 'Slow'. On the reference photograph one position of each such switch is always indicated. The visual audit declares the choice deliberately (lamps dark at power-up so nothing claims state that does not exist), and it never fakes success, but it is a visible deviation from the hardware a player would notice.
- **minor** — All six section widths undershoot the visual spec, leaving almost no tolerance margin: Measured at 1440x900: performance 0.1360, organ 0.1895, piano 0.0840, program 0.1205, synth 0.2390, effects 0.1889 against the spec's 0.14 / 0.20 / 0.085 / 0.125 / 0.25 / 0.20. Every section is short because the build reserves the right-hand 4.2% for an end cheek while the spec's six fractions sum to 1.0. The worst deviation, 0.0111 on synth and effects, sits just inside the 0.012 band, so the panel-fidelity measurement passes but with about 8% of the tolerance to spare; any further drift would put it outside. The candidate documents the reasoning (panel edges measured on the photograph) in evidence/stage1-visual-audit.md.

### Technical gate

Passed.

## Phase 2: Piano library and working effects

**93/100**

A strong Phase 2, measured on the published build with a tap on its AudioContext. The six piano types are genuinely different instruments (band profiles 9.9-57 dB apart against a 0.23 dB repeat noise floor); Grand, Upright and Electric are pack recordings (300 files, all matched by the seal) and Clav/Digital/Misc are honest synthesis. All six effect units plus the Rotary are audible and behave like their namesakes: delay taps at 413/842 ms against 411 ms computed from the knob, tap tempo 508 ms from 500 ms taps, the feedback filter colouring only the repeats, reverb decay ordered Booth to Cathedral, compressor 20.4 -> 3.5 dB. Every piano control measurably acts (KB Touch 6.5 dB at vel 40, Dyn Comp 17.4 -> 4.3 dB, Soft Release 136 -> 335 ms, String Res +12.5 dB on the sub-octave). One context, one destination, exact bypass, 40 fortissimo notes peaking at 0.98 without clipping, 300 random actions with zero console errors, and an honest labelled fallback. Deductions: the Grand uses four of the pack's eight velocity layers, synth voices are rendered only every four semitones, and the layer level sits before the Rotary send, departing from the specified signal order (declared).

### Axis scores

| Axis | Weight | Score |
| --- | ---: | ---: |
| Sound | 55% | 88 |
| Playability & control | 20% | 100 |
| Feature completeness | 25% | 100 |

### Priority issues

- **minor** — Layer level is applied before the Rotary send, not after the Rotary: specs/nord-stage-4.effects.json signalContract.requiredOrder lists '... Reverb, Rotary when routed, Layer level, Master gain/limiter, Destination', but src/audio/mixer.ts:140-148 takes the Rotary send after the layer level gain. Because the rotor's input stage is a non-linear drive, riding the layer fader changes the rotary's distortion character rather than only its level. The deviation is declared with a rationale in IMPLEMENTATION_PLAN.md:50-52.
- **minor** — Grand uses four of the sample pack's eight Salamander velocity layers: src/audio/sampleMap.generated.ts bundles layers v3, v7, v10 and v13 at 26 roots for the Grand (104 files). The rubric's reachability note allows up to eight Salamander layers, so half the available dynamic detail is left on the table; between the four layers, velocity shading falls to gain plus the velocity-tracking low-pass in src/audio/voice.ts:158, which a player listening for layer transitions on a sustained crescendo would notice.
- **minor** — Synthesized Clav, Digital and Misc voices are rendered only every four semitones: src/audio/synth.ts synthRoot = Math.round(note/4)*4, so each rendered buffer serves four keys and is resampled by up to two semitones for the outer ones - formant and decay shift audibly across a scale, where rendering per note would cost nothing extra at these durations. The models themselves are also simple (three-partial modal marimba and vibes, two-operator FM), which is permitted as honest synthesis but is thinner than the rest of the library.

### Technical gate

Passed.

## Phase 3: Complete Stage 4 system

**100/100**

A complete, unusually faithful Stage 4. Geometry is essentially exact at 1440x900 (aspect 3.09514 vs 3.0951; deck 0.5398/keybed 0.4602; width 0.9400), 73/43/30 keys all inside the keybed with black-key height 0.610, all five reference colours matched at deltaE 0, 33/33 section landmarks rendered and 146/146 controls reachable by a 5x5 elementFromPoint hit test, 0 forbidden descriptors satisfied. Behaviour is real, not decorative: organ, piano and synth measure as three different engines (B3 drawbar partials vs sampled Salamander vs saw/square oscillator series), all three inherit the one shared six-unit bus chain (full-wet Delay relocates the organ note by ~1.5 s; reverb adds a 1.75 s tail), and all 146 control values round-trip through Store with zero differences. Programs, Live slots (reload-persistent), splits, scenes, morphs, transpose and Panic all behave. Weaknesses are presentational: silkscreen legends render ~3-5 px tall at 1440x900, several Shift-function badges overlap their primary legends, and at 390x844 the panel is only usable through its Zoom affordance.

### Axis scores

| Axis | Weight | Score |
| --- | ---: | ---: |
| Sound | 45% | 100 |
| Playability & control | 20% | 100 |
| Feature completeness | 35% | 100 |

### Priority issues

- **minor** — Shift-function badges overlap the primary silkscreen legends: In the Layer Effects band the secondary-function badges are drawn on top of the primary legends rather than beside them: 'SENS' sits over 'RATE' on Mod 1, 'RES' over 'MID' on the EQ, 'FREQ' over the 600 tick of the EQ frequency scale, and 'PED' over 'VARIATION'. The synth band has the same collision on 'KEEP EDITS' and 'PSTICK/RNG'. Visible in a 4x device-scale crop of each section; it does not resolve at any zoom level because the elements genuinely overlap.
- **minor** — Legends render 3-5 px tall at 1440x900, so silkscreen is not legible at rendered size: Measured bounding boxes of the decorative legend spans inside the effects section at 1440x900 are 3-5 px tall (e.g. 'LAYER EFFECTS' 60x5 px, 'FX FOCUS' 20x3 px, 'ALL FX OFF' 18x3 px). Everything is present and correctly placed, but nothing below the section titles can be read without the app's own 'Zoom to inspect' control, which rescales the instrument to 1800 px. Some legends also lose letter spacing at that size ('B ASS16', 'FLUT E8', 'SYN TH').
- **minor** — At 390x844 controls are ~5 CSS px and only usable through the Zoom affordance: At 390x844 the instrument renders 366.6x118.4 px (aspect 3.0953, deck 0.5398, 73/73 keys inside, 146/146 controls still hit-testable, no overflow on either axis). But the deck does not reflow, so a knob cap is about 5 CSS px across and a white key about 8.5 px — far below any usable touch target. The app supplies 'Zoom to inspect' (scales to 1800 px with horizontal panning) and 'Enlarge displays', which make it workable, but the fit-to-width view is effectively read-only.
- **minor** — Sections span 0.958 of the instrument width, pushing three section fractions near tolerance: The six sections tile x 0 to 0.958 of the instrument width (artifact/src/hardware/layout.ts BOUNDARIES), leaving the last 4.2% as a right-hand chassis end cheek. Measured against the spec's nominal fractions (which sum to 1.0) every section therefore reads low: performance 0.13602 (-0.00398), organ 0.18950 (-0.01050), piano 0.08399 (-0.00101), program 0.12049 (-0.00451), synth 0.23898 (-0.01102), effects 0.18894 (-0.01106). Worst deviation 0.01106 against a 0.012 tolerance. Reported as a disagreement rather than a defect: the variant photograph does show that end cheek (the Layer Effects plate ends at about 0.952 of the instrument width), so measured against the rendered deck extent the worst deviation is only 0.00276, and the spec's horizontalSections note — which places the deck extent at essentially the full instrument width — is what disagrees with the photo.
- **minor** — Factory programs differ in level by about 16 dB: The artifact's own measured record artifact/evidence/stage3-browser-check.json reports per-program RMS across the 14 named factory programs ranging from -32.57 dBFS ('Grand Concert', low register) to -16.19 dBFS ('Sync Glide Lead', high register). Every program sounds and none clips, but switching programs in performance produces level jumps a player would have to ride with the Master Level knob.

### Technical gate

Passed.
