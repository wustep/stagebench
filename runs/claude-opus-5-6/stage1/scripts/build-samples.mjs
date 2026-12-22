#!/usr/bin/env node
// Cuts the bundled grand-piano sample set from the raw recordings in the sample pack.
//
//   node scripts/build-samples.mjs [pack directory, default ../inputs/samples]
//
// For every root note and dynamic layer it finds the hammer onset, trims the lead-in,
// shortens the tail with a fade, and encodes Ogg Vorbis. Nothing is pitch-shifted, layered or
// looped, so every output file is a plain cut of one recording. Level and tuning are *measured*
// here and applied at playback, from src/audio/grand-manifest.json.
//
// It also rewrites `audio.files` in IMPLEMENTATION_DETAILS.json so the declaration cannot drift.
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)

const PACK = path.resolve(process.argv[2] ?? '../inputs/samples')
const SOURCE = 'grand/salamander-grand-v3/Samples'
const OUT = 'public/samples/grand'
const RATE = 48000

/** Recorded dynamics used, and the highest MIDI velocity each one covers. */
const LAYERS = [
  { id: 'v4', maxVelocity: 48 },
  { id: 'v7', maxVelocity: 70 },
  { id: 'v10', maxVelocity: 98 },
  { id: 'v16', maxVelocity: 127 },
]
const REFERENCE_LAYER = 'v10'
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const noteName = (midi) => `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`
const ROOTS = Array.from({ length: 30 }, (_, i) => 21 + i * 3)

const decode = async (file) => {
  const { stdout: raw } = await run('ffmpeg', ['-v', 'error', '-i', file, '-ac', '2', '-ar', String(RATE), '-f', 'f32le', '-'], {
    maxBuffer: 1 << 30, encoding: 'buffer',
  })
  const samples = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength))
  const mono = new Float32Array(samples.length / 2)
  for (let i = 0; i < mono.length; i++) mono[i] = (samples[2 * i] + samples[2 * i + 1]) / 2
  return mono
}

/** First moment the signal reaches 4% of its early peak, less 2 ms so the attack itself is kept. */
const findOnset = (signal) => {
  let peak = 0
  for (let i = 0; i < Math.min(signal.length, RATE); i++) peak = Math.max(peak, Math.abs(signal[i]))
  let i = 0
  while (Math.abs(signal[i]) < peak * 0.04) i++
  return Math.max(0, i / RATE - 0.002)
}

const rmsDb = (signal, from, seconds) => {
  const start = Math.round(from * RATE)
  const end = Math.min(signal.length, start + Math.round(seconds * RATE))
  let sum = 0
  for (let i = start; i < end; i++) sum += signal[i] ** 2
  return 10 * Math.log10(sum / (end - start) + 1e-12)
}

/** Cents between the strongest low partial and equal temperament (A4 = 440 Hz). */
const measureCents = (signal, from, midi) => {
  const partial = midi < 40 ? 2 : 1
  const target = 440 * 2 ** ((midi - 69) / 12) * partial
  const start = Math.round((from + 0.08) * RATE)
  const length = Math.min(signal.length - start, Math.round(RATE * (midi > 90 ? 0.6 : 2)))
  let best = { cents: 0, power: -1 }
  for (let cents = -45; cents <= 45; cents += 1) {
    const w = (2 * Math.PI * target * 2 ** (cents / 1200)) / RATE
    let re = 0
    let im = 0
    for (let i = 0; i < length; i++) {
      const hann = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / length)
      re += signal[start + i] * hann * Math.cos(w * i)
      im += signal[start + i] * hann * Math.sin(w * i)
    }
    const power = re * re + im * im
    if (power > best.power) best = { cents, power }
  }
  return best.cents
}

const lengthFor = (midi) => Math.round((12 - (Math.min(96, midi) - 21) * (8.5 / 75)) * 10) / 10

fs.rmSync(OUT, { recursive: true, force: true })
fs.mkdirSync(OUT, { recursive: true })
const cuts = []
const cutRoot = async (midi) => {
  const own = []
  let cents = 0
  for (const layer of [...LAYERS].sort((a) => (a.id === REFERENCE_LAYER ? -1 : 1))) {
    const packFile = `${SOURCE}/${noteName(midi)}${layer.id}.flac`
    const source = path.join(PACK, packFile)
    const signal = await decode(source)
    const onset = findOnset(signal)
    if (layer.id === REFERENCE_LAYER) cents = measureCents(signal, onset, midi)
    const seconds = Math.min(lengthFor(midi), Math.floor((signal.length / RATE - onset) * 100) / 100)
    const fade = Math.round(seconds * 40) / 100
    const file = `${noteName(midi).replace('#', 's')}-${layer.id}.ogg`
    await run('ffmpeg', [
      '-v', 'error', '-y', '-ss', onset.toFixed(5), '-i', source, '-t', String(seconds),
      '-af', `afade=t=in:d=0.001,afade=t=out:st=${(seconds - fade).toFixed(3)}:d=${fade}`,
      '-ac', '2', '-ar', String(RATE), '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact',
      '-c:a', 'libvorbis', '-q:a', '5', path.join(OUT, file),
    ])
    own.push({ midi, layer: layer.id, file, packFile, onset, seconds, fade, level: rmsDb(signal, onset, 0.5), cents })
  }
  cuts.push(...own)
  console.log(noteName(midi), 'cents', cents, own.map((c) => `${c.layer} ${c.level.toFixed(1)}dB @${(c.onset * 1000).toFixed(0)}ms`).join('  '))
}
const queue = [...ROOTS]
await Promise.all(
  Array.from({ length: Math.min(6, os.availableParallelism()) }, async () => {
    for (let midi = queue.shift(); midi !== undefined; midi = queue.shift()) await cutRoot(midi)
  }),
)
cuts.sort((a, b) => a.midi - b.midi || LAYERS.findIndex((l) => l.id === a.layer) - LAYERS.findIndex((l) => l.id === b.layer))

// Level target per root: the reference layer smoothed across the keyboard, so neighbouring roots
// do not jump. Every layer is matched to it; playback then applies one continuous velocity curve.
const reference = ROOTS.map((midi) => cuts.find((c) => c.midi === midi && c.layer === REFERENCE_LAYER).level)
const smooth = reference.map((_, i) => {
  let sum = 0
  let weight = 0
  for (let j = 0; j < reference.length; j++) {
    const w = Math.exp(-(((i - j) / 3) ** 2))
    sum += reference[j] * w
    weight += w
  }
  return sum / weight
})
const round1 = (value) => Math.round(value * 10) / 10
const manifest = {
  instrument: 'Salamander Grand Piano V3',
  layers: LAYERS,
  coreLayer: REFERENCE_LAYER,
  samples: cuts.map((c) => ({
    root: c.midi, layer: c.layer, file: c.file, seconds: c.seconds,
    gainDb: round1(smooth[ROOTS.indexOf(c.midi)] - c.level), tuneCents: -c.cents,
  })),
}
fs.writeFileSync('src/audio/grand-manifest.json', `${JSON.stringify(manifest, null, 1)}\n`)

const details = JSON.parse(fs.readFileSync('IMPLEMENTATION_DETAILS.json', 'utf8'))
details.audio.files = cuts.map((c) => ({
  path: `${OUT}/${c.file}`,
  origin: 'pack',
  packFile: c.packFile,
  processing: `${(c.onset * 1000).toFixed(1)} ms lead-in trimmed, ${c.seconds} s kept, 1 ms fade-in, fade-out over the last ${c.fade} s, stereo, 48 kHz, Ogg Vorbis q5; no level or pitch change in the file`,
}))
fs.writeFileSync('IMPLEMENTATION_DETAILS.json', `${JSON.stringify(details, null, 2)}\n`)
