/** The programs the instrument ships with: each is the default with a few changes. */
import { LIVE_COUNT, PROGRAM_COUNT } from './programs'
import { layerFlags } from './scenes'
import {
  type Bank,
  type Chain,
  defaultProgram,
  organLayer,
  type OrganLayer,
  type Program,
  type ProgramData,
  type SynthLayer,
  WAVEFORMS,
  type Waveform,
} from './sound'

type Edit = (data: Mutable) => void

/** A program under construction. */
type Mutable = {
  -readonly [K in keyof ProgramData]: ProgramData[K] extends object ? Draft<ProgramData[K]> : ProgramData[K]
}
type Draft<T> = { -readonly [K in keyof T]: T[K] extends object ? Draft<T[K]> : T[K] }

const wave = (name: Waveform) => WAVEFORMS.indexOf(name)

function build(name: string, ...edits: Edit[]): Program {
  const data = structuredClone(defaultProgram()) as unknown as Mutable
  data.scene.other = []
  for (const edit of edits) edit(data)
  // Unless a program says otherwise, Scene II starts as a copy of Scene I.
  if (!data.scene.other.length) data.scene.other = layerFlags(data as unknown as ProgramData)
  return { name, data: data as unknown as ProgramData }
}

const piano =
  (index: 0 | 1, patch: Partial<Draft<ProgramData['piano']['layers'][0]>>): Edit =>
  (d) => {
    Object.assign(d.piano.layers[index]!, patch)
  }

const effect =
  <U extends keyof Chain>(bus: number, unit: U, patch: Partial<Chain[U]>): Edit =>
  (d) => {
    Object.assign(d.fx.chains[bus]![unit] as object, { on: true }, patch)
  }

const noPiano: Edit = (d) => {
  d.piano.on = false
}

const organ =
  (index: 0 | 1, patch: Partial<OrganLayer>): Edit =>
  (d) => {
    d.organ.on = true
    d.focus = 'organ'
    d.organ.layers[index] = { ...organLayer(true, 7), ...d.organ.layers[index], on: true, ...patch } as never
  }

interface SynthPatch extends Partial<Omit<SynthLayer, 'oscEnv' | 'filter' | 'amp' | 'lfo' | 'voice' | 'arp'>> {
  oscEnv?: Partial<SynthLayer['oscEnv']>
  filter?: Partial<SynthLayer['filter']>
  amp?: Partial<SynthLayer['amp']>
  lfo?: Partial<SynthLayer['lfo']>
  voice?: Partial<SynthLayer['voice']>
  arp?: Partial<SynthLayer['arp']>
}

const synth =
  (index: 0 | 1 | 2, { oscEnv, filter, amp, lfo, voice, arp, ...rest }: SynthPatch): Edit =>
  (d) => {
    d.synth.on = true
    d.focus = 'synth'
    const layer = d.synth.layers[index]!
    Object.assign(layer, { on: true }, rest)
    Object.assign(layer.oscEnv, oscEnv)
    Object.assign(layer.filter, filter)
    Object.assign(layer.amp, amp)
    Object.assign(layer.lfo, lfo)
    Object.assign(layer.voice, voice)
    Object.assign(layer.arp, arp)
  }

const split =
  (note: number, width = 0): Edit =>
  (d) => {
    d.split.on = true
    d.split.points[1] = { on: true, note, width }
  }

const FACTORY: readonly (() => Program)[] = [
  () => build('Grand Concert'),
  () =>
    build(
      'Tine Stack',
      piano(0, { type: 2, timbre: { acoustic: 0, electric: 4 } }),
      effect(0, 'mod2', { type: 0, amount: 4, rate: 4 }),
      effect(0, 'reverb', { type: 2, mix: 3 }),
    ),
  () =>
    build(
      'B3 Rock',
      noPiano,
      organ(0, { drawbars: [8, 8, 8, 4, 0, 0, 0, 0, 3], vib: true }),
      (d) => {
        d.organ.percussion = { on: true, soft: false, fast: true, third: true }
        d.rotary.drive = 4
        // Scene II: the grand under the organ.
        d.scene.other = [true, false, true, false, false, false, false]
      },
      effect(2, 'reverb', { type: 2, mix: 2.5 }),
    ),
  () =>
    build(
      'Bass & Keys Split',
      split(60, 6),
      organ(0, { model: 5, drawbars: [8, 0, 7, 0, 0, 0, 0, 0, 0], zone: [0, 0], level: 9 }),
      piano(0, { zone: [1, 3], type: 2 }),
      (d) => {
        d.rotary.organ = false
        d.focus = 'piano'
      },
    ),
  () =>
    build(
      'Super Saw Lead',
      noPiano,
      synth(0, {
        wave: wave('Super Saw'),
        oscCtrl: 5,
        filter: { type: 1, freq: 6.5, res: 3, envAmount: 2, d: 6 },
        voice: { mode: 2, glide: 3, vibrato: 1 },
        amp: { r: 3.5 },
      }),
      effect(3, 'delay', { tempo: 4, mix: 2.5, feedback: 4 }),
      effect(3, 'reverb', { type: 4, mix: 3 }),
    ),
  () =>
    build(
      'Piano & Pad',
      synth(0, {
        wave: wave('Multi Saw'),
        oscCtrl: 4,
        level: 6,
        filter: { type: 0, freq: 5, res: 2, envAmount: 1 },
        amp: { a: 4.5, r: 6 },
      }),
      effect(3, 'reverb', { type: 5, mix: 4.5 }),
      (d) => {
        d.focus = 'piano'
        // Scene II: the grand without the pad.
        d.scene.other = [true, false, false, false, false, false, false]
      },
    ),
  () =>
    build(
      'Vox Continental',
      noPiano,
      organ(0, { model: 1, drawbars: [6, 8, 7, 5, 0, 3, 0, 0, 5], vib: true }),
      (d) => {
        d.organ.vibType = 4
        d.rotary.organ = false
      },
      effect(2, 'reverb', { type: 0, mix: 3 }),
    ),
  () =>
    build(
      'Farf Beat',
      noPiano,
      organ(0, { model: 2, drawbars: [0, 8, 8, 8, 0, 8, 0, 0, 0], vib: true }),
      (d) => {
        d.organ.vibType = 2
        d.rotary.organ = false
      },
      effect(2, 'reverb', { type: 2, mix: 3.5 }),
    ),
  () =>
    build(
      'Pipe Cathedral',
      noPiano,
      organ(0, { model: 3, drawbars: [8, 4, 8, 6, 3, 5, 0, 3, 2] }),
      (d) => {
        d.rotary.organ = false
      },
      effect(2, 'reverb', { type: 5, mix: 5 }),
    ),
  () =>
    build(
      'Pulse Arp',
      noPiano,
      synth(0, {
        wave: wave('Pulse 33'),
        filter: { type: 0, freq: 4, res: 6, envAmount: 4, d: 4 },
        amp: { d: 4.5, r: 3 },
        arp: { run: true, hold: true, sync: true, rate: 7, range: 4, direction: 2 },
      }),
      effect(3, 'delay', { tempo: 4, mix: 3, feedback: 5, sync: true }),
    ),
  () =>
    build(
      'Sync Glide Lead',
      noPiano,
      synth(0, {
        wave: wave('Sync Saw'),
        level: 6.5,
        oscCtrl: 3,
        oscEnv: { amount: 6, d: 6 },
        filter: { type: 0, freq: 7, res: 2, envAmount: 1 },
        voice: { mode: 1, glide: 5, priority: 0 },
      }),
      effect(3, 'amp', { model: 2, drive: 3 }),
    ),
  () =>
    build(
      'FM Bells',
      noPiano,
      synth(0, {
        wave: wave('FM 2-op'),
        oscCtrl: 3,
        oscEnv: { amount: 4, d: 5.5 },
        filter: { type: 1, freq: 8.5, res: 1, envAmount: 0 },
        amp: { d: 6.5, r: 5.5 },
        coarse: 12,
      }),
      effect(3, 'reverb', { type: 4, mix: 4 }),
    ),
  () =>
    build(
      'Upright & Strings',
      piano(0, { type: 1, zone: [0, 3] }),
      split(60, 12),
      synth(0, {
        wave: wave('Multi Saw 8ve'),
        zone: [1, 3],
        level: 6,
        filter: { type: 1, freq: 6, res: 1, envAmount: 0 },
        amp: { a: 5, r: 5.5 },
      }),
      (d) => {
        d.focus = 'piano'
      },
    ),
  () =>
    build(
      'Wheel Morph Demo',
      noPiano,
      organ(0, { drawbars: [8, 8, 8, 0, 0, 0, 0, 0, 0] }),
      synth(0, { wave: wave('Saw'), level: 5, filter: { type: 0, freq: 3, res: 4, envAmount: 1 } }),
      (d) => {
        d.morph.wheel = { 'synth.0.freq': 8, 'rotary.speed': 1, 'organ.0.bar.8': 8, 'organ.0.bar.5': 6 }
      },
    ),
]

export const FACTORY_COUNT = FACTORY.length

/** A fresh factory bank; unused slots hold the plain grand under "Init" names. */
export function factoryBank(): Bank {
  const programs = Array.from(
    { length: PROGRAM_COUNT },
    (_, i) => FACTORY[i]?.() ?? build(`Init ${Math.floor(i / 8) + 1}.${(i % 8) + 1}`),
  )
  const live = Array.from({ length: LIVE_COUNT }, (_, i) => ({ ...programs[i]!, name: `Live ${i + 1}` }))
  return { programs, live, liveMode: false, slot: 0, liveSlot: 0, undo: null }
}
