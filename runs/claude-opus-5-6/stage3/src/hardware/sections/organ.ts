import { FRAMES, SectionBuilder } from '../builder'
import { PALETTE } from '../palette'
import { ORGAN_MODELS, VIBRATO_TYPES } from '../../state/organ'
import { CHASSIS } from '../types'
import { layerSwitch, octaveShift, plate } from './shared'

const b = new SectionBuilder('organ', 'Organ', 1223, 2924, CHASSIS.deckHeight).use(FRAMES.organLeft)

plate(b, { left: 25, top: 127, tabRight: 987, stepTop: 196, right: 2326, headerBottom: 258, bottom: 1693 })
b.heading('ORGAN', 42, 183, { size: 34, color: 'dark', anchor: 'start' }).left('SECTION', 42, 223, 'dark')
b.text('FX FOCUS', 446, 172, { color: 'dark' }).follow('focus-organ', 446, 210, 'Organ effects focus', 'yellow')
b.text('ON', 618, 172, { color: 'dark' })
b.button('section-on', 'Organ section on', 744, 193, { leds: [[619, 210]] }).left('SOLO▼', 856, 193, 'mute')

b.layerFader('layer-a-level', 'Organ layer A level', 96, 211, 262, 7.1)
b.layerFader('layer-b-level', 'Organ layer B level', 335, 449, 262, 4.9)
layerSwitch(b, 'layer-a-on', 'Organ', 'A', 48, 897, 'green', { lamp: 'organ-a' })
b.follow('organ-sustped', 76, 1099, 'Organ sustain pedal').left('SUSTPED', 105, 1100)
layerSwitch(b, 'layer-b-on', 'Organ', 'B', 287, 897, 'green', { initial: 0, lamp: 'organ-b' })
b.follow('organ-pstick', 315, 1099, 'Organ pitch stick').left('PSTICK', 344, 1100)
b.button('preset', 'Organ preset', 272, 1309, { leds: [[208, 1220]] }).left('PRESET', 238, 1221).text('SYNC▽', 274, 1382)
octaveShift(b, 'Organ', 272, 1450, 1527)

b.group(['ORGAN', 'MODEL'], 583, 313, 977, 748, 684, 862)
b.sixWay('model', 'Organ model', [775, 640], [735, 404, 815, 569], [757, 792], [430, 487, 545], ORGAN_MODELS, 0)
b.right('FARF', 721, 427).right('VOX', 721, 486).right('B3', 721, 546)
b.left('PIPE1', 827, 427).left('PIPE2', 827, 486).left('B3', 827, 531).left('BASS', 827, 560)

b.group(['VIB/CHORUS'], 977, 313, 1524, 748, 1097, 1397)
b.selector('vibrato-type', 'Vibrato and chorus type', 1148, 464, VIBRATO_TYPES, { initial: 5 })
b.arrows('vibrato-type', 1274, 425, 1441, 504, [
  [1298, 447, 'up', [3]], [1356, 447, 'up', [4]], [1414, 447, 'up', [5]],
  [1298, 485, 'down', [2]], [1356, 485, 'down', [1]], [1414, 485, 'down', [0]],
])
;(['C2', 'V3', 'C3'] as const).forEach((t, i) => b.text(t, 1299 + 58.5 * i, 402))
;(['V2', 'C1', 'V1'] as const).forEach((t, i) => b.text(t, 1299 + 58.5 * i, 532))
b.text('ON', 1132, 644).button('vibrato-on', 'Vibrato and chorus on', 1254, 666, { tone: 'gray', initial: 1, leds: [[1133, 684]] })

b.use(FRAMES.organRight).group(['B3 PERCUSSION'], 161, 315, 921, 757, 352, 723)
b.text('VOLUME', 317, 358).left('SOFT', 273, 403).button('percussion-volume', 'Percussion volume soft', 317, 492, { leds: [[242, 403]] })
b.follow('percussion-poly', 243, 584, 'Percussion poly').left('POLY▽', 273, 585)
b.text('DECAY', 539, 358).left('FAST', 495, 403).button('percussion-decay', 'Percussion decay fast', 539, 492, { initial: 1, leds: [[463, 402]] })
b.text('HARMONIC', 759, 358).left('THIRD', 716, 403).button('percussion-harmonic', 'Percussion third harmonic', 760, 492, { initial: 1, leds: [[683, 402]] })
b.text('ON', 637, 650).button('percussion-on', 'Percussion on', 761, 672, { tone: 'gray', leds: [[639, 690]] })

b.use(FRAMES.organLeft)
const DRAWBARS = [
  { foot: "16'", id: '16', top: ['BASS16', "16'"], cap: 'black', initial: 7 },
  { foot: "5⅓'", id: '5-1-3', top: ['STR16', "8'"], cap: 'black', initial: 1 },
  { foot: "8'", id: '8', top: ['FLUTE8', "4'"], cap: 'white', initial: 8 },
  { foot: "4'", id: '4', top: ['OBOE8', "2'"], cap: 'white', initial: 3 },
  { foot: "2⅔'", id: '2-2-3', top: ['TRMP8', 'II'], cap: 'black', initial: 1 },
  { foot: "2'", id: '2', top: ['STR8', 'III'], cap: 'white', initial: 4 },
  { foot: "1⅗'", id: '1-3-5', top: ['FLUTE4', 'IV'], cap: 'black', initial: 7 },
  { foot: "1⅓'", id: '1-1-3', top: ['STR4', ''], cap: 'black', initial: 3 },
  { foot: "1'", id: '1', top: ['2 2/3', '∿ – ⋀⋁'], cap: 'white', initial: 4 },
] as const
const PITCH = 199.3
b.box(602, 1328, 602 + PITCH * 8 + 118, 1342, PALETTE.light, 2)
DRAWBARS.forEach((bar, i) => {
  const at = i * PITCH
  const control = `organ.drawbar-${bar.id}`
  b.text(bar.top[0], 661 + at, 801).text(bar.top[1], 661 + at, 830, { size: 24 })
  b.box(602 + at, 853, 720 + at, 1342, PALETTE.light, 2)
  for (let n = 1; n <= 8; n++) b.text(String(n), 625 + at, 897 + 57.4 * (n - 1), { size: 30, color: 'dark' })
  b.print({ type: 'ladder', x: b.px(647 + at), y: b.py(864), w: 48, h: 340, segments: 8, color: 'red', from: 'top', control, max: 8 })
  b.box(564 + at, 1062, 599 + at, 1577, '#0d0d0e', 2)
  b.text(bar.foot, 586 + at, 1662, { size: 29 })
  b.add({
    kind: 'drawbar', id: control, label: `Drawbar ${bar.foot}`, section: 'organ', x: b.px(581 + at) - 55, y: b.py(988), w: 110, h: 470,
    min: 0, max: 8, step: 1, travel: 241, initial: bar.initial, cap: bar.cap,
  })
})

export const organSection = b.build()
