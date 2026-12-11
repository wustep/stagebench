// @vitest-environment node
import { beforeAll, afterAll, it, expect } from 'vitest'
import { createServer, type ViteDevServer } from 'vite'
import { chromium, type Browser, type Page } from 'playwright'
import { controls } from './hardware'

let server: ViteDevServer, browser: Browser, page: Page
const errors: string[] = []
beforeAll(async () => {
  server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' })
  await server.listen()
  browser = await chromium.launch()
  page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  await page.addInitScript(() => {
    const input = Object.assign(new EventTarget(), { id: 'one', state: 'connected' })
    const access = Object.assign(new EventTarget(), { inputs: new Map([[input.id, input]]) })
    Object.defineProperty(navigator, 'requestMIDIAccess', { value: async () => access })
    window.addEventListener('message', (e) => {
      if (Array.isArray(e.data))
        input.dispatchEvent(Object.assign(new Event('midimessage'), { data: e.data }))
    })
  })
  await page.goto(server.resolvedUrls!.local[0])
  await page.getByText('Grand ready').waitFor({ timeout: 8000 })
  await page.evaluate(() => document.fonts.ready)
}, 15000)
afterAll(async () => {
  await browser?.close()
  await server?.close()
  expect(errors).toEqual([])
})
it('keeps the whole chassis in view, with connected rails and all keys at both sizes', async () => {
  for (const [width, height] of [
    [390, 844],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height })
    const measurements = await page.evaluate(() => {
      const bounds = (q: string) => document.querySelector(q)!.getBoundingClientRect()
      const frame = bounds('.instrument'),
        deck = bounds('.deck'),
        bed = bounds('.bed'),
        key = bounds('.white')
      return {
        width: frame.width,
        right: frame.right,
        left: frame.left,
        top: frame.top,
        bottom: frame.bottom,
        ratio: frame.width / frame.height,
        split: deck.height / frame.height,
        gap: bed.top - deck.bottom,
        accidental: bounds('.black').height / key.height,
        overflowX: document.documentElement.scrollWidth,
        overflowY: document.documentElement.scrollHeight,
        visible: [...document.querySelectorAll('.keys button')].filter((el) => {
          const r = el.getBoundingClientRect()
          return (
            r.x >= frame.x &&
            r.right <= frame.right &&
            r.bottom <= frame.bottom &&
            el === document.elementFromPoint(r.x + r.width / 2, r.y + r.height * 0.8)
          )
        }).length,
      }
    })
    expect(measurements.ratio).toBeCloseTo(3.0951, 2)
    expect(measurements.width / width).toBeGreaterThan(0.88)
    expect(measurements.width / width).toBeLessThan(0.97)
    expect(measurements.left).toBeGreaterThan(0)
    expect(measurements.right).toBeLessThan(width)
    expect(measurements.top).toBeGreaterThan(0)
    expect(measurements.bottom).toBeLessThan(height)
    expect(measurements.overflowX).toBe(width)
    expect(measurements.overflowY).toBe(height)
    expect(measurements.visible).toBe(73)
    expect(measurements.accidental).toBeCloseTo(0.61)
    expect(measurements.gap).toBeCloseTo(0, 1)
    expect(measurements.split).toBeCloseTo(0.54)
    expect(await page.locator('h1').count()).toBe(0)
  }
})
it('operates every panel input with a pointer and keyboard, with visible focus and value feedback', async () => {
  await page.mouse.click(1, 1)
  await page.keyboard.press('Tab')
  expect(
    await page.locator('[data-control]:focus-visible .hit').evaluate((el) => getComputedStyle(el).stroke),
  ).not.toBe('none')
  // Compare immediately after each gesture. A focus change now legitimately
  // recalls a whole bank of other values. Start both passes on the same patch.
  for (const gesture of ['pointer', 'keyboard']) {
    await page.reload()
    await page.getByText('Grand ready').waitFor()
    const results = await page.locator('[data-control]').evaluateAll(async (els, method) => {
      const results = []
      // Leave Piano targeted during both passes through the effect parameters.
      const order = (el: Element) =>
        el.id === 'effects-layer-focus-piano' ? 1 : el.id === 'effects-shift' ? 2 : 0
      const focus = els
        .filter((el) => el.id.startsWith('effects-layer-focus'))
        .sort((a, b) => order(a) - order(b))
      const rest = els.filter((el) => !focus.includes(el)).sort((a, b) => order(a) - order(b))
      for (const el of [...focus, ...rest]) {
        const rect = el.getBoundingClientRect(),
          x = rect.x + rect.width / 2,
          y = rect.y + rect.height / 2
        const target = document.elementFromPoint(x, y)
        if (!target || !el.contains(target)) throw Error(el.id + ' obstructed')
        const button = el.getAttribute('role') === 'button'
        const value = () =>
          el.getAttribute(button ? 'aria-pressed' : 'aria-valuenow') ??
          (button ? el.getAttribute('aria-description') : null)
        const before = value()
        if (
          !el.getAttribute('aria-label') ||
          !before ||
          el.getAttribute('tabindex') !== '0' ||
          (!button && el.getAttribute('role') !== 'slider')
        )
          throw Error(el.id + ' name, role or value')
        if (method === 'pointer') {
          for (const event of ['pointerdown', 'pointerup'])
            target.dispatchEvent(
              new PointerEvent(event, { bubbles: true, pointerId: 1, clientX: x, clientY: y }),
            )
        } else {
          el.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: button ? 'Enter' : 'Home' }))
        }
        await Promise.resolve()
        results.push([el.id, before, value()])
      }
      return results
    }, gesture)
    expect(results).toHaveLength(controls.length)
    for (const [id, before, after] of results) {
      expect(after, id!).toBeTruthy()
      expect(after, id!).not.toBe(before)
    }
  }
  await page.reload()
  await page.getByText('Grand ready').waitFor()
}, 15000)
it('accepts MIDI after an arbitrary click, plus real pointer and keyboard gestures', async () => {
  await page.mouse.click(2, 2)
  await page.evaluate(() => window.postMessage([144, 60, 112], '*'))
  const key = page.locator('#key-60')
  await page.locator('#key-60[aria-pressed=true]').waitFor({ timeout: 1000 })
  await page.evaluate(() => window.postMessage([128, 60, 0], '*'))
  await page.locator('#key-60[aria-pressed=false]').waitFor({ timeout: 1000 })
  await page.keyboard.down('a')
  expect(await key.getAttribute('aria-pressed')).toBe('true')
  await page.keyboard.up('a')
  await key.hover()
  await page.mouse.down()
  expect(await key.getAttribute('aria-pressed')).toBe('true')
  await page.mouse.move(0, 0)
  await page.mouse.up()
  expect(await key.getAttribute('aria-pressed')).toBe('false')
  await page.getByRole('button', { name: 'Zoom in' }).click()
  expect((await page.locator('.instrument').boundingBox())!.width).toBeGreaterThan(1440)
  await page.getByRole('button', { name: 'Fit' }).click()
})
it('pans from end to end on a narrow touchscreen layout and restores the complete view', async () => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('#zoom-in').click()
  const pan = page.getByRole('slider', { name: 'Pan', exact: true })
  await pan.press('Home')
  expect((await page.locator('#key-28').boundingBox())!.x).toBeGreaterThanOrEqual(0)
  await pan.press('End')
  expect((await page.locator('#key-100').boundingBox())!.x).toBeLessThan(390)
  await page.locator('#fit').click()
  expect((await page.locator('.instrument').boundingBox())!.width).toBeLessThan(390)
})
