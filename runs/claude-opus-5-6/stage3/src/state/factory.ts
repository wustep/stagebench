import { FM_PARTIALS, editSynth, editSynthLayer, plainSynth, type SynthLayer, type SynthLayerId } from './synth'
import { editOrgan, editOrganLayer, type OrganLayer, type OrganLayerId } from './organ'
import { editFx, editLayer, editPiano, initialProgram, type ChainId, type FxChain, type LayerId, type PianoLayer, type ProgramSound, type SoundState } from './sound'
import { LIVE_SLOTS, PROGRAMS, locationName, programSound, toggleScene, type Library, type Program } from './programs'
import type { SplitState } from './keyboard'

type Edit = (state: SoundState) => SoundState

const piano = (id: LayerId, change: Partial<PianoLayer> = {}, model = 0): Edit => (state) => {
  const old = state.piano.layers[id]
  const type = change.type ?? old.type
  return editLayer(state, { on: true, ...change, models: { ...old.models, [type]: model } }, id)
}
const pianoOff: Edit = (state) => editPiano(state, { on: false })
const organ = (id: OrganLayerId, change: Partial<OrganLayer>): Edit => (state) => editFocus(editOrganLayer(editOrgan(state, { on: true, sustPed: true }), { on: true, ...change }, id), 'organ')
const editFocus = (state: SoundState, focus: ChainId) => editFx(state, { focus })
type Deep<T> = { [K in keyof T]?: T[K] extends object ? Partial<T[K]> : T[K] }
/** A synth layer: the plain starting sound with some settings changed. */
const synth = (id: SynthLayerId, { on = true, ...change }: Deep<SynthLayer>): Edit => (state) => {
  const old = state.synth.layers[id]
  const base = plainSynth(old)
  const layer = Object.fromEntries(Object.entries(base).map(([key, value]) => {
    const next = change[key as keyof typeof change]
    return [key, next === undefined ? value : typeof value === 'object' && !Array.isArray(value) ? { ...value, ...(next as object) } : next]
  })) as unknown as SynthLayer
  return editSynthLayer(editSynth(state, { on: true }), { ...layer, on }, id)
}
const fx = (id: ChainId, change: Deep<FxChain>): Edit => (state) => {
  const chain = state.fx.chains[id]
  const next = Object.fromEntries(Object.entries(chain).map(([unit, settings]) => {
    const edit = change[unit as keyof FxChain]
    return [unit, edit ? { ...settings, on: true, ...edit } : settings]
  })) as unknown as FxChain
  return editFx(state, { chains: { ...state.fx.chains, [id]: next } })
}
const rotary = (change: Partial<SoundState['rotary']>): Edit => (state) => ({ ...state, rotary: { ...state.rotary, ...change } })
const morph = (source: 'wheel' | 'pedal', ends: Record<string, number>): Edit => (state) => ({ ...state, morph: { ...state.morph, [source]: ends } })
const split = (points: Partial<SplitState['points']>): Edit => (state) => ({ ...state, split: { on: true, points: { ...state.split.points, ...points } } })
const clock = (bpm: number): Edit => (state) => ({ ...state, clock: bpm })
const focus = (chain: ChainId): Edit => (state) => editFocus(state, chain)
/** Runs `edits` on the second scene only. */
const sceneTwo = (...edits: Edit[]): Edit => (state) => toggleScene(edits.reduce((next, edit) => edit(next), toggleScene(state)))

const sine = (partial: number) => FM_PARTIALS.indexOf(partial as (typeof FM_PARTIALS)[number])

/** Bank order. The first is what the instrument wakes up with, so it must stay the plain grand piano. */
const FACTORY: ReadonlyArray<readonly [name: string, ...edits: Edit[]]> = [
  ['Concert Grand'],
  ['Jazz Organ', pianoOff, organ('A', { drawbars: [8, 8, 8, 0, 0, 0, 0, 0, 0], level: 8 }), rotary({ organ: true, drive: 3 }),
    (state) => editOrgan(state, { percussion: { on: true, soft: false, fast: true, third: true, poly: false }, sustPed: false }),
    morph('wheel', { 'rotary.speed': 1, 'organ.A.drawbar.8': 6 })],
  ['Tine Chorus', piano('A', { type: 'Electric' }), fx('pianoA', { mod2: { type: 'Chorus', rate: 5, amount: 5 }, reverb: { type: 'Room', mix: 2.5 } })],
  ['Grand + Strings', piano('A', { level: 8.8 }),
    synth('A', { wave: 'Super Saw', oscCtrl: 3, level: 5.6, filter: { freq: 6.6, tracking: 1 }, ampEnv: { attack: 44, release: 44, velocity: 0 } }),
    fx('synthA', { reverb: { type: 'Hall', mix: 4 } }), fx('pianoA', { reverb: { type: 'Hall', mix: 2 } }), morph('pedal', { 'synth.A.level': 0 }), focus('pianoA')],
  ['Bass | Piano', split({ mid: { position: 3, crossfade: 0 } }), piano('A', { zones: [2, 3] }),
    synth('A', { wave: 'Saw', octave: 0, coarse: -12, level: 8, zones: [0, 1], filter: { freq: 3.4, res: 3, type: 'LP24' }, filterEnv: { amount: 4, decay: 30 }, voice: { mode: 'Mono', priority: 'Low', unison: 0 } })],
  ['Pulse Arp', pianoOff, clock(122),
    synth('A', { wave: 'Pulse 33', level: 9.4, filter: { freq: 5, res: 4, tracking: 2 }, filterEnv: { amount: 4, decay: 26 }, ampEnv: { decay: 40, release: 14 }, arp: { run: true, mode: 'Arp', rate: 8.6, sync: true, range: 3.8, direction: 'Up/Down' } }),
    fx('synthA', { delay: { sync: true, rate: 3.6, feedback: 4, mix: 2.6, pingPong: true, filter: 'LP' } }), morph('wheel', { 'synth.A.filter-frequency': 8.5 }), focus('synthA')],
  ['Wheel Lead', pianoOff,
    synth('A', { wave: 'Sync Saw', oscCtrl: 3, level: 10, filter: { freq: 7.8, tracking: 2, res: 2 }, oscEnv: { amount: 3, decay: 34 }, voice: { mode: 'Legato', glide: 3, priority: 'High' }, vibrato: { mode: 'Wheel', amount: 6, rate: 5.6 } }),
    fx('synthA', { delay: { ms: 380, feedback: 3, mix: 2 }, reverb: { type: 'Stage', mix: 2.4 } }), morph('wheel', { 'synth.A.osc-control': 7 }), focus('synthA')],
  ['Pipes', pianoOff, organ('B', { model: 'Pipe 2', drawbars: [6, 0, 8, 7, 0, 6, 0, 4, 4], vibrato: false, level: 6.4 }),
    organ('A', { model: 'Pipe 1', drawbars: [6, 0, 8, 5, 0, 0, 0, 0, 0], vibrato: false, level: 7.6 }), fx('organ', { reverb: { type: 'Cathedral', mix: 4 } }),
    (state) => editOrgan(state, { focus: 'A' })],
  ['Continental', pianoOff, organ('A', { model: 'Vox', drawbars: [6, 8, 6, 4, 4, 0, 6, 0, 5], level: 7.4 }), fx('organ', { amp: { type: 'JC', drive: 2 }, reverb: { type: 'Spring', mix: 2 } })],
  ['Compact Buzz', pianoOff, organ('A', { model: 'Farf', drawbars: [0, 8, 8, 0, 0, 8, 0, 8, 0], level: 7 }), fx('organ', { amp: { type: 'Twin', drive: 4 }, reverb: { type: 'Spring', mix: 2.6 } })],
  ['Clav Wah', piano('A', { type: 'Clav' }, 2), fx('pianoA', { mod1: { type: 'A-Wah', rate: 5, amount: 6 }, comp: { amount: 4 } })],
  ['Gated Pad', pianoOff, clock(112),
    synth('A', { wave: 'Multi Saw 8ve', oscCtrl: 4, level: 7, filter: { freq: 5.6, res: 2 }, ampEnv: { attack: 16, release: 34, velocity: 0 }, arp: { run: true, mode: 'Gate', rate: 8.6, sync: true, range: 7 } }),
    synth('B', { wave: 'Triangle', level: 5.5, ampEnv: { attack: 40, release: 44, velocity: 0 } }), fx('synthA', { reverb: { type: 'Hall', mix: 4 } }), focus('synthA')],
  ['FM Bells', pianoOff,
    synth('A', { wave: 'FM 2-op', partial: sine(7), oscCtrl: 1.4, level: 7.8, oscEnv: { amount: 3.4, decay: 34, velocity: true }, ampEnv: { decay: 50, release: 42, velocity: 2 } }),
    fx('synthA', { mod2: { type: 'Chorus', rate: 4, amount: 3 }, reverb: { type: 'Cathedral', mix: 3.6 } }), focus('synthA')],
  ['Lead | Organ', split({ mid: { position: 6, crossfade: 6 } }), pianoOff,
    organ('A', { zones: [0, 1], drawbars: [8, 0, 8, 5, 0, 3, 0, 0, 2], level: 7 }), rotary({ organ: true }),
    synth('A', { wave: 'Super Square', oscCtrl: 3, level: 6.6, zones: [2, 3], filter: { freq: 7, tracking: 2 }, voice: { mode: 'Legato', glide: 2.6 } }), fx('synthA', { delay: { ms: 320, feedback: 3, mix: 2 } })],
  ['Two Scenes', organ('A', { drawbars: [8, 6, 8, 6, 4, 4, 2, 2, 4], level: 7 }), (state) => editOrgan(state, { on: false }), rotary({ organ: true, fast: true }),
    fx('pianoA', { reverb: { type: 'Stage', mix: 2.6 } }), sceneTwo((state) => editOrgan(editPiano(state, { on: false }), { on: true })), focus('pianoA')],
  ['Mallets + Air', piano('A', { type: 'Misc' }, 1), synth('A', { wave: 'White Noise', level: 3.4, filter: { type: 'BP', freq: 6, res: 5, tracking: 3 }, ampEnv: { attack: 40, release: 44, velocity: 0 } }),
    fx('pianoA', { mod1: { type: 'Tremolo', rate: 5.6, amount: 4 }, reverb: { type: 'Hall', mix: 3 } }), focus('pianoA')],
]

/** The programs an instrument comes with: the factory's, then plain ones to build on. */
export function factoryLibrary(blank: (sound: ProgramSound) => SoundState): Library {
  const init = initialProgram()
  const slots: Program[] = Array.from({ length: PROGRAMS }, (_, index) => {
    const [name = `Init ${locationName({ live: false, index })}`, ...edits] = FACTORY[index] ?? []
    return { name, sound: edits.length ? programSound(edits.reduce((state, edit) => edit(state), blank(init))) : init }
  })
  const live = slots.slice(0, LIVE_SLOTS).map(({ sound }, index) => ({ name: `Live ${index + 1}`, sound }))
  return { slots, live, at: { live: false, index: 0 }, last: { program: 0, live: 0 } }
}
export const FACTORY_COUNT = FACTORY.length
