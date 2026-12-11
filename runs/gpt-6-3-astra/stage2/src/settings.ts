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
function chain() {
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
export function defaults() {
  return {
    on: true,
    master: 94,
    bend: 50,
    parts: layers.map(layer),
    focus: 0 as Layer,
    effects: true,
    preview: '',
    shift: false,
    lastTap: null as number | null,
    target: 0 as Layer,
    group: false,
    global: { delay: false, compressor: false, reverb: false },
    // Shared edits leave the independent sounds intact for ungrouping.
    grouped: chain(),
    common: chain(),
    clock: 120,
    rotor: { on: true, drive: 17, fast: false, stop: false },
  }
}
export type Patch = ReturnType<typeof defaults>
export function settings<K extends Unit>(p: Patch, i: Layer, unit: K): Chain[K] {
  return (
    Object.hasOwn(p.global, unit) && p.global[unit as Global] ? p.common : p.group ? p.grouped : p.parts[i].fx
  )[unit]
}
export const division = (v: number) => [0.125, 0.25, 1 / 3, 0.5, 1, 1.5, 2][Math.round(v * 0.06)]
export const echoSeconds = (p: Patch, d: Chain['delay']) =>
  d.sync ? (60 / p.clock) * division(d.division) : 60 / d.bpm
export const midHz = (value: number) => 200 * 40 ** (value / 100)
