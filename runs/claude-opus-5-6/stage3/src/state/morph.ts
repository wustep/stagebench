import { PARTS, editPlayable } from './keyboard'
import { DRAWBAR_IDS, setDrawbar } from './organ'
import { CHAINS, delayKnob, delayMs, editTargets, type ChainId, type FxChain, type SoundState, type UnitId } from './sound'
import { SYNTH_LAYERS, editSynthGroup, editSynthLayer, type SynthLayer, type SynthLayerId } from './synth'

/**
 * Morphs. A program keeps, for each source, where every assigned parameter ends up at full travel; the
 * parameter's own setting is where it starts. `morphed` works out what is heard for the current position
 * of the sources, and is the only place that does.
 */
export const MORPH_SOURCES = ['wheel', 'pedal'] as const
export type MorphSource = (typeof MORPH_SOURCES)[number]
export type MorphState = Readonly<Record<MorphSource, Readonly<Record<string, number>>>>
/** A source that is collecting assignments. */
export interface MorphAssign { source: MorphSource; latched: boolean; at: number }

interface Destination { min: number; max: number; get(state: SoundState): number; set(state: SoundState, value: number): SoundState }

type FxKey = readonly [name: string, unit: UnitId, key: string]
const FX_KEYS: readonly FxKey[] = [
  ['mod1-rate', 'mod1', 'rate'], ['mod1-amount', 'mod1', 'amount'], ['mod2-rate', 'mod2', 'rate'], ['mod2-amount', 'mod2', 'amount'],
  ['delay-tempo', 'delay', 'tempo'], ['delay-feedback', 'delay', 'feedback'], ['delay-mix', 'delay', 'mix'],
  ['eq-frequency', 'amp', 'freq'], ['amp-drive', 'amp', 'drive'], ['reverb-mix', 'reverb', 'mix'],
]
const editChain = <U extends UnitId>(state: SoundState, id: ChainId, unit: U, change: Partial<FxChain[U]>): SoundState => {
  const chain = state.fx.chains[id]
  return { ...state, fx: { ...state.fx, chains: { ...state.fx.chains, [id]: { ...chain, [unit]: { ...chain[unit], ...change } } } } }
}
const fxDestination = (id: ChainId, [, unit, key]: FxKey): Destination => (key === 'tempo'
  ? {
    min: 0, max: 10, get: ({ fx }) => { const { delay } = fx.chains[id]; return delay.sync ? delay.rate : delayKnob(delay.ms) },
    set: (state, value) => editChain(state, id, 'delay', state.fx.chains[id].delay.sync ? { rate: value } : { ms: delayMs(value) }),
  }
  : { min: 0, max: 10, get: ({ fx }) => (fx.chains[id][unit] as unknown as Record<string, number>)[key]!, set: (state, value) => editChain(state, id, unit, { [key]: value }) })

/** The synth's morphable knobs, by control name. */
const SYNTH_KEYS: ReadonlyArray<readonly [name: string, read: (layer: SynthLayer) => number, write: (state: SoundState, value: number, layer: SynthLayerId) => SoundState, min?: number]> = [
  ['lfo-rate', ({ lfo }) => lfo.rate, (state, rate, layer) => editSynthGroup(state, 'lfo', { rate }, layer)],
  ['lfo-mod-amount', ({ lfo }) => lfo.amount, (state, amount, layer) => editSynthGroup(state, 'lfo', { amount }, layer)],
  ['osc-control', ({ oscCtrl }) => oscCtrl, (state, oscCtrl, layer) => editSynthLayer(state, { oscCtrl }, layer)],
  ['osc-envelope-amount', ({ oscEnv }) => oscEnv.amount, (state, amount, layer) => editSynthGroup(state, 'oscEnv', { amount }, layer), -10],
  ['filter-frequency', ({ filter }) => filter.freq, (state, freq, layer) => editSynthGroup(state, 'filter', { freq }, layer)],
  ['filter-resonance', ({ filter }) => filter.res, (state, res, layer) => editSynthGroup(state, 'filter', { res }, layer)],
  ['filter-envelope-amount', ({ filterEnv }) => filterEnv.amount, (state, amount, layer) => editSynthGroup(state, 'filterEnv', { amount }, layer)],
  ['arp-rate', ({ arp }) => arp.rate, (state, rate, layer) => editSynthGroup(state, 'arp', { rate }, layer)],
  ['arp-range', ({ arp }) => arp.range, (state, range, layer) => editSynthGroup(state, 'arp', { range }, layer)],
]

export const DESTINATIONS: ReadonlyMap<string, Destination> = new Map<string, Destination>([
  ...PARTS.map((part): [string, Destination] => [`${part.section}.${part.layer}.level`, {
    min: 0, max: 10, get: (state) => (state[part.section].layers as Record<string, { level: number }>)[part.layer]!.level,
    set: (state, level) => editPlayable(state, part, { level }),
  }]),
  ...(['A', 'B'] as const).flatMap((layer) => DRAWBAR_IDS.map((_, bar): [string, Destination] => [`organ.${layer}.drawbar.${bar}`, {
    min: 0, max: 8, get: ({ organ }) => organ.layers[layer].drawbars[bar]!, set: (state, value) => setDrawbar(state, bar, value, layer),
  }])),
  ['rotary.speed', { min: 0, max: 1, get: ({ rotary }) => Number(rotary.fast), set: (state, blend) => ({ ...state, rotary: { ...state.rotary, blend } }) }],
  ...SYNTH_LAYERS.flatMap((layer) => SYNTH_KEYS.map(([name, read, write, min = 0]): [string, Destination] => [`synth.${layer}.${name}`, {
    min, max: 10, get: ({ synth }) => read(synth.layers[layer]), set: (state, value) => write(state, value, layer),
  }])),
  ...CHAINS.flatMap((id) => FX_KEYS.map((key): [string, Destination] => [`fx.${id}.${key[0]}`, fxDestination(id, key)])),
])

/** Which destinations each panel control reaches, given what is focused. */
const REACH: ReadonlyMap<string, (state: SoundState) => readonly string[]> = new Map<string, (state: SoundState) => readonly string[]>([
  ...PARTS.map(({ section, layer }): [string, () => string[]] => [`${section}.layer-${layer.toLowerCase()}-level`, () => [`${section}.${layer}.level`]]),
  ...DRAWBAR_IDS.map((name, bar): [string, (state: SoundState) => string[]] => [`organ.drawbar-${name}`, ({ organ }) => [`organ.${organ.focus}.drawbar.${bar}`]]),
  ['performance.rotary-speed', () => ['rotary.speed']],
  ...SYNTH_KEYS.map(([name]): [string, (state: SoundState) => string[]] => [`synth.${name}`, ({ synth }) => [`synth.${synth.focus}.${name}`]]),
  ...FX_KEYS.map(([name, unit]): [string, (state: SoundState) => string[]] => [`effects.${name}`, ({ fx }) => editTargets(fx, unit).map((id) => `fx.${id}.${name}`)]),
])
export const MORPHABLE: readonly string[] = [...REACH.keys()]
export const destinationsOf = (state: SoundState, control: string): readonly string[] => REACH.get(control)?.(state) ?? []

/** What a control's own parameter is assigned to: [start, end] for each source that moves it. */
export function morphRange(state: SoundState, control: string): Partial<Record<MorphSource, readonly [number, number]>> {
  const [id] = control.startsWith('effects.') ? [`fx.${state.fx.focus}.${control.slice(8)}`] : destinationsOf(state, control)
  const destination = id !== undefined && DESTINATIONS.get(id)
  if (!id || !destination) return {}
  return Object.fromEntries(MORPH_SOURCES.flatMap((source) => {
    const end = state.morph[source][id]
    return end === undefined ? [] : [[source, [destination.get(state), end]]]
  }))
}

/** Sets where the source being assigned takes a control. Bringing it back to its start removes the assignment. */
export function assignMorph(state: SoundState, source: MorphSource, control: string, value: number): SoundState {
  const assigned = { ...state.morph[source] }
  for (const id of destinationsOf(state, control)) {
    const { min, max, get } = DESTINATIONS.get(id)!
    const end = Math.min(max, Math.max(min, value))
    if (Math.abs(end - get(state)) < 0.005) delete assigned[id]
    else assigned[id] = end
  }
  return { ...state, morph: { ...state.morph, [source]: assigned } }
}
export const clearMorph = (state: SoundState, source: MorphSource): SoundState => (
  Object.keys(state.morph[source]).length ? { ...state, morph: { ...state.morph, [source]: {} } } : state)
export const hasMorphs = (state: SoundState, source: MorphSource) => Object.keys(state.morph[source]).length > 0

const known = new WeakMap<SoundState, SoundState>()
/** The sound as it is heard: every assigned parameter moved towards its end by how far its source has travelled. */
export function morphed(state: SoundState): SoundState {
  const made = known.get(state)
  if (made) return made
  const shifts = new Map<string, number>()
  for (const source of MORPH_SOURCES) {
    const travel = state[source] / 10
    if (travel === 0) continue
    for (const [id, end] of Object.entries(state.morph[source])) {
      const destination = DESTINATIONS.get(id)
      if (destination) shifts.set(id, (shifts.get(id) ?? 0) + (end - destination.get(state)) * travel)
    }
  }
  let next = state
  for (const [id, shift] of shifts) {
    const { min, max, get, set } = DESTINATIONS.get(id)!
    next = set(next, Math.min(max, Math.max(min, get(state) + shift)))
  }
  known.set(state, next)
  return next
}
