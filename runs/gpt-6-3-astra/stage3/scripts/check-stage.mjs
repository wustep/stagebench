import { chromium } from 'playwright'
import { preview } from 'vite'
import { writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const server = await preview({ preview: { port: 0, host: '127.0.0.1' } })
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.addInitScript(() => {
    const port = Object.assign(new EventTarget(), { id: 'keyboard', state: 'connected' })
    Object.defineProperty(navigator, 'requestMIDIAccess', {
      value: async () => Object.assign(new EventTarget(), { inputs: new Map([[port.id, port]]) }),
    })
    window.send = (...data) => port.dispatchEvent(Object.assign(new Event('midimessage'), { data }))
    const contexts = new Set()
    let destinations = 0,
      meter
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (target, ...args) {
      contexts.add(this.context)
      if (target instanceof AudioDestinationNode) {
        destinations++
        meter = this.context.createAnalyser()
        connect.call(this, meter)
      }
      return connect.call(this, target, ...args)
    }
    window.graph = () => ({ contexts: contexts.size, destinations })
    window.rms = () => {
      const data = new Float32Array(meter.fftSize)
      meter.getFloatTimeDomainData(data)
      return Math.sqrt(data.reduce((sum, x) => sum + x * x, 0) / data.length)
    }
  })
  await page.goto(server.resolvedUrls.local[0])
  await page.mouse.click(1, 1)
  await page.getByText('Grand ready').waitFor()
  const hit = (id) => page.locator('#' + id).click()
  const output = []
  for (const n of [1, 3, 4, 5, 6, 7, 8]) {
    await hit('program-program-' + n)
    const program = await page.locator('.readout strong').textContent()
    await page.waitForTimeout(200)
    for (const note of n === 7 ? [48, 72] : [60]) {
      const maxRMS = await page.evaluate(async (note) => {
        send(144, note, 100)
        let peak = 0
        for (let i = 0; i < 12; i++) {
          await new Promise((r) => setTimeout(r, 45))
          peak = Math.max(peak, rms())
        }
        send(128, note, 0)
        return peak
      }, note)
      assert.ok(maxRMS > 0.001, program)
      output.push({ program, note, maxRMS })
    }
  }
  await page.locator('#program-transpose').click({ modifiers: ['Shift'] })
  await page.waitForTimeout(240)
  const result = await page.evaluate(() => ({ ...graph(), panicRMS: rms() }))
  assert.equal(result.contexts, 1)
  assert.equal(result.destinations, 1)
  assert.ok(result.panicRMS < 0.00001)
  assert.deepEqual(errors, [])
  const report = {
    description:
      'Production build in Chromium. Maximum of 12 RMS windows per MIDI strike at velocity 100, taken 45 ms apart at the master output. Panic read after 240 ms.',
    ...result,
    output,
    errors,
  }
  console.log(report)
  await writeFile('evidence/stage3-playback.json', JSON.stringify(report, null, 2) + '\n')
} finally {
  await browser.close()
  await server.close()
}
