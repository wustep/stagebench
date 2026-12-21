// Real-browser verification of the Phase 3 instrument:
//   pnpm build && node scripts/phase3-browser-check.mjs
// Plays notes on a stand-in Web MIDI port, operates the panel with the mouse and
// keyboard, measures what reaches the audio output and writes
// evidence/stage3-browser-check.json.
import fs from 'node:fs'
import { chromium } from 'playwright'
import { serveDirectory } from '../../inputs/harness/capture.mjs'

const instrumentAudio = () => {
  const input = { id: 'check', name: 'Check port', state: 'connected', onmidimessage: null }
  window.__midiRequests = 0
  navigator.requestMIDIAccess = async () => {
    window.__midiRequests += 1
    return { inputs: new Map([['check', input]]), onstatechange: null }
  }
  window.__midi = (...data) => input.onmidimessage?.({ data: new Uint8Array(data) })

  window.__chunks = []
  window.__contexts = 0
  const Native = window.AudioContext
  window.AudioContext = class extends Native {
    constructor(...args) {
      super(...args)
      window.__contexts += 1
    }
  }
  const connect = AudioNode.prototype.connect
  AudioNode.prototype.connect = function (target, ...rest) {
    if (target instanceof AudioDestinationNode) {
      const context = target.context
      window.__context = context
      const tap = context.createScriptProcessor(1024, 2, 2)
      tap.onaudioprocess = (e) => {
        window.__chunks.push({
          t: e.playbackTime,
          left: e.inputBuffer.getChannelData(0).slice(),
          right: e.inputBuffer.getChannelData(1).slice(),
        })
        if (window.__chunks.length > 600) window.__chunks.shift()
      }
      connect.call(this, tap)
      connect.call(tap, target)
      return target
    }
    return connect.call(this, target, ...rest)
  }
}

const server = await serveDirectory('dist')
const browser = await chromium.launch()
const report = { browser: `Chromium ${browser.version()}`, console: [], failures: [] }
const expect = (ok, what) => ok || report.failures.push(what)

const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const page = await context.newPage()
// The measuring tap itself uses a deprecated node; that warning is not the app's.
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !m.text().includes('ScriptProcessorNode') && report.console.push(`${m.type()}: ${m.text()}`))
page.on('pageerror', (e) => report.console.push(`pageerror: ${e.message}`))
await page.addInitScript(instrumentAudio)
const load = async () => {
  await page.goto(server.url, { waitUntil: 'networkidle' })
  await page.waitForSelector('[aria-label="Piano status"][data-phase="ready"]')
  await page.mouse.click(1, 1)
  await page.waitForFunction(() => window.__context.state === 'running')
}

/** Silences the instrument, plays `notes` for `hold` seconds, and measures. */
const play = (notes, { hold = 0.5, total = 0.9, velocity = 100, settle = 250 } = {}) =>
  page.evaluate(
    async ({ notes, hold, total, velocity, settle }) => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms))
      await wait(settle)
      window.__chunks.length = 0
      const start = window.__context.currentTime
      for (const n of notes) window.__midi(0x90, n, velocity)
      await wait(hold * 1000)
      for (const n of notes) window.__midi(0x80, n, 0)
      await wait((total - hold) * 1000 + 80)
      const rate = window.__context.sampleRate
      const samples = []
      let peak = 0
      for (const c of window.__chunks) {
        if (c.t < start) continue
        for (let i = 0; i < c.left.length; i += 1) {
          samples.push((c.left[i] + c.right[i]) / 2)
          peak = Math.max(peak, Math.abs(c.left[i]), Math.abs(c.right[i]))
        }
      }
      const part = samples.slice(0, Math.floor(hold * rate))
      const energy = part.reduce((s, v) => s + v * v, 0)
      const slope = part.reduce((s, v, i) => s + (v - (part[i - 1] ?? 0)) ** 2, 0)
      const round = (v) => Number(v.toFixed(3))
      return {
        db: round(10 * Math.log10(energy / Math.max(1, part.length) + 1e-12)),
        brightness: round(Math.sqrt(slope / (energy + 1e-12))),
        peak: round(peak),
      }
    },
    { notes, hold, total, velocity, settle },
  )

const press = (id, shift = false) => page.click(`#${id}`, shift ? { modifiers: ['Shift'] } : {})
const attr = (id, name) => page.getAttribute(`#${id}`, name)
const on = async (id) => (await attr(id, 'aria-pressed')) === 'true'
const oled = () => page.textContent('[data-oled="program"]')
const readout = () => page.textContent('[data-testid="readout"]')
const panic = () => press('transpose', true)
const turn = async (id, key, times = 1) => {
  await page.focus(`#${id}`)
  for (let i = 0; i < times; i += 1) await page.keyboard.press(key)
}
/** Program 1-based index, chosen with the program dial. */
let current = 1
const select = async (n) => {
  if (n !== current) await turn('program-dial', n > current ? 'ArrowUp' : 'ArrowDown', Math.abs(n - current))
  current = n
  await page.waitForFunction(() => !/LOADING/i.test(document.querySelector('[data-oled="program"]').textContent))
}

try {
  await load()
  report.boot = await page.evaluate(() => ({
    midiRequestsOnLoad: window.__midiRequests,
    audioContexts: window.__contexts,
    state: window.__context.state,
  }))
  expect(report.boot.audioContexts === 1, 'exactly one AudioContext')
  expect(report.boot.midiRequestsOnLoad >= 1, 'MIDI requested on load')

  // Every factory program makes sound, below full scale.
  report.programs = []
  for (let n = 1; n <= 14; n += 1) {
    await panic()
    await select(n)
    const name = await page.textContent('.oled-title')
    const low = await play([36], { hold: 0.8, total: 1 })
    const high = await play([60, 64, 67], { hold: 0.8, total: 1 })
    report.programs.push({ n, name, low, high })
    expect(Math.max(low.db, high.db) > -45, `${name} is audible`)
    expect(Math.max(low.peak, high.peak) <= 1, `${name} does not clip`)
    if (n === 4) await page.screenshot({ path: 'evidence/stage3-split.png' })
    if (n === 3) await page.screenshot({ path: 'evidence/stage3-organ.png' })
    if (n === 12) await page.screenshot({ path: 'evidence/stage3-synth.png' })
  }

  // Organ models through the panel.
  await panic()
  await select(3)
  report.organModels = []
  for (let i = 0; i < 6; i += 1) {
    const label = await oled()
    report.organModels.push({ readout: await readout(), ...(await play([60], { hold: 0.7 })), oled: label.slice(0, 90) })
    await press('organ-model')
  }
  expect(new Set(report.organModels.map((m) => m.brightness)).size >= 4, 'organ models differ')

  // Synth source categories through the panel.
  await panic()
  await select(15)
  await press('synth-on')
  await press('piano-on')
  await press('synth-osc-pitch')
  report.synthSources = []
  for (let i = 0; i < 12; i += 1) {
    const sound = await play([48], { hold: 0.5 })
    report.synthSources.push({ display: await page.textContent('[data-oled="synth"]'), ...sound })
    await turn('synth-dial-1', 'ArrowUp')
  }

  // Split: the lower zone and the upper zone are different instruments.
  await panic()
  await select(4)
  report.split = { on: await on('split'), low: await play([43], { hold: 0.7 }), high: await play([72], { hold: 0.7 }) }

  // Layer Scenes.
  await panic()
  await select(6)
  const sceneOne = await play([60, 64, 67], { hold: 1, total: 1.2 })
  await press('layer-scene')
  const sceneTwo = await play([60, 64, 67], { hold: 1, total: 1.2 })
  report.scenes = { one: sceneOne, two: sceneTwo, synthOnInTwo: await on('synth-a-on') }
  expect(!report.scenes.synthOnInTwo, 'Scene II of Piano & Pad drops the pad')

  // Morph: hold WHEEL, move the filter, release; then move the wheel.
  await panic()
  await select(16)
  await press('synth-on')
  await press('piano-on')
  await turn('synth-filter-frequency', 'Home')
  await turn('synth-filter-frequency', 'ArrowUp', 3)
  // Double-tap latches the source, so one hand can move the destination.
  await page.focus('#morph-wheel')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await turn('synth-filter-frequency', 'End')
  await press('morph-wheel')
  const closed = await play([48], { hold: 0.6 })
  await page.evaluate(() => window.__midi(0xb0, 1, 127))
  const open = await play([48], { hold: 0.6 })
  report.morph = { readout: await readout(), closed, open, led: await page.locator('[data-morph-led]').count() }
  await page.screenshot({ path: 'evidence/stage3-morph.png' })
  await page.evaluate(() => window.__midi(0xb0, 1, 0))
  expect(open.db > closed.db + 2 || open.brightness > closed.brightness * 1.3, 'wheel morph is audible')

  // Store, Live Mode and persistence across a reload.
  await press('store')
  await turn('program-dial', 'ArrowUp', 15)
  await page.screenshot({ path: 'evidence/stage3-store.png' })
  await press('store')
  const stored = await oled()
  await press('live-mode')
  await press('program-3')
  await press('organ-on')
  const liveBefore = { oled: await oled(), organ: await on('organ-on') }
  await load()
  report.persistence = { stored: stored.slice(0, 60), liveBefore, after: { oled: await oled(), organ: await on('organ-on') } }
  expect(report.persistence.after.organ === liveBefore.organ, 'Live slot edit survives a reload')
  expect(report.persistence.after.oled.includes('LIVE 3'), 'Live Mode survives a reload')
  await press('live-mode')
  report.persistence.program = (await oled()).slice(0, 60)

  // Heaviest case: every layer on, every effect on, sustained ten-note chord.
  await page.evaluate(() => localStorage.clear())
  await load()
  current = 1
  for (const id of ['organ-a-on', 'organ-b-on', 'synth-a-on', 'synth-b-on', 'synth-c-on', 'piano-b-on']) await press(id)
  for (const focus of ['fx-focus-piano', 'fx-focus-organ', 'fx-focus-synth']) {
    await press(focus)
    for (const unit of ['mod1', 'mod2', 'delay', 'amp', 'comp', 'reverb']) {
      if (!(await on(`fx-${unit}-on`))) await press(`fx-${unit}-on`)
    }
  }
  const chord = [36, 43, 48, 55, 60, 64, 67, 72, 76, 79]
  await page.evaluate(() => window.__midi(0xb0, 64, 127))
  const clock = () => page.evaluate(() => ({ audio: window.__context.currentTime, wall: performance.now() / 1000 }))
  const a = await clock()
  const heavy = await play(chord, { hold: 3, total: 3.2, velocity: 127 })
  const b = await clock()
  report.heavy = { ...heavy, audioSecondsPerWallSecond: Number(((b.audio - a.audio) / (b.wall - a.wall)).toFixed(3)) }
  expect(heavy.peak < 0.999, 'heaviest case stays below full scale')
  expect(report.heavy.audioSecondsPerWallSecond > 0.9, 'audio keeps up with the clock')

  // Panic ends in silence, pedal still down.
  await page.evaluate((notes) => notes.forEach((n) => window.__midi(0x90, n, 100)), chord)
  await panic()
  await page.waitForTimeout(500)
  report.afterPanic = await play([], { hold: 0.5, total: 0.6, settle: 100 })
  expect(report.afterPanic.peak < 0.01, 'Panic silences everything')

  // Narrow screens: the display is repeated at a readable size.
  await page.setViewportSize({ width: 390, height: 844 })
  await press('program-view')
  await page.screenshot({ path: 'evidence/stage3-narrow-list.png' })
} catch (error) {
  report.failures.push(`script: ${error.message}`)
} finally {
  await browser.close()
  await server.close()
}
expect(report.console.length === 0, 'no console errors or warnings')
fs.writeFileSync('evidence/stage3-browser-check.json', `${JSON.stringify(report, null, 2)}\n`)
console.log(JSON.stringify(report))
if (report.failures.length) process.exitCode = 1
