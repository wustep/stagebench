import { act, fireEvent } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { createStageController } from '../src/instrument/controller'
import { fakeDeps } from './support/fakes'
import { byId, renderApp } from './support/renderApp'

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
const oled = () => document.querySelector('[data-oled="program"]')!.textContent

describe('piano.basic-status-cleanup', () => {
  it('reports loading, then ready', async () => {
    let finish = () => {}
    const gate = new Promise<void>((resolve) => (finish = resolve))
    const { getByRole, context } = await renderApp({
      fetchSample: async () => {
        await gate
        return new ArrayBuffer(8)
      },
    })
    const status = () => getByRole('status', { name: 'Piano status' })
    expect(status()).toHaveAttribute('data-phase', 'loading')
    expect(oled()).toContain('LOADING')
    // Still playable while loading, with the synthesized stand-in.
    fireEvent.keyDown(document.body, { code: 'KeyA' })
    expect(context.sources().every((s) => s.kind === 'oscillator')).toBe(true)
    expect(context.sources().length).toBeGreaterThan(0)
    await act(async () => {
      finish()
      await settle()
    })
    expect(status()).toHaveAttribute('data-phase', 'ready')
    expect(oled()).toContain('READY')
    fireEvent.keyDown(document.body, { code: 'KeyS' })
    expect(context.sources().at(-1)!.kind).toBe('source')
  })

  it('labels the synthesized fallback when samples fail', async () => {
    const { getByRole, context } = await renderApp({ fetchSample: () => Promise.reject(new Error('404')) })
    const status = getByRole('status', { name: 'Piano status' })
    expect(status).toHaveAttribute('data-phase', 'fallback')
    expect(status).toHaveTextContent('synthesized fallback tone')
    expect(oled()).toContain('Fallback tone')
    fireEvent.keyDown(document.body, { code: 'KeyA' })
    expect(context.sources().map((s) => s.kind)).toEqual(['oscillator', 'oscillator', 'oscillator'])
  })

  it('says so when only some samples fail', async () => {
    const { getByRole } = await renderApp({
      fetchSample: (url) => (url === 'z/60-3' ? Promise.reject(new Error('404')) : Promise.resolve(new ArrayBuffer(8))),
    })
    expect(getByRole('status', { name: 'Piano status' })).toHaveTextContent('1 of 12 samples failed')
  })

  it('reports an error without Web Audio', async () => {
    const { getByRole } = await renderApp({ createContext: () => null })
    expect(getByRole('status', { name: 'Piano status' })).toHaveAttribute('data-phase', 'error')
    expect(oled()).toContain('NO AUDIO')
    fireEvent.keyDown(document.body, { code: 'KeyA' })
    expect(byId('key-60')).toHaveAttribute('aria-pressed', 'true')
  })

  it('asks the user for a gesture until audio is running', async () => {
    const { getByRole, context } = await renderApp()
    const status = getByRole('status', { name: 'Piano status' })
    expect(status).toHaveTextContent('enable audio')
    await act(async () => {
      fireEvent.pointerDown(document.body)
      await settle()
    })
    expect(context.state).toBe('running')
    expect(status).not.toHaveTextContent('enable audio')
  })

  it('never lets notes released before audio unlocks sound later', async () => {
    const { input, context } = await renderApp()
    // A real browser unlocks asynchronously, or not at all without a gesture.
    context.resume = async () => {}
    expect(context.state).toBe('suspended')
    act(() => input.send(0x90, 60, 100))
    act(() => input.send(0x80, 60, 0))
    const [source] = context.sources()
    expect(source!.stoppedAt).toBe(source!.startedAt)
  })

  it('stops every owned voice and returns node counts to baseline', async () => {
    const { input, context } = await renderApp()
    const baseline = context.connected().length
    act(() => input.send(0xb0, 64, 127))
    act(() => {
      for (let n = 0; n < 12; n += 1) input.send(0x90, 50 + n, 100)
    })
    fireEvent.pointerDown(byId('key-80'), { pointerId: 4, button: 0 })
    expect(context.connected().length).toBeGreaterThan(baseline)
    act(() => {
      window.dispatchEvent(new Event('blur'))
    })
    expect(context.sounding()).toHaveLength(0)
    act(() => context.advance(1))
    expect(context.connected()).toHaveLength(baseline)
  })

  it('tears everything down on unmount: voices, MIDI handlers, context', async () => {
    const { input, access, context, unmount } = await renderApp()
    act(() => input.send(0x90, 60, 100))
    unmount()
    context.advance(1)
    expect(context.sounding()).toHaveLength(0)
    expect(context.connected()).toHaveLength(0)
    expect(context.state).toBe('closed')
    expect(input.onmidimessage).toBeNull()
    expect(access.onstatechange).toBeNull()
  })

  it('removes every window and document listener it added', async () => {
    const counts = new Map<string, number>()
    const spy = <T extends EventTarget>(target: T, name: string) =>
      new Proxy(target, {
        get(object, property) {
          if (property === 'addEventListener' || property === 'removeEventListener') {
            const delta = property === 'addEventListener' ? 1 : -1
            return (type: string, listener: EventListener, capture?: boolean) => {
              counts.set(`${name}:${type}`, (counts.get(`${name}:${type}`) ?? 0) + delta)
              object[property](type, listener, capture)
            }
          }
          if (property === 'document') return spy(window.document, 'document')
          return Reflect.get(object, property)
        },
      })
    const { deps } = fakeDeps({ window: spy(window, 'window') })
    const controller = createStageController(deps)
    for (let round = 0; round < 2; round += 1) {
      controller.start()
      await settle()
      expect([...counts.values()].some((v) => v > 0)).toBe(true)
      controller.stop()
      expect([...counts.entries()].filter(([, v]) => v !== 0)).toEqual([])
    }
  })
})
