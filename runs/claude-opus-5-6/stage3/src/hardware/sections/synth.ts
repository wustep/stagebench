import { FRAMES, SectionBuilder } from '../builder'
import { PALETTE } from '../palette'
import { VIBRATO_MODES } from '../../state/synth'
import { CHASSIS } from '../types'
import { layerSwitch, octaveShift, plate } from './shared'

const b = new SectionBuilder('synth', 'Synth', 4772, 6930, CHASSIS.deckHeight).use(FRAMES.synthLeft)
/** Dark arch the two "tone" knobs sit in. */
const arch = (x1: number, y1: number, x2: number, y2: number) => {
  const [l, t, r, bottom] = [b.px(x1), b.py(y1), b.px(x2), b.py(y2)]
  const radius = (r - l) / 2
  b.shape(`M${l} ${bottom - 10}V${t + radius}a${radius} ${radius} 0 0 1 ${r - l} 0V${bottom - 10}q0 10 -10 10H${l + 10}q-10 0 -10 -10z`, PALETTE.panel)
}

plate(b, { left: -181, top: 120, tabRight: 1035, stepTop: 189, right: 2744, headerBottom: 250, bottom: 1687 })
b.heading('SYNTH', -157, 175, { size: 34, color: 'dark', anchor: 'start' }).left('SECTION', -157, 216, 'dark')
b.text('FX FOCUS', 496, 165, { color: 'dark' }).follow('focus-synth', 496, 203, 'Synth effects focus', 'yellow')
b.text('ON', 668, 165, { color: 'dark' })
b.button('section-on', 'Synth section on', 794, 186, { leds: [[668, 203]] }).left('SOLO▼', 906, 186, 'mute')

b.layerFader('layer-a-level', 'Synth layer A level', -98, 18, 255, 9.7)
b.layerFader('layer-b-level', 'Synth layer B level', 141, 257, 255, 1.9)
b.layerFader('layer-c-level', 'Synth layer C level', 381, 496, 255, 7)
layerSwitch(b, 'layer-a-on', 'Synth', 'A', -149, 890, 'yellow', { lamp: 'synth-a' })
layerSwitch(b, 'layer-b-on', 'Synth', 'B', 90, 890, 'yellow', { initial: 0, lamp: 'synth-b' })
layerSwitch(b, 'layer-c-on', 'Synth', 'C', 329, 890, 'yellow', { initial: 0, lamp: 'synth-c' })
b.follow('synth-sustped', -124, 1092, 'Synth sustain pedal').left('SUSTPED', -95, 1093)
b.follow('synth-pstick', 93, 1092, 'Synth pitch stick').left('PSTICK/RNG▼', 122, 1093).text('PAN▼', 432, 1074)

b.tag('KB HOLD', -148, 1169, 38, 1212, 'red', -95).button('kb-hold', 'Synth keyboard hold', -49, 1280, { leds: [[-124, 1190]] })
b.lamp(-134, 1369, 'Keyboard hold exclude').left('EXCLUDE▽', -105, 1370)
b.line([[48, 1190], [73, 1190], [73, 1369], [58, 1369]], PALETTE.light)
b.left('ARP RUN', 146, 1191).button('arp-run', 'Arpeggiator run', 192, 1279, { tone: 'red', leds: [[117, 1190]] })
b.follow('arp-kb-sync', 117, 1369, 'Arpeggiator keyboard sync').left('KB SYNC▽', 146, 1370)
octaveShift(b, 'Synth', 74, 1443, 1520)

b.display(717, 286, 1395, 635)
b.line([[808, 673], [808, 715], [734, 805], [734, 847]], PALETTE.light)
b.line([[1055, 673], [1055, 847]], PALETTE.light)
b.line([[1303, 673], [1303, 715], [1377, 805], [1377, 847]], PALETTE.light)
b.encoder('soft-dial-1', 'Synth soft dial 1', 734, 950, true).text('INFO', 734, 1058)
b.encoder('soft-dial-2', 'Synth soft dial 2', 1055, 950, true, 3).text('LIST', 1055, 1058)
b.encoder('soft-dial-3', 'Synth soft dial 3', 1377, 950, true).text('LIST', 1377, 1058)

b.lightPanel('LFO', 340, 1105, 931, 1669, 590, 704)
b.left('WAVEFORM', 416, 1144, 'dark').button('lfo-waveform', 'LFO waveform', 472, 1232, { framed: true, leds: [[386, 1143]] })
b.lamp(380, 1323, 'LFO group').left('GROUP▽', 422, 1325, 'dark')
b.knob('lfo-mod-amount', 'LFO modulation amount', 797, 1255, 6.9, { markColor: 'dark' }).follow('morph.synth.lfo-mod-amount', 722, 1365, 'LFO amount morph', 'green').left('MOD AMT', 752, 1367, 'dark')
b.knob('lfo-rate', 'LFO rate', 499, 1462, 3.5, { markColor: 'dark' }).follow('morph.synth.lfo-rate', 429, 1573, 'LFO rate morph', 'green').left('RATE/TIME', 457, 1575, 'dark')
b.tag('MST CLK', 404, 1608, 587, 1653, 'red', 457).follow('lfo-sync', 429, 1630, 'LFO master clock')
b.right('OSC PITCH', 772, 1454, 'dark').right('OSC CTRL', 773, 1511, 'dark').left('FILTER', 820, 1482, 'dark')
b.selector('lfo-destination', 'LFO destination', 797, 1598, ['Off', 'Osc pitch', 'Osc control', 'Filter'], { leds: [[797, 1452, 'red', [1, 3]], [797, 1509, 'red', [2, 3]]] })

b.lightPanel('OSCILLATORS', 963, 1105, 1610, 1669, 1125, 1449)
b.left('PITCH/SMP', 1075, 1155, 'dark').button('osc-pitch', 'Oscillator pitch and sample', 1122, 1244, { framed: true, leds: [[1047, 1153]] })
b.follow('env-to-pitch', 1024, 1334, 'Oscillator envelope to pitch').left('ENV TO PITCH▽', 1052, 1335, 'dark')
arch(997, 1385, 1246, 1647)
b.knob('osc-control', 'Oscillator control', 1122, 1505, 3.5).follow('morph.synth.osc-control', 1035, 1619, 'Oscillator control morph', 'green').left('OSC CTRL', 1062, 1620)

b.use(FRAMES.synthRight)
b.left('ENVELOPE', 46, 1129, 'dark').button('osc-envelope', 'Oscillator envelope', 91, 1215, { framed: true, leds: [[16, 1128]] })
b.follow('osc-env-velocity', 16, 1304, 'Oscillator envelope velocity').left('VELOCITY▽', 45, 1305, 'dark')
b.knob('osc-envelope-amount', 'Oscillator envelope amount', 90, 1475, 3.5, { scale: 'db10', markColor: 'dark' }).follow('morph.synth.osc-envelope-amount', 15, 1583, 'Oscillator envelope morph', 'green').left('ENV AMT', 45, 1584, 'dark')

b.lightPanel('MODE', 80, 276, 334, 613, 126, 288)
b.left('SAMPLES', 163, 344, 'dark').left('ANALOG', 163, 400, 'dark').left('EXTERN', 157, 576, 'dark')
b.selector('mode', 'Synth oscillator mode', 206, 487, ['Samples', 'Analog', 'Extern'], { initial: 1, leds: [[133, 343, 'red', [0]], [133, 399, 'red', [1]], [127, 575, 'red', [2]]] })
b.text('WAVEFORM', 254, 678).text('KEEP EDITS▼', 192, 716, { anchor: 'start', color: 'dim', size: 22 })
b.button('waveform', 'Synth waveform', 250, 845, { tall: true, framed: true, initial: 1, leds: [[172, 715]] }).text('SOUND', 250, 972).text('INIT', 250, 1000)

b.group(['ARPEGGIATOR/GATE'], 370, 279, 1330, 670, 617, 1073)
b.knob('arp-rate', 'Arpeggiator rate', 496, 436, 6).follow('morph.synth.arp-rate', 426, 546, 'Arpeggiator rate morph', 'green').left('RATE/TIME', 454, 547)
b.tag('MST CLK', 402, 581, 581, 626, 'red', 454).follow('arp-sync', 426, 603, 'Arpeggiator master clock')
b.right('POLY', 733, 371).right('ARP', 731, 428).tag('GATE', 781, 380, 861, 418, 'light')
b.selector('arp-mode', 'Arpeggiator mode', 757, 513, ['Poly', 'Arp', 'Gate'], { initial: 1, leds: [[757, 370, 'red', [0, 2]], [757, 427, 'red', [1, 2]]] })
b.lamp(672, 602, 'Arpeggiator pattern').left('PATTERN▽', 698, 603)
{
  // Four red range segments behind the knob, with thin gaps between them.
  const [cx, cy] = [b.px(1020), b.py(437)]
  const at = (r: number, deg: number) => `${(cx + r * Math.sin((deg * Math.PI) / 180)).toFixed(1)} ${(cy - r * Math.cos((deg * Math.PI) / 180)).toFixed(1)}`
  for (const [from, to] of [[-112, -61], [-58, -2], [2, 58], [61, 112]] as const) {
    b.shape(`M${at(84, from)}A84 84 0 0 1 ${at(84, to)}L${at(48, to)}A48 48 0 0 0 ${at(48, from)}z`, PALETTE.tagRed)
  }
}
b.knob('arp-range', 'Arpeggiator range', 1020, 437, 4.9, { scale: 'range' }).follow('morph.synth.arp-range', 929, 546, 'Arpeggiator range morph', 'green').left('RANGE', 955, 547).tag('ENV', 1057, 527, 1120, 565, 'light')
b.left('MENU', 1215, 345).button('arp-menu', 'Arpeggiator menu', 1239, 475, { tall: true, framed: true, leds: [[1188, 344]] })
b.lamp(1165, 607, 'Arpeggiator group').left('GROUP▽', 1188, 608)

b.group(['VOICE'], 368, 672, 908, 1041, 551, 701)
b.left('MONO', 449, 769).left('LEGATO', 447, 826)
b.selector('voice-mode', 'Synth voice mode', 493, 912, ['Poly', 'Mono', 'Legato'], { leds: [[419, 768, 'red', [1]], [419, 825, 'red', [2]]] })
b.follow('priority-low', 419, 1000, 'Voice priority low').left('LO▽', 444, 1001).follow('priority-high', 526, 1000, 'Voice priority high').left('HI▽', 552, 1001)
b.knob('glide', 'Synth glide', 758, 836, 7.4).text('GLIDE', 756, 947).line([[563, 796], [619, 796], [619, 946], [704, 946]])

b.group(['VIBRATO'], 908, 672, 1328, 1041, 1014, 1222)
b.right('WHL', 1013, 726).right('DLY', 1013, 782).right('ON', 1013, 839).left('A.T.', 1071, 755).left('PED', 1071, 811)
b.selector('vibrato', 'Synth vibrato', 1042, 925, VIBRATO_MODES, {
  leds: [[1042, 725, 'red', [4, 5]], [1042, 781, 'red', [2, 3, 4]], [1042, 838, 'red', [1, 2]]],
})
b.left('MENU', 1213, 760).button('vibrato-menu', 'Vibrato menu', 1236, 890, { tall: true, framed: true, leds: [[1186, 759]] })

b.lightPanel('FILTER', 273, 1079, 1052, 1631, 578, 748)
b.left('TYPE', 364, 1129, 'dark').button('filter-type', 'Filter type', 397, 1215, { framed: true, leds: [[335, 1128]] })
b.lamp(323, 1304, 'Filter group').left('GROUP▽', 353, 1305, 'dark')
b.left('ENVELOPE', 623, 1129, 'dark').button('filter-envelope', 'Filter envelope', 667, 1215, { framed: true, leds: [[593, 1128]] })
b.follow('filter-env-velocity', 593, 1304, 'Filter envelope velocity').left('VELOCITY▽', 622, 1305, 'dark')
b.knob('filter-envelope-amount', 'Filter envelope amount', 934, 1198, 4.8, { markColor: 'dark' }).follow('morph.synth.filter-envelope-amount', 858, 1307, 'Filter envelope morph', 'green').left('ENV AMT', 888, 1308, 'dark')
arch(320, 1353, 562, 1610)
b.knob('filter-frequency', 'Filter frequency', 442, 1474, 3.3).follow('morph.synth.filter-frequency', 370, 1582, 'Filter frequency morph', 'green').left('FREQ', 406, 1583)
b.knob('filter-resonance', 'Filter resonance', 768, 1474, 5, { markColor: 'dark' }).follow('morph.synth.filter-resonance', 662, 1582, 'Filter resonance morph', 'green').left('RES/FREQ HP', 690, 1583, 'dark')
b.text('FILTER', 970, 1368, { color: 'dark' }).left('ON', 959, 1403, 'dark').button('filter-on', 'Filter on', 970, 1520, { tall: true, initial: 1, leds: [[930, 1402]] })

b.lightPanel('AMP', 1084, 1079, 1327, 1351, 1144, 1267)
b.left('ENVELOPE', 1151, 1128, 'dark').button('amp-envelope', 'Amplifier envelope', 1205, 1214, { framed: true, leds: [[1121, 1127]] })
b.text('VELOCITY▽', 1208, 1291, { color: 'dark' }).text('1', 1121, 1325, { color: 'dark' }).follow('amp-velocity-1', 1154, 1325, 'Amplifier velocity 1').text('2', 1227, 1325, { color: 'dark' }).follow('amp-velocity-2', 1261, 1325, 'Amplifier velocity 2')
b.group(['UNISON'], 1083, 1381, 1325, 1628, 1108, 1300).text('2', 1165, 1422).text('1', 1165, 1479).text('3', 1240, 1451)
b.selector('unison', 'Synth unison', 1204, 1564, ['Off', '1', '2', '3'], { initial: 2, leds: [[1203, 1421, 'red', [2, 3]], [1203, 1478, 'red', [1, 3]]] })

export const synthSection = b.build()
