/** The assigned variant's keybed: 73 hammer-action keys, E1 to E7. */

export const KEYBED_GEOMETRY = {
  lowNote: 28,
  highNote: 100,
  left: 268,
  right: 8750,
  top: 1572,
  bottom: 2830,
  blackHeightFraction: 0.61,
  /** Black key width relative to a white key. */
  blackWidthFraction: 0.63,
} as const

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const BLACK = new Set([1, 3, 6, 8, 10])

export interface KeySpec {
  id: string
  note: number
  name: string
  black: boolean
  x: number
  y: number
  w: number
  h: number
}

export const noteName = (note: number) => `${NAMES[note % 12]}${Math.floor(note / 12) - 1}`
export const isBlack = (note: number) => BLACK.has(note % 12)

function buildKeys(): KeySpec[] {
  const g = KEYBED_GEOMETRY
  const notes = Array.from({ length: g.highNote - g.lowNote + 1 }, (_, i) => g.lowNote + i)
  const whiteCount = notes.filter((n) => !isBlack(n)).length
  const pitch = (g.right - g.left) / whiteCount
  const height = g.bottom - g.top
  let whitesBefore = 0
  return notes.map((note) => {
    const black = isBlack(note)
    const w = black ? pitch * g.blackWidthFraction : pitch
    // A black key straddles the boundary after the previous white key.
    const x = black ? g.left + whitesBefore * pitch - w / 2 : g.left + whitesBefore * pitch
    if (!black) whitesBefore += 1
    return {
      id: `key-${note}`,
      note,
      name: noteName(note),
      black,
      x,
      y: g.top,
      w,
      h: black ? height * g.blackHeightFraction : height,
    }
  })
}

export const KEYS: readonly KeySpec[] = buildKeys()

/** The key under a point given in instrument units, black keys first. */
export function keyAt(x: number, y: number): KeySpec | undefined {
  const inside = (k: KeySpec) => x >= k.x && x < k.x + k.w && y >= k.y && y <= k.y + k.h
  return KEYS.find((k) => k.black && inside(k)) ?? KEYS.find((k) => !k.black && inside(k))
}

/** Striking lower on a key plays it harder. */
export function velocityAt(key: KeySpec, y: number): number {
  const depth = Math.min(1, Math.max(0, (y - key.y) / key.h))
  return Math.round(35 + depth * 85)
}
