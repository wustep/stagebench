import { organPart, synthPart, zones } from './sections'
export const layers = [0, 1] as const
export type Layer = (typeof layers)[number]
export const types = ['Grand', 'Upright', 'Electric', 'Clav', 'Digital', 'Misc']
export const models = ['Salamander C5', 'Kawai KW', 'Mark I 73', 'Wire Clav', 'Glass Keys', 'Rosewood Bars']
export const touches = ['Heavy', 'Medium', 'Light']
export const tones = ['Off', 'Soft', 'Mid', 'Bright', 'Dyno 1', 'Dyno 2']
export const mod1Names = ['A-Pan', 'Tremolo', 'Ring Mod', 'A-Wah', 'Wah', 'Pump']
export const mod2Names = ['Chorus', 'Flanger', 'Phaser', 'Vibe', 'Ensemble', 'Spin']
export const amps = ['EQ only', 'Twin', 'JC', 'Small', 'LP24 Filter', 'HP24 Filter', 'To Rotary']
export const spaces = ['Room', 'Booth', 'Spring', 'Stage', 'Hall', 'Cathedral']
export const colors = ['Neutral', 'Bright', 'Dark']
export const filters = ['Off', 'LP', 'HP', 'BP']
export const units = ['mod1', 'mod2', 'delay', 'ampEq', 'compressor', 'reverb'] as const
export type Unit = (typeof units)[number]
export const shared = ['delay', 'compressor', 'reverb'] as const
export type Global = (typeof shared)[number]
export function chain() {
  return {
    mod1: { on: false, type: 0, rate: 24, amount: 62, sync: false },
    mod2: { on: false, type: 0, rate: 60, amount: 40 },
    delay: { on: false, bpm: 120, feedback: 53, mix: 33, filter: 0, sync: false, division: 67 },
    ampEq: { on: false, type: 0, drive: 33, bass: 64, mid: 67, freq: 50, treble: 50 },
    compressor: { on: false, amount: 48, fast: false },
    reverb: { on: false, type: 0, color: 0, mix: 35 },
  }
}
export type Chain = ReturnType<typeof chain>
function layer(i: Layer) {
  return {
    enabled: !i,
    level: i ? 53 : 96,
    octave: 0,
    zone: zones(),
    type: i ? 2 : 0,
    touch: 1,
    comp: 0,
    tone: 0,
    unison: 0,
    soft: false,
    res: false,
    sustain: true,
    stick: false,
    fx: chain(),
  }
}
export type Part = ReturnType<typeof layer>
export const buses = [0, 1, 2, 3, 4, 5] as const
export type Bus = (typeof buses)[number]
export type Source = 'wheel' | 'pedal'
export type Assignment = { key: string; source: Source; end: number }
export function session() {
  return {
    master: 94,
    bend: 50,
    wheel: 20,
    pedal: 0,
    shift: false,
    lastTap: null as number | null,
    slot: 0,
    dirty: false,
    menu: '',
    synthMenu: 'Waveform',
    store: '',
    naming: '',
    list: false,
    assign: '' as Source | '',
    taps: [] as number[],
    solo: false,
    dial: 45,
    modelDial: 45,
    ranges: {} as Record<string, [number, number]>,
    notice: '',
    speed: null as number | null,
  }
}
export function defaults() {
  return {
    on: true,
    ...session(),
    name: 'Concert Grand',
    organ: { on: false, focus: 0, sustain: false, stick: false, parts: [0, 1].map(organPart), fx: chain() },
    synth: {
      on: false,
      focus: 0,
      sustain: true,
      stick: true,
      parts: [0, 1, 2].map((i) => ({ ...synthPart(i), fx: chain() })),
      group: false,
      grouped: chain(),
    },
    scene: 0,
    alternate: [true, false, true, true, false, true, false, true, false, false],
    split: false,
    points: [48, 60, 72].map((note, i) => ({ note, on: i === 1, width: 0 })),
    morphs: [] as Assignment[],
    transpose: 0,
    transposing: false,
    kbSync: false,

    parts: layers.map(layer),
    focus: 0 as Layer,
    effects: true,

    target: 0 as Bus,
    group: false,
    global: { delay: false, compressor: false, reverb: false },
    // Shared edits leave the independent sounds intact for ungrouping.
    grouped: chain(),
    common: chain(),
    clock: 120,
    rotor: { organ: false, on: true, drive: 17, fast: false, stop: false },
  }
}
export type Patch = ReturnType<typeof defaults>
export function settings<K extends Unit>(p: Patch, i: Bus, unit: K): Chain[K] {
  return (Object.hasOwn(p.global, unit) && p.global[unit as Global] ? p.common : privateChain(p, i))[unit]
}
export const division = (v: number) => [0.125, 0.25, 1 / 3, 0.5, 1, 1.5, 2][Math.round(v * 0.06)]
export const echoSeconds = (p: Patch, d: Chain['delay']) =>
  d.sync ? (60 / p.clock) * division(d.division) : 60 / d.bpm
export const midHz = (value: number) => 200 * 40 ** (value / 100)

export function privateChain(p: Patch, i: Bus) {
  if (i === 2) return p.organ.fx
  if (i >= 3) return p.synth.group ? p.synth.grouped : p.synth.parts[i - 3].fx
  return p.group ? p.grouped : p.parts[i].fx
}
export function activeBus(p: Patch, i: Bus) {
  return i === 2
    ? p.organ.on && p.organ.parts.some((a) => a.enabled)
    : i >= 3
      ? p.synth.on && p.synth.parts[i - 3].enabled
      : p.on && p.parts[i].enabled
}
export const transpose = (p: Patch) => (p.transposing ? p.transpose : 0)
export function sceneFlags(p: Patch) {
  return [
    p.on,
    p.organ.on,
    p.synth.on,
    ...[...p.parts, ...p.organ.parts, ...p.synth.parts].map((a) => a.enabled),
  ]
}
export function switchScene(p: Patch) {
  const old = sceneFlags(p)
  ;[p.on, p.organ.on, p.synth.on] = p.alternate
  ;[...p.parts, ...p.organ.parts, ...p.synth.parts].forEach(
    (part, i) => (part.enabled = p.alternate[i + 3]),
  )
  p.alternate = old
  p.scene = 1 - p.scene
}
export const positions = [36, 41, 48, 53, 60, 65, 72, 77, 84, 89, 96]
export const splitNotes = positions.map((n) => (n % 12 ? 'F' : 'C') + (Math.floor(n / 12) - 1))
export const activePoints = (p: Patch) => (p.split ? p.points.filter((a) => a.on) : [])
export function zoneGain(p: Patch, zone: ReturnType<typeof zones>, midi: number) {
  const points = activePoints(p)
  if (!points.length) return 1
  function above(i: number) {
    const point = points[i]
    return point.width
      ? Math.max(0, Math.min(1, 0.5 + (midi - point.note) / (2 * point.width)))
      : Number(midi >= point.note)
  }
  const low = Math.min(zone.from, points.length)
  return (low ? above(low - 1) : 1) * (zone.to >= points.length ? 1 : 1 - above(zone.to))
}

export function location(index: number) {
  return index >= 32 ? 'Live ' + (index - 31) : Math.floor(index / 8) + 1 + '.' + ((index % 8) + 1)
}
