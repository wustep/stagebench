/** Splits, keyboard zones and crossfades (manual p. 39). */
import { type CommonLayer, SPLIT_POSITIONS, type SoundState, type SoundSection, type SplitPoint, type Zone } from './sound'

export const noteName = (note: number) =>
  `${['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'][note % 12]}${Math.floor(note / 12) - 1}`

export const POINT_NAMES = ['Low', 'Mid', 'High'] as const
export const WIDTH_NAMES: Readonly<Record<number, string>> = { 0: 'Off', 6: '±6', 12: '±12' }

/** The split points in force, lowest first. */
export const activePoints = ({ split }: Pick<SoundState, 'split'>): SplitPoint[] =>
  split.on ? split.points.filter((p) => p.on).sort((a, b) => a.note - b.note) : []

export const zoneCount = (state: Pick<SoundState, 'split'>) => activePoints(state).length + 1

/** A layer's zones, limited to those that exist at the moment. */
export function layerZone(state: Pick<SoundState, 'split'>, layer: CommonLayer): Zone {
  const last = zoneCount(state) - 1
  const low = Math.min(layer.zone[0], last)
  return [low, Math.max(low, Math.min(layer.zone[1], last))]
}

/** How much of a point's upper side a key gets, 0 to 1. */
function upper(point: SplitPoint, key: number) {
  if (!point.width) return key >= point.note ? 1 : 0
  return Math.max(0, Math.min(1, (key - (point.note - point.width)) / (2 * point.width)))
}

/** Equal-power level of a layer's zone range at one key, 0 to 1. */
export function zoneGain(state: Pick<SoundState, 'split'>, layer: CommonLayer, key: number): number {
  const points = activePoints(state)
  const [low, high] = layerZone(state, layer)
  let gain = 1
  if (low > 0) gain *= Math.sin((upper(points[low - 1]!, key) * Math.PI) / 2)
  if (high < points.length) gain *= Math.cos((upper(points[high]!, key) * Math.PI) / 2)
  return gain < 1e-6 ? 0 : gain
}

export interface KeyPlan {
  /** Zone crossfade gain, 0 when the key is outside the layer's zones. */
  gain: number
  /** The sounding note after transpose and octave shift. */
  note: number
}

/** What one key does on one layer. Split positions refer to keys, not pitches. */
export function keyPlan(state: SoundState, section: SoundSection, index: number, key: number): KeyPlan {
  const layer = state[section].layers[index]!
  const gain = state[section].on && layer.on ? zoneGain(state, layer, key) : 0
  const transpose = state.transpose.on ? state.transpose.semitones : 0
  return { gain, note: key + transpose + layer.octave * 12 }
}

/** The assignments the KB ZONE function steps through, for `count` zones. */
export function zoneChoices(count: number): Zone[] {
  const all: Zone[] = []
  for (let size = count; size >= 1; size -= 1) {
    for (let low = 0; low + size <= count; low += 1) all.push([low, low + size - 1])
  }
  return all
}

/** Moves a split point to the next permitted position without crossing another. */
export function movePoint(state: SoundState, index: number, steps: number): SoundState {
  const points = [...state.split.points] as [SplitPoint, SplitPoint, SplitPoint]
  const point = points[index]!
  let position = SPLIT_POSITIONS.indexOf(point.note as (typeof SPLIT_POSITIONS)[number])
  const below = points.slice(0, index).filter((p) => p.on).map((p) => p.note)
  const above = points.slice(index + 1).filter((p) => p.on).map((p) => p.note)
  const floor = below.length ? Math.max(...below) : 0
  const ceiling = above.length ? Math.min(...above) : 128
  const next = SPLIT_POSITIONS[Math.max(0, Math.min(SPLIT_POSITIONS.length - 1, position + steps))]!
  if (next <= floor || next >= ceiling) return state
  position = next
  points[index] = { ...point, note: position }
  return { ...state, split: { ...state.split, points } }
}

/** Switches a split point, moving it to a free position between its neighbours. */
export function togglePoint(state: SoundState, index: number): SoundState {
  const points = [...state.split.points] as [SplitPoint, SplitPoint, SplitPoint]
  const point = points[index]!
  if (point.on) points[index] = { ...point, on: false }
  else {
    const below = points.slice(0, index).filter((p) => p.on).map((p) => p.note)
    const above = points.slice(index + 1).filter((p) => p.on).map((p) => p.note)
    const floor = below.length ? Math.max(...below) : 0
    const ceiling = above.length ? Math.min(...above) : 128
    const free = SPLIT_POSITIONS.filter((n) => n > floor && n < ceiling)
    if (!free.length) return state
    const note = free.reduce((a, b) => (Math.abs(b - point.note) < Math.abs(a - point.note) ? b : a))
    points[index] = { ...point, on: true, note }
  }
  return { ...state, split: { ...state.split, points } }
}
