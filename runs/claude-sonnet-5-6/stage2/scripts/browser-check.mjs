// Real-browser verification of the built app:  pnpm build && node scripts/browser-check.mjs
// Measures layout from the DOM and records what reaches the audio output when
// notes arrive on a stand-in Web MIDI port. Writes evidence/stage2-browser-check.json.
import fs from 'node:fs'
import { chromium } from 'playwright'
import { serveDirectory } from '../../inputs/harness/capture.mjs'

const instrumentAudio = () => {
  const input = { id: 'check', name: 'Check port', state: 'connected', onmidimessage: null }
  navigator.requestMIDIAccess = async () => ({ inputs: new Map([['check', input]]), onstatechange: null })
  window.__midi = (...data) => input.onmidimessage?.({ data: new Uint8Array(data) })

  // Tap everything that reaches the speakers.
  window.__chunks = []
  const connect = AudioNode.prototype.connect
  let tap = null
  AudioNode.prototype.connect = function (target, ...rest) {
    if (target instanceof AudioDestinationNode) {
      const context = target.context
      window.__context = context
      tap = context.createScriptProcessor(512, 2, 2)
      tap.onaudioprocess = (e) => {
        window.__chunks.push({
          t: e.playbackTime,
          data: e.inputBuffer.getChannelData(1).slice(),
          left: e.inputBuffer.getChannelData(0).slice(),
        })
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
const report = { browser: `Chromium ${browser.version()}`, console: [], viewports: {}, audio: {}, interaction: {} }

async function open(viewport, options = {}) {
  const context = await browser.newContext({ viewport, ...options })
  const page = await context.newPage()
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && report.console.push(`${m.type()}: ${m.text()}`))
  page.on('pageerror', (e) => report.console.push(`pageerror: ${e.message}`))
  await page.addInitScript(instrumentAudio)
  await page.goto(server.url, { waitUntil: 'networkidle' })
  await page.waitForSelector('[aria-label="Piano status"][data-phase="ready"]')
  return page
}

const measure = () => {
  const box = (node) => node.getBoundingClientRect()
  const instrument = box(document.querySelector('.instrument'))
  const sections = [...document.querySelectorAll('[data-section]')].map((s) => [
    s.dataset.section,
    Number((box(s).width / instrument.width).toFixed(4)),
  ])
  const controls = [...document.querySelectorAll('.control')]
  const unreachable = controls
    .filter((c) => {
      const r = box(c)
      const hit = [
        [0.5, 0.5], [0.5, 0.2], [0.5, 0.8], [0.2, 0.5], [0.8, 0.5],
      ].some(([x, y]) => c.contains(document.elementFromPoint(r.x + r.width * x, r.y + r.height * y)))
      return !hit
    })
    .map((c) => c.id)
  const keys = [...document.querySelectorAll('[data-note]')]
  const white = keys.filter((k) => k.classList.contains('key-white'))
  const black = keys.filter((k) => k.classList.contains('key-black'))
  const inside = [...controls, ...keys].every((n) => {
    const r = box(n)
    return r.left >= instrument.left - 1 && r.right <= instrument.right + 1 && r.bottom <= instrument.bottom + 1
  })
  const round = (v) => Number(v.toFixed(1))
  return {
    instrument: { x: round(instrument.x), y: round(instrument.y), w: round(instrument.width), h: round(instrument.height) },
    widthFraction: Number((instrument.width / innerWidth).toFixed(4)),
    aspect: Number((instrument.width / instrument.height).toFixed(4)),
    deckFraction: Number(((box(white[0]).top - instrument.top) / instrument.height).toFixed(4)),
    keys: { total: keys.length, white: white.length, black: black.length },
    whiteKeyWidth: round(box(white[0]).width),
    blackHeightFraction: Number((box(black[0]).height / box(white[0]).height).toFixed(3)),
    sections,
    controls: controls.length,
    unreachable,
    allInsideInstrument: inside,
    scroll: {
      horizontal: document.documentElement.scrollWidth > innerWidth,
      vertical: document.documentElement.scrollHeight > innerHeight,
    },
    oleds: [...document.querySelectorAll('[data-oled]')].map((o) => ({
      section: o.closest('[data-section]').dataset.section,
      widthOfSection: Number((box(o).width / box(o.closest('[data-section]')).width).toFixed(3)),
      clipped: o.scrollWidth > o.clientWidth + 1 || o.scrollHeight > o.clientHeight + 1,
    })),
  }
}

try {
  const started = Date.now()
  const page = await open({ width: 1440, height: 900 })
  report.audio.readyMs = Date.now() - started
  report.viewports.desktop = await page.evaluate(measure)

  await page.mouse.click(1, 1)
  await page.waitForFunction(() => window.__context.state === 'running')
  report.audio.sampleRate = await page.evaluate(() => window.__context.sampleRate)

  /** Runs a timed MIDI script and returns level statistics of the recording. */
  const play = (script, seconds) =>
    page.evaluate(
      async ({ script, seconds }) => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms))
        window.__midi(0xb0, 64, 0)
        window.__midi(0xb0, 123, 0)
        await wait(700)
        window.__chunks.length = 0
        await wait(100)
        const start = window.__context.currentTime
        for (const [at, ...message] of script) {
          await wait(Math.max(0, (at - (window.__context.currentTime - start)) * 1000))
          window.__midi(...message)
        }
        await wait((seconds - (window.__context.currentTime - start)) * 1000 + 100)
        const rate = window.__context.sampleRate
        const samples = []
        let t0 = null
        for (const chunk of window.__chunks) {
          if (chunk.t < start) continue
          t0 ??= chunk.t
          for (let i = 0; i < chunk.data.length; i += 1) samples.push((chunk.data[i] + chunk.left[i]) / 2)
        }
        const db = (a, b) => {
          const part = samples.slice(Math.floor(a * rate), Math.floor(b * rate))
          return Number((10 * Math.log10(part.reduce((s, v) => s + v * v, 0) / Math.max(1, part.length) + 1e-12)).toFixed(1))
        }
        const peak = samples.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
        const first = samples.findIndex((v) => Math.abs(v) > 0.001)
        return {
          peak: Number(peak.toFixed(3)),
          onsetMs: first < 0 ? null : Math.round((t0 - start + first / rate) * 1000),
          head: db(0, 0.4),
          at05: db(0.6, 0.9),
          tail: db(1.4, 1.8),
        }
      },
      { script, seconds },
    )

  report.audio.velocity = {}
  for (const v of [20, 64, 100, 127]) {
    report.audio.velocity[v] = await play([[0, 0x90, 60, v]], 0.5)
  }
  report.audio.held = await play([[0, 0x90, 60, 100]], 2)
  report.audio.released = await play([[0, 0x90, 60, 100], [0.4, 0x80, 60, 0]], 2)
  report.audio.sustained = await play([[0, 0xb0, 64, 127], [0, 0x90, 60, 100], [0.4, 0x80, 60, 0]], 2)
  const chord = [48, 52, 55, 60, 64, 67, 72, 76, 79, 84]
  report.audio.tenNoteChord = await play(chord.map((n) => [0, 0x90, n, 127]), 1)
  await page.evaluate(() => window.__midi(0xb0, 123, 0))

  // Real input paths in the browser.
  const pressed = (note) => page.getAttribute(`#key-${note}`, 'aria-pressed')
  const box = await page.locator('#key-60').boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.8)
  await page.mouse.down()
  const down = await pressed(60)
  await page.mouse.move(box.x + box.width * 1.5, box.y + box.height * 0.8)
  const glide = [await pressed(60), await pressed(62)]
  await page.mouse.up()
  report.interaction.pointer = { down, glide, up: await pressed(62) }
  await page.keyboard.down('KeyA')
  const computer = await pressed(60)
  await page.keyboard.up('KeyA')
  report.interaction.computerKeyboard = { down: computer, up: await pressed(60) }

  await page.click('#organ-on')
  report.interaction.buttonClick = {
    pressed: await page.getAttribute('#organ-on', 'aria-pressed'),
    lampsLit: await page.locator('[data-lamp="organ-on"][data-lit]').count(),
  }
  const knob = await page.locator('#fx-reverb-mix').boundingBox()
  const value = () => page.getAttribute('#fx-reverb-mix', 'aria-valuenow')
  const before = await value()
  await page.mouse.move(knob.x + knob.width / 2, knob.y + knob.height / 2)
  await page.mouse.down()
  await page.mouse.move(knob.x + knob.width / 2, knob.y - 60)
  await page.mouse.up()
  report.interaction.knobDrag = { before, after: await value() }
  const bar = await page.locator('#organ-drawbar-4').boundingBox()
  await page.mouse.move(bar.x + bar.width / 2, bar.y + bar.height * 0.75)
  await page.mouse.down()
  await page.mouse.move(bar.x + bar.width / 2, bar.y + bar.height * 1.4)
  await page.mouse.up()
  report.interaction.drawbarDrag = await page.getAttribute('#organ-drawbar-4', 'aria-valuenow')


  // ---------- Phase 2: every type, every unit, routing and load ----------
  const phase2 = (report.phase2 = { types: {}, units: {}, controls: {} })
  const readout = () => page.textContent('[data-testid="readout"]')
  const press = (id, shift = false) => page.click(`#${id}`, shift ? { modifiers: ['Shift'] } : {})
  const short = () => play([[0, 0x90, 60, 100], [0.5, 0x80, 60, 0]], 1.2)

  const TYPES = ['Grand', 'Upright', 'Electric', 'Clav', 'Digital', 'Misc']
  for (const [i, name] of TYPES.entries()) {
    if (i) await press('piano-type')
    await page.waitForFunction(() => document.querySelector('[data-oled="program"]').textContent.includes('PIANO READY'))
    phase2.types[name] = { display: await page.textContent('.oled-title'), ...(await short()) }
  }
  await press('piano-type') // back to Grand
  // The second models load when first chosen.
  await page.focus('#piano-model')
  await page.keyboard.press('ArrowUp')
  await page.waitForFunction(() => document.querySelector('[data-oled="program"]').textContent.includes('PIANO READY'))
  phase2.types.cp80 = { display: await page.textContent('.oled-title'), ...(await short()) }
  await page.keyboard.press('ArrowUp')

  phase2.units.dry = await short()
  for (const unit of ['mod1', 'mod2', 'delay', 'amp', 'comp', 'reverb']) {
    await press(`fx-${unit}-on`)
    phase2.units[unit] = { readout: await readout(), ...(await short()) }
    await press(`fx-${unit}-on`)
  }
  for (let i = 0; i < 4; i += 1) await press('fx-amp-model')
  await press('fx-amp-on')
  phase2.units.rotary = { lamp: await page.locator('[data-lamp="rotary-active"][data-lit]').count(), ...(await short()) }

  // Heaviest case: two layers, unison 3, string res, every unit, ten notes.
  await press('piano-unison'); await press('piano-unison'); await press('piano-unison')
  await press('piano-acoustics'); await press('piano-acoustics')
  await press('piano-b-on')
  await press('piano-type'); await press('piano-type')
  for (const layer of ['piano-a-on', 'piano-b-on']) {
    await press(layer)
    for (const unit of ['mod1', 'mod2', 'delay', 'amp', 'comp', 'reverb']) {
      const on = await page.getAttribute(`#fx-${unit}-on`, 'aria-pressed')
      if (on !== 'true') await press(`fx-${unit}-on`)
    }
  }
  await press('fx-reverb-type'); await press('fx-reverb-type')
  const clock = () => page.evaluate(() => ({ audio: window.__context.currentTime, wall: performance.now() / 1000 }))
  const before2 = await clock()
  const heavy = await play([[0, 0xb0, 64, 127], ...chord.map((n) => [0, 0x90, n, 127]), [1, 0xb0, 64, 0]], 2)
  const after2 = await clock()
  phase2.units.everything = {
    ...heavy,
    audioSecondsPerWallSecond: Number(((after2.audio - before2.audio) / (after2.wall - before2.wall)).toFixed(3)),
  }
  await page.screenshot({ path: 'evidence/stage2-effects-on.png' })
  await press('transpose', true)
  await page.waitForTimeout(300)
  phase2.controls.afterPanic = await play([], 0.6)

  // Independent multi-touch through the browser's own touch events.
  const touchPage = await open({ width: 1440, height: 900 }, { hasTouch: true })
  const cdp = await touchPage.context().newCDPSession(touchPage)
  const points = []
  for (const [id, note] of [[1, 48], [2, 55], [3, 64]]) {
    const r = await touchPage.locator(`#key-${note}`).boundingBox()
    points.push({ id, x: r.x + r.width / 2, y: r.y + r.height * 0.85 })
  }
  const states = () => Promise.all([48, 55, 64].map((n) => touchPage.getAttribute(`#key-${n}`, 'aria-pressed')))
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points })
  const all = await states()
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  report.interaction.multiTouch = { down: all, up: await states() }

  // Samples unavailable: the stand-in must be labelled and audible.
  const failing = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await failing.addInitScript(instrumentAudio)
  await failing.route('**/*.{ogg,flac}', (route) => route.abort())
  await failing.goto(server.url, { waitUntil: 'networkidle' })
  await failing.waitForSelector('[aria-label="Piano status"][data-phase="fallback"]')
  await failing.mouse.click(1, 1)
  await failing.evaluate(() => window.__midi(0x90, 60, 100))
  await failing.waitForTimeout(500)
  report.interaction.fallback = await failing.evaluate(() => ({
    status: document.querySelector('[aria-label="Piano status"]').textContent,
    peak: Number(window.__chunks.reduce((m, c) => c.data.reduce((a, v) => Math.max(a, Math.abs(v)), m), 0).toFixed(3)),
  }))

  const narrow = await open({ width: 390, height: 844 })
  report.viewports.narrow = await narrow.evaluate(measure)
  await narrow.getByRole('button', { name: 'Zoom to inspect' }).click()
  report.viewports.narrowZoomed = await narrow.evaluate(() => {
    const stage = document.querySelector('.stage')
    const instrument = document.querySelector('.instrument').getBoundingClientRect()
    stage.scrollLeft = 0
    const left = document.querySelector('.instrument').getBoundingClientRect().left
    stage.scrollLeft = stage.scrollWidth
    const right = document.querySelector('.instrument').getBoundingClientRect().right
    return {
      instrumentWidth: Math.round(instrument.width),
      scrollableWidth: stage.scrollWidth,
      leftEdgeReachable: left >= 0,
      rightEdgeReachable: right <= innerWidth,
      pageScrollsSideways: document.documentElement.scrollWidth > innerWidth,
    }
  })
} finally {
  await browser.close()
  await server.close()
}
fs.mkdirSync('evidence', { recursive: true })
fs.writeFileSync('evidence/stage2-browser-check.json', `${JSON.stringify(report, null, 2)}\n`)
console.log(JSON.stringify(report))
