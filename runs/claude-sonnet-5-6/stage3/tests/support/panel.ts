/** Operating the mounted panel the way a player does. */
import { act, fireEvent } from '@testing-library/react'
import type { ProgramStorage } from '../../src/state/programs'
import { byId } from './renderApp'

export const click = (id: string, init?: MouseEventInit) => fireEvent.click(byId(id), init)
export const shiftClick = (id: string) => click(id, { shiftKey: true })
/** A momentary button, operated from the keyboard. */
export const tap = (id: string, init: KeyboardEventInit = {}) => {
  fireEvent.keyDown(byId(id), { key: 'Enter', ...init })
  fireEvent.keyUp(byId(id), { key: 'Enter' })
}
export const press = (id: string, init: KeyboardEventInit = {}) => fireEvent.keyDown(byId(id), { key: 'Enter', ...init })
export const lift = (id: string) => fireEvent.keyUp(byId(id), { key: 'Enter' })
export const key = (id: string, name: 'Home' | 'End' | 'ArrowUp' | 'ArrowDown', times = 1) => {
  for (let i = 0; i < times; i += 1) fireEvent.keyDown(byId(id), { key: name })
}
/** Turns an encoder by whole detents. */
export const turn = (id: string, steps: number) => key(id, steps > 0 ? 'ArrowUp' : 'ArrowDown', Math.abs(steps))
export const value = (id: string) => Number(byId(id).getAttribute('aria-valuenow') ?? byId(id).getAttribute('data-value'))
export const pressed = (id: string) => byId(id).getAttribute('aria-pressed') === 'true'
export const lamps = (id: string) => [...document.querySelectorAll(`[data-lamp="${id}"]`)]
export const lit = (id: string) => lamps(id).some((l) => l.hasAttribute('data-lit'))
export const oled = () => document.querySelector('[data-oled="program"]')!.textContent!.replace(/\u00a0/g, ' ')
export const synthOled = () => document.querySelector('[data-oled="synth"]')!.textContent!
export const readout = () => document.querySelector('[data-testid="readout"]')!.textContent!
export const dirty = () => document.querySelector('[data-oled="program"] [data-testid="dirty"]') !== null
export const midi = (input: { send(...d: number[]): void }, ...data: number[]) => act(() => input.send(...data))

export function memoryStorage(): ProgramStorage & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) }
}
