// @vitest-environment node
import { it, expect } from 'vitest'
import { chromium } from 'playwright'
import { createServer } from 'vite'

declare global {
  interface Window {
    stageNote: (...data: number[]) => void
    outputLevel: () => number
    connections: () => number[]
    rotorTest: { Mixer: typeof import('./mixer').Mixer; defaults: typeof import('./settings').defaults }
  }
}
it('auditions the bank, programs the two engines, saves Live edits and silences the shared destination', async () => {
  const server = await createServer({
    server: { host: '127.0.0.1', port: 0, hmr: false },
    logLevel: 'error',
  })
  await server.listen()
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    page.setDefaultTimeout(4000)
    await page.addInitScript(() => {
      const port = Object.assign(new EventTarget(), { state: 'connected', id: 'input' })
      Object.defineProperty(navigator, 'requestMIDIAccess', {
        value: async () => Object.assign(new EventTarget(), { inputs: new Map([['input', port]]) }),
      })
      window.stageNote = (...data) => port.dispatchEvent(Object.assign(new Event('midimessage'), { data }))
      const connections = new Map<AudioNode, Set<AudioNode | AudioParam>>()
      const contexts = new Set<BaseAudioContext>()
      let meter: AnalyserNode,
        count = 0
      const { connect, disconnect } = AudioNode.prototype
      AudioNode.prototype.connect = function (
        this: AudioNode,
        target: AudioNode | AudioParam,
        ...args: number[]
      ) {
        contexts.add(this.context)
        const set = connections.get(this) ?? new Set()
        connections.set(this, set.add(target))
        if (target instanceof AudioDestinationNode) {
          count++
          meter = this.context.createAnalyser()
          Reflect.apply(connect, this, [meter])
        }
        return Reflect.apply(connect, this, [target, ...args])
      } as typeof connect
      AudioNode.prototype.disconnect = function (this: AudioNode, ...args: unknown[]) {
        if (!args.length) connections.delete(this)
        else connections.get(this)?.delete(args[0] as AudioNode)
        Reflect.apply(disconnect, this, args)
      }
      window.connections = () => [
        contexts.size,
        count,
        [...connections.values()].filter((a) => a.size).length,
      ]
      window.outputLevel = () => {
        const data = new Float32Array(2048)
        meter.getFloatTimeDomainData(data)
        return Math.sqrt(data.reduce((sum, x) => sum + x * x, 0) / data.length)
      }
    })
    await page.goto(server.resolvedUrls!.local[0])
    await page.getByText('Grand ready').waitFor()
    await page.mouse.click(1, 1)
    const el = (id: string) => page.locator('#' + id)
    const hit = (id: string) => el(id).click()
    const send = (...bytes: number[]) => page.evaluate((b) => window.stageNote(...b), bytes)
    const energy = () => page.evaluate(() => window.outputLevel())
    const sound = async (note = 60) => {
      await send(144, note, 115)
      await expect.poll(energy, { timeout: 1800 }).toBeGreaterThan(0.001)
    }
    const silence = () => expect.poll(energy, { timeout: 1800 }).toBeLessThan(0.00001)
    const stats = () => page.evaluate(() => window.connections())
    const baseline = await stats()
    expect(baseline.slice(0, 2)).toEqual([1, 1])
    await hit('program-program-3')
    await sound()
    await hit('organ-organ-model')
    await el('organ-drawbar-3-8-feet').press('Home')
    await send(176, 1, 127)
    expect(await el('performance-rotary-slow-fast').getAttribute('aria-pressed')).toBe('true')
    await hit('program-program-5')
    await silence()
    await sound()
    await el('performance-master-level').press('Home')
    await silence()
    await el('performance-master-level').press('End')
    await expect.poll(energy).toBeGreaterThan(0.001)
    await hit('synth-filter-envelope')
    await el('synth-oscillator-type').press('End')
    expect(await el('synth-oled').textContent()).toContain('6000 ms')
    await hit('program-program-7')
    await silence()
    await sound(48)
    await hit('program-layer-scene')
    await silence()
    await sound(72)
    await hit('program-layer-scene')
    await hit('editor-5')
    await el('edit-program-point-0').selectOption('3')
    await el('edit-program-point-2').selectOption('7')
    await el('edit-program-point-1-width').selectOption('2')
    await el('edit-synth-layer-a-zone').selectOption('1')
    await hit('edit-program-morph-assign-control-pedal')
    await el('piano-layer-a-level').press('Home')
    await hit('edit-program-morph-assign-control-pedal')
    await send(176, 11, 127)
    await expect.poll(() => el('piano-layer-a-level').getAttribute('aria-valuenow')).toBe('0')
    await hit('store-as')
    await el('name').fill('Test split')
    await hit('store')
    await hit('slot-2')
    await sound()
    await hit('store')
    expect(await el('program-oled').textContent()).toContain('Test split')
    await hit('live')
    await hit('slot-33')
    await hit('organ-section-on')
    await hit('live')
    await el('program-program-dial').press('Shift+ArrowUp')
    expect(await page.locator('.slots button').count()).toBe(32)
    await page.reload()
    await page.getByText('Grand ready').waitFor()
    await hit('program-program-3')
    expect(await el('program-oled').textContent()).toContain('Test split')
    await hit('program-live-mode')
    await hit('program-program-2')
    expect(await el('organ-section-on').getAttribute('aria-pressed')).toBe('true')
    await hit('synth-section-on')
    await hit('synth-arpeggiator-run')
    await hit('synth-kb-hold')
    await hit('sustain')
    await sound()
    await send(128, 60, 0)
    await el('program-transpose').click({ modifiers: ['Shift'] })
    await silence()
    expect(await el('sustain').getAttribute('aria-pressed')).toBe('false')
    await expect.poll(stats).toEqual(baseline)
    await sound()
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    await silence()
    expect(errors).toEqual([])
  } finally {
    await browser.close()
    await server.close()
  }
}, 45000)

// Use Chromium's sample-timed suspend for mid-render changes. The Node
// implementation can finish rendering before its async suspend is registered.
it('keeps rotor motion continuous immediately after a fast command, then diverges from slow', async () => {
  const server = await createServer({
    server: { host: '127.0.0.1', port: 0, hmr: false },
    logLevel: 'error',
  })
  await server.listen()
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    await page.route('**/motor-test', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: `<script type="module">
 import {Mixer} from '/src/mixer.ts'
 import {defaults} from '/src/settings.ts'
 window.rotorTest={Mixer,defaults}
 </script>`,
      }),
    )
    await page.goto(server.resolvedUrls!.local[0] + 'motor-test')
    const delta = await page.evaluate(async () => {
      const { Mixer, defaults } = window.rotorTest
      const rate = 24000
      async function render(speedChange: boolean) {
        const ctx = new OfflineAudioContext(2, rate, rate)
        const p = defaults()
        p.organ.on = true
        p.rotor.organ = true
        const mixer = new Mixer(ctx)
        mixer.configure(p, 0)
        const tone = ctx.createOscillator()
        tone.frequency.value = 1200
        tone.connect(mixer.inputs[2])
        tone.start()
        const paused = ctx.suspend(0.32)
        const rendered = ctx.startRendering()
        await paused
        p.rotor.fast = speedChange
        mixer.configure(p, ctx.currentTime)
        await ctx.resume()
        const data = (await rendered).getChannelData(0).slice()
        mixer.dispose()
        return data
      }
      const base = await render(false),
        ramp = await render(true)
      const diff = base.map((x, i) => x - ramp[i])
      function rms(start: number, end: number) {
        const x = diff.subarray(start * rate, end * rate)
        return Math.sqrt(x.reduce((sum, y) => sum + y * y, 0) / x.length)
      }
      return [rms(0, 0.315), rms(0.321, 0.326), rms(0.55, 0.9)]
    })
    expect(delta[0]).toBeLessThan(0.00001)
    expect(delta[1]).toBeLessThan(delta[2] * 0.1)
    expect(delta[2]).toBeGreaterThan(0.01)
  } finally {
    await browser.close()
    await server.close()
  }
}, 15000)
