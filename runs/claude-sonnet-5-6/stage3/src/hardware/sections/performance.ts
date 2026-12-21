import { createFrame, ZERO_TO_TEN } from '../frame'

// Crop: origin (1292,500) on the photo, 1.25 photo px per unit.
const f = createFrame('performance', 1292, 500, 1.25)

f.stick('pitch-stick', 'Pitch stick', { x: 232, y: 286, w: 218, h: 136 })
f.wheel('mod-wheel', 'Modulation wheel', { x: 512, y: 420, w: 130, h: 328 })

f.text(884, 206, 'MASTER LEVEL', 19)
f.panel('outline', 826, 228, 938, 340, 56)
f.knob('master-level', 'Master level', 880, 283, 47, { initial: 9.5 })

// Rotary speaker block, printed directly on the red chassis.
f.panel('light', 795, 412, 977, 447, 12)
f.panel('frame', 795, 412, 977, 1072, 12)
f.text(886, 421, 'ROTARY', 17, { tone: 'dark', face: 'title' })
f.text(886, 437, 'SPEAKER', 17, { tone: 'dark', face: 'title' })
f.text(928, 463, 'ON', 18)
f.lamp(956, 463, 'red', 'rotary-active')
f.knob('rotary-drive', 'Rotary drive', 880, 535, 45, { initial: 2 })
f.scale(880, 535, 58, ZERO_TO_TEN, 17)
f.text(887, 598, 'DRIVE', 19)
f.lamp(844, 637, 'red', 'rotary-source')
f.text(893, 637, 'ORGAN', 18)
f.button('rotary-source', 'Rotary speaker source: organ', 887, 690, { color: 'gray', w: 108, h: 54, mode: 'momentary' })
f.lamp(839, 742)
f.text(910, 742, 'CLOSE MIC ▽', 18)
f.line([[838, 793], [815, 793], [815, 936], [828, 936]], 3)
f.lamp(840, 793, 'red', 'rotary-stop-mode')
f.text(906, 793, 'STOP MODE', 18)
f.button('rotary-stop-mode', 'Rotary stop mode / mic angle', 889, 846, { w: 108, h: 54 })
f.text(890, 887, 'ANGLE', 18)
f.lamp(836, 936, 'green', 'rotary-speed', 0)
f.text(875, 937, 'SLOW', 18)
f.lamp(918, 936, 'green', 'rotary-speed', 1)
f.text(953, 937, 'FAST', 18)
f.selector('rotary-speed', 'Rotary speed', 890, 990, ['Slow', 'Fast'], { w: 108, h: 54 })
f.lamp(849, 1042)
f.text(897, 1042, 'MORPH', 18)

f.text(196, 1004, 'nord stage 4', 90, { face: 'brand', align: 'left' })
f.text(199, 1069, 'HAMMER ACTION 73', 17, { align: 'left', spacing: 20, tone: 'dim' })

export const performanceFrame = f
