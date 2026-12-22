import { FRAMES, SectionBuilder, roundedRect } from '../builder'
import { PALETTE } from '../palette'
import { CHASSIS } from '../types'

const b = new SectionBuilder('performance', 'Performance controls', 0, 1223, CHASSIS.deckHeight).use(FRAMES.performance)

b.add({
  kind: 'stick', id: 'performance.pitch-stick', label: 'Pitch stick', section: 'performance',
  x: 302, y: 482, w: 250, h: 100, min: -10, max: 10, step: 0.05, initial: 0, tilt: -15,
})
b.add({
  kind: 'wheel', id: 'performance.mod-wheel', label: 'Modulation wheel', section: 'performance',
  x: 690, y: 610, w: 62, h: 419, min: 0, max: 10, step: 0.1, initial: 0, tilt: -13.5,
})

b.text('MASTER LEVEL', 1183, 373)
b.knob('master-level', 'Master level', 1183, 475, 10, { scale: 'none', look: 'master', size: 118 })

b.text('nord stage 4', 263, 1452, { font: 'logo', size: 106, anchor: 'start' })
b.text('HAMMER ACTION 73', 267, 1528, { font: 'legend', size: 20, anchor: 'start', fit: 684 })

// Rotary Speaker: an outline straight on the red chassis, not an inset plate.
b.outline(1064, 648, 1306, 1533, 16)
b.shape(`${roundedRect(b.px(1064), b.py(648), 226, 45, 14)}M${b.px(1064)} ${b.py(676)}h226v18h-226z`, PALETTE.light)
b.heading('ROTARY', 1185, 661, { color: 'dark', size: 19 }).heading('SPEAKER', 1185, 681, { color: 'dark', size: 19 })
b.right('ON', 1262, 717).follow('rotary', 1281, 716, 'Rotary speaker on')
b.knob('rotary-drive', 'Rotary speaker drive', 1185, 812, 1.7).text('DRIVE', 1189, 900)
b.button('rotary-organ', 'Rotary speaker organ', 1190, 1020, { tone: 'gray', leds: [[1131, 949]] }).left('ORGAN', 1156, 950)
b.lamp(1124, 1090, 'Rotary close mic').left('CLOSE MIC▽', 1148, 1091)
b.button('rotary-stop-mode', 'Rotary speaker stop mode', 1193, 1228, { leds: [[1125, 1158]] }).left('STOP MODE', 1148, 1159)
b.text('ANGLE', 1193, 1286)
b.line([[1110, 1158], [1092, 1158], [1092, 1351], [1104, 1351]])
b.selector('rotary-speed', 'Rotary speaker speed', 1194, 1420, ['Slow', 'Fast'], { leds: [[1118, 1351, 'green', [0]], [1229, 1351, 'green', [1]]] })
b.left('SLOW', 1141, 1352).text('FAST', 1246, 1352, { anchor: 'start', size: 25 })
b.follow('morph.performance.rotary-speed', 1138, 1492, 'Rotary speed morph', 'green').left('MORPH', 1161, 1493)

export const performanceSection = b.build()
