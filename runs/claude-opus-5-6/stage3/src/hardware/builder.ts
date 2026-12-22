import { PALETTE } from './palette'
import type {
  ButtonTone, ControlDef, FontRole, KnobScale, LedColor, LedSource, Print, PrintColor, Rect, SectionDef, SectionId,
} from './types'

/**
 * A measurement frame. Positions were read off enlarged crops of the product photo, so section data is
 * written in crop pixels and converted here: unit = origin + scale * pixel.
 */
export interface Frame { ox: number; oy: number; k: number }

/** The crops of nord-stage-4-73.jpg the section data was measured on. */
export const FRAMES = {
  performance: { ox: 0, oy: 0, k: 1400 / 1500 },
  organLeft: { ox: 1208, oy: 190, k: 1100 / 1500 },
  organRight: { ox: 2208, oy: 190, k: 1000 / 1379 },
  piano: { ox: 3008, oy: 190, k: 900 / 1241 },
  program: { ox: 3708, oy: 190, k: 1300 / 1600 },
  synthLeft: { ox: 4908, oy: 190, k: 1100 / 1500 },
  synthRight: { ox: 5908, oy: 190, k: 1200 / 1600 },
  effectsLeft: { ox: 7008, oy: 190, k: 1050 / 1449 },
  effectsRight: { ox: 7958, oy: 0, k: 1080 / 1309 },
} as const satisfies Record<string, Frame>

const BUTTON = { w: 136, h: 69 }
const KNOB = 108
const LEGEND = 27

/** A legend's lamp: position, colour and, for a selector, which positions light it. */
export type LedSpec = readonly [x: number, y: number, color?: LedColor, on?: readonly number[]]

export interface ButtonOptions {
  tone?: ButtonTone
  /** Rotated a quarter turn, like the On buttons of the effects. */
  tall?: boolean
  /** Dark red surround printed around the menu buttons. */
  framed?: boolean
  w?: number
  h?: number
  initial?: number
  leds?: readonly LedSpec[]
}

const round = (value: number) => Math.round(value * 10) / 10

export const roundedRect = (x: number, y: number, w: number, h: number, r: number) =>
  `M${round(x + r)} ${round(y)}h${round(w - 2 * r)}a${r} ${r} 0 0 1 ${r} ${r}v${round(h - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${r}` +
  `h${round(2 * r - w)}a${r} ${r} 0 0 1 ${-r} ${-r}v${round(2 * r - h)}a${r} ${r} 0 0 1 ${r} ${-r}z`

const KNOB_MARKS: Record<Exclude<KnobScale, 'none'>, readonly string[]> = {
  ten: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10'],
  range: ['0', '1', '2', '3', '4', '10'],
  freq: ['200', '250', '400', '600', '1K', '2K', '4K', '6K', '8K'],
  db10: ['-10', '-5', '0', '5', '10'],
  db15: ['-15', '-10', '-5', '0', '5', '10', '15'],
}
export const KNOB_SWEEP = 135

export class SectionBuilder {
  readonly prints: Print[] = []
  readonly controls: ControlDef[] = []
  oled: Rect | undefined
  private f: Frame = FRAMES.performance

  constructor(readonly id: SectionId, readonly label: string, readonly x0: number, readonly x1: number, readonly height: number) {}

  /** Selects the measurement frame for the calls that follow. */
  use(frame: Frame) { this.f = frame; return this }
  px(x: number) { return round(this.f.ox + this.f.k * x) }
  py(y: number) { return round(this.f.oy + this.f.k * y) }
  private rect(x1: number, y1: number, x2: number, y2: number): Rect {
    return { x: this.px(x1), y: this.py(y1), w: round(this.f.k * (x2 - x1)), h: round(this.f.k * (y2 - y1)) }
  }

  // ---- printing -------------------------------------------------------------------------------
  text(text: string, x: number, y: number, o: {
    size?: number; color?: PrintColor; font?: FontRole; anchor?: 'start' | 'middle' | 'end'; stretch?: number; fit?: number; vertical?: boolean
  } = {}) {
    this.prints.push({
      type: 'text', text, x: this.px(x), y: this.py(y), size: o.size ?? LEGEND, color: o.color ?? 'white',
      font: o.font ?? 'legend', anchor: o.anchor ?? 'middle', stretch: o.stretch, fit: o.fit, vertical: o.vertical,
    })
    return this
  }
  left(text: string, x: number, y: number, color: PrintColor = 'white') { return this.text(text, x, y, { anchor: 'start', color }) }
  right(text: string, x: number, y: number, color: PrintColor = 'white') { return this.text(text, x, y, { anchor: 'end', color }) }
  heading(text: string, x: number, y: number, o: { size?: number; color?: PrintColor; anchor?: 'start' | 'middle' } = {}) {
    return this.text(text, x, y, { size: o.size ?? 21, font: 'heading', stretch: 1.3, color: o.color ?? 'white', anchor: o.anchor })
  }
  box(x1: number, y1: number, x2: number, y2: number, fill: string, r = 14) {
    const b = this.rect(x1, y1, x2, y2)
    this.prints.push({ type: 'shape', d: roundedRect(b.x, b.y, b.w, b.h, r), fill })
    return this
  }
  outline(x1: number, y1: number, x2: number, y2: number, r = 18, strokeWidth = 5) {
    const b = this.rect(x1, y1, x2, y2)
    this.prints.push({ type: 'shape', d: roundedRect(b.x, b.y, b.w, b.h, r), stroke: PALETTE.light, strokeWidth })
    return this
  }
  /** Rounded group outline whose top edge is interrupted by a title. */
  group(title: readonly string[], x1: number, y1: number, x2: number, y2: number, gapFrom: number, gapTo: number) {
    this.outline(x1, y1, x2, y2)
    this.box(gapFrom, y1 - 6, gapTo, y1 + 6, PALETTE.panel, 1)
    title.forEach((line, i) => this.heading(line, (gapFrom + gapTo) / 2, y1 + 1 + (i - (title.length - 1) / 2) * 28))
    return this
  }
  /** Light inset panel with its title on a dark tab. */
  lightPanel(title: string, x1: number, y1: number, x2: number, y2: number, tabFrom: number, tabTo: number) {
    this.box(x1, y1, x2, y2, PALETTE.light, 16)
    this.box(tabFrom, y1 - 3, tabTo, y1 + 21, PALETTE.panel, 8)
    return this.heading(title, (tabFrom + tabTo) / 2, y1 + 2)
  }
  /** Text on a small filled or outlined label. */
  tag(text: string, x1: number, y1: number, x2: number, y2: number, style: 'light' | 'red' | 'outline', textX?: number) {
    if (style === 'outline') this.outline(x1, y1, x2, y2, 7, 3.5)
    else this.box(x1, y1, x2, y2, style === 'red' ? PALETTE.tagRed : PALETTE.light, 6)
    const y = (y1 + y2) / 2
    const color = style === 'light' ? 'dark' : 'white'
    return textX === undefined ? this.text(text, (x1 + x2) / 2, y, { color }) : this.left(text, textX, y, color)
  }
  line(points: ReadonlyArray<readonly [number, number]>, stroke = '#e9eaee', strokeWidth = 4) {
    const d = points.map(([x, y], i) => `${i ? 'L' : 'M'}${this.px(x)} ${this.py(y)}`).join('')
    this.prints.push({ type: 'shape', d, stroke, strokeWidth })
    return this
  }
  shape(d: string, fill: string) { this.prints.push({ type: 'shape', d, fill }); return this }

  // ---- indicators -----------------------------------------------------------------------------
  /** A lamp that no control drives. `lit` reproduces the pose in the photo. */
  lamp(x: number, y: number, label: string, color: LedColor = 'red', lit = false) {
    return this.led(x, y, label, color, { lit })
  }
  /** A lamp that shows a `lamp.*` state from src/state/bindings.ts. */
  follow(lamp: string, x: number, y: number, label: string, color: LedColor = 'red') {
    return this.led(x, y, label, color, { control: `lamp.${lamp}`, on: [1, 2] })
  }
  private led(x: number, y: number, label: string, color: LedColor, source: LedSource) {
    this.prints.push({ type: 'led', x: this.px(x), y: this.py(y), color, source, label })
    return this
  }

  // ---- controls -------------------------------------------------------------------------------
  button(id: string, label: string, x: number, y: number, o: ButtonOptions = {}) {
    this.pushButton(x, y, o, (rect, tone) => ({
      ...rect, id: `${this.id}.${id}`, label, section: this.id, kind: 'toggle', tone, initial: o.initial ?? 0,
    }))
    for (const [lx, ly, color] of o.leds ?? []) {
      this.led(lx, ly, label, color ?? 'red', { control: `${this.id}.${id}`, on: [1] })
    }
    return this
  }
  selector(id: string, label: string, x: number, y: number, states: readonly string[], o: ButtonOptions = {}) {
    this.pushButton(x, y, o, (rect, tone) => ({
      ...rect, id: `${this.id}.${id}`, label, section: this.id, kind: 'selector', tone, states, initial: o.initial ?? 0,
    }))
    for (const [lx, ly, color, on] of o.leds ?? []) {
      this.led(lx, ly, label, color ?? 'red', { control: `${this.id}.${id}`, on: on ?? [] })
    }
    return this
  }
  private pushButton(x: number, y: number, o: ButtonOptions, make: (rect: Rect, tone: ButtonTone) => ControlDef) {
    const w = o.w ?? (o.tall ? BUTTON.h : BUTTON.w)
    const h = o.h ?? (o.tall ? BUTTON.w : BUTTON.h)
    const rect = { x: round(this.px(x) - w / 2), y: round(this.py(y) - h / 2), w, h }
    if (o.framed) {
      this.prints.push({ type: 'shape', d: roundedRect(rect.x - 9, rect.y - 9, w + 18, h + 18, 4), fill: PALETTE.tagRed })
    }
    this.controls.push(make(rect, o.tone ?? 'black'))
  }
  /** Arrow indicator window: positions run up the left column, then up the right one. */
  arrows(control: string, x1: number, y1: number, x2: number, y2: number, cells: ReadonlyArray<readonly [number, number, 'left' | 'right' | 'up' | 'down', readonly number[]]>) {
    this.box(x1, y1, x2, y2, PALETTE.well, 3)
    for (const [x, y, dir, on] of cells) {
      this.prints.push({ type: 'arrow', x: this.px(x), y: this.py(y), dir, source: { control: `${this.id}.${control}`, on } })
    }
    return this
  }
  /** Six-position selector with the 2x3 arrow window every "type" button on this panel uses. */
  sixWay(id: string, label: string, buttonAt: readonly [number, number], window: readonly [number, number, number, number], columns: readonly [number, number], rows: readonly [number, number, number], states: readonly string[], initial: number) {
    this.selector(id, label, buttonAt[0], buttonAt[1], states, { initial })
    // The last six positions have an arrow each; one more in front of them is the state with none lit.
    const first = states.length - 6
    const [bottom, middle, top] = [rows[2], rows[1], rows[0]]
    return this.arrows(id, ...window, [
      [columns[0], bottom, 'left', [first]], [columns[0], middle, 'left', [first + 1]], [columns[0], top, 'left', [first + 2]],
      [columns[1], top, 'right', [first + 3]], [columns[1], middle, 'right', [first + 4]], [columns[1], bottom, 'right', [first + 5]],
    ])
  }

  knob(id: string, label: string, x: number, y: number, initial: number, o: { scale?: KnobScale; markColor?: PrintColor; look?: 'master'; size?: number } = {}) {
    const scale = o.scale ?? 'ten'
    const size = o.size ?? KNOB
    const [min, max] = scale === 'db10' ? [-10, 10] : scale === 'db15' ? [-15, 15] : [0, 10]
    const cx = this.px(x)
    const cy = this.py(y)
    this.controls.push({
      kind: 'knob', id: `${this.id}.${id}`, label, section: this.id, x: round(cx - size / 2), y: round(cy - size / 2), w: size, h: size,
      min, max, step: 0.1, initial, scale, look: o.look,
    })
    if (scale !== 'none') {
      const marks = KNOB_MARKS[scale]
      const radius = scale === 'freq' ? 78 : 71
      marks.forEach((mark, i) => {
        const angle = scale === 'range'
          ? [-135, -90, -32, 32, 90, 135][i]!
          : -KNOB_SWEEP + (2 * KNOB_SWEEP * i) / (marks.length - 1)
        const rad = (angle * Math.PI) / 180
        this.prints.push({
          type: 'text', text: mark, x: round(cx + Math.sin(rad) * (radius + (mark.length > 1 ? 6 : 0))), y: round(cy - Math.cos(rad) * radius),
          size: 23, color: o.markColor ?? 'white', font: 'scale', anchor: 'middle',
        })
      })
    }
    return this
  }
  encoder(id: string, label: string, x: number, y: number, ring = false, initial = 0) {
    const size = 106
    if (ring) this.prints.push({ type: 'shape', d: roundedRect(this.px(x) - 61, this.py(y) - 61, 122, 122, 61), fill: PALETTE.light })
    this.controls.push({
      kind: 'encoder', id: `${this.id}.${id}`, label, section: this.id, x: round(this.px(x) - size / 2), y: round(this.py(y) - size / 2), w: size, h: size, initial, ring,
    })
    return this
  }
  /** Layer fader plus the twelve-segment LED graph beside it. */
  layerFader(id: string, label: string, slotX: number, ladderX: number, top: number, initial: number) {
    const cap = { w: 95, h: 72 }
    const travel = 333
    const y = this.py(top)
    const control = `${this.id}.${id}`
    this.controls.push({
      kind: 'fader', id: control, label, section: this.id, x: round(this.px(slotX) - cap.w / 2), y, w: cap.w, h: travel + cap.h,
      min: 0, max: 10, step: 0.1, travel, initial,
    })
    this.prints.push({
      type: 'ladder', x: round(this.px(ladderX) - 18), y: y + 16, w: 36, h: 356, segments: 12, color: 'green', from: 'bottom', control, max: 10,
    })
    return this
  }
  add(control: ControlDef) { this.controls.push(control); return this }
  print(print: Print) { this.prints.push(print); return this }
  display(x1: number, y1: number, x2: number, y2: number) { this.oled = this.rect(x1, y1, x2, y2); return this }

  build(): SectionDef {
    return {
      id: this.id, label: this.label, prints: this.prints, controls: this.controls, oled: this.oled,
      box: { x: this.x0, y: 0, w: this.x1 - this.x0, h: this.height },
    }
  }
}
