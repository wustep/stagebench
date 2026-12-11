// @vitest-environment node
import { chromium, type Browser, type Page } from 'playwright'
import { createServer, type ViteDevServer } from 'vite'
import { beforeAll, afterAll, it, expect } from 'vitest'
import { types } from './settings'

declare global {
  interface Window {
    send: (...bytes: number[]) => void
    energy: () => number
    wetPath: () => string[]
    audioStats: () => { nodes: number; destinations: number; contexts: number }
  }
}

let browser: Browser, page: Page, server: ViteDevServer
const errors: string[] = []
beforeAll(async () => {
  server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' })
  await server.listen()
  browser = await chromium.launch()
  page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  await page.addInitScript(() => {
    const port = Object.assign(new EventTarget(), { id: 'input', state: 'connected' })
    const access = Object.assign(new EventTarget(), { inputs: new Map([[port.id, port]]) })
    Object.defineProperty(navigator, 'requestMIDIAccess', { value: async () => access })
    window.send = (...data) => port.dispatchEvent(Object.assign(new Event('midimessage'), { data }))
    const nodes = new Map<AudioNode, Set<AudioNode | AudioParam>>()
    const contexts = new Set<BaseAudioContext>()
    let meter: AnalyserNode,
      destinations = 0
    const { connect, disconnect } = AudioNode.prototype
    AudioNode.prototype.connect = function (
      this: AudioNode,
      target: AudioNode | AudioParam,
      ...args: number[]
    ) {
      contexts.add(this.context)
      const peers = nodes.get(this) ?? new Set()
      nodes.set(this, peers.add(target))
      if (target instanceof AudioDestinationNode) {
        destinations++
        meter = this.context.createAnalyser()
        Reflect.apply(connect, this, [meter])
      }
      return Reflect.apply(connect, this, [target, ...args])
    } as typeof connect
    AudioNode.prototype.disconnect = function (this: AudioNode, ...args: unknown[]) {
      if (!args.length) nodes.delete(this)
      else nodes.get(this)?.delete(args[0] as AudioNode)
      Reflect.apply(disconnect, this, args)
    }
    // Walk the connections actually made by the app. Ignore feedback cycles
    // and AudioParam side inputs, then select the path through every wet arm.
    window.wetPath = () => {
      let longest: string[] = []
      function visit(node: AudioNode, path: Set<AudioNode>) {
        if (path.has(node)) return
        path.add(node)
        if (node instanceof AudioDestinationNode) {
          const names = [...path].map((n) => n.constructor.name).filter((n) => n !== 'GainNode')
          if (names.length > longest.length) longest = names
        }
        for (const peer of nodes.get(node) ?? []) if (peer instanceof AudioNode) visit(peer, path)
        path.delete(node)
      }
      for (const node of nodes.keys()) if (node instanceof AudioBufferSourceNode) visit(node, new Set())
      return longest
    }
    window.audioStats = () => ({
      nodes: [...nodes.values()].filter((s) => s.size).length,
      destinations,
      contexts: contexts.size,
    })
    window.energy = () => {
      const signal = new Float32Array(meter.fftSize)
      meter.getFloatTimeDomainData(signal)
      return Math.sqrt(signal.reduce((a, x) => a + x * x, 0) / signal.length)
    }
  })
}, 15000)
afterAll(async () => {
  await browser.close()
  await server.close()
  expect(errors).toEqual([])
})
async function open(status = 'Grand ready') {
  await page.goto(server.resolvedUrls!.local[0])
  await page.mouse.click(2, 2)
  await page.getByText(status, { exact: true }).waitFor({ timeout: 8000 })
  return page.evaluate(() => window.audioStats())
}
const energy = () => page.evaluate(() => window.energy())
const stats = () => page.evaluate(() => window.audioStats())
async function sound() {
  await page.evaluate(() => window.send(144, 60, 104))
  await expect.poll(energy).toBeGreaterThan(0.002)
}
async function release() {
  await page.evaluate(() => window.send(128, 60, 0))
}
const quiet = () => expect.poll(energy).toBeLessThan(0.00001)

it('plays every model through the hardware type button and editor, with feedback and one audio destination', async () => {
  const baseline = await open()
  for (const [j, name] of types.entries()) {
    if (j) await page.locator('#piano-piano-type').click()
    await page.getByText(name + ' ready', { exact: true }).waitFor()
    expect(await page.locator('#program-oled').getAttribute('aria-label')).toContain(name)
    await sound()
    await release()
    await expect.poll(stats).toEqual(baseline)
  }
  await page.locator('#editor-0').click()
  await page.locator('#edit-piano-piano-type').selectOption('2')
  await page.locator('#edit-piano-timbre').selectOption('5')
  expect(await page.locator('#piano-timbre').getAttribute('aria-description')).toBe('Dyno 2')
  expect(baseline.contexts).toBe(1)
  expect(baseline.destinations).toBe(1)
}, 20000)

it('holds and damps MIDI notes with UI, Space and CC64, obeys SUSTPED and mutes a held note with Master', async () => {
  const baseline = await open()
  for (const action of ['ui', 'space', 'cc']) {
    async function pedal(down: boolean) {
      if (action === 'ui') await page.locator('#sustain').click()
      else if (action === 'space') {
        if (down) {
          await page.mouse.click(2, 2)
          await page.keyboard.down('Space')
        } else await page.keyboard.up('Space')
      } else await page.evaluate((v) => window.send(176, 64, v), down ? 127 : 0)
    }
    await pedal(true)
    await sound()
    await release()
    await page.waitForTimeout(390)
    expect(await energy()).toBeGreaterThan(0.001)
    await pedal(false)
    await quiet()
  }
  await page.locator('#piano-sustped').click()
  await page.locator('#sustain').click()
  await sound()
  await release()
  await expect.poll(stats).toEqual(baseline)
  await quiet()
  await sound()
  await page.locator('#performance-master-level').press('Home')
  await quiet()
  await page.locator('#performance-master-level').press('End')
  await expect.poll(energy).toBeGreaterThan(0.001)
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await expect.poll(stats).toEqual(baseline)
  await quiet()
}, 20000)

it('follows B, supports manual FX focus and Shift, retires active chains after bypass', async () => {
  const baseline = await open()
  const click = (id: string) => page.locator('#' + id).click()
  await click('piano-layer-b-on')
  expect(await page.locator('#editor-1').textContent()).toBe('Effects B')
  await click('effects-layer-focus-piano')
  expect(await page.locator('#editor-1').textContent()).toBe('Effects A')
  await page.locator('#effects-layer-focus-piano').click({ modifiers: ['Shift'] })
  expect(await page.locator('#editor-1').textContent()).toBe('Effects Group')
  await click('effects-shift')
  await click('effects-reverb-on')
  expect(await page.locator('#effects-reverb-on').getAttribute('aria-description')).toContain('Global')
  await click('editor-1')
  await page.locator('#edit-effects-amp-simulator-variation').selectOption('6')
  await click('editor-1')
  for (const id of ['mod-1', 'mod-2', 'amp-eq', 'delay', 'compressor']) await click('effects-' + id + '-on')
  await sound()
  expect((await stats()).nodes).toBeGreaterThan(baseline.nodes + 30)
  const path = await page.evaluate(() => window.wetPath())
  expect(path).toEqual([
    'AudioBufferSourceNode',
    'BiquadFilterNode', // B velocity filter
    'StereoPannerNode', // Mod 1
    'DelayNode',
    'StereoPannerNode', // Chorus
    'DelayNode',
    'WaveShaperNode',
    'BiquadFilterNode',
    'BiquadFilterNode',
    'BiquadFilterNode',
    'DynamicsCompressorNode',
    'ConvolverNode',
    'BiquadFilterNode',
    'WaveShaperNode',
    'BiquadFilterNode',
    'DelayNode',
    'StereoPannerNode', // Rotary
    'WaveShaperNode',
    'AudioDestinationNode',
  ])
  await click('effects-mod-1-variation')
  await click('effects-reverb-variation')
  await click('performance-rotary-slow-fast')
  await click('effects-section-on')
  await release()
  await expect.poll(stats).toEqual(baseline)
  await quiet()
}, 20000)

it('flashes the missing type, retains an audible fallback, and can select a healthy bank', async () => {
  await page.route('**/grand/60-7.ogg', (route) =>
    route.fulfill({ body: 'corrupt', contentType: 'audio/ogg' }),
  )
  await open('Sample error · synth fallback')
  expect(await page.locator('#piano .flash').count()).toBe(1)
  expect(await page.locator('#program-oled').textContent()).toContain('Grand error')
  await sound()
  await release()
  await page.locator('#piano-piano-type').click()
  await page.getByText('Upright ready', { exact: true }).waitFor()
  expect(await page.locator('#piano .flash').count()).toBe(0)
  await page.unrouteAll()
}, 15000)

it('clears repeats on blur and restores the delay on a fresh strike', async () => {
  const baseline = await open()
  await page.locator('#effects-delay-on').click()
  await sound()
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await expect.poll(stats).toEqual(baseline)
  await page.waitForTimeout(550)
  await quiet()
  await sound()
  await release()
  await page.waitForTimeout(525)
  expect(await energy()).toBeGreaterThan(0.0003)
}, 15000)
