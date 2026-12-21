/**
 * The 73 keys. Pointers (any number at once) and the focused key play notes;
 * every held note, whatever played it, shows the key down.
 */
import { type KeyboardEvent, memo, type PointerEvent, useEffect, useRef, useState } from 'react'
import { KEYBED_GEOMETRY, keyAt, KEYS, type KeySpec, velocityAt } from '../hardware/keybed'
import type { StageController } from '../instrument/controller'
import { place } from './place'

const DEFAULT_VELOCITY = 80
const BOX = {
  x: KEYBED_GEOMETRY.left,
  y: KEYBED_GEOMETRY.top,
  w: KEYBED_GEOMETRY.right - KEYBED_GEOMETRY.left,
  h: KEYBED_GEOMETRY.bottom - KEYBED_GEOMETRY.top,
}

const Key = memo(function Key({ spec, held, tabbable }: { spec: KeySpec; held: boolean; tabbable: boolean }) {
  return (
    <button
      type="button"
      id={spec.id}
      className={`abs key ${spec.black ? 'key-black' : 'key-white'}`}
      style={place(spec, BOX.x, BOX.y)}
      aria-label={`Key ${spec.name}`}
      aria-pressed={held}
      data-note={spec.note}
      tabIndex={tabbable ? 0 : -1}
    />
  )
})

export function Keybed({ controller, held }: { controller: StageController; held: ReadonlySet<number> }) {
  const ref = useRef<HTMLDivElement>(null)
  const pointers = useRef(new Map<number, number | null>())
  const focusNotes = useRef(new Set<number>())
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>())
  const [focusNote, setFocusNote] = useState(60)

  const move = (pointerId: number, note: number | null, velocity: number) => {
    const previous = pointers.current.get(pointerId)
    if (previous === note) return
    const source = `pointer:${pointerId}`
    if (previous != null) controller.noteOff(source, previous)
    pointers.current.set(pointerId, note)
    if (note != null) controller.noteOn(source, note, velocity)
  }

  const lift = (event: PointerEvent) => {
    const note = pointers.current.get(event.pointerId)
    if (note != null) controller.noteOff(`pointer:${event.pointerId}`, note)
    pointers.current.delete(event.pointerId)
  }

  /** The key under the pointer and how hard that spot plays it. */
  const locate = (event: PointerEvent, target?: Element | null) => {
    const element = target?.closest<HTMLElement>('[data-note]')
    if (element) {
      const spec = KEYS[Number(element.dataset.note) - KEYBED_GEOMETRY.lowNote]!
      const rect = element.getBoundingClientRect()
      const velocity = rect.height
        ? velocityAt(spec, spec.y + ((event.clientY - rect.top) / rect.height) * spec.h)
        : DEFAULT_VELOCITY
      return { note: spec.note, velocity }
    }
    const rect = ref.current!.getBoundingClientRect()
    if (!rect.width || !rect.height) return null
    const y = BOX.y + ((event.clientY - rect.top) / rect.height) * BOX.h
    const spec = keyAt(BOX.x + ((event.clientX - rect.left) / rect.width) * BOX.w, y)
    return spec ? { note: spec.note, velocity: velocityAt(spec, y) } : null
  }

  // A panic (blur, hidden page) silences the engine; drop local holds with it.
  useEffect(() => {
    const view = window
    const forget = () => {
      pointers.current.clear()
      focusNotes.current.clear()
    }
    view.addEventListener('blur', forget)
    const pending = timers.current
    return () => {
      view.removeEventListener('blur', forget)
      for (const timer of pending) clearTimeout(timer)
      pending.clear()
    }
  }, [])

  const focusKey = (note: number) => {
    const next = Math.min(KEYBED_GEOMETRY.highNote, Math.max(KEYBED_GEOMETRY.lowNote, note))
    setFocusNote(next)
    ref.current?.querySelector<HTMLElement>(`#key-${next}`)?.focus()
  }

  const release = (note: number) => {
    if (focusNotes.current.delete(note)) controller.noteOff(`focus:${note}`, note)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const note = Number((event.target as HTMLElement).dataset.note)
    if (!note) return
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault()
      if (event.repeat || focusNotes.current.has(note)) return
      focusNotes.current.add(note)
      controller.noteOn(`focus:${note}`, note, 90)
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      release(note)
      focusKey(note + (event.key === 'ArrowLeft' ? -1 : 1))
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      release(note)
      focusKey(event.key === 'Home' ? KEYBED_GEOMETRY.lowNote : KEYBED_GEOMETRY.highNote)
    }
  }

  return (
    <div
      ref={ref}
      className="abs keybed"
      style={place(BOX)}
      role="group"
      aria-label="Keybed, 73 keys, E1 to E7"
      onPointerDown={(event) => {
        if (event.button > 0) return
        const hit = locate(event, event.target as Element)
        if (!hit) return
        event.preventDefault()
        // Touch captures implicitly to the key; hold it on the keybed instead.
        event.currentTarget.setPointerCapture?.(event.pointerId)
        move(event.pointerId, hit.note, hit.velocity)
      }}
      onPointerMove={(event) => {
        if (!pointers.current.has(event.pointerId)) return
        const rect = ref.current!.getBoundingClientRect()
        if (!rect.width) return
        const hit = locate(event)
        move(event.pointerId, hit?.note ?? null, hit?.velocity ?? DEFAULT_VELOCITY)
      }}
      onPointerUp={lift}
      onPointerCancel={lift}
      onLostPointerCapture={(event) => {
        // Releasing a touch's implicit capture on a key bubbles here too.
        if (event.target === event.currentTarget) lift(event)
      }}
      onKeyDown={onKeyDown}
      onKeyUp={(event) => {
        if (event.key !== ' ' && event.key !== 'Enter') return
        event.preventDefault()
        release(Number((event.target as HTMLElement).dataset.note))
      }}
      onBlur={(event) => release(Number((event.target as HTMLElement).dataset.note))}
      onClick={(event) => {
        // Assistive technology activates a key with a bare click.
        if (event.detail !== 0) return
        const note = Number((event.target as HTMLElement).dataset.note)
        if (!note || focusNotes.current.has(note)) return
        controller.noteOn(`activate:${note}`, note, 90)
        const timer = setTimeout(() => {
          timers.current.delete(timer)
          controller.noteOff(`activate:${note}`, note)
        }, 500)
        timers.current.add(timer)
      }}
    >
      {KEYS.map((spec) => (
        <Key key={spec.id} spec={spec} held={held.has(spec.note)} tabbable={spec.note === focusNote} />
      ))}
    </div>
  )
}
