#!/usr/bin/env node
// Drives the built app in real Chromium and writes evidence/stage3-browser-check.json:
// measured geometry, reachability of every control, interaction, and sound recorded from the page's
// own output while a scripted MIDI device plays: every program, piano and organ model, waveform and effect type included. Run after `pnpm build`:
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
      window.output = this.context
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
  window.stalls = []
  new PerformanceObserver((list) => { for (const { startTime, duration } of list.getEntries()) window.stalls.push({ at: startTime, ms: duration }) }).observe({ type: 'longtask' })
  window.level = (signal) => 10 * Math.log10(signal.reduce((sum, value) => sum + value * value, 0) / (signal.length || 1) + 1e-12)
}

const server = await serveDirectory('dist')
const browser = await chromium.launch()
const report = { geometry: {}, library: {}, effects: {}, programs: {}, organ: {}, synth: {}, performance: {}, stalls: [], interaction: { unmoved: [], loudestWhileMovingDb: -120 } }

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
  // Program controls change what everything else shows, so they share a page and come last; Shift after them.
  const rank = ({ id }) => (id.endsWith('.shift') ? 2 : Number(id.startsWith('program.')))
  const mine = controls.filter(({ id }, i) => (id.startsWith('program.') ? 0 : i % SWEEPS) === nth).sort((a, b) => rank(a) - rank(b))
  // What a button chooses may be chosen already, and the dials under the Synth display serve whatever page is open.
  const first = (id) => (id === 'synth.waveform' ? 'synth.osc-pitch' : id.startsWith('synth.soft-dial') ? 'synth.waveform' : id === 'program.page-left' ? 'program.page-right' : id === 'program.program-1' ? 'program.program-2' : null)
  for (const { id, kind } of mine) {
    // Shift is Exit too, and by now there is a store and a morph to leave.
    if (id === 'program.shift') for (let i = 0; i < 3; i++) await page.locator(`[id="${id}"]`).click()
    if (first(id)) await page.locator(`[id="${first(id)}"]`).click()
    // Pages have no lamp; the program number shows what they did.
    const element = page.locator(`[id="${id.startsWith('program.page') ? 'program.dial' : id}"]`)
    const target = page.locator(`[id="${id}"]`)
    const before = await element.getAttribute('data-value')
    const box = await target.boundingBox()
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

  await page.close()
}

const zoomed = async () => {
  const { page } = await open({ width: 1440, height: 900 })
  // Zoomed view keeps the same controls and does not widen the page.
  for (const [name, file] of [['Organ', 'organ'], ['Piano', 'piano'], ['Program', 'program'], ['Synth', 'synth'], ['Effects', 'effects']]) {
    await page.getByRole('button', { name, exact: true }).click()
    await page.screenshot({ path: `evidence/stage3-zoom-${file}.png` })
    const zoom = await page.evaluate(measure)
    check(`zoom ${file} keeps page width`, zoom.scroll.x <= 0 && zoom.instrument.width > 2000, { scroll: zoom.scroll, instrument: zoom.instrument })
  }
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
    // Time from a note message to the first sample that leaves the page, to within one recorded block (21 ms).
    take(); await wait(50)
    const quiet = take().length
    const sent = performance.now()
    send(0x90, 72, 127); await wait(150)
    const heard = take()
    result.latency = { quietSamples: quiet, msFromNoteToSound: (heard.findIndex((value) => Math.abs(value) > 1e-3) / window.rate) * 1000, waited: performance.now() - sent }
    await clear()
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

/** Opens a page with sound running, and returns helpers for pressing panel buttons by ID. */
const playing = async () => {
  const { page, problems } = await open({ width: 1440, height: 900 }, instrumentPage)
  await page.mouse.click(2, 2)
  await page.waitForSelector('[data-status="sound"][data-tone="good"]')
  const press = (id, options) => page.locator(`[id="${id}"]`).click(options)
  const key = (id, name) => page.locator(`[id="${id}"]`).press(name)
  const text = (id) => page.locator(`[id="${id}"]`).evaluate((element) => element.getAttribute('aria-valuetext') ?? document.getElementById(element.getAttribute('aria-describedby')?.split(' ')[0])?.textContent)
  /** Plays a chord and returns its level and peak while held, and the level after release. */
  const strike = (hold = 500, rest = 250) => page.evaluate(async ([held, after]) => {
    const { send, wait, take, level } = window
    take()
    for (const note of [48, 60, 67]) send(0x90, note, 100)
    await wait(held)
    const sounding = take()
    for (const note of [48, 60, 67]) send(0x80, note, 0)
    await wait(after)
    return { level: level(sounding), peak: sounding.reduce((max, value) => Math.max(max, Math.abs(value)), 0), after: level(take()) }
  }, [hold, rest])
  return { page, problems, press, key, text, strike }
}
const sane = ({ level, peak }) => Number.isFinite(level) && level > -50 && level < -5 && peak < 1

const TYPES = ['Grand', 'Upright', 'Electric', 'Clav', 'Digital', 'Misc']
/** Chooses one type on the panel, then plays each of its models once it reports ready. */
const library = async (types) => {
  const { page, problems, press, key, strike } = await playing()
  for (const type of types) {
    for (let i = TYPES.indexOf(type); i > 0; i--) await press('piano.type')
    // The dial may rest on a later model; go through all of them from the first.
    for (let i = 0; i < 5; i++) await key('piano.model', 'ArrowDown')
    for (;;) {
      const started = Date.now()
      await page.waitForSelector('[data-status="piano"][data-tone="good"]', { timeout: 30_000 })
      const seconds = (Date.now() - started) / 1000
      const [name, status] = await page.evaluate(() => [document.querySelector('.layer[data-focus="true"] .big').lastChild.textContent, document.querySelector('[data-status="piano"]').textContent])
      const heard = await strike()
      report.library[name] = { type, status, secondsToReady: round(seconds, 1), levelDb: round(heard.level, 1), peak: round(heard.peak, 3) }
      check(`${name} sounds`, sane(heard), heard)
      const { overflow } = await page.evaluate(() => { const oled = document.querySelector('[data-oled="program"]'); return { overflow: oled.scrollHeight > oled.clientHeight || oled.scrollWidth > oled.clientWidth } })
      check(`${name} fits the display`, !overflow, name)
      const before = await page.locator('[id="piano.model"]').getAttribute('data-value')
      await key('piano.model', 'ArrowUp')
      if (await page.locator('[id="piano.model"]').getAttribute('data-value') === before) break
    }
    for (let i = TYPES.indexOf(type); i < TYPES.length; i++) await press('piano.type')
  }
  check('library console', problems.length === 0, problems)
  const stalls = await page.evaluate(() => window.stalls.filter(({ at }) => at > 1500).map(({ ms }) => Math.round(ms)))
  report.stalls.push(...stalls)
  await page.close()
}

/** Turns one effect unit on and plays through every one of its types. */
const unit = async (name, onId, typeId, count) => {
  const { page, problems, press, text, strike } = await playing()
  const dry = await strike()
  await press(onId)
  await page.waitForTimeout(150)
  for (let i = 0; i < count; i++) {
    const wet = await strike()
    const label = typeId ? await text(typeId) : 'on'
    report.effects[`${name}: ${label}`] = { levelDb: round(wet.level, 1), dryDb: round(dry.level, 1), afterReleaseDb: round(wet.after, 1) }
    check(`${name} ${label} sounds`, sane(wet), wet)
    if (typeId) await press(typeId)
    await page.waitForTimeout(150)
  }
  await press(onId)
  await page.waitForTimeout(400)
  const again = await strike()
  check(`${name} bypass returns the dry level`, Math.abs(again.level - dry.level) < 1.5, { dry, again })
  if (name === 'reverb') {
    await press(onId)
    await page.locator('[id="performance.master-level"]').press('Home')
    await page.waitForTimeout(300)
    const muted = await strike()
    report.effects['reverb with Master at zero'] = { levelDb: round(muted.level, 1) }
    check('master closes everything', muted.level < -110, muted)
  }
  check(`${name} console`, problems.length === 0, problems)
  report.stalls.push(...await page.evaluate(() => window.stalls.filter(({ at }) => at > 1500).map(({ ms }) => Math.round(ms))))
  await page.close()
}

const overflowing = (page) => page.$$eval('[data-oled]', (all) => all.filter((oled) => oled.scrollHeight > oled.clientHeight || oled.scrollWidth > oled.clientWidth).map((oled) => oled.dataset.oled))
const finish = async (page, name, problems) => {
  check(`${name} console`, problems.length === 0, problems)
  report.stalls.push(...await page.evaluate(() => window.stalls.filter(({ at }) => at > 1500).map(({ ms }) => Math.round(ms))))
  await page.close()
}
const loaded = (page) => page.waitForFunction(() => [...document.querySelectorAll('[data-status="piano"], [data-status="organ"]')].every((item) => item.dataset.tone === 'good'), null, { timeout: 30_000 })

/** Plays the made-up programs of one page of the bank. */
const programs = async (bankPage) => {
  const { page, problems, press, strike } = await playing()
  for (let i = 1; i < bankPage; i++) await press('program.page-right')
  for (let button = 1; button <= 8; button++) {
    await press(`program.program-${button}`)
    await page.waitForTimeout(300)
    await loaded(page)
    const name = await page.locator('[data-oled="program"] .head').textContent()
    const heard = await strike(900, 300)
    report.programs[name] = { levelDb: round(heard.level, 1), peak: round(heard.peak, 3) }
    check(`program ${name} sounds`, sane(heard), heard)
    const over = await overflowing(page)
    check(`program ${name} fits the displays`, over.length === 0, over)
    // The next program starts from silence.
    await page.locator('.status-bar').getByRole('button', { name: 'Stop all notes' }).click()
    await page.waitForTimeout(150)
  }
  await finish(page, 'programs', problems)
}

/** Every organ model through the panel, then the rotary speaker and Panic. */
const organs = async () => {
  const { page, problems, press, text, strike } = await playing()
  await press('piano.section-on')
  await press('organ.section-on')
  for (let i = 0; i < 6; i++) {
    await loaded(page)
    const heard = await strike()
    report.organ[await text('organ.model')] = { levelDb: round(heard.level, 1), peak: round(heard.peak, 3), afterReleaseDb: round(heard.after, 1) }
    check(`organ model ${i + 1} sounds`, sane(heard), heard)
    await press('organ.model')
  }
  await press('performance.rotary-organ')
  await press('performance.rotary-speed')
  await page.waitForTimeout(300)
  const rotary = await strike(1200)
  report.organ['B3 through the rotary speaker'] = { levelDb: round(rotary.level, 1), peak: round(rotary.peak, 3) }
  check('rotary sounds', sane(rotary), rotary)
  report.performance.panicDb = round(await page.evaluate(async () => {
    window.send(0xb0, 64, 127)
    for (const note of [40, 52, 60]) window.send(0x90, note, 110)
    await window.wait(300)
    ;[...document.querySelectorAll('.status-bar button')].find((button) => button.textContent === 'Stop all notes').click()
    await window.wait(500)
    window.take()
    await window.wait(300)
    const level = window.level(window.take())
    window.send(0xb0, 64, 0)
    return level
  }), 1)
  check('panic silences held and sustained notes', report.performance.panicDb < -80, report.performance.panicDb)
  await finish(page, 'organs', problems)
}

/** Every waveform, through the three dials under the display. */
const waveforms = async () => {
  const { page, problems, press, key, text, strike } = await playing()
  await press('piano.section-on')
  await press('synth.section-on')
  const seen = []
  // Dial 1: Analog or FM. Dial 2: category. Dial 3: wave.
  for (const [category, waves] of [[0, 7], [1, 2], [2, 2], [3, 2], [null, 1]]) {
    if (category === null) await key('synth.soft-dial-1', 'ArrowUp')
    else {
      for (let i = 0; i < 4; i++) await key('synth.soft-dial-2', 'ArrowDown')
      for (let i = 0; i < category; i++) await key('synth.soft-dial-2', 'ArrowUp')
      for (let i = 0; i < 7; i++) await key('synth.soft-dial-3', 'ArrowDown')
    }
    for (let i = 0; i < waves; i++) {
      const name = category === null ? 'FM 2-op' : await text('synth.soft-dial-3')
      const heard = await strike(500, 900)
      seen.push(name)
      report.synth[name] = { levelDb: round(heard.level, 1), peak: round(heard.peak, 3) }
      check(`wave ${name} sounds`, sane(heard), heard)
      if (category !== null) await key('synth.soft-dial-3', 'ArrowUp')
    }
  }
  check('fourteen waves', new Set(seen).size === 14, seen)
  await finish(page, 'waveforms', problems)
}

/** The arpeggiator's steps against the audio clock. */
const arpeggios = async () => {
  const { page, problems, press } = await playing()
  await press('piano.section-on')
  await press('synth.section-on')
  await press('synth.waveform', { modifiers: ['Shift'] })
  await press('synth.arp-run')
  report.performance.arpeggio = await page.evaluate(async () => {
    const { send, wait, take } = window
    await wait(300)
    take()
    for (const note of [48, 60, 67]) send(0x90, note, 100)
    await wait(4000)
    for (const note of [48, 60, 67]) send(0x80, note, 0)
    const signal = take()
    // Energy in 5 ms windows; a step begins where it jumps.
    const size = Math.round(window.rate * 0.005)
    const energy = Array.from({ length: Math.floor(signal.length / size) }, (_, i) => window.level(signal.subarray(i * size, (i + 1) * size)))
    const starts = energy.flatMap((value, i) => (i > 1 && value > -40 && value > energy[i - 2] + 8 ? [i * 0.005] : [])).filter((at, i, all) => i === 0 || at - all[i - 1] > 0.05)
    const gaps = starts.slice(1).map((at, i) => at - starts[i])
    await wait(600)
    take()
    await wait(300)
    return { steps: starts.length, shortestGap: Math.min(...gaps), longestGap: Math.max(...gaps), afterReleaseDb: window.level(take()) }
  })
  const { arpeggio } = report.performance
  check('arpeggio keeps time', arpeggio.steps > 8 && arpeggio.longestGap - arpeggio.shortestGap < 0.025, arpeggio)
  check('arpeggio stops', arpeggio.afterReleaseDb < -80, arpeggio)
  await finish(page, 'arpeggios', problems)
}

/** Store under a typed name, Live Mode, and what a reload brings back. */
const storage = async () => {
  const { page, problems, press, text } = await playing()
  await press('program.page-right')
  await press('program.page-right')
  await press('program.program-3')
  await page.locator('[id="piano.layer-a-level"]').press('Home')
  await press('piano.type')
  await press('program.store', { modifiers: ['Shift'] })
  await page.getByLabel('Program name').fill('Sunday Set')
  await page.screenshot({ path: 'evidence/stage3-naming.png' })
  await page.getByLabel('Program name').press('Enter')
  await press('program.store')
  const head = () => page.locator('[data-oled="program"] .head').textContent()
  const stored = { head: await head(), type: await text('piano.type') }
  await press('program.live-mode')
  await press('program.program-5')
  await page.locator('[id="organ.drawbar-8"]').press('Home')
  const live = { head: await head(), bar: await text('organ.drawbar-8') }
  await page.reload({ waitUntil: 'networkidle' })
  const liveAgain = { head: await head(), bar: await text('organ.drawbar-8') }
  await press('program.live-mode')
  const storedAgain = { head: await head(), type: await text('piano.type') }
  report.performance.reload = { stored, storedAgain, live, liveAgain }
  check('a stored program survives a reload', stored.head.includes('Sunday Set') && JSON.stringify(stored) === JSON.stringify(storedAgain), { stored, storedAgain })
  check('a Live slot survives a reload', JSON.stringify(live) === JSON.stringify(liveAgain), { live, liveAgain })
  await finish(page, 'storage', problems)
}

/** Split, morph and scene, each by the difference it makes to what is heard. */
const performing = async () => {
  const { page, problems, press } = await playing()
  const single = (note) => page.evaluate(async (midi) => {
    const { send, wait, take, level } = window
    await wait(700); take(); send(0x90, midi, 100); await wait(400); const heard = level(take()); send(0x80, midi, 0); return heard
  }, note)
  const result = report.performance
  await press('program.program-5')
  await loaded(page)
  // The bass layer alone: below the split it plays, above it does not.
  await press('piano.section-on')
  result.split = { belowDb: round(await single(40), 1), aboveDb: round(await single(76), 1) }
  check('a split keeps a layer to its zone', result.split.belowDb > -45 && result.split.aboveDb < -80, result.split)
  await press('program.program-1')
  // Hold the morph button with the mouse, then turn a knob from the keyboard, as two hands would.
  const button = await page.locator('[id="program.morph-wheel"]').boundingBox()
  await page.mouse.move(button.x + button.width / 2, button.y + button.height / 2)
  await page.mouse.down()
  await page.waitForTimeout(700)
  await page.locator('[id="piano.layer-a-level"]').press('Home')
  await page.mouse.up()
  const down = await single(60)
  await page.evaluate(() => window.send(0xb0, 1, 127))
  result.morph = { wheelDownDb: round(down, 1), wheelUpDb: round(await single(60), 1) }
  check('the wheel morphs a level', result.morph.wheelDownDb > -45 && result.morph.wheelUpDb < -80, result.morph)
  await page.evaluate(() => window.send(0xb0, 1, 0))
  await press('program.program-1')
  await press('program.layer-scene')
  await press('piano.layer-a-on')
  const two = await single(60)
  await press('program.layer-scene')
  result.scenes = { oneDb: round(await single(60), 1), twoDb: round(two, 1) }
  check('scenes switch layers', result.scenes.oneDb > -45 && result.scenes.twoDb < -80, result.scenes)
  // Ten fingers: the audio thread has to keep up with the clock on the wall. One layer per section is the
  // test; all seven at once is noted for what it is.
  const tenNotes = () => page.evaluate(async () => {
    const { send, wait, take } = window
    const notes = [36, 43, 48, 52, 55, 60, 64, 67, 72, 76]
    for (const note of notes) send(0x90, note, 110)
    await wait(300)
    const context = window.output
    take()
    const [wall, audio] = [performance.now(), context.currentTime]
    await wait(1500)
    const heard = take()
    const [ran, seconds] = [context.currentTime - audio, (performance.now() - wall) / 1000]
    for (const note of notes) send(0x80, note, 0)
    await wait(600)
    return { audioPerWallSecond: Number((ran / seconds).toFixed(3)), peak: Number(heard.reduce((max, value) => Math.max(max, Math.abs(value)), 0).toFixed(3)) }
  })
  for (const id of ['organ.section-on', 'synth.section-on']) await press(id)
  result.threeLayers = await tenNotes()
  check('three layers keep up without clipping', result.threeLayers.audioPerWallSecond > 0.97 && result.threeLayers.peak < 1, result.threeLayers)
  for (const id of ['organ.layer-b-on', 'piano.layer-b-on', 'synth.layer-b-on', 'synth.layer-c-on']) await press(id)
  result.sevenLayers = await tenNotes()
  check('seven layers do not clip', result.sevenLayers.peak < 1, result.sevenLayers)
  // This page had the machine to itself, so a stall here is the instrument's own.
  result.longestStallMs = Math.max(0, ...await page.evaluate(() => window.stalls.filter(({ at }) => at > 1500).map(({ ms }) => Math.round(ms))))
  await finish(page, 'performing', problems)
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
  // Independent pages run side by side. The last two are timed against the clock on the wall, so each has the machine to itself.
  const batches = [
    () => [geometry('desktop', { width: 1440, height: 900 }), geometry('narrow', { width: 390, height: 844 }), touch(), zoomed(), storage(), ...Array.from({ length: SWEEPS }, (_, i) => interaction(i))],
    () => [library(['Grand', 'Upright', 'Electric']), library(['Clav']), library(['Digital', 'Misc']), programs(1), programs(2), arpeggios()],
    () => [
      organs(), waveforms(), unit('mod 1', 'effects.mod1-on', 'effects.mod1-type', 6), unit('mod 2', 'effects.mod2-on', 'effects.mod2-type', 6), unit('amp', 'effects.eq-on', 'effects.amp-type', 7),
      unit('reverb', 'effects.reverb-on', 'effects.reverb-type', 6), unit('delay', 'effects.delay-on', 'effects.delay-filter', 4), unit('compressor', 'effects.comp-on', null, 1),
    ],
    () => [performing()], () => [sound()],
  ]
  for (const [i, batch] of batches.entries()) {
    const started = Date.now()
    await Promise.all(batch())
    console.log(`batch ${i + 1} of ${batches.length}: ${round((Date.now() - started) / 1000, 1)} s`)
  }
} finally {
  await browser.close()
  await server.close()
}
report.stalls = { count: report.stalls.length, longestMs: Math.max(0, ...report.stalls), note: 'with up to nine pages sharing the machine; performance.longestStallMs is from a page on its own' }
report.failures = failures
fs.writeFileSync('evidence/stage3-browser-check.json', `${JSON.stringify(report, null, 2)}\n`)
console.log(JSON.stringify({ ...report, geometry: undefined }, null, 1))
console.log(JSON.stringify(report.geometry.desktop), JSON.stringify(report.geometry.narrow))
process.exitCode = failures.length ? 1 : 0
