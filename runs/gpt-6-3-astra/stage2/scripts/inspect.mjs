import { chromium } from 'playwright'
import { preview } from 'vite'
const server = await preview({ preview: { port: 0, host: '127.0.0.1' } })
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.on('console', (m) => console.log(m.type(), m.text()))
  page.on('pageerror', console.log)
  await page.addInitScript(() => {
    const original = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (node, ...rest) {
      if (node instanceof AudioDestinationNode) {
        const meter = this.context.createAnalyser()
        original.call(this, meter)
        window.meter = meter
      }
      return original.call(this, node, ...rest)
    }
    const input = Object.assign(new EventTarget(), { id: 'test', state: 'connected' })
    Object.defineProperty(navigator, 'requestMIDIAccess', {
      value: async () => Object.assign(new EventTarget(), { inputs: new Map([['test', input]]) }),
    })
    window.midi = (...data) => input.dispatchEvent(Object.assign(new Event('midimessage'), { data }))
  })
  await page.goto(server.resolvedUrls.local[0])
  await page.mouse.click(2, 2)
  await page.getByText('Grand ready').waitFor({ timeout: 4000 })
  console.log(
    'real-time MIDI output',
    await page.evaluate(async () => {
      function read() {
        const data = new Float32Array(2048)
        meter.getFloatTimeDomainData(data)
        return Math.sqrt(data.reduce((s, x) => s + x * x, 0) / data.length)
      }
      const logs = [meter.context.state]
      const delay = (ms) => new Promise((r) => setTimeout(r, ms))
      for (const v of [30, 70, 110]) {
        midi(144, 60, v)
        await delay(120)
        logs.push(read())
        midi(176, 64, 127)
        midi(128, 60, 0)
        await delay(400)
        logs.push(read())
        midi(176, 64, 0)
        await delay(380)
        logs.push(read())
      }
      return logs
    }),
  )
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height })
    console.log(
      await page.evaluate(() => {
        let get = (q) => {
          const r = document.querySelector(q).getBoundingClientRect()
          return [r.x, r.y, r.width, r.height].map((v) => v.toFixed(2)).join(' ')
        }
        const inputs = [...document.querySelectorAll('[data-control]')]
        return {
          size: [document.body.scrollWidth, document.body.scrollHeight],
          measure: ['.instrument', '.deck', '.bed', '.white', '.black', '#program-oled', '#synth-oled'].map(
            (q) => q + ' ' + get(q),
          ),
          bands: Array.from(document.querySelectorAll('section'), (el) => [
            el.id,
            get('#' + el.id),
            el.querySelectorAll('[data-control]').length,
          ]),
          counts: ['knob', 'fader', 'encoder', 'stick', 'wheel', 'drawbar', 'button'].map((k) => [
            k,
            inputs.filter((el) => el.dataset.control === k).length,
          ]),
          blocked: inputs
            .filter((el) => {
              const r = el.getBoundingClientRect()
              return !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
            })
            .map((el) => el.id),
        }
      }),
    )
  }
} finally {
  await browser.close()
  await server.close()
}
