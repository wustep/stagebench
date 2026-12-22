import type { ChainId, SoundState } from './sound'

/** First and last keyboard zone of a layer, 0 to 3, both included. */
export type Zones = readonly [from: number, to: number]
export const SPLIT_POINTS = ['low', 'mid', 'high'] as const
export type SplitPointId = (typeof SPLIT_POINTS)[number]
/** The eleven keys a split can sit at, as MIDI notes: C2, F2, C3 ... C7. The key itself belongs to the upper zone. */
export const SPLIT_KEYS = [36, 41, 48, 53, 60, 65, 72, 77, 84, 89, 96] as const
export const SPLIT_NAMES = ['C2', 'F2', 'C3', 'F3', 'C4', 'F4', 'C5', 'F5', 'C6', 'F6', 'C7'] as const
export const CROSSFADES = [0, 6, 12] as const
export interface SplitPoint {
  /** Index into SPLIT_KEYS, or null while the point is not used. */
  position: number | null
  crossfade: (typeof CROSSFADES)[number]
}
export interface SplitState { on: boolean; points: Readonly<Record<SplitPointId, SplitPoint>> }
export const initialSplit = (): SplitState => ({
  on: false, points: { low: { position: null, crossfade: 0 }, mid: { position: 4, crossfade: 0 }, high: { position: null, crossfade: 0 } },
})

/** Every playable layer. The piano layers keep the names they had before there were others. */
export const PARTS = [
  { id: 'A', section: 'piano', layer: 'A', chain: 'pianoA' }, { id: 'B', section: 'piano', layer: 'B', chain: 'pianoB' },
  { id: 'organA', section: 'organ', layer: 'A', chain: 'organ' }, { id: 'organB', section: 'organ', layer: 'B', chain: 'organ' },
  { id: 'synthA', section: 'synth', layer: 'A', chain: 'synthA' }, { id: 'synthB', section: 'synth', layer: 'B', chain: 'synthB' },
  { id: 'synthC', section: 'synth', layer: 'C', chain: 'synthC' },
] as const satisfies ReadonlyArray<{ id: string; section: SectionName; layer: string; chain: ChainId }>
export type SectionName = 'organ' | 'piano' | 'synth'
export type Part = (typeof PARTS)[number]
export type PartId = Part['id']
export const PART_IDS: readonly PartId[] = PARTS.map(({ id }) => id)
export const partById = (id: PartId): Part => PARTS.find((part) => part.id === id)!

export interface Playable { on: boolean; level: number; octave: -1 | 0 | 1; zones: Zones }
export const playable = (state: SoundState, part: Part): Playable => (state[part.section].layers as Record<string, Playable>)[part.layer]!
export const editPlayable = (state: SoundState, part: Part, change: Partial<Playable>): SoundState => {
  const section = state[part.section]
  return { ...state, [part.section]: { ...section, layers: { ...section.layers, [part.layer]: { ...playable(state, part), ...change } } } }
}
/** The focused layer of a section. */
export const focusedPart = (state: SoundState, section: SectionName): Part =>
  PARTS.find((part) => part.section === section && part.layer === state[section].focus)!
/** The layer last worked on, which is the one Solo leaves sounding. */
export const activePart = (state: SoundState): Part => {
  const { section } = PARTS.find(({ chain }) => chain === state.fx.focus)!
  return section === 'organ' ? focusedPart(state, 'organ') : PARTS.find(({ chain }) => chain === state.fx.focus)!
}
export const partSounds = (state: SoundState, part: Part) =>
  state.desk.solo ? part.id === activePart(state).id : state[part.section].on && playable(state, part).on

// ---- split -----------------------------------------------------------------------------------------

interface Boundary { key: number; crossfade: number; /** First zone above it. */ above: number }
/** The split points in use, low to high. Point n divides zone n from zone n + 1. */
const boundaries = (split: SplitState): Boundary[] => (split.on ? SPLIT_POINTS : []).flatMap((id, i) => {
  const { position, crossfade } = split.points[id]
  return position === null ? [] : [{ key: SPLIT_KEYS[position]!, crossfade, above: i + 1 }]
})
/** Zones that no split point divides act as one: with only Mid in use these are [0, 1] and [2, 3]. */
export const zoneGroups = (split: SplitState): Zones[] => {
  const starts = [0, ...boundaries(split).map(({ above }) => above)]
  return starts.map((from, i) => [from, (starts[i + 1] ?? 4) - 1])
}
/** How much of the sound above a split point a key gets: 0 below, 1 above, equal power in between. */
const upperShare = (key: number, { key: at, crossfade }: Boundary) => {
  if (crossfade === 0) return key >= at ? 1 : 0
  const along = (key - at + 0.5 + crossfade) / (2 * crossfade)
  return along <= 0 ? 0 : along >= 1 ? 1 : Math.sin((along * Math.PI) / 2)
}
/** The level a layer plays a key at, from its zones and the crossfades at their ends. */
export function zoneGain(split: SplitState, zones: Zones, key: number): number {
  let gain = 1
  for (const boundary of boundaries(split)) {
    const [below, above] = [zones[0] < boundary.above, zones[1] >= boundary.above]
    if (below && above) continue
    const upper = upperShare(key, boundary)
    gain *= above ? upper : Math.sqrt(Math.max(0, 1 - upper * upper))
  }
  return gain < 1e-6 ? 0 : gain
}
/** Every stretch of neighbouring zones a layer can have, from left to right, so that the buttons move it that way. */
const stretches = (split: SplitState): Zones[] => {
  const groups = zoneGroups(split)
  return groups.flatMap((from, i) => groups.slice(i).map((to, n) => ({ zones: [from[0], to[1]] as const, centre: 2 * i + n, width: n })))
    .sort((a, b) => a.centre - b.centre || a.width - b.width).map(({ zones }) => zones)
}
/** Widens a stored assignment to the zones that exist, so what it says is what plays. */
export const settledZones = (split: SplitState, zones: Zones): Zones => {
  const groups = zoneGroups(split).filter(([from, to]) => from <= zones[1] && to >= zones[0])
  return [groups[0]![0], groups.at(-1)![1]]
}
export function moveZone(state: SoundState, section: SectionName, step: -1 | 1): SoundState {
  if (!state.split.on) return state
  const part = focusedPart(state, section)
  const all = stretches(state.split)
  const [from, to] = settledZones(state.split, playable(state, part).zones)
  const at = all.findIndex((zones) => zones[0] === from && zones[1] === to)
  const next = all[Math.min(all.length - 1, Math.max(0, at + step))]!
  return editPlayable(state, part, { zones: next })
}
export const zonesText = (split: SplitState, zones: Zones) => {
  const [from, to] = settledZones(split, zones)
  return from === 0 && to === 3 ? 'all zones' : from === to ? `zone ${from + 1}` : `zones ${from + 1} to ${to + 1}`
}

/** Changes one split point, keeping the three in order. */
export function editSplitPoint(state: SoundState, id: SplitPointId, change: Partial<SplitPoint>): SoundState {
  const points = state.split.points
  let { position } = { ...points[id], ...change }
  if (position !== null) {
    const at = SPLIT_POINTS.indexOf(id)
    const below = SPLIT_POINTS.slice(0, at).map((other) => points[other].position).findLast((other) => other !== null) ?? -1
    const above = SPLIT_POINTS.slice(at + 1).map((other) => points[other].position).find((other) => other !== null) ?? SPLIT_KEYS.length
    // No room between the neighbours: leave everything as it was.
    if (above - below < 2) return state
    position = Math.min(above - 1, Math.max(below + 1, position))
  }
  return { ...state, split: { ...state.split, points: { ...points, [id]: { ...points[id], ...change, position } } } }
}

export interface TransposeState { on: boolean; semitones: number }
export const transposition = ({ transpose }: SoundState) => (transpose.on ? transpose.semitones : 0)
