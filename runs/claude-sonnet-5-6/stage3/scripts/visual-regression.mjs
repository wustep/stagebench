// Compares one phase's canonical captures with the previous phase's, pixel by pixel:
//   node scripts/visual-regression.mjs [phase]        (default 3)
// Writes evidence/stage<phase>-visual-regression.{json,png}. Differences are expected
// only where a lamp, display, status line or moved legend now tells the truth.
import fs from 'node:fs'
import pixelmatch from 'pixelmatch'
import { PNG } from 'pngjs'

const phase = Number(process.argv[2] ?? 3)
const report = {}
for (const profile of ['desktop', 'narrow']) {
  const [before, after] = [phase - 1, phase].map((n) => PNG.sync.read(fs.readFileSync(`evidence/stage${n}-${profile}.png`)))
  const { width, height } = before
  if (after.width !== width || after.height !== height) throw new Error(`${profile}: size changed`)
  const diff = new PNG({ width, height })
  const changed = pixelmatch(before.data, after.data, diff.data, width, height, { threshold: 0.1 })

  // Group the changed pixels into coarse cells so they can be located.
  const red = (x, y) => diff.data[(y * width + x) * 4] === 255 && diff.data[(y * width + x) * 4 + 1] === 0
  const cell = profile === 'desktop' ? 24 : 12
  const cells = new Set()
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) if (red(x, y)) cells.add(`${Math.floor(x / cell)},${Math.floor(y / cell)}`)
  const boxes = []
  for (const start of cells) {
    if (!cells.has(start)) continue
    const queue = [start]
    cells.delete(start)
    let [x0, y0, x1, y1] = [1e9, 1e9, 0, 0]
    while (queue.length) {
      const [x, y] = queue.pop().split(',').map(Number)
      ;[x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)]
      for (const next of [`${x + 1},${y}`, `${x - 1},${y}`, `${x},${y + 1}`, `${x},${y - 1}`]) {
        if (cells.delete(next)) queue.push(next)
      }
    }
    boxes.push({ x: x0 * cell, y: y0 * cell, w: (x1 - x0 + 1) * cell, h: (y1 - y0 + 1) * cell })
  }
  report[profile] = {
    size: `${width}x${height}`,
    changedPixels: changed,
    changedFraction: Number((changed / (width * height)).toFixed(5)),
    regions: boxes.sort((a, b) => a.y - b.y || a.x - b.x),
  }
  if (profile === 'desktop') fs.writeFileSync(`evidence/stage${phase}-visual-regression.png`, PNG.sync.write(diff))
}
fs.writeFileSync(`evidence/stage${phase}-visual-regression.json`, `${JSON.stringify(report, null, 2)}\n`)
console.log(JSON.stringify(report))
