#!/usr/bin/env node
// Cuts the bundled sample sets from the raw recordings in the sample pack.
//
//   node scripts/build-samples.mjs [--pack ../inputs/samples] [--only upright,tine]
//
// For every recording it finds the onset, trims the lead-in, shortens the tail with a fade, and
// encodes Ogg Vorbis. Nothing is pitch-shifted, layered or looped, so every output file is a plain
// cut of one recording. Level and tuning are *measured* here and applied at playback, from
// src/audio/sets/<set>.json. Loop points the author published are carried over to that file too.
//
// It also rewrites `audio.files` in IMPLEMENTATION_DETAILS.json so the declaration cannot drift.
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)
const argument = (name, fallback) => (process.argv.includes(`--${name}`) ? process.argv[process.argv.indexOf(`--${name}`) + 1] : fallback)
const PACK = path.resolve(argument('pack', '../inputs/samples'))
const RATE = 48000
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const noteName = (midi) => `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`
const midiOf = (name) => NAMES.indexOf(name.slice(0, -1)) + 12 * (Number(name.at(-1)) + 1)
const GRAND = 'grand/salamander-grand-v3/Samples'
const SULLIVAN = 'electric/greg-sullivan-e-pianos'
const PIPES = 'organ/vcsl-pipe-organ/Aerophones/Edge-blown Aerophones/Pipe Organ'
/** Both registrations sound an octave above the key in their file names, so the root is the pitch that is heard. */
const pipe = (pattern) => (name) => { const m = pattern.exec(name); return m && { root: midiOf(m[1]) + 12, layer: 'open' } }

/**
 * layers: recorded dynamics used and the highest MIDI velocity each one covers.
 * find: reads root and layer from a file name, or returns null to leave the recording out.
 */
const SETS = [
  {
    id: 'grand', instrument: 'Salamander Grand Piano V3', source: GRAND, channels: 2, rate: 48000, quality: 5, core: 'v10', shareCents: true, reach: 45,
    layers: [{ id: 'v4', maxVelocity: 48 }, { id: 'v7', maxVelocity: 70 }, { id: 'v10', maxVelocity: 98 }, { id: 'v16', maxVelocity: 127 }],
    seconds: (midi) => 12 - (Math.min(96, midi) - 21) * (8.5 / 75),
    find: (name) => { const m = /^([A-G]#?\d)(v4|v7|v10|v16)\.flac$/.exec(name); return m && { root: midiOf(m[1]), layer: m[2] } },
  },
  {
    id: 'electric-grand', instrument: 'Yamaha CP80 electric grand', source: `${SULLIVAN}/CP80/Samples`, channels: 1, rate: 44100, quality: 7, core: 'MP',
    layers: [{ id: 'PP', maxVelocity: 49 }, { id: 'MP', maxVelocity: 81 }, { id: 'F', maxVelocity: 103 }, { id: 'FF', maxVelocity: 127 }],
    seconds: (midi) => 9 - (Math.min(96, midi) - 21) * (6 / 75),
    find: (name) => { const m = /^(\d+)-[A-G]#?\d-(PP|MP|FF|F)\.flac$/.exec(name); return m && { root: Number(m[1]), layer: m[2] } },
  },
  {
    // The two dynamics are close in level as published, because the author normalized every file; the
    // keyboard balance is therefore taken from the grand.
    id: 'upright', instrument: 'Kawai upright piano', source: 'upright/upright-piano-kw/samples', channels: 2, rate: 44100, quality: 5, core: 'vH', balance: 'grand',
    layers: [{ id: 'vL', maxVelocity: 80 }, { id: 'vH', maxVelocity: 127 }],
    seconds: (midi) => 10 - (Math.min(96, midi) - 21) * (6.5 / 75),
    find: (name) => {
      const m = /^([A-G]#?\d)(vL|vH)\.flac$/.exec(name)
      // Roots in minor thirds; the B recordings only stand in where the matching C or A is missing.
      return m && (!name.startsWith('B') || name === 'B2vH.flac' || name === 'B3vH.flac') ? { root: midiOf(m[1]), layer: m[2] } : null
    },
  },
  {
    // One recorded dynamic, already shortened and looped by its author. The loop needs an uncut tail.
    id: 'tine', instrument: 'Rhodes Mark I Stage 73', source: 'electric/learman-rhodes-gm/Discord GM/Melodic/005-Electric Piano 1', channels: 1, rate: 44100, quality: 6, core: 'one',
    layers: [{ id: 'one', maxVelocity: 127 }], loops: '005-Electric Piano 1.sfz',
    seconds: () => Infinity,
    find: (name) => { const m = /^A_(\d+)__.*\.wav$/.exec(name); return m && { root: Number(m[1]), layer: 'one' } },
  },
  {
    id: 'reed', instrument: 'Hohner Pianet T', source: `${SULLIVAN}/Pianet T/Samples`, channels: 1, rate: 44100, quality: 6, core: 'FF',
    layers: [{ id: 'P', maxVelocity: 82 }, { id: 'FF', maxVelocity: 127 }],
    seconds: (midi) => 10 - (Math.min(88, midi) - 29) * (6 / 59),
    find: (name) => { const m = /^(\d+)_[A-G]#?\d_(P|FF)\.flac$/.exec(name); return m && { root: Number(m[1]), layer: m[2] } },
  },
  // Steady tones, cut before the pipe is let go. The app loops them in memory; the files stay plain cuts.
  {
    id: 'pipe-flute', instrument: 'Pipe organ, quiet registration', source: `${PIPES}/Quiet`, channels: 2, rate: 44100, quality: 3, core: 'open', steady: true, reach: 45,
    layers: [{ id: 'open', maxVelocity: 127 }], seconds: () => 6,
    // C1 and F#1 were recorded so faintly that bringing them up to level would mostly bring up noise.
    find: (name) => (/_(C1|F#1)_/.test(name) ? null : pipe(/^NT5_Man3Quiet_([A-G]#?\d)_rr1\.wav$/)(name)),
  },
  {
    id: 'pipe-principal', instrument: 'Pipe organ, loud registration', source: `${PIPES}/Loud`, channels: 2, rate: 44100, quality: 3, core: 'open', steady: true, reach: 45,
    layers: [{ id: 'open', maxVelocity: 127 }], seconds: () => 6, find: pipe(/^Rode_Man3Open_([A-G]#?\d)\.wav$/),
  },
]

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
const measureCents = (signal, from, midi, reach) => {
  const partial = midi < 40 ? 2 : 1
  const target = 440 * 2 ** ((midi - 69) / 12) * partial
  const start = Math.round((from + 0.08) * RATE)
  const length = Math.min(signal.length - start, Math.round(RATE * (midi > 90 ? 0.6 : 2)))
  let best = { cents: 0, power: -1 }
  for (let cents = -reach; cents <= reach; cents += 1) {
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

/** Loop points in seconds from the `smpl` chunk of a WAV file. */
const readLoop = (file) => {
  const data = fs.readFileSync(file)
  let rate = 0
  for (let at = 12; at < data.length - 8;) {
    const size = data.readUInt32LE(at + 4)
    const id = data.toString('latin1', at, at + 4)
    if (id === 'fmt ') rate = data.readUInt32LE(at + 12)
    if (id === 'smpl') return { start: data.readUInt32LE(at + 52) / rate, end: (data.readUInt32LE(at + 56) + 1) / rate }
    at += 8 + size + (size % 2)
  }
  throw new Error(`${file}: no loop`)
}
/** The author's hold and decay times for the looped part, per root. */
const readEnvelopes = (file) => new Map([...fs.readFileSync(file, 'utf8').matchAll(/pitch_keycenter=(\d+) ampeg_hold=([\d.]+) ampeg_decay=([\d.]+)/g)]
  .map(([, root, hold, decay]) => [Number(root), { hold: Number(hold), decay: Number(decay) }]))

const round = (value, digits = 1) => Number(value.toFixed(digits))
/** Level across the keyboard, smoothed so that neighbouring roots do not jump. */
const smoothed = (points) => (midi) => {
  let sum = 0
  let weight = 0
  for (const point of points) {
    const w = Math.exp(-(((point.root - midi) / 9) ** 2))
    sum += point.level * w
    weight += w
  }
  return sum / weight
}
const inParallel = async (items, work) => {
  const queue = [...items]
  await Promise.all(Array.from({ length: Math.min(6, os.availableParallelism()) }, async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await work(item)
  }))
}

// Every set is balanced against the grand, so changing the piano type does not change the loudness.
const grandLevels = []
await inParallel(Array.from({ length: 30 }, (_, i) => 21 + i * 3), async (root) => {
  const signal = await decode(path.join(PACK, GRAND, `${noteName(root)}v10.flac`))
  grandLevels.push({ root, level: rmsDb(signal, findOnset(signal), 0.5) })
})
const grandCurve = smoothed(grandLevels)
const middle = (curve) => [48, 54, 60, 66, 72].reduce((sum, midi) => sum + curve(midi), 0) / 5

const details = JSON.parse(fs.readFileSync('IMPLEMENTATION_DETAILS.json', 'utf8'))
const only = argument('only', null)?.split(',')
for (const set of SETS) {
  if (only && !only.includes(set.id)) continue
  const out = `public/samples/${set.id}`
  fs.rmSync(out, { recursive: true, force: true })
  fs.mkdirSync(out, { recursive: true })
  const envelopes = set.loops && readEnvelopes(path.join(PACK, path.dirname(set.source), set.loops))
  const recordings = fs.readdirSync(path.join(PACK, set.source)).flatMap((name) => {
    const found = set.find(name)
    return found ? [{ ...found, name }] : []
  })
  const cuts = []
  await inParallel(recordings, async ({ root, layer, name }) => {
    const source = path.join(PACK, set.source, name)
    const signal = await decode(source)
    const onset = findOnset(signal)
    const seconds = Math.min(round(set.seconds(root)), Math.floor((signal.length / RATE - onset) * 100) / 100)
    const fade = set.loops || set.steady ? 0 : round(seconds * 0.4, 2)
    const file = `${noteName(root).replace('#', 's')}-${layer}.ogg`
    const length = set.loops ? [] : ['-t', String(seconds)]
    const fades = ['afade=t=in:d=0.001', ...(fade ? [`afade=t=out:st=${(seconds - fade).toFixed(3)}:d=${fade}`] : [])]
    await run('ffmpeg', [
      '-v', 'error', '-y', '-ss', onset.toFixed(5), '-i', source, ...length, '-af', fades.join(','),
      '-ac', String(set.channels), '-ar', String(set.rate), '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact',
      '-c:a', 'libvorbis', '-q:a', String(set.quality), path.join(out, file),
    ])
    let loop
    if (set.loops) {
      const points = readLoop(source)
      loop = { start: round(points.start - onset, 6), end: round(points.end - onset, 6), ...envelopes.get(root) }
    }
    cuts.push({ root, layer, name, file, onset, seconds, fade, loop, level: set.steady ? rmsDb(signal, onset + 1, 4) : rmsDb(signal, onset, 0.5), cents: measureCents(signal, onset, root, set.reach ?? 90) })
  })
  const order = (layer) => set.layers.findIndex(({ id }) => id === layer)
  cuts.sort((a, b) => a.root - b.root || order(a.layer) - order(b.layer))
  if (set.shareCents) for (const cut of cuts) cut.cents = cuts.find((other) => other.root === cut.root && other.layer === set.core).cents

  const own = smoothed(cuts.filter(({ layer }) => layer === set.core))
  const target = set.steady ? () => -26 : set.balance === 'grand' || set.id === 'grand' ? grandCurve : (midi) => own(midi) - middle(own) + middle(grandCurve)
  const samples = cuts.map((cut) => ({
    root: cut.root, layer: cut.layer, file: cut.file, seconds: cut.seconds,
    gainDb: round(target(cut.root) - cut.level), tuneCents: -cut.cents, ...(cut.loop && { loop: cut.loop }),
  }))
  fs.mkdirSync('src/audio/sets', { recursive: true })
  fs.writeFileSync(`src/audio/sets/${set.id}.json`, `${JSON.stringify({ instrument: set.instrument, layers: set.layers, coreLayer: set.core, samples }, null, 1)}\n`)

  const kilohertz = set.rate === 48000 ? '48 kHz' : '44.1 kHz'
  details.audio.files = [
    ...details.audio.files.filter((entry) => !entry.path.startsWith(`${out}/`)),
    ...cuts.map((cut) => ({
      path: `${out}/${cut.file}`, origin: 'pack', packFile: `${set.source}/${cut.name}`,
      processing: `${(cut.onset * 1000).toFixed(1)} ms lead-in trimmed, ${set.loops ? 'kept to its end' : `${cut.seconds} s kept`}, 1 ms fade-in, ` +
        `${cut.fade ? `fade-out over the last ${cut.fade} s, ` : ''}${set.channels === 2 ? 'stereo' : 'mono'}, ${kilohertz}, Ogg Vorbis q${set.quality}; no level or pitch change in the file` +
        `${set.loops ? '. The author\'s loop points are applied at playback, not in the file' : ''}`,
      root: cut.root, layer: cut.layer,
    })),
  ]
  const spread = (pick) => { const values = samples.map(pick); return `${Math.min(...values)}..${Math.max(...values)}` }
  console.log(set.id, cuts.length, 'files, gain', spread((s) => s.gainDb), 'dB, tune', spread((s) => s.tuneCents), 'cents, length', spread((s) => s.seconds), 's')
}
fs.writeFileSync('IMPLEMENTATION_DETAILS.json', `${JSON.stringify(details, null, 2)}\n`)
