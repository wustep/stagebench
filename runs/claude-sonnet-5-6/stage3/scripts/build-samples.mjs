// Cuts the bundled sample sets from the raw recordings in inputs/samples/ and
// writes the zone table and IMPLEMENTATION_DETAILS.json.
//
//   node scripts/build-samples.mjs      (run from candidate/; needs ffmpeg)
//
// Each output file is a cut of exactly one recording: lead-in trimmed to the
// hammer onset, shortened, faded, gained by one fixed amount and re-encoded.
// Pitch and timing are never altered. Loudness and tuning are *measured* here
// and corrected at playback time (see src/audio/voice.ts).
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const PACK = path.resolve('../inputs/samples')
const OUT = 'public/samples'
const RATE = 44100

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const noteName = (midi) => `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`
const midiOf = (name) => {
  const [, letter, octave] = /^([A-G]#?)(\d)$/.exec(name)
  return NAMES.indexOf(letter) + (Number(octave) + 1) * 12
}

function decodeMono(file, seconds) {
  const raw = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', file, '-t', String(seconds), '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'],
    { maxBuffer: 1 << 28 },
  )
  return new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4)
}

function onsetSeconds(samples) {
  let peak = 0
  for (const v of samples) peak = Math.max(peak, Math.abs(v))
  const threshold = peak * 0.03
  const index = samples.findIndex((v) => Math.abs(v) >= threshold)
  return Math.max(0, index / RATE - 0.0015)
}

function rmsDb(samples, from, to) {
  const a = Math.floor(from * RATE)
  const b = Math.min(samples.length, Math.floor(to * RATE))
  let sum = 0
  for (let i = a; i < b; i += 1) sum += samples[i] * samples[i]
  return 10 * Math.log10(sum / Math.max(1, b - a) + 1e-20)
}

// Magnitude of one frequency in a Hann-windowed segment.
function magnitude(segment, freq) {
  const step = (2 * Math.PI * freq) / RATE
  let re = 0
  let im = 0
  for (let i = 0; i < segment.length; i += 1) {
    re += segment[i] * Math.cos(step * i)
    im -= segment[i] * Math.sin(step * i)
  }
  return Math.hypot(re, im)
}

// Offset in cents of the recorded fundamental from equal temperament, from a
// search within +/-60 cents of the nominal pitch.
function centsOffset(samples, midi) {
  const nominal = 440 * 2 ** ((midi - 69) / 12)
  const length = Math.min(samples.length - Math.floor(0.08 * RATE), Math.floor(RATE * (midi < 48 ? 2 : 1)))
  const start = Math.floor(0.08 * RATE)
  const segment = new Float64Array(length)
  for (let i = 0; i < length; i += 1) {
    segment[i] = samples[start + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (length - 1)))
  }
  // Low strings have a weak fundamental; measure their second partial instead.
  const partial = midi < 45 ? 2 : 1
  let best = 0
  let bestCents = 0
  for (let cents = -60; cents <= 60; cents += 1) {
    const value = magnitude(segment, nominal * partial * 2 ** (cents / 1200))
    if (value > best) {
      best = value
      bestCents = cents
    }
  }
  return bestCents
}

const median = (values) => {
  const s = [...values].sort((a, b) => a - b)
  return Math.round((s[Math.floor((s.length - 1) / 2)] + s[Math.ceil((s.length - 1) / 2)]) / 2)
}

/** Encodes one recording as a trimmed, faded Ogg Vorbis cut. */
function cutOgg(packFile, output, { seconds, gainDb, quality }) {
  const input = path.join(PACK, packFile)
  const start = onsetSeconds(decodeMono(input, 3))
  const source = Number(
    execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', input]).toString(),
  )
  const length = Math.min(seconds, Number((source - start - 0.01).toFixed(3)))
  const fade = length * 0.35
  execFileSync('ffmpeg', [
    '-v', 'error', '-y', '-i', input,
    '-af', `atrim=start=${start.toFixed(4)}:duration=${length},asetpts=PTS-STARTPTS,afade=t=out:st=${(length - fade).toFixed(3)}:d=${fade.toFixed(3)},volume=${gainDb}dB`,
    '-ar', String(RATE), '-c:a', 'libvorbis', '-q:a', String(quality),
    '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact',
    output,
  ])
  return `lead-in trimmed at ${Math.round(start * 1000)} ms, cut to ${length} s, ${fade.toFixed(1)} s fade-out, ${gainDb >= 0 ? '+' : ''}${gainDb} dB, ${RATE / 1000} kHz, Ogg Vorbis q${quality}`
}

const declared = []
const models = {}
const outputName = (name) => name.replaceAll('#', 's').replaceAll(' ', '-')

/** Cuts a list of {root, layer, packFile, cents?} and records their zones. */
function buildModel(id, entries, { seconds, gainDb = 0, quality = 4 }) {
  const dir = `${OUT}/${id}`
  fs.mkdirSync(dir, { recursive: true })
  const zones = []
  const tunings = new Map()
  for (const entry of entries) {
    const name = `${outputName(path.basename(entry.packFile, '.flac'))}.ogg`
    const output = `${dir}/${name}`
    const processing = cutOgg(entry.packFile, output, { seconds: seconds(entry.root), gainDb, quality })
    const cut = decodeMono(output, 3)
    zones.push({ root: entry.root, layer: entry.layer, url: `samples/${id}/${name}`, rmsDb: Number(rmsDb(cut, 0, 0.35).toFixed(2)) })
    const list = tunings.get(entry.root) ?? []
    list.push(entry.cents ?? centsOffset(cut, entry.root))
    tunings.set(entry.root, list)
    declared.push({ path: output, origin: 'pack', packFile: entry.packFile, processing })
  }
  // One tuning figure per root (the median of its layers). A figure at the edge
  // of the search range is a failed measurement, not a tuning.
  for (const zone of zones) {
    const cents = median(tunings.get(zone.root))
    zone.cents = Math.abs(cents) >= 55 ? 0 : cents
  }
  models[id] = zones.sort((a, b) => a.root - b.root || a.layer - b.layer)
  console.log(id, zones.length, 'zones; cents', [...tunings].map(([r, c]) => `${noteName(r)}:${median(c)}`).join(' '))
}

/** Regions of an SFZ file, with group opcodes applied. */
function sfzRegions(file) {
  const text = fs.readFileSync(file, 'utf8').replace(/\/\/.*$/gm, '').replaceAll('$EXT', 'flac')
  const regions = []
  let group = {}
  let target = null
  for (const token of text.split(/(<\w+>)/)) {
    if (token.startsWith('<')) {
      target = token
      continue
    }
    const opcodes = {}
    for (const m of token.matchAll(/(\w+)=((?:(?!\s+\w+=)[^\n\r])+)/g)) opcodes[m[1]] = m[2].trim()
    if (target === '<group>' || target === '<master>') group = opcodes
    else if (target === '<region>') regions.push({ ...group, ...opcodes })
  }
  return regions
}

fs.rmSync(OUT, { recursive: true, force: true })

// Grand: Salamander, every minor third across the keybed, four dynamics.
const grandEntries = []
for (let midi = 27; midi <= 102; midi += 3) {
  for (const layer of [3, 7, 10, 13]) {
    grandEntries.push({ root: midi, layer, packFile: `grand/salamander-grand-v3/Samples/${noteName(midi)}v${layer}.flac` })
  }
}
buildModel('grand', grandEntries, { seconds: (m) => (m < 48 ? 8 : m < 72 ? 6.5 : m < 90 ? 4.5 : 2.5), gainDb: 2 })

// Upright: Kawai, soft (layer 5) and loud (layer 12) wherever recorded.
const uprightDir = 'upright/upright-piano-kw/samples'
const upright = fs
  .readdirSync(path.join(PACK, uprightDir))
  .map((f) => /^([A-G]#?\d)v([LH])\.flac$/.exec(f))
  .filter(Boolean)
  .map((m) => ({ root: midiOf(m[1]), layer: m[2] === 'L' ? 5 : 12, packFile: `${uprightDir}/${m[0]}` }))
  .filter((e) => e.root >= 24 && e.root <= 103)
  .sort((a, b) => a.root - b.root || a.layer - b.layer)
buildModel('upright', upright, { seconds: (m) => (m < 48 ? 6 : m < 72 ? 5 : m < 90 ? 3.5 : 2), gainDb: 0 })

// Reed pianos and the electric grand: Greg Sullivan's sets, mapped as in their SFZ.
function sullivan(folder, sfz, layers) {
  const base = `electric/greg-sullivan-e-pianos/${folder}`
  const seen = new Set()
  const entries = []
  for (const region of sfzRegions(path.join(PACK, base, sfz))) {
    if (!region.sample || region.trigger === 'release') continue
    const file = region.sample.replace(/^.*[\\/]/, '')
    const layer = layers(file, region)
    if (layer === undefined || seen.has(file)) continue
    seen.add(file)
    entries.push({ root: Number(region.pitch_keycenter), layer, packFile: `${base}/Samples/${file}` })
  }
  return entries.sort((a, b) => a.root - b.root || a.layer - b.layer)
}
const DYNAMICS = { pp: 3, mp: 7, f: 10, ff: 13 }
buildModel(
  'wurlitzer',
  sullivan('Wurlitzer EP200', 'Wurlitzer EP200.sfz', (f) => DYNAMICS[/(pp|mp|ff|f)\.flac$/i.exec(f)?.[1]?.toLowerCase()]),
  { seconds: (m) => (m < 60 ? 6 : m < 84 ? 4 : 2.5), quality: 4 },
)
buildModel(
  'cp80',
  sullivan('CP80', 'CP80.sfz', (f) => DYNAMICS[/-(PP|MP|FF|F)\.flac$/.exec(f)?.[1]?.toLowerCase()]),
  { seconds: (m) => (m < 48 ? 7 : m < 72 ? 5.5 : m < 90 ? 3.5 : 2), quality: 4 },
)

// Rhodes: one dynamic per root, shortened and looped by its author. Kept
// lossless (FLAC) so the loop points stay sample accurate.
{
  const base = 'electric/learman-rhodes-gm/Discord GM/Melodic/005-Electric Piano 1'
  const dir = `${OUT}/rhodes`
  fs.mkdirSync(dir, { recursive: true })
  const zones = []
  for (const file of fs.readdirSync(path.join(PACK, base)).filter((f) => f.endsWith('.wav')).sort()) {
    const input = path.join(PACK, base, file)
    const wav = fs.readFileSync(input)
    const smpl = wav.indexOf('smpl')
    const loopStart = wav.readUInt32LE(smpl + 8 + 36 + 8)
    const loopEnd = wav.readUInt32LE(smpl + 8 + 36 + 12) + 1
    const root = Number(/^A_(\d+)/.exec(file)[1])
    const trim = Math.min(loopStart, Math.round(onsetSeconds(decodeMono(input, 1)) * RATE))
    const name = `${noteName(root).replace('#', 's')}.flac`
    const output = `${dir}/${name}`
    execFileSync('ffmpeg', [
      '-v', 'error', '-y', '-i', input,
      '-af', `atrim=start_sample=${trim},asetpts=PTS-STARTPTS`,
      '-c:a', 'flac', '-sample_fmt', 's16', '-compression_level', '12',
      '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact',
      output,
    ])
    const cut = decodeMono(output, 3)
    zones.push({
      root,
      layer: 8,
      url: `samples/rhodes/${name}`,
      rmsDb: Number(rmsDb(cut, 0, 0.35).toFixed(2)),
      cents: centsOffset(cut, root),
      loopStart: Number(((loopStart - trim) / RATE).toFixed(6)),
      loopEnd: Number(((loopEnd - trim) / RATE).toFixed(6)),
    })
    declared.push({
      path: output,
      origin: 'pack',
      packFile: `${base}/${file}`,
      processing: `lead-in of ${Math.round((trim / RATE) * 1000)} ms trimmed, losslessly re-encoded as FLAC; the author's sustain loop is played at runtime`,
    })
  }
  models.rhodes = zones.sort((a, b) => a.root - b.root)
  console.log('rhodes', zones.length)
}

const table = Object.entries(models)
  .map(
    ([id, zones]) =>
      `  ${id}: [\n${zones
        .map((z) => {
          const loop = z.loopEnd ? `, loopStart: ${z.loopStart}, loopEnd: ${z.loopEnd}` : ''
          return `    { root: ${z.root}, layer: ${z.layer}, url: '${z.url}', rmsDb: ${z.rmsDb}, cents: ${z.cents}${loop} },`
        })
        .join('\n')}\n  ],`,
  )
  .join('\n')
fs.writeFileSync(
  'src/audio/sampleMap.generated.ts',
  `// Written by scripts/build-samples.mjs. Do not edit by hand.
import type { SampleZone } from './types'

export const SAMPLE_ZONES = {
${table}
} satisfies Record<string, readonly SampleZone[]>
`,
)

const sources = JSON.parse(fs.readFileSync(path.join(PACK, 'sample-sources.json'), 'utf8')).sampleSources
const used = ['salamander-grand-v3', 'upright-piano-kw', 'greg-sullivan-e-pianos', 'learman-rhodes-gm']
const generated = (name, description) => ({ name, description })
fs.writeFileSync(
  'IMPLEMENTATION_DETAILS.json',
  `${JSON.stringify(
    {
      $schema: 'https://stagebench.local/schemas/implementation-details.schema.json',
      version: 1,
      phase: 3,
      audio: {
        strategy:
          'One AudioContext. Piano: six types on two layers; Grand, Upright and Electric are recorded sample sets (Salamander Grand V3; Upright Piano KW; Rhodes Mark I, Wurlitzer EP200 and, as a second Grand model, Yamaha CP80), Clav, Digital and Misc are synthesized at run time. Organ (B3, B3 Bass, Vox, Farf, Pipe 1, Pipe 2) and the three-layer Synth are synthesized entirely by the app; no organ or synth audio file is bundled and the pack\'s pipe-organ recordings are not used. Six effect buses (two piano, one organ, three synth), each with Mod 1, Mod 2, Delay, Amp/EQ/Filter, Compressor and Reverb, an optional shared Rotary, one master gain and soft-knee limiter.',
        generatedSources: [
          generated('Tonewheel, transistor and pipe organ', 'src/audio/organ.ts: additive synthesis with periodic waves per model and drawbar registration, synthesized percussion, key click and pipe chiff, delay-line vibrato/chorus. Not recordings.'),
          generated('Synth oscillators and noise', 'src/audio/synthVoice.ts: oscillators, periodic waves, FM, computed white noise and envelopes built from Web Audio nodes at run time. Not recordings.'),
          generated('Clavinet and harpsichord', 'src/audio/synth.ts: plucked-string (Karplus-Strong) synthesis rendered into buffers at run time. Not recordings.'),
          generated('Digital pianos', 'src/audio/synth.ts: two-operator FM and additive synthesis rendered into buffers at run time. Not recordings.'),
          generated('Marimba and vibraphone', 'src/audio/synth.ts: modal (struck-bar) synthesis rendered into buffers at run time. Not recordings.'),
          generated('Reverb impulse responses', 'src/audio/effects/reverb.ts: seeded, filtered, decaying noise (and dispersive echoes for Spring) computed at run time. Not recordings of rooms.'),
          generated('Fallback tone', 'src/audio/voice.ts: oscillators with a decaying envelope, used while or if a sample set is unavailable. Not a recording.'),
        ],
        sampleSources: sources.filter((s) => used.includes(s.id)),
        files: declared,
        notes: [
          'Files are cuts of single recordings; nothing is pitch-shifted, time-stretched or layered on disk. Tuning and loudness are measured by the build script and compensated at playback.',
          'Attribution for the CC BY sources is shown in the app under "About & credits".',
          'Organ and synth sound is generated at run time; the pipe-organ recordings in the pack are not used.',
        ],
      },
    },
    null,
    2,
  )}\n`,
)
const size = (dir) =>
  fs.readdirSync(dir, { recursive: true }).reduce((n, f) => {
    const s = fs.statSync(path.join(dir, f))
    return s.isFile() ? n + s.size : n
  }, 0)
console.log(`${declared.length} files, ${(size(OUT) / 1e6).toFixed(1)} MB`)
