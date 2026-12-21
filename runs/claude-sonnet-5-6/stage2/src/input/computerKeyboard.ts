/** Plays notes from the computer keyboard, by physical key position. */
import type { NoteSink } from './midi'

export const NOTE_KEYS: Readonly<Record<string, number>> = {
  KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7, KeyY: 8,
  KeyH: 9, KeyU: 10, KeyJ: 11, KeyK: 12, KeyO: 13, KeyL: 14, KeyP: 15, Semicolon: 16, Quote: 17,
}

const BASE = 60

export interface KeyboardSettings {
  octave: number
  velocity: number
}

/** Space belongs to a focused button or key; elsewhere it is the sustain pedal. */
const ownsSpace = (target: EventTarget | null) =>
  target instanceof Element && target.closest('button, summary, input, textarea, select, a') !== null

const isTyping = (target: EventTarget | null) =>
  target instanceof Element && target.closest('input, textarea, select, [contenteditable="true"]') !== null

export function attachComputerKeyboard(
  target: Window,
  sink: NoteSink,
  onChange: (settings: KeyboardSettings) => void = () => {},
) {
  const down = new Map<string, number>()
  let octave = 0
  let velocity = 96

  const keydown = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return
    if (event.code === 'Space') {
      if (ownsSpace(event.target)) return
      event.preventDefault()
      if (!event.repeat) sink.setSustain('key:space', true)
      return
    }
    const offset = NOTE_KEYS[event.code]
    if (offset !== undefined) {
      event.preventDefault()
      if (event.repeat || down.has(event.code)) return
      const note = BASE + octave * 12 + offset
      down.set(event.code, note)
      sink.noteOn(`key:${event.code}`, note, velocity)
      return
    }
    if (event.repeat) return
    if (event.code === 'KeyZ') octave = Math.max(-2, octave - 1)
    else if (event.code === 'KeyX') octave = Math.min(2, octave + 1)
    else if (event.code === 'KeyC') velocity = Math.max(16, velocity - 16)
    else if (event.code === 'KeyV') velocity = Math.min(127, velocity + 16)
    else return
    onChange({ octave, velocity })
  }

  const keyup = (event: KeyboardEvent) => {
    if (event.code === 'Space') return sink.setSustain('key:space', false)
    const note = down.get(event.code)
    if (note === undefined) return
    down.delete(event.code)
    sink.noteOff(`key:${event.code}`, note)
  }

  target.addEventListener('keydown', keydown)
  target.addEventListener('keyup', keyup)
  return {
    /** Forget held keys (the engine is silenced separately). */
    reset: () => down.clear(),
    detach() {
      target.removeEventListener('keydown', keydown)
      target.removeEventListener('keyup', keyup)
      for (const [code, note] of down) sink.noteOff(`key:${code}`, note)
      down.clear()
      sink.setSustain('key:space', false)
    },
  }
}
