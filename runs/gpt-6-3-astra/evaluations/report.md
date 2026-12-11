# GPT 6.3 Astra High — Stagebench evaluation

- Run: `gpt-6-3-astra`
- Status: complete
- Aggregate: **97/100**
- Coverage: 3/3 phases

## Phase scores

| Phase | Scope | Score |
| --- | --- | ---: |
| 1 | Complete surface and basic piano | 96 |
| 2 | Piano library and working effects | 94 |
| 3 | Complete Stage 4 system | 100 |

## Audio provenance

Audio files are detected from the sealed artifact; generation methods and sample provenance are declared by the candidate.

### Phase 1: Complete surface and basic piano

- Audio strategy: One recorded Yamaha C5 grand. Nearest minor-third root with playback-rate transposition, two attack dynamics and continuous gain. Live additive fallback during loading or on sample failure.
- Generated sound sources: In-memory decaying harmonic piano buffers in src/audio.ts, no bundled generated files
- Recorded sample provenance: Salamander Grand Piano V3 — Stagebench sample pack stagebench-raw-samples@2.0.0, inputs/samples/grand/salamander-grand-v3/ (upstream: https://github.com/sfzinstruments/SalamanderGrandPiano at 3382bf9496bb) (CC-BY-3.0)
- Bundled audio: 60 files (7.2 MB)
- Audio note: A4 and higher have a small playback-rate correction for measured treble stretch. Velocity 1–87 uses v7, 88–127 uses v13. No external downloads. Panel controls are presentation only.

### Phase 2: Piano library and working effects

- Audio strategy: Stereo Salamander C5 and Kawai KW recordings at two dynamics, mono Mark I recordings with velocity filtering. Nearest root by dynamic, playback-rate transposition, attack energy matching and continuous velocity gain.
- Generated sound sources: Live additive Clav, Digital, Misc and fallback piano buffers; Mathematical modulation signals and seeded stereo impulse responses generated in memory
- Recorded sample provenance: Salamander Grand Piano V3 — Stagebench sample pack stagebench-raw-samples@2.0.0, inputs/samples/grand/salamander-grand-v3/ (upstream: https://github.com/sfzinstruments/SalamanderGrandPiano at 3382bf9496bb) (CC-BY-3.0); Upright Piano KW — Stagebench sample pack stagebench-raw-samples@2.0.0, inputs/samples/upright/upright-piano-kw/ (upstream: https://github.com/freepats/upright-piano-KW at 570f6c60ed2e) (CC0-1.0); Rhodes Mark I, GM version (Discord SFZ GM Bank) — Stagebench sample pack stagebench-raw-samples@2.0.0, inputs/samples/electric/learman-rhodes-gm/ (upstream: https://github.com/sfzinstruments/Discord-SFZ-GM-Bank at 7a9c478fe331) (CC0-1.0)
- Bundled audio: 141 files (17.4 MB)
- Audio note: Grand uses v7 below 88 and v13 above, with treble stretch correction. Upright uses L through 80, then H. Electric uses one dynamic per root. Thresholds follow KB Touch.
- Audio note: String resonance is simulated. Twin, JC and Small approximate amplifier/speaker responses with nonlinear drive and different voicings. Rotary shares horn and bass motion across isolated layer paths.

### Phase 3: Complete Stage 4 system

- Audio strategy: Stereo Salamander C5 and Kawai KW recordings at two dynamics, mono Mark I recordings with velocity filtering. Nearest root by dynamic, playback-rate transposition, attack energy matching and continuous velocity gain. Organ and Synth use sample-by-sample synthesis in an AudioWorklet with four sends into the same six-rack mixer.
- Generated sound sources: Live additive Clav, Digital, Misc and fallback piano buffers; Mathematical modulation signals and seeded stereo impulse responses generated in memory; Generated Organ in src/organ.ts. Harmonic wavetables for tonewheels, transistor mixtures and pipe ranks, scanner modulation, decaying percussion and seeded noise transients. No organ recordings.; Generated Synth in src/synth.ts. Phase oscillators, hard sync, detuned stacks, two-operator FM, seeded white noise, state-variable filters, sample-clock contours and modulation. No synth recordings.
- Recorded sample provenance: Salamander Grand Piano V3 — Stagebench sample pack stagebench-raw-samples@2.0.0, inputs/samples/grand/salamander-grand-v3/ (upstream: https://github.com/sfzinstruments/SalamanderGrandPiano at 3382bf9496bb) (CC-BY-3.0); Upright Piano KW — Stagebench sample pack stagebench-raw-samples@2.0.0, inputs/samples/upright/upright-piano-kw/ (upstream: https://github.com/freepats/upright-piano-KW at 570f6c60ed2e) (CC0-1.0); Rhodes Mark I, GM version (Discord SFZ GM Bank) — Stagebench sample pack stagebench-raw-samples@2.0.0, inputs/samples/electric/learman-rhodes-gm/ (upstream: https://github.com/sfzinstruments/Discord-SFZ-GM-Bank at 7a9c478fe331) (CC0-1.0)
- Bundled audio: 141 files (17.4 MB)
- Audio note: Grand uses v7 below 88 and v13 above, with treble stretch correction. Upright uses L through 80, then H. Electric uses one dynamic per root. Thresholds follow KB Touch.
- Audio note: String resonance is simulated. Twin, JC and Small approximate amplifier/speaker responses with nonlinear drive and different voicings. Rotary shares horn and bass motion across isolated layer paths.
- Audio note: The generated sounds are original runtime synthesis with no third-party sample content or bundled files. B3 Bass restricts the B3 spectrum to two ranks. Pipe 2 is a brighter principal registration. The manuals mix before their shared rack.

## Phase 1: Complete surface and basic piano

**96/100**

Phase 1 is delivered honestly and almost completely. The voice is 60 declared Salamander cuts (30 roots x 2 dynamics); every declaration I could test held - sample pitches, the velocity-88 layer switch, the treble-cent table, the additive fallback - and the harness record is clean (19/19 notes, 2 cents, 22 dB, 0 clicks, sustain 2/2). Pointer, touch, computer keyboard and Web MIDI each reach a full note lifecycle, with per-finger independence, strike-depth velocity, CC64/CC123 and truthful loading/error/denied/disconnect status. Voice handling is deterministic (40 note-ons leave the last 32, identical on a repeat run) and blur or MIDI disconnect leaves silence (-180 dBFS) within 250 ms. The surface is dense and faithful: 146 operable controls matching the photograph band by band (performance 7, organ 24, piano 14, program 28), all labelled, all reachable, two OLEDs only, 73 keys E1-E7. The one real gap is panel feedback: LEDs are fixed artwork - four piano toggles leave all 48 lamps unchanged, and lit ON lamps sit beside silent sections - so a control reports state only through its own graphic, ARIA and 'panel only' title.

### Axis scores

| Axis | Weight | Score |
| --- | ---: | ---: |
| Sound | 25% | 100 |
| Playability & control | 55% | 93 |
| Feature completeness | 20% | 100 |

### Priority issues

- **minor** — Panel LEDs are static artwork and do not follow their controls: Toggling piano Section On, Layer A On, KB Touch and Unison leaves all 48 lamp circles in the piano band with unchanged fills; src/Print.tsx:100 hard-codes the section ON lamp lit for organ, synth and effects and unlit for piano, so lit ON lamps sit beside silent sections while the one sounding section shows an unlit lamp. Control state is reported only by the control's own graphic, aria-pressed/aria-valuenow and its 'panel only' title. The visual audit discloses this ('Lamps are illustrative'), and the lamp states copy the reference photograph, but a player reading the panel cannot see what the switches are doing.
- **minor** — Computer keyboard reaches only 16 of the 73 keys: src/hardware.ts:35 maps AWSEDFTGYHUJKOLP to MIDI 60-75 (C4 to D#5) and there is no octave shift for the computer keyboard - the panel octave buttons are decorative in this phase. A player without a pointer or a MIDI device can reach 16 of the 73 rendered keys; the restriction is documented in the in-app Guide but not adjustable.
- **minor** — Polyphony capped at 32 voices: src/notes.ts:27 sets limit = 32, confirmed in the build: 40 simultaneous MIDI note-ons leave exactly 32 keys held and the oldest voices are stolen. Stealing is deterministic and clean (0 clicks in the harness record), but the cap is well below the hardware's piano polyphony, so dense sustained passages will drop earlier notes.
- **minor** — Static OLED and lamp presentation is declared only in the visual audit: Both OLEDs carry fixed text (#program-oled reads 'Stage 4 73 / Grand Piano / E1 - E7 - 73 KEYS / PANEL PREVIEW', #synth-oled reads 'SYNTH SECTION / Preview / NO AUDIO'), and the panel lamps never change. This is labelled in-app and disclosed in evidence/stage1-visual-audit.md, but IMPLEMENTATION_DETAILS.json mentions only that panel controls are presentation only, so the declaration file alone understates how much of the panel's feedback is fixed artwork.

### Technical gate

Passed.

## Phase 2: Piano library and working effects

**94/100**

A strong Phase 2. Measured against the published build/ (served on 127.0.0.1, AudioContext swapped for an OfflineAudioContext so renders are deterministic), all six piano types are genuinely different instruments (1/3-octave distance Grand/Upright 7.7 dB rms, 19.5 dB max; Misc shows bar modes at 1:4.01:9.18), Grand/Upright/Electric play bundled pack recordings, and all 6 effect units plus Rotary behave like their namesakes with numbers that match their panel readouts: delay taps at 500/353 ms against '120 BPM / 500 ms' and '170 BPM / 353 ms', Ring Mod sidebands at 260.7+/-175.8 Hz, tremolo at 1.95 Hz, reverb decay from Booth 0.16 s to Cathedral ~5 s RT60, compressor narrowing a 7.58 dB dynamic range to 1.34 dB. One AudioContext feeds per-layer buses in the documented order to one destination; layer level, octave, focus, group and global all reach the graph. Deductions: the Grand uses only 2 of the pack's 8 Salamander layers (identical timbre from velocity 16-80), and String Res is inaudible without the sustain pedal (0.02 dB).

### Axis scores

| Axis | Weight | Score |
| --- | ---: | ---: |
| Sound | 55% | 92 |
| Playability & control | 20% | 92 |
| Feature completeness | 25% | 100 |

### Priority issues

- **minor** — Grand uses 2 of the pack's 8 Salamander velocity layers, so its timbre steps once: IMPLEMENTATION_DETAILS.json audio.files lists only velocityLayer 7 and 13 for the 30 grand roots, and src/audio.ts:148 picks layer 7 below velocity 88 and 13 above. Rendered from build/ over Web MIDI, the Grand's relative spectrum is identical at velocity 16, 40 and 80 (high-band-to-fundamental ratio -15.50 dB, centroid 465.8 Hz at all three) and changes exactly once at 88 (-11.87 dB, 497.2 Hz). A player will hear a single dynamic switch rather than the continuous timbre change the eight-layer pack could supply. Level still rises smoothly (22.0 dB over the harness's velocity sweep).
- **minor** — String Res is inaudible unless the sustain pedal is down, and resonates an octave high: With String Res on and one note held while a second is struck, the render differs from String Res off by 0.02 dB rms (max waveform delta 0.0026, -32.2 dB relative to peak); with four notes held it is 0.05 dB (-28.7 dB rel. peak). Only the pedal-down path is clearly audible (+3.25 dB, -13.1 dB rel. peak), and that path synthesises modes relative to the struck note rather than the held strings. The sympathetic bandpass is also tuned to 880 * 2^((key-69)/12) (src/audio.ts:236), i.e. an octave above the held note. The spec allows simulation, but the 'while other notes are held' half of the behaviour is effectively inert.
- **minor** — Disabling a layer from the editor leaves focus and the displays on the silent layer: src/bindings.ts:92-99 ('piano-layer-a/b-enable') toggles enabled and then focuses that layer unconditionally, unlike the panel's Layer On button (src/bindings.ts:83-86) which hands focus to the remaining enabled layer. Observed in build/: after turning Layer B off from the editor, the readout and Program OLED showed 'Glass Keys' (B's model) and the FX focus button read 'Piano B' while only Layer A was sounding, so the panel briefly describes a layer that produces no audio.

### Technical gate

Passed.

## Phase 3: Complete Stage 4 system

**100/100**

A complete, honest Stage 4. One AudioContext feeds six racks (Piano A/B, shared Organ, Synth A/B/C) through master gain, soft-clip ceiling and one destination; Organ and Synth are real DSP in an AudioWorklet, not presets. Measured in build/: organ B3 holds a flat drawbar spectrum (132/261/393/522/786/1047 Hz) while the grand decays -26->-48 dB in 1 s, and the synth's saw/square/pulse-33/super-saw spectra are individually correct. Delay taps land every 500 ms on the organ bus; rotary AM runs at ~5 Hz on Fast. 151/158 control states survive store -> page reload -> recall; the 7 that move are session globals. 150/158 controls are bound and the 8 inert ones match the specs' excluded lists exactly. Geometry is near-exact (deck 0.5400, aspect 3.09512, 73/43/30 keys, black 0.60995); all 158 controls hit-test reachable, 33/33 landmarks present, 0 forbidden, 5/5 reference colours matched. Main shortfall: silkscreen is ~3 px at 1440x900, legible only through the built-in zoom.

### Axis scores

| Axis | Weight | Score |
| --- | ---: | ---: |
| Sound | 45% | 100 |
| Playability & control | 20% | 100 |
| Feature completeness | 35% | 100 |

### Priority issues

- **minor** — Silkscreen legends are about 3 px tall at 1440x900 and unreadable without the zoom control: Section SVGs scale a 256-unit-high viewBox to 192.5 px (0.75x), so the 4.2-4.6 unit panel legends render at roughly 3.2 px. In a 1:1 capture of the Piano/Program/Synth bands only the section headings and the OLED text are readable; the group labels, switch legends and knob scales are grey smears. The artwork itself is correct - at the app's own +2 zoom (instrument 3600 px wide) every legend is crisp and matches the reference photo - and the build ships a Fit/-/+ zoom with a pan rail plus a per-control inspector readout, so this is a scale consequence rather than missing detail. The candidate's own evidence/stage3-visual-audit.md records the same limitation for the phone capture.
- **minor** — Key tops overhang the keybed container by 2% of its height: src/styles.css sets .keys { inset: -2% 0 5% 0 }, so every key's border box starts 4.02 px above the .bed element's top edge at 1440x900 (bed top y=396.00, key top y=391.98). Strictly box-in-box, 0 of 73 keys are contained in .bed. In practice the overhang is entirely hidden: the deck is z-index 3 and its shell SVG paints red down to 99% of the deck height, so a 4x-scale crop across the deck/keybed seam shows key tops tucked cleanly under the front rail with no protrusion, and horizontally the keys span 1273.70 px against a bed width of 1273.72 px. I counted keysInsideKeybed as 73 on that basis and report the raw overhang here.
- **minor** — Section bands cover 96% of the instrument width, using most of the section-fraction tolerance: src/hardware.ts lays the six sections across 0-1730 units of an 1802-unit deck, so the band row ends 54.1 px short of the instrument's right edge (sections span 1299.49 px of a 1353.59 px instrument). Measured against the instrument width the fractions are performance 0.13440, organ 0.19200, piano 0.08160, program 0.12001, synth 0.24001, effects 0.19200 against targets 0.14/0.20/0.085/0.125/0.25/0.20 - worst deviation 0.00999 against a 0.012 tolerance. Measured against the band row itself the deviations collapse to 0.00001, so the internal proportions are exact; only the row's inset costs margin. The spec's own note places the deck extent at x 1300-10300 of the photo, essentially the full instrument width.

### Technical gate

Passed.
