import type {
  ButtonControl,
  CapColor,
  Control,
  Decor,
  DrawbarControl,
  EncoderControl,
  FaderControl,
  KnobControl,
  LampColor,
  Rect,
  SectionId,
  SelectorControl,
  StickControl,
  WheelControl,
} from './types'

/** Where the instrument's top-left corner sits on the 11600x3866 photograph. */
export const PHOTO_ORIGIN = { x: 1292, y: 410 } as const

type Text = Extract<Decor, { kind: 'text' }>
type PanelTone = Extract<Decor, { kind: 'panel' }>['tone']

/**
 * Builds one section from coordinates measured on an enlarged crop of the
 * photograph: `originX/originY` is the crop's corner on the photo and `scale`
 * is photo pixels per crop pixel. Everything returned is in instrument units.
 */
export function createFrame(section: SectionId, originX: number, originY: number, scale: number) {
  const controls: Control[] = []
  const decor: Decor[] = []
  const X = (v: number) => Math.round(originX - PHOTO_ORIGIN.x + v * scale)
  const Y = (v: number) => Math.round(originY - PHOTO_ORIGIN.y + v * scale)
  const S = (v: number) => Math.round(v * scale)
  const centred = (cx: number, cy: number, w: number, h: number): Rect => ({
    x: X(cx - w / 2),
    y: Y(cy - h / 2),
    w: S(w),
    h: S(h),
  })
  const push = <T extends Control>(control: T) => {
    controls.push(control)
    return control
  }

  return {
    controls,
    decor,
    button(
      id: string,
      label: string,
      cx: number,
      cy: number,
      options: { w?: number; h?: number; color?: CapColor; mode?: ButtonControl['mode'] } = {},
    ) {
      const { w = 135, h = 68, color = 'black', mode = 'toggle' } = options
      return push<ButtonControl>({ kind: 'button', id, section, label, color, mode, ...centred(cx, cy, w, h) })
    },
    selector(
      id: string,
      label: string,
      cx: number,
      cy: number,
      choices: readonly string[],
      options: { w?: number; h?: number; color?: CapColor; initial?: number; none?: string } = {},
    ) {
      const { w = 135, h = 68, color = 'black', initial = -1, none } = options
      return push<SelectorControl>({
        kind: 'selector',
        id,
        section,
        label,
        color,
        options: choices,
        initial,
        none,
        ...centred(cx, cy, w, h),
      })
    },
    knob(
      id: string,
      label: string,
      cx: number,
      cy: number,
      r: number,
      options: { min?: number; max?: number; step?: number; initial?: number } = {},
    ) {
      const { min = 0, max = 10, step = 0.1, initial = min } = options
      return push<KnobControl>({ kind: 'knob', id, section, label, min, max, step, initial, ...centred(cx, cy, r * 2, r * 2) })
    },
    encoder(id: string, label: string, cx: number, cy: number, r: number) {
      return push<EncoderControl>({ kind: 'encoder', id, section, label, ...centred(cx, cy, r * 2, r * 2) })
    },
    /** `slotX` is the fader slot's centre; `top`/`bottom` bound its travel. */
    fader(id: string, label: string, slotX: number, top: number, bottom: number, ladderX: number, initial: number) {
      const w = 96
      return push<FaderControl>({
        kind: 'fader',
        id,
        section,
        label,
        min: 0,
        max: 10,
        step: 0.5,
        initial,
        leds: 12,
        ladderX: S(ladderX - (slotX - w / 2)),
        x: X(slotX - w / 2),
        y: Y(top),
        w: S(w),
        h: S(bottom - top),
      })
    },
    drawbar(id: string, label: string, cx: number, color: 'black' | 'white', initial: number) {
      return push<DrawbarControl>({
        kind: 'drawbar',
        id,
        section,
        label,
        color,
        min: 0,
        max: 8,
        step: 1,
        initial,
        x: X(cx - 55),
        y: Y(690),
        w: S(110),
        h: S(457),
      })
    },
    wheel(id: string, label: string, rect: Rect) {
      return push<WheelControl>({
        kind: 'wheel',
        id,
        section,
        label,
        min: 0,
        max: 127,
        step: 1,
        initial: 0,
        x: X(rect.x),
        y: Y(rect.y),
        w: S(rect.w),
        h: S(rect.h),
      })
    },
    stick(id: string, label: string, rect: Rect) {
      return push<StickControl>({
        kind: 'stick',
        id,
        section,
        label,
        min: -1,
        max: 1,
        step: 0.25,
        initial: 0,
        x: X(rect.x),
        y: Y(rect.y),
        w: S(rect.w),
        h: S(rect.h),
      })
    },

    panel(tone: PanelTone, x1: number, y1: number, x2: number, y2: number, r = 14) {
      decor.push({ kind: 'panel', tone, x: X(x1), y: Y(y1), w: S(x2 - x1), h: S(y2 - y1), r: S(r) })
    },
    text(x: number, y: number, text: string, size = 24, extra: Partial<Omit<Text, 'kind' | 'x' | 'y' | 'text' | 'size'>> = {}) {
      decor.push({ kind: 'text', x: X(x), y: Y(y), text, size: S(size), ...extra })
    },
    lamp(
      x: number,
      y: number,
      color: LampColor = 'red',
      bindId?: string,
      index?: number | readonly number[],
      shape: 'round' | 'square' = 'round',
      blink?: string,
    ) {
      decor.push({
        kind: 'lamp',
        x: X(x),
        y: Y(y),
        color,
        shape,
        ...(bindId ? { bind: { id: bindId, ...(index === undefined ? {} : { index }) } } : {}),
        ...(blink ? { blink } : {}),
      })
    },
    arrows(
      bind: string,
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      cells: readonly (readonly [number, number, 'left' | 'right' | 'up' | 'down'])[],
    ) {
      decor.push({
        kind: 'arrows',
        bind,
        x: X(x1),
        y: Y(y1),
        w: S(x2 - x1),
        h: S(y2 - y1),
        cells: cells.map(([cx, cy, dir]) => [S(cx - x1), S(cy - y1), dir] as const),
      })
    },
    scale(cx: number, cy: number, r: number, labels: readonly string[], size = 19, tone: 'white' | 'dark' = 'white') {
      decor.push({ kind: 'scale', x: X(cx), y: Y(cy), r: S(r), labels, from: -135, to: 135, size: S(size), tone })
    },
    line(points: readonly (readonly [number, number])[], width = 4) {
      decor.push({ kind: 'line', points: points.map(([px, py]) => [X(px), Y(py)] as const), width: S(width) })
    },
    oled(id: 'program' | 'synth', x1: number, y1: number, x2: number, y2: number) {
      decor.push({ kind: 'oled', id, x: X(x1), y: Y(y1), w: S(x2 - x1), h: S(y2 - y1) })
    },
  }
}

export type Frame = ReturnType<typeof createFrame>

export const ZERO_TO_TEN = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10'] as const
