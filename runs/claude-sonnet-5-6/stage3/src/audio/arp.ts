/** The arpeggiator and gate: which keys sound at each step. Pure and repeatable. */
import { ARP_DIRECTIONS, ARP_MODES, type SynthLayer } from '../state/sound'
import { divisionSeconds } from '../state/clock'

/** Free-running rate, 40 to 400 beats per minute; one step a beat. */
export const arpBpm = (knob: number) => 40 * 10 ** (knob / 10)

export const stepSeconds = (arp: SynthLayer['arp'], bpm: number) =>
  arp.sync ? divisionSeconds(arp.rate, bpm) : 60 / arpBpm(arp.rate)

export const rangeOctaves = (knob: number) => 1 + Math.min(3, Math.floor(knob / 2.5))

/** A repeatable "random" index for a step. */
const scatter = (step: number, length: number) => {
  let x = (step + 1) * 0x9e3779b1
  x ^= x >>> 15
  x = Math.imul(x, 0x2c1b3c6d)
  x ^= x >>> 13
  return (x >>> 0) % length
}

/** The order of `items` for a direction; Up/Down does not repeat its ends. */
function ordered<T>(items: readonly T[], direction: (typeof ARP_DIRECTIONS)[number]): readonly T[] {
  if (direction === 'Down') return [...items].reverse()
  if (direction === 'Up/Down') return [...items, ...items.slice(1, -1).reverse()]
  return items
}

/** The notes (keys) of step `step` for the keys held. */
export function arpStep(arp: SynthLayer['arp'], keys: readonly number[], step: number): number[] {
  if (!keys.length) return []
  const sorted = [...keys].sort((a, b) => a - b)
  const mode = ARP_MODES[arp.mode]!
  if (mode === 'Gate') return sorted
  const direction = ARP_DIRECTIONS[arp.direction]!
  const octaves = Array.from({ length: rangeOctaves(arp.range) }, (_, i) => i * 12)
  if (mode === 'Poly') {
    const list = ordered(octaves, direction)
    const shift = list[direction === 'Random' ? scatter(step, list.length) : step % list.length]!
    return sorted.map((k) => k + shift)
  }
  const list = ordered(
    octaves.flatMap((o) => sorted.map((k) => k + o)),
    direction,
  )
  return [list[direction === 'Random' ? scatter(step, list.length) : step % list.length]!]
}
