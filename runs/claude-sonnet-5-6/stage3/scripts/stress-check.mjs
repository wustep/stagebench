// Seeded random use of every control while notes play, in real Chromium
// (Phase 3: all three sections, programs, splits, scenes and morphs):
//   pnpm build && node scripts/stress-check.mjs
// Fails on any console/page error, a non-finite or over-range output sample,
// or if Shift + Transpose does not end in silence.
import fs from 'node:fs'
import { chromium } from 'playwright'
import { serveDirectory } from '../../inputs/harness/capture.mjs'

const server = await serveDirectory('dist')
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors = []
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
page.on('pageerror', (e) => errors.push(e.message))
await page.addInitScript(() => {
  const input = { id: 'c', name: 'Stress port', state: 'connected', onmidimessage: null }
  navigator.requestMIDIAccess = async () => ({ inputs: new Map([['c', input]]), onstatechange: null })
  window.__midi = (...d) => input.onmidimessage?.({ data: new Uint8Array(d) })
  const connect = AudioNode.prototype.connect
  AudioNode.prototype.connect = function (target, ...rest) {
    if (target instanceof AudioDestinationNode) {
      const analyser = target.context.createAnalyser()
      analyser.fftSize = 32768
      window.__analyser = analyser
      connect.call(this, analyser)
    }
    return connect.call(this, target, ...rest)
  }
})
await page.goto(server.url, { waitUntil: 'networkidle' })
await page.waitForSelector('[aria-label="Piano status"][data-phase="ready"]')
await page.mouse.click(1, 1)

const listen = () =>
  page.evaluate(() => {
    const data = new Float32Array(32768)
    window.__analyser.getFloatTimeDomainData(data)
    let peak = 0
    let finite = true
    for (const v of data) {
      if (!Number.isFinite(v)) finite = false
      peak = Math.max(peak, Math.abs(v))
    }
    return { peak, finite }
  })

let seed = 7
const random = (n) => {
  seed = (seed * 48271) % 2147483647
  return seed % n
}
const ids = await page.evaluate(() => [...document.querySelectorAll('.control')].map((c) => c.id))
// Weight the working sections, but touch everything.
const working = ids.filter((id) => /^(piano|organ|synth|fx|rotary|master|pitch|mod|transpose|program|page|store|split|live|layer|morph|solo)/.test(id))
let loudest = 0
let finite = true
const ACTIONS = 1200
for (let i = 0; i < ACTIONS; i += 1) {
  const id = random(5) ? working[random(working.length)] : ids[random(ids.length)]
  const control = page.locator(`#${id}`)
  const kind = await control.getAttribute('data-control')
  if (kind === 'button' || kind === 'selector') {
    if (random(3)) await control.click({ modifiers: random(8) ? [] : ['Shift'] })
    else {
      await control.focus()
      await page.keyboard.press(random(2) ? 'Enter' : 'Space')
    }
  } else {
    await control.focus()
    await page.keyboard.press(['ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'][random(6)])
  }
  if (random(2) === 0) {
    const note = 28 + random(73)
    await page.evaluate(([n, v]) => window.__midi(0x90, n, v), [note, 1 + random(127)])
    if (random(3)) await page.evaluate((n) => window.__midi(0x80, n, 0), note)
  }
  if (random(25) === 0) await page.evaluate((v) => window.__midi(0xb0, 64, v), random(2) * 127)
  if (i % 25 === 24) {
    const heard = await listen()
    loudest = Math.max(loudest, heard.peak)
    finite &&= heard.finite
  }
}
// Panic, then everything must be silent.
if ((await page.getAttribute('#program-shift', 'aria-pressed')) === 'true') await page.click('#program-shift')
await page.click('#transpose', { modifiers: ['Shift'] })
await page.waitForTimeout(2500)
const after = await listen()
const clock = await page.evaluate(() => document.querySelector('[aria-label="Piano status"]').textContent)
await browser.close()
await server.close()

const report = {
  actions: ACTIONS,
  controls: ids.length,
  errors,
  outputAlwaysFinite: finite,
  loudestPeak: Number(loudest.toFixed(3)),
  peakAfterPanic: Number(after.peak.toFixed(5)),
  status: clock,
}
fs.writeFileSync('evidence/stage3-stress-check.json', `${JSON.stringify(report, null, 2)}\n`)
console.log(JSON.stringify(report, null, 2))
if (errors.length || !finite || loudest > 1.001 || after.peak > 0.001) process.exit(1)
