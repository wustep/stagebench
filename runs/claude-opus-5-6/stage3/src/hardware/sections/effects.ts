import { FRAMES, SectionBuilder } from '../builder'
import { PALETTE } from '../palette'
import { AMP_TYPES, DELAY_FILTERS, MOD1_TYPES, MOD2_TYPES, REVERB_TONES, REVERB_TYPES } from '../../state/sound'
import { CHASSIS } from '../types'

const b = new SectionBuilder('effects', 'Layer effects', 6930, 8733, CHASSIS.deckHeight).use(FRAMES.effectsLeft)
const { panel, light } = PALETTE

{
  // Header, focus tab and inset plate: the focus column itself stays on the exposed red chassis.
  const [x0, xTab, xPlate, x1] = [b.px(-93), b.px(936), b.px(140), b.px(2184)]
  const [y0, yStep, yPlate, yTab, y1] = [b.py(117), b.py(187), b.py(248), b.py(286), b.py(1700)]
  b.shape(`M${x0} ${yTab}V${y0 + 18}q0 -18 18 -18H${xTab - 18}q18 0 18 18V${yStep - 8}q0 8 8 8H${x1 - 18}q18 0 18 18V${yPlate + 20}H${xPlate + 20}V${yTab}z`, light)
  b.shape(`M${xPlate} ${y1 - 18}V${yPlate + 24}q0 -24 24 -24H${x1}V${y1 - 18}q0 18 -18 18H${xPlate + 18}q-18 0 -18 -18z`, panel)
}
b.heading('LAYER EFFECTS', -72, 190, { size: 34, color: 'dark', anchor: 'start' }).heading('FX FOCUS', -77, 265, { color: 'dark', anchor: 'start', size: 19 })
b.text('ON', 660, 162, { color: 'dark' }).button('section-on', 'Layer effects on', 788, 183, { initial: 1, leds: [[659, 202]] })

// Focus column
b.use(FRAMES.synthRight)
b.text('ORGAN', 1483, 368).text('A B', 1483, 447).button('focus-organ', 'Effects focus organ', 1483, 524, { leds: [[1482, 406, 'yellow']] }).text('ALL FX OFF', 1482, 596)
b.text('PIANO', 1482, 697).text('A', 1441, 775).text('B', 1520, 775)
b.selector('focus-piano', 'Effects focus piano', 1481, 852, ['None', 'Layer A', 'Layer B', 'Layers A and B'], { initial: 1, leds: [[1441, 735, 'yellow', [1, 3]], [1520, 735, 'yellow', [2, 3]]] }).text('GROUP▽', 1481, 924)
b.text('SYNTH', 1480, 1028).text('A', 1406, 1106).text('B', 1478, 1106).text('C', 1551, 1106)
b.selector('focus-synth', 'Effects focus synth', 1480, 1183, ['None', 'Layer A', 'Layer B', 'Layer C', 'Layers A, B and C'], {
  leds: [[1405, 1066, 'yellow', [1, 4]], [1478, 1066, 'yellow', [2, 4]], [1552, 1066, 'yellow', [3, 4]]],
}).text('GROUP▽', 1479, 1255)
b.box(1403, 1354, 1551, 1635, light, 10).text('SHIFT', 1477, 1383, { color: 'dark' }).text('EXIT', 1476, 1609, { color: 'dark' })
b.button('shift', 'Effects shift', 1476, 1495, { tone: 'gray', tall: true })

// First group: Mod 1, Mod 2, Amp Sim/EQ
b.use(FRAMES.effectsLeft)
b.group(['MOD 1'], 161, 268, 1243, 666, 387, 545)
b.knob('mod1-rate', 'Mod 1 rate', 304, 448, 2.6).follow('morph.effects.mod1-rate', 222, 563, 'Mod 1 rate morph', 'green').left('RATE', 251, 564).tag('SENS', 334, 543, 430, 585, 'outline')
b.tag('MST CLK', 197, 600, 383, 644, 'red', 251).follow('mod1-sync', 222, 621, 'Mod 1 master clock')
b.knob('mod1-amount', 'Mod 1 amount', 631, 448, 6.6).follow('morph.effects.mod1-amount', 549, 563, 'Mod 1 amount morph', 'green').left('AMOUNT', 573, 564)
b.sixWay('mod1-type', 'Mod 1 type', [912, 551], [874, 318, 955, 485], [897, 931], [344, 402, 460], MOD1_TYPES, 5)
b.right('RM', 861, 342).right('TREM', 861, 402).right('A-PAN', 861, 462)
b.tag('A-WAH', 968, 319, 1085, 361, 'outline').tag('WAH', 968, 381, 1048, 421, 'light').tag('PUMP', 968, 441, 1066, 482, 'light')
b.lamp(784, 570, 'Mod 1 variation').line([[784, 595], [784, 633], [800, 633]]).left('VARIATION', 808, 634).tag('PED', 974, 612, 1039, 653, 'light').text('▽', 1058, 633)
b.right('ON', 1163, 399).button('mod1-on', 'Mod 1 on', 1164, 525, { tone: 'gray', tall: true, leds: [[1192, 397]] })

b.group(['MOD 2'], 158, 670, 1240, 1035, 383, 545)
b.knob('mod2-rate', 'Mod 2 rate', 301, 833, 6.6).follow('morph.effects.mod2-rate', 217, 947, 'Mod 2 rate morph', 'green').left('RATE', 262, 948)
b.knob('mod2-amount', 'Mod 2 amount', 627, 833, 2.8).follow('morph.effects.mod2-amount', 543, 946, 'Mod 2 amount morph', 'green').left('AMOUNT', 568, 948)
b.sixWay('mod2-type', 'Mod 2 type', [909, 925], [871, 691, 951, 857], [893, 929], [717, 775, 834], MOD2_TYPES, 2)
b.right('CHOR', 858, 716).right('FLANG', 858, 776).right('PHAS', 858, 836).left('VIBE', 964, 716).left('ENS', 964, 776).left('SPIN', 964, 836)
b.lamp(781, 942, 'Mod 2 variation').line([[781, 970], [781, 1000], [812, 1000]]).left('VARIATION▽', 819, 1001)
b.right('ON', 1159, 776).button('mod2-on', 'Mod 2 on', 1160, 901, { tone: 'gray', tall: true, leds: [[1189, 774]] })

b.group(['AMP SIM/EQ'], 155, 1038, 1235, 1683, 313, 606)
b.text('ON', 190, 1061).follow('drive', 190, 1095, 'Amp simulator drive active')
b.knob('amp-drive', 'Amp simulator drive', 297, 1193, 3.3).follow('morph.effects.amp-drive', 217, 1310, 'Amp drive morph', 'green').left('DRIVE', 252, 1311)
b.knob('eq-frequency', 'Equalizer mid frequency', 622, 1193, 5, { scale: 'freq' }).follow('morph.effects.eq-frequency', 545, 1310, 'Equalizer frequency morph', 'green').left('FREQ', 583, 1309)
b.tag('FREQ', 577, 1328, 661, 1363, 'light').line([[619, 1370], [619, 1408]])
b.knob('eq-bass', 'Equalizer bass', 295, 1523, 5.3, { scale: 'db15' }).text('BASS', 292, 1636)
b.knob('eq-mid', 'Equalizer mid', 621, 1523, 6.7, { scale: 'db15' }).right('MID', 610, 1636).tag('RES', 620, 1618, 685, 1654, 'light')
b.knob('eq-treble', 'Equalizer treble', 945, 1523, 0, { scale: 'db15' }).text('TREBLE', 942, 1636)
b.sixWay('amp-type', 'Amp simulator type', [957, 1297], [918, 1065, 999, 1232], [940, 976], [1091, 1150, 1208], AMP_TYPES, 1)
b.right('SMALL', 904, 1090).right('JC', 904, 1150).right('TWIN', 902, 1209)
b.tag('TO ROTARY', 1009, 1071, 1180, 1109, 'red').tag('LP FILTER', 1010, 1131, 1159, 1169, 'light').tag('HP FILTER', 1010, 1190, 1159, 1229, 'light')
b.lamp(827, 1317, 'Amp variation').line([[827, 1342], [827, 1374], [858, 1374]]).left('VARIATION▽', 866, 1375)
b.right('ON', 1155, 1379).button('eq-on', 'Amp simulator and equalizer on', 1155, 1504, { tone: 'gray', tall: true, leds: [[1183, 1377]] })

// Second group: Delay, Compressor, Reverb
b.use(FRAMES.effectsRight)
b.group(['DELAY'], -55, 466, 749, 1181, 273, 417)
b.knob('delay-tempo', 'Delay tempo', 95, 652, 3).follow('morph.effects.delay-tempo', 25, 752, 'Delay tempo morph', 'green').left('TEMPO', 51, 753)
b.tag('MST CLK', 3, 786, 166, 823, 'red', 51).follow('delay-sync', 25, 804, 'Delay master clock')
b.box(-18, 879, 197, 1106, light, 10).left('TAP/SET▼', 50, 913, 'dark').button('delay-tap', 'Delay tap tempo', 90, 992, { leds: [[24, 912]] })
b.lamp(23, 1072, 'Delay analog').left('ANALOG▽', 49, 1073, 'dark')
b.text('EFFECTS', 351, 533).right('CHOR', 325, 576).right('VIBE', 325, 628).right('ENS', 325, 679).left('FLAM', 378, 602).left('SPACE', 378, 654)
b.selector('delay-effect', 'Delay effect', 350, 756, ['Off', 'Chorus', 'Vibe', 'Ensemble', 'Flam', 'Space'], {
  leds: [[351, 575, 'red', [1, 4]], [351, 627, 'red', [2, 4, 5]], [351, 678, 'red', [3, 5]]],
})
b.lamp(272, 836, 'Delay variation').left('VARIATION▽', 298, 837)
b.knob('delay-feedback', 'Delay feedback', 624, 577, 6.7).follow('morph.effects.delay-feedback', 546, 677, 'Delay feedback morph', 'green').left('FEEDBACK', 569, 678)
b.text('FILTER', 599, 729).right('HP', 574, 770).right('LP', 570, 821).left('BP', 625, 795)
b.selector('delay-filter', 'Delay filter', 599, 899, DELAY_FILTERS, { initial: 1, leds: [[599, 769, 'red', [2, 3]], [599, 820, 'red', [1, 3]]] })
b.follow('ping-pong', 710, 914, 'Delay ping pong').left('PING PONG▽', 516, 965).line([[690, 966], [711, 966], [711, 936]])
b.knob('delay-mix', 'Delay dry wet', 350, 1014, 2.1).follow('morph.effects.delay-mix', 257, 1115, 'Delay mix morph', 'green').left('DRY', 285, 1116).left('WET', 364, 1116)
b.text('ON', 514, 1032).button('delay-on', 'Delay on', 628, 1061, { tone: 'gray', leds: [[514, 1065]] })
b.tag('GLOBAL▽', 538, 1122, 715, 1159, 'red', 584).follow('delay-global', 560, 1140, 'Delay global')

b.group(['COMP'], -62, 1181, 229, 1708, 14, 152)
b.follow('comp-active', -11, 1228, 'Compressor active', 'green').left('ACTIVE', 17, 1229)
b.knob('comp-amount', 'Compressor amount', 84, 1342, 1.5).text('AMOUNT', 78, 1444).follow('comp-fast', 14, 1478, 'Compressor fast').left('FAST', 41, 1479)
b.text('ON', -26, 1567).button('comp-on', 'Compressor on', 88, 1597, { leds: [[-26, 1600]] })
b.tag('GLOBAL▽', -2, 1657, 173, 1694, 'red', 43).follow('comp-global', 19, 1675, 'Compressor global')

b.group(['REVERB'], 229, 1181, 740, 1708, 401, 572)
b.left('BRIGHT', 302, 1230).left('DARK', 302, 1281)
b.selector('reverb-tone', 'Reverb tone', 340, 1359, REVERB_TONES, { leds: [[274, 1229, 'red', [1]], [274, 1280, 'red', [2]]] })
b.sixWay('reverb-type', 'Reverb type', [586, 1412], [551, 1206, 623, 1353], [571, 604], [1230, 1279, 1330], REVERB_TYPES, 5)
b.right('ROOM', 541, 1228).right('BOOTH', 541, 1279).right('SPRING', 541, 1330).left('STAGE', 635, 1228).left('HALL', 635, 1279).left('CATH', 635, 1330)
b.lamp(697, 1427, 'Reverb variation').left('VAR|CHORALE▽', 483, 1478).line([[688, 1478], [698, 1478], [698, 1450]])
b.knob('reverb-mix', 'Reverb dry wet', 355, 1577, 6.6).follow('morph.effects.reverb-mix', 263, 1675, 'Reverb mix morph', 'green').left('DRY', 288, 1676).left('WET', 368, 1676)
b.text('ON', 509, 1567).button('reverb-on', 'Reverb on', 622, 1594, { tone: 'gray', leds: [[509, 1601]] })
b.tag('GLOBAL▽', 532, 1657, 708, 1693, 'red', 579).follow('reverb-global', 554, 1675, 'Reverb global')
b.text('HANDMADE IN SWEDEN BY CLAVIA DMI AB  v2.0  Rev.B', 782, 1352, { size: 22, vertical: true, fit: 550 })

export const effectsSection = b.build()
