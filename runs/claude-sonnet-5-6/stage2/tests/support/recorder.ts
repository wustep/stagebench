import type { VoiceSource } from '../../src/audio/types'

/** A voice source that logs what the engine asks of it. */
export function recorder() {
  const log: string[] = []
  const ends: (() => void)[] = []
  let count = 0
  const source: VoiceSource = {
    now: () => 0,
    start(note, velocity, onEnded) {
      const id = ++count
      log.push(`start ${id} ${note} ${velocity}`)
      ends[id] = onEnded
      return { release: () => log.push(`release ${id}`), kill: () => log.push(`kill ${id}`) }
    },
  }
  return { source, log, ends }
}
