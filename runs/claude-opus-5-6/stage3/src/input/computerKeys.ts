/** Two piano-style rows, by physical key position so the layout holds on any keyboard language. */
const LOWER = ['KeyZ', 'KeyS', 'KeyX', 'KeyD', 'KeyC', 'KeyV', 'KeyG', 'KeyB', 'KeyH', 'KeyN', 'KeyJ', 'KeyM', 'Comma', 'KeyL', 'Period', 'Semicolon', 'Slash']
const UPPER = ['KeyQ', 'Digit2', 'KeyW', 'Digit3', 'KeyE', 'KeyR', 'Digit5', 'KeyT', 'Digit6', 'KeyY', 'Digit7', 'KeyU', 'KeyI', 'Digit9', 'KeyO', 'Digit0', 'KeyP', 'BracketLeft', 'Equal', 'BracketRight']

export const COMPUTER_KEYS: ReadonlyMap<string, number> = new Map([
  ...LOWER.map((code, i) => [code, 48 + i] as const),
  ...UPPER.map((code, i) => [code, 60 + i] as const),
])
export const COMPUTER_VELOCITY = 88

export interface ComputerKeyHandlers {
  noteOn(source: string, midi: number, velocity: number): void
  noteOff(source: string, midi: number): void
  sustain(source: string, down: boolean): void
}

const isTextEntry = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || /^(TEXTAREA|SELECT)$/.test(target.tagName) || (target instanceof HTMLInputElement && target.type !== 'range'))
const usesSpace = (target: EventTarget | null) =>
  target instanceof Element && target.closest('button, a, summary, [role="button"], [role="slider"], [role="spinbutton"]') !== null

/** Maps computer keys to notes and Space to sustain. Returns the cleanup function. */
export function attachComputerKeys(target: Window, handlers: ComputerKeyHandlers): () => void {
  const down = new Map<string, number>()
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey || isTextEntry(event.target)) return
    if (event.code === 'Space' && !usesSpace(event.target)) {
      event.preventDefault()
      if (!event.repeat) handlers.sustain('computer:pedal', true)
      return
    }
    const midi = COMPUTER_KEYS.get(event.code)
    if (midi === undefined || event.repeat || down.has(event.code)) return
    down.set(event.code, midi)
    handlers.noteOn(`computer:${event.code}`, midi, COMPUTER_VELOCITY)
  }
  const onKeyUp = (event: KeyboardEvent) => {
    if (event.code === 'Space') return handlers.sustain('computer:pedal', false)
    const midi = down.get(event.code)
    if (midi === undefined) return
    down.delete(event.code)
    handlers.noteOff(`computer:${event.code}`, midi)
  }
  const onBlur = () => down.clear()
  target.addEventListener('keydown', onKeyDown)
  target.addEventListener('keyup', onKeyUp)
  target.addEventListener('blur', onBlur)
  return () => {
    target.removeEventListener('keydown', onKeyDown)
    target.removeEventListener('keyup', onKeyUp)
    target.removeEventListener('blur', onBlur)
  }
}
