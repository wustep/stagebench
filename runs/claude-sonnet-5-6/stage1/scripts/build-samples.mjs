// Cuts the bundled grand piano set from the raw recordings in inputs/samples/.
//
//   node scripts/build-samples.mjs      (run from candidate/; needs ffmpeg)
//
// Each output file is a cut of exactly one recording: lead-in trimmed to the
// hammer onset, shortened, faded, gained by one fixed amount and re-encoded.
// Pitch and timing are never altered. Loudness and tuning are *measured* here
// and corrected at playback time (see src/audio/sampler.ts).
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const PACK = path.resolve('../inputs/samples')
const SOURCE_DIR = 'grand/salamander-grand-v3/Samples'
const OUT_DIR = 'public/samples/grand'
const RATE = 44100
const GAIN_DB = 2
const QUALITY = 4

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const noteName = (midi) => `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`

// Every minor third covering the E1..E7 keybed, so no key is shifted by more
// than one semitone. MIDI notes outside the keybed use the nearest root.
const ROOTS = []
for (let midi = 27; midi <= 102; midi += 3) ROOTS.push(midi)
const LAYERS = [3, 7, 10, 13]

const lengthFor = (midi) => (midi < 48 ? 8 : midi < 72 ? 6.5 : midi < 90 ? 4.5 : 2.5)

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

fs.rmSync(OUT_DIR, { recursive: true, force: true })
fs.mkdirSync(OUT_DIR, { recursive: true })

const zones = []
const declared = []
for (const root of ROOTS) {
  const tunings = []
  for (const layer of LAYERS) {
    const name = `${noteName(root)}v${layer}`
    const packFile = `${SOURCE_DIR}/${name}.flac`
    const input = path.join(PACK, packFile)
    const start = onsetSeconds(decodeMono(input, 3))
    const seconds = lengthFor(root)
    const fade = seconds * 0.35
    const outName = `${name.replace('#', 's')}.ogg`
    const output = path.join(OUT_DIR, outName)
    execFileSync('ffmpeg', [
      '-v', 'error', '-y', '-i', input,
      '-af', `atrim=start=${start.toFixed(4)}:duration=${seconds},asetpts=PTS-STARTPTS,afade=t=out:st=${(seconds - fade).toFixed(3)}:d=${fade.toFixed(3)},volume=${GAIN_DB}dB`,
      '-ar', String(RATE), '-c:a', 'libvorbis', '-q:a', String(QUALITY),
      '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact',
      output,
    ])
    const cut = decodeMono(output, 3)
    zones.push({ root, layer, url: `samples/grand/${outName}`, rmsDb: Number(rmsDb(cut, 0, 0.35).toFixed(2)) })
    tunings.push(centsOffset(cut, root))
    declared.push({
      path: `${OUT_DIR}/${outName}`,
      origin: 'pack',
      packFile,
      processing: `lead-in trimmed at ${Math.round(start * 1000)} ms, cut to ${seconds} s, ${fade.toFixed(1)} s fade-out, +${GAIN_DB} dB, resampled to 44.1 kHz stereo, Ogg Vorbis q${QUALITY}`,
    })
  }
  // One tuning figure per root (the median of its layers).
  tunings.sort((a, b) => a - b)
  const cents = Math.round((tunings[1] + tunings[2]) / 2)
  for (const zone of zones) if (zone.root === root) zone.cents = cents
  console.log(noteName(root), cents, tunings.join(' '))
}

const table = zones
  .map((z) => `  { root: ${z.root}, layer: ${z.layer}, url: '${z.url}', rmsDb: ${z.rmsDb}, cents: ${z.cents} },`)
  .join('\n')
fs.writeFileSync(
  'src/audio/sampleMap.generated.ts',
  `// Written by scripts/build-samples.mjs. Do not edit by hand.
import type { SampleZone } from './types'

export const GRAND_ZONES: readonly SampleZone[] = [
${table}
]
`,
)

const sources = JSON.parse(fs.readFileSync(path.join(PACK, 'sample-sources.json'), 'utf8')).sampleSources
fs.writeFileSync(
  'IMPLEMENTATION_DETAILS.json',
  `${JSON.stringify(
    {
      $schema: 'https://stagebench.local/schemas/implementation-details.schema.json',
      version: 1,
      phase: 1,
      audio: {
        strategy:
          'One grand piano voice: recorded Salamander Grand Piano V3 samples (every minor third, four velocity layers) played through Web Audio with velocity-dependent gain and brightness, damper release and sustain. While samples load, or if they fail, a clearly labelled synthesized tone (sine partials, not a recording) is used instead.',
        generatedSources: [
          {
            name: 'Fallback tone',
            description:
              'Live Web Audio synthesis in src/audio/sampler.ts (oscillators with a decaying envelope). Not a recording; no file is bundled.',
          },
        ],
        sampleSources: sources.filter((s) => s.id === 'salamander-grand-v3'),
        files: declared,
        notes: [
          'Files are cuts of single recordings. Tuning and loudness differences are measured by the build script and compensated at playback, not baked into the files.',
          'Attribution is shown in the app under "About & credits".',
          'Every panel control is decorative in this phase.',
        ],
      },
    },
    null,
    2,
  )}\n`,
)
const bytes = fs.readdirSync(OUT_DIR).reduce((n, f) => n + fs.statSync(path.join(OUT_DIR, f)).size, 0)
console.log(`${zones.length} files, ${(bytes / 1e6).toFixed(1)} MB`)
