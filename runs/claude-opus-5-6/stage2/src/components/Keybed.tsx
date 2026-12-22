import { memo, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { KEYBED, KEYS, type KeyDef } from '../hardware/keys'

export interface KeybedPlayer {
  noteOn(source: string, midi: number, velocity: number): void
  noteOff(source: string, midi: number): void
}

const KEYBOARD_VELOCITY = 88
/** How long a key sounds when assistive technology activates it without a press and release. */
const ASSISTED_PRESS_MS = 500

/** Playing nearer the front edge of a key is louder, like the longer lever of a real key. */
export function velocityAt(clientY: number, rect: { top: number; height: number }): number {
  if (rect.height <= 0) return KEYBOARD_VELOCITY
  const depth = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height))
  return Math.round(40 + 75 * depth)
}

const Key = memo(function Key({ def, held, focusable }: { def: KeyDef; held: boolean; focusable: boolean }) {
  return (
    <div
      id={`key-${def.midi}`} role="button" tabIndex={focusable ? 0 : -1} aria-label={def.name} aria-pressed={held}
      className={`key ${def.color}`} data-midi={def.midi}
      style={{ left: def.x - KEYBED.x, width: def.width, height: def.height }}
    >
      <span className="key-face" />
    </div>
  )
})

const keyAt = (target: EventTarget | null) => {
  const element = target instanceof Element ? target.closest<HTMLElement>('[data-midi]') : null
  return element ? { element, midi: Number(element.dataset.midi) } : null
}

export function Keybed({ player, held }: { player: KeybedPlayer | null; held: ReadonlySet<number> }) {
  const [cursor, setCursor] = useState(60)
  const pointers = useRef(new Map<number, number | null>())
  const typed = useRef(new Set<number>())
  const taps = useRef(new Map<number, ReturnType<typeof setTimeout>>())

  // Fingers are tracked on the window so letting go anywhere ends the note.
  useEffect(() => {
    if (!player) return
    const active = pointers.current
    const timers = taps.current
    const end = (event: globalThis.PointerEvent) => {
      const midi = active.get(event.pointerId)
      if (!active.delete(event.pointerId)) return
      if (midi != null) player.noteOff(`pointer:${event.pointerId}`, midi)
    }
    const move = (event: globalThis.PointerEvent) => {
      const from = active.get(event.pointerId)
      if (from === undefined || !document.elementFromPoint) return
      const key = keyAt(document.elementFromPoint(event.clientX, event.clientY))
      const to = key?.midi ?? null
      if (to === from) return
      const source = `pointer:${event.pointerId}`
      active.set(event.pointerId, to)
      if (from !== null) player.noteOff(source, from)
      if (key) player.noteOn(source, key.midi, velocityAt(event.clientY, key.element.getBoundingClientRect()))
    }
    const forget = () => {
      active.clear()
      typed.current.clear()
    }
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    window.addEventListener('pointermove', move)
    window.addEventListener('blur', forget)
    return () => {
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('blur', forget)
      for (const timer of timers.values()) clearTimeout(timer)
      timers.clear()
      active.clear()
    }
  }, [player])

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    const key = keyAt(event.target)
    if (!key || !player || event.button > 0) return
    // Touch captures implicitly, which would hide the other keys from a glissando.
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    pointers.current.set(event.pointerId, key.midi)
    player.noteOn(`pointer:${event.pointerId}`, key.midi, velocityAt(event.clientY, key.element.getBoundingClientRect()))
  }

  const release = (midi: number) => {
    if (typed.current.delete(midi)) player?.noteOff('focus', midi)
  }
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const key = keyAt(event.target)
    if (!key || event.ctrlKey || event.metaKey || event.altKey) return
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      if (event.repeat || typed.current.has(key.midi)) return
      typed.current.add(key.midi)
      player?.noteOn('focus', key.midi, KEYBOARD_VELOCITY)
      return
    }
    const to = { ArrowRight: key.midi + 1, ArrowUp: key.midi + 1, ArrowLeft: key.midi - 1, ArrowDown: key.midi - 1, Home: KEYBED.firstMidi, End: KEYBED.lastMidi }[event.key]
    if (to === undefined) return
    event.preventDefault()
    const next = Math.min(KEYBED.lastMidi, Math.max(KEYBED.firstMidi, to))
    setCursor(next)
    event.currentTarget.querySelector<HTMLElement>(`[data-midi="${next}"]`)?.focus()
  }

  return (
    <div
      className="keybed" role="group" aria-label="Keyboard, 73 keys, E1 to E7"
      style={{ left: KEYBED.x, top: KEYBED.y, width: KEYBED.width, height: KEYBED.height }}
      onPointerDown={onPointerDown}
      // Playing with the mouse should not steal focus from the computer keyboard's sustain key.
      onMouseDown={(event) => event.preventDefault()}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={onKeyDown}
      onKeyUp={(event) => {
        const key = keyAt(event.target)
        if (key && (event.key === 'Enter' || event.key === ' ')) release(key.midi)
      }}
      onFocus={(event) => { const key = keyAt(event.target); if (key) setCursor(key.midi) }}
      onBlur={(event) => { const key = keyAt(event.target); if (key) release(key.midi) }}
      onClick={(event) => {
        const key = keyAt(event.target)
        if (!key || !player || event.detail !== 0) return
        clearTimeout(taps.current.get(key.midi))
        player.noteOn('assisted', key.midi, KEYBOARD_VELOCITY)
        taps.current.set(key.midi, setTimeout(() => {
          taps.current.delete(key.midi)
          player.noteOff('assisted', key.midi)
        }, ASSISTED_PRESS_MS))
      }}
    >
      {KEYS.map((def) => <Key key={def.midi} def={def} held={held.has(def.midi)} focusable={def.midi === cursor} />)}
    </div>
  )
}
