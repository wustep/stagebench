/** The piano library: six types, each with at least one model. */
export const PIANO_TYPES = ['Grand', 'Upright', 'Electric', 'Clav', 'Digital', 'Misc'] as const
export type PianoType = (typeof PIANO_TYPES)[number]

/** Which timbre settings and acoustic features a model has. */
export type Family = 'acoustic' | 'electric' | 'clav' | 'other'

export type ModelId =
  | 'grand' | 'electric-grand' | 'upright' | 'tine' | 'reed'
  | 'clav-a' | 'clav-b' | 'clav-c' | 'clav-d' | 'harpsichord'
  | 'fm-tines' | 'digital-layer' | 'marimba' | 'vibraphone'

export interface PianoModel {
  id: ModelId
  type: PianoType
  /** Short enough for one line of the Program display. */
  name: string
  /** Noun used in the status bar. */
  phrase: string
  /** `recorded`: cut from the sample pack. `generated`: computed by src/audio/synthesis.ts, never a recording. */
  source: 'recorded' | 'generated'
  family: Family
  /** Damper time constant relative to a grand piano's. */
  damping: number
  /** Velocity-following low-pass, in Hz at the softest and hardest strike, for sets recorded at only one or two. */
  touchFilter?: readonly [soft: number, hard: number]
}

export const MODELS: readonly PianoModel[] = [
  { id: 'grand', type: 'Grand', name: 'Concert Grand', phrase: 'grand piano', source: 'recorded', family: 'acoustic', damping: 1 },
  { id: 'electric-grand', type: 'Grand', name: 'Electric Grand', phrase: 'electric grand', source: 'recorded', family: 'acoustic', damping: 0.9 },
  { id: 'upright', type: 'Upright', name: 'Parlor Upright', phrase: 'upright piano', source: 'recorded', family: 'acoustic', damping: 1.15, touchFilter: [800, 16000] },
  { id: 'tine', type: 'Electric', name: 'Tine EP Mk I', phrase: 'tine electric piano', source: 'recorded', family: 'electric', damping: 0.7, touchFilter: [700, 14000] },
  { id: 'reed', type: 'Electric', name: 'Reed EP T', phrase: 'reed electric piano', source: 'recorded', family: 'electric', damping: 0.6, touchFilter: [1800, 16000] },
  { id: 'clav-a', type: 'Clav', name: 'Clavinet A', phrase: 'clavinet, neck pickup', source: 'generated', family: 'clav', damping: 0.2 },
  { id: 'clav-b', type: 'Clav', name: 'Clavinet B', phrase: 'clavinet, bridge pickup', source: 'generated', family: 'clav', damping: 0.2 },
  { id: 'clav-c', type: 'Clav', name: 'Clavinet C', phrase: 'clavinet, both pickups', source: 'generated', family: 'clav', damping: 0.2 },
  { id: 'clav-d', type: 'Clav', name: 'Clavinet D', phrase: 'clavinet, pickups out of phase', source: 'generated', family: 'clav', damping: 0.2 },
  { id: 'harpsichord', type: 'Clav', name: 'Harpsichord', phrase: 'harpsichord', source: 'generated', family: 'clav', damping: 0.45 },
  { id: 'fm-tines', type: 'Digital', name: 'FM Tines', phrase: 'digital piano', source: 'generated', family: 'other', damping: 0.8 },
  { id: 'digital-layer', type: 'Digital', name: 'Piano + Pad', phrase: 'layered digital piano', source: 'generated', family: 'other', damping: 2.2 },
  { id: 'marimba', type: 'Misc', name: 'Marimba', phrase: 'marimba', source: 'generated', family: 'other', damping: 2.5 },
  { id: 'vibraphone', type: 'Misc', name: 'Vibraphone', phrase: 'vibraphone', source: 'generated', family: 'other', damping: 1 },
]

const BY_ID = new Map(MODELS.map((model) => [model.id, model]))
export const modelById = (id: ModelId): PianoModel => BY_ID.get(id)!
export const modelsOf = (type: PianoType) => MODELS.filter((model) => model.type === type)

/**
 * Timbre positions. The first six are printed on the panel; the last two are lamp combinations that only
 * the clavinet's rocker switches use (manual p. 26).
 */
export const TIMBRES = ['Off', 'Soft', 'Mid', 'Bright', 'Dyno 1', 'Dyno 2', 'Soft + Bright', 'All'] as const
const CLAV_TIMBRES: Record<number, string> = {
  0: 'Off', 1: 'Soft', 2: 'Treble', 5: 'Soft + Treble', 3: 'Brilliant', 6: 'Soft + Brilliant', 4: 'Treble + Brilliant', 7: 'Soft + Treble + Brilliant',
}
/** The timbre positions a family offers, in the order the button steps through them. */
export const TIMBRE_CYCLE: Record<Family, readonly number[]> = {
  acoustic: [0, 1, 2, 3], electric: [0, 1, 2, 3, 4, 5], clav: [0, 1, 2, 5, 3, 6, 4, 7], other: [0, 1, 2, 3],
}
export const timbreName = (family: Family, timbre: number) => (family === 'clav' ? CLAV_TIMBRES[timbre]! : TIMBRES[timbre]!)

/** Clavinets and harpsichords have no soft release (manual p. 25). */
export const hasSoftRelease = (family: Family) => family !== 'clav'
/** Only instruments with freely vibrating strings resonate; electric pianos do not (manual p. 25). */
export const hasStringRes = (family: Family) => family === 'acoustic'
