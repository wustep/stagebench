import { CHASSIS } from './types'

export interface KeyDef {
  midi: number
  /** Scientific pitch name, middle C = C4 = MIDI 60. */
  name: string
  color: 'white' | 'black'
  /** Horizontal position in chassis units. */
  x: number
  width: number
  height: number
}

/** Stage 4 73: hammer action, E to E. */
export const KEYBED = {
  firstMidi: 28,
  lastMidi: 100,
  x: 267,
  y: CHASSIS.deckHeight,
  width: 8485,
  height: 1258,
  blackWidth: 115,
  blackHeightFraction: 0.61,
} as const

const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'] as const
const isBlack = (midi: number) => NAMES[midi % 12]!.length > 1

export const noteName = (midi: number) => `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`

function buildKeys(): KeyDef[] {
  const midis = Array.from({ length: KEYBED.lastMidi - KEYBED.firstMidi + 1 }, (_, i) => KEYBED.firstMidi + i)
  const whiteWidth = KEYBED.width / midis.filter((midi) => !isBlack(midi)).length
  let whites = 0
  return midis.map((midi) => {
    if (isBlack(midi)) {
      return {
        midi, name: noteName(midi), color: 'black', width: KEYBED.blackWidth, height: KEYBED.height * KEYBED.blackHeightFraction,
        x: KEYBED.x + whites * whiteWidth - KEYBED.blackWidth / 2,
      }
    }
    return { midi, name: noteName(midi), color: 'white', width: whiteWidth, height: KEYBED.height, x: KEYBED.x + whites++ * whiteWidth }
  })
}

export const KEYS: readonly KeyDef[] = buildKeys()
