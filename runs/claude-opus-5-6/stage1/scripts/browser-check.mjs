#!/usr/bin/env node
// Drives the built app in real Chromium and writes evidence/stage1-browser-check.json:
// measured geometry, reachability of every control, interaction, and sound recorded from the page's
// own output while a scripted MIDI device plays. Run after `pnpm build`:
//
//   node scripts/browser-check.mjs [server module, default ../inputs/harness/capture.mjs]
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'

const { serveDirectory } = await import(pathToFileURL(path.resolve(process.argv[2] ?? '../inputs/harness/capture.mjs')).href)
const round = (value, digits = 4) => Number(value.toFixed(digits))
const failures = []
const check = (name, ok, detail) => { if (!ok) failures.push(`${name}: ${JSON.stringify(detail)}`) }

const measure = () => {
  const box = (element) => { const { x, y, width, height } = element.getBoundingClientRect(); return { x, y, width, height } }
  const instrument = box(document.querySelector('#instrument'))
  const controls = [...document.querySelectorAll('[data-control]')]
  const reachable = (element) => {
    const r = element.getBoundingClientRect()
    for (const fx of [0.5, 0.25, 0.75]) for (const fy of [0.5, 0.2, 0.8]) {
      const hit = document.elementFromPoint(r.x + r.width * fx, r.y + r.height * fy)
      if (hit && element.contains(hit)) return true
    }
    return false
  }
  const keys = [...document.querySelectorAll('.key')]
  const [white, black] = ['.key.white', '.key.black'].map((selector) => box(document.querySelector(selector)))
  return {
    viewport: { width: innerWidth, height: innerHeight },
    instrument, widthFraction: instrument.width / innerWidth, aspectRatio: instrument.width / instrument.height,
    deckFraction: document.querySelector('#control-deck').getBoundingClientRect().height / instrument.height,
    sections: [...document.querySelectorAll('[data-section]')].map((section) => ({ id: section.dataset.section, fraction: section.getBoundingClientRect().width / instrument.width, controls: section.querySelectorAll('[data-control]').length })),
    keys: { total: keys.length, white: document.querySelectorAll('.key.white').length, black: document.querySelectorAll('.key.black').length, first: keys[0].getAttribute('aria-label'), last: keys.at(-1).getAttribute('aria-label'), blackHeightFraction: black.height / white.height },
    controls: controls.length, unreachable: [...controls, ...keys].filter((element) => !reachable(element)).map((element) => element.id),
    oleds: [...document.querySelectorAll('[data-oled]')].map((oled) => ({ section: oled.dataset.oled, overflow: oled.scrollHeight > oled.clientHeight || oled.scrollWidth > oled.clientWidth })),
    scroll: { x: document.documentElement.scrollWidth - innerWidth, y: document.documentElement.scrollHeight - innerHeight },
    clipped: instrument.x < 0 || instrument.x + instrument.width > innerWidth || instrument.y < 0 || instrument.y + instrument.height > innerHeight,
  }
}

/** Installed before the app: a fake MIDI port, and a tap that records whatever reaches the speakers. */
const instrumentPage = () => {
  const port = { id: 'check', name: 'Check Keys', state: 'connected', onmidimessage: null }
  Object.defineProperty(navigator, 'requestMIDIAccess', { value: async () => ({ inputs: new Map([[port.id, port]]), onstatechange: null }) })
  window.send = (...data) => port.onmidimessage?.({ data: Uint8Array.from(data) })
  const connect = AudioNode.prototype.connect
  AudioNode.prototype.connect = function (target, ...rest) {
    if (target instanceof AudioDestinationNode && this.context instanceof AudioContext) {
      const recorder = this.context.createScriptProcessor(1024, 2, 1)
      window.recorded = []
      window.rate = this.context.sampleRate
      recorder.onaudioprocess = (event) => window.recorded.push(event.inputBuffer.getChannelData(0).slice())
      connect.call(this, recorder)
      connect.call(recorder, target)
    }
    return connect.call(this, target, ...rest)
  }
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  window.wait = wait
  window.take = () => {
    const blocks = window.recorded.splice(0)
    const all = new Float32Array(blocks.length * 1024)
    blocks.forEach((block, i) => all.set(block, i * 1024))
    return all
  }
  window.level = (signal) => 10 * Math.log10(signal.reduce((sum, value) => sum + value * value, 0) / (signal.length || 1) + 1e-12)
}

const server = await serveDirectory('dist')
const browser = await chromium.launch()
const report = { geometry: {}, interaction: { unmoved: [], loudestWhileMovingDb: -120 } }

const open = async (viewport, init) => {
  const page = await browser.newPage({ viewport })
  const problems = []
  page.on('console', (message) => { if (message.type() === 'error') problems.push(message.text()) })
  page.on('pageerror', (error) => problems.push(error.message))
  if (init) await page.addInitScript(init)
  await page.goto(server.url, { waitUntil: 'networkidle' })
  await page.waitForSelector('[data-status="piano"][data-tone="good"]')
  return { page, problems }
}

const geometry = async (name, viewport) => {
  const { page, problems } = await open(viewport)
  const m = await page.evaluate(measure)
  report.geometry[name] = JSON.parse(JSON.stringify(m, (_, value) => (typeof value === 'number' ? round(value) : value)))
  check(`${name} keys`, m.keys.total === 73 && m.keys.white === 43 && m.keys.black === 30, m.keys)
  check(`${name} fits`, !m.clipped && m.scroll.x <= 0, { scroll: m.scroll, instrument: m.instrument })
  check(`${name} displays`, m.oleds.length === 2 && m.oleds.every((oled) => !oled.overflow), m.oleds)
  if (name === 'desktop') {
    check('desktop width 88-97%', m.widthFraction >= 0.88 && m.widthFraction <= 0.97, m.widthFraction)
    check('desktop no vertical scroll', m.scroll.y <= 0, m.scroll)
    check('all controls and keys reachable', m.unreachable.length === 0, m.unreachable)
  }
  check(`${name} console`, problems.length === 0, problems)
  await page.close()
}

const SWEEPS = 4
/** Moves every nth control, so several pages can share the sweep. */
const interaction = async (nth) => {
  const { page, problems } = await open({ width: 1440, height: 900 }, instrumentPage)
  const unmoved = []
  const controls = await page.$$eval('[data-control]', (all) => all.map((element) => ({ id: element.id, kind: element.dataset.control })))
  for (const { id, kind } of controls.filter((_, i) => i % SWEEPS === nth)) {
    const element = page.locator(`[id="${id}"]`)
    const before = await element.getAttribute('data-value')
    const box = await element.boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    const button = kind === 'toggle' || kind === 'selector'
    let after
    if (button) {
      await page.mouse.up()
      after = await element.getAttribute('data-value')
    } else {
      // One of two opposite drags must move it, whichever end stop it starts on.
      await page.mouse.move(box.x + box.width / 2 + 9, box.y + box.height / 2 - 14)
      after = await element.getAttribute('data-value')
      if (after === before) {
        await page.mouse.move(box.x + box.width / 2 - 9, box.y + box.height / 2 + 14)
        after = await element.getAttribute('data-value')
      }
      await page.mouse.up()
    }
    if (after === before) unmoved.push(id)
  }
  const silent = await page.evaluate(() => { const signal = window.take(); return { seconds: signal.length / window.rate, level: window.level(signal) } })
  report.interaction.unmoved.push(...unmoved)
  report.interaction.loudestWhileMovingDb = Math.max(report.interaction.loudestWhileMovingDb, round(silent.level, 1))
  check('every control moves', unmoved.length === 0, unmoved)
  check('panel is silent', silent.level <= -119 && silent.seconds > 0.1, silent)
  check('interaction console', problems.length === 0, problems)

  if (nth > 0) return page.close()
  // Zoomed view keeps the same controls and does not widen the page.
  await page.getByRole('button', { name: 'Organ', exact: true }).click()
  await page.screenshot({ path: 'evidence/stage1-zoom-organ.png' })
  const zoom = await page.evaluate(measure)
  check('zoom keeps page width', zoom.scroll.x <= 0 && zoom.instrument.width > 2000, { scroll: zoom.scroll, instrument: zoom.instrument })
  await page.close()
}

const sound = async () => {
  const { page, problems } = await open({ width: 1440, height: 900 }, instrumentPage)
  await page.mouse.click(2, 2)
  await page.waitForSelector('[data-status="sound"][data-tone="good"]')
  report.sound = await page.evaluate(async () => {
    const { send, wait, take, level } = window
    const jump = (signal) => signal.reduce((max, value, i) => (i ? Math.max(max, Math.abs(value - signal[i - 1])) : 0), 0)
    const peak = (signal) => signal.reduce((max, value) => Math.max(max, Math.abs(value)), 0)
    const clear = async () => { send(0xb0, 64, 0); send(0xb0, 123, 0); await wait(400); take() }
    const result = { velocityDb: {} }
    await clear()
    for (const velocity of [20, 50, 80, 110, 127]) {
      send(0x90, 60, velocity)
      await wait(500)
      result.velocityDb[velocity] = level(take())
      await clear()
    }
    send(0x90, 60, 100); await wait(400); send(0x80, 60, 0); await wait(500); take(); await wait(300)
    result.afterReleaseDb = level(take())
    send(0xb0, 64, 127); send(0x90, 60, 100); await wait(400); send(0x80, 60, 0); await wait(500); take(); await wait(300)
    result.afterReleaseWithPedalDb = level(take())
    await clear()
    send(0x90, 60, 100); await wait(400)
    const before = take(); window.dispatchEvent(new Event('blur')); await wait(300)
    const after = take()
    result.blurCut = { largestStepBefore: jump(before), largestStepAfter: jump(after) }
    await wait(200); take(); await wait(200)
    result.afterBlurDb = level(take())
    for (const note of [40, 47, 52, 55, 59, 64, 67, 71, 76, 79]) send(0x90, note, 120)
    await wait(600)
    result.tenNoteChordPeak = peak(take())
    return result
  })
  report.sound = JSON.parse(JSON.stringify(report.sound, (_, value) => (typeof value === 'number' ? round(value) : value)))
  const { velocityDb, afterReleaseDb, afterReleaseWithPedalDb, blurCut, afterBlurDb, tenNoteChordPeak } = report.sound
  const levels = Object.values(velocityDb)
  check('level follows velocity', levels.every((level, i) => i === 0 || level > levels[i - 1]) && levels[0] > -80, velocityDb)
  check('release and pedal', afterReleaseDb < afterReleaseWithPedalDb - 25, { afterReleaseDb, afterReleaseWithPedalDb })
  check('blur stops sound without a click', afterBlurDb < -90 && blurCut.largestStepAfter <= blurCut.largestStepBefore, { afterBlurDb, blurCut })
  check('chord does not clip', tenNoteChordPeak < 0.999 && tenNoteChordPeak > 0.05, tenNoteChordPeak)
  check('sound console', problems.length === 0, problems)
  await page.close()
}

const touch = async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const page = await context.newPage()
  await page.goto(server.url, { waitUntil: 'networkidle' })
  const points = await page.evaluate(() => [60, 64, 67].map((midi, id) => {
    const r = document.querySelector(`[data-midi="${midi}"]`).getBoundingClientRect()
    return { x: r.x + r.width / 2, y: r.y + r.height * 0.85, id }
  }))
  const client = await context.newCDPSession(page)
  const held = () => page.$$eval('.key[aria-pressed="true"]', (keys) => keys.map((key) => Number(key.dataset.midi)))
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points })
  const all = await held()
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [points[1]] })
  const two = await held()
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  report.touch = { threeFingers: all, afterLiftingOne: two, afterLiftingAll: await held() }
  check('multi-touch', all.length === 3 && two.length === 2 && report.touch.afterLiftingAll.length === 0, report.touch)
  await context.close()
}

try {
  // Sound is timed, so it runs on its own; the rest is independent.
  await Promise.all([geometry('desktop', { width: 1440, height: 900 }), geometry('narrow', { width: 390, height: 844 }), touch(), ...Array.from({ length: SWEEPS }, (_, i) => interaction(i))])
  await sound()
} finally {
  await browser.close()
  await server.close()
}
report.failures = failures
fs.writeFileSync('evidence/stage1-browser-check.json', `${JSON.stringify(report, null, 2)}\n`)
console.log(JSON.stringify({ ...report, geometry: undefined }, null, 1))
console.log(JSON.stringify(report.geometry.desktop), JSON.stringify(report.geometry.narrow))
process.exitCode = failures.length ? 1 : 0
