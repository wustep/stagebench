import { createFrame, ZERO_TO_TEN } from '../frame'

// Crop: origin (8200,640), 1 photo px per unit.
const f = createFrame('effects', 8200, 640, 1)

const tall = { w: 70, h: 133 }
const HALF = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10']
const DB = ['-15', '-10', '-5', '0', '5', '10', '15']

f.panel('dark', 205, 100, 1680, 1194, 20)
f.panel('light', 33, 45, 778, 141, 14)
f.panel('light', 33, 96, 204, 169, 10)
f.panel('light', 33, 96, 1683, 141, 8)
f.text(50, 98, 'LAYER EFFECTS', 36, { face: 'title', tone: 'dark', align: 'left' })
f.text(578, 75, 'ON', 21, { tone: 'dark' })
f.lamp(578, 106, 'red', 'fx-on')
f.button('fx-on', 'Layer effects on/off', 670, 93)
f.text(118, 152, 'FX FOCUS', 22, { tone: 'dark', face: 'title' })

// Layer focus column, on the red chassis
f.text(112, 236, 'ORGAN', 22)
f.lamp(112, 265, 'red', 'fx-focus-organ-lamp')
f.text(112, 295, 'A B', 22)
f.button('fx-focus-organ', 'Effect focus organ, all effects off', 112, 353, { mode: 'momentary' })
f.text(112, 406, 'ALL FX OFF', 22)
f.text(112, 482, 'PIANO', 22)
f.lamp(80, 511, 'green', 'fx-focus-a')
f.lamp(140, 511, 'green', 'fx-focus-b')
f.text(81, 540, 'A', 22)
f.text(140, 540, 'B', 22)
f.button('fx-focus-piano', 'Effect focus piano, group', 110, 600, { mode: 'momentary' })
f.text(110, 653, 'GROUP ▽', 22)
f.text(110, 731, 'SYNTH', 22)
f.lamp(54, 760, 'amber', 'fx-focus-synth-0')
f.lamp(108, 760, 'amber', 'fx-focus-synth-1')
f.lamp(163, 760, 'amber', 'fx-focus-synth-2')
f.text(54, 789, 'A', 22)
f.text(108, 789, 'B', 22)
f.text(163, 789, 'C', 22)
f.button('fx-focus-synth', 'Effect focus synth, group', 108, 849, { mode: 'momentary' })
f.text(108, 902, 'GROUP ▽', 22)
f.panel('light', 52, 978, 162, 1185, 12)
f.text(108, 998, 'SHIFT', 21, { tone: 'dark' })
f.button('fx-shift', 'Effects shift, exit', 108, 1083, { ...tall, color: 'gray', mode: 'momentary' })
f.text(108, 1167, 'EXIT', 21, { tone: 'dark' })

const frame = (x1: number, y1: number, x2: number, y2: number, title: string, titleX: number, titleW: number) => {
  f.panel('frame', x1, y1, x2, y2, 14)
  f.panel('dark', titleX - titleW / 2, y1 - 12, titleX + titleW / 2, y1 + 12, 0)
  f.text(titleX, y1 + 1, title, 22, { face: 'title' })
}
frame(215, 153, 1000, 440, 'MOD 1', 436, 110)
frame(215, 445, 1000, 705, 'MOD 2', 436, 110)
frame(215, 711, 993, 1180, 'AMP SIM/EQ', 433, 196)
frame(1003, 153, 1663, 743, 'DELAY', 1335, 104)
frame(998, 745, 1235, 1180, 'COMP', 1117, 102)
frame(1240, 745, 1663, 1180, 'REVERB', 1451, 130)

const knob = (id: string, label: string, x: number, y: number, initial: number, labels: readonly string[] = HALF) => {
  const bipolar = labels === DB
  f.knob(id, label, x, y, 50, bipolar ? { min: -15, max: 15, step: 0.5, initial } : { initial })
  f.scale(x, y, 70, labels, 20)
}
const led = (x: number, y: number, text: string, textX: number, id?: string) => {
  f.lamp(x, y, 'red', id)
  f.text(textX, y + 1, text, 22, { tone: 'dim' })
}
const mstClk = (x: number, y: number, bind: string) => {
  f.panel('redplate', x - 18, y - 15, x + 116, y + 16, 5)
  f.lamp(x, y, 'red', bind)
  f.text(x + 62, y + 1, 'MST CLK', 22)
}
const onRocker = (id: string, label: string, x: number, y: number, lampX: number, lampY: number) => {
  f.text(lampX - 37, lampY, 'ON', 21)
  f.lamp(lampX, lampY, 'red', id)
  f.button(id, label, x, y, { ...tall, color: 'gray' })
}
const threeByTwo = (bind: string, x1: number, y1: number, rows: readonly [number, number, number]) => {
  const l = x1 + 16
  const r = x1 + 42
  f.arrows(bind, x1, y1, x1 + 58, rows[2] + 18, [
    [l, rows[2], 'left'],
    [l, rows[1], 'left'],
    [l, rows[0], 'left'],
    [r, rows[0], 'right'],
    [r, rows[1], 'right'],
    [r, rows[2], 'right'],
  ])
}

// Mod 1
knob('fx-mod1-rate', 'Mod 1 rate', 320, 288, 2.5)
led(261, 368, 'RATE', 306, undefined)
f.panel('frame', 345, 353, 410, 384, 6)
f.text(378, 369, 'SENS', 21)
mstClk(261, 411, 'fx-mod1-sync')
knob('fx-mod1-amount', 'Mod 1 amount', 558, 288, 6.5)
led(496, 368, 'AMOUNT', 561)
threeByTwo('fx-mod1-type', 733, 190, [207, 251, 295])
f.text(709, 208, 'RM', 22)
f.text(695, 252, 'TREM', 22)
f.text(692, 296, 'A-PAN', 22)
f.panel('frame', 803, 192, 886, 223, 6)
f.text(844, 208, 'A-WAH', 21)
f.panel('light', 802, 237, 859, 266, 5)
f.text(831, 252, 'WAH', 21, { tone: 'dark' })
f.panel('light', 802, 281, 870, 310, 5)
f.text(836, 296, 'PUMP', 21, { tone: 'dark' })
f.selector('fx-mod1-type', 'Mod 1 effect type', 761, 361, ['A-Pan', 'Trem', 'RM', 'A-Wah', 'Wah', 'Pump'])
f.lamp(668, 374)
f.line([[668, 392], [668, 418], [683, 418]], 3)
f.text(757, 420, 'VARIATION', 21)
f.panel('light', 809, 406, 852, 433, 5)
f.text(831, 420, 'PED', 20, { tone: 'dark' })
onRocker('fx-mod1-on', 'Mod 1 on/off', 943, 340, 964, 249)

// Mod 2
knob('fx-mod2-rate', 'Mod 2 rate', 320, 566, 6.5)
led(258, 647, 'RATE', 315)
knob('fx-mod2-amount', 'Mod 2 amount', 556, 566, 3)
led(494, 647, 'AMOUNT', 558)
threeByTwo('fx-mod2-type', 731, 462, [478, 522, 566])
f.text(693, 479, 'CHOR', 22)
f.text(689, 523, 'FLANG', 22)
f.text(694, 567, 'PHAS', 22)
f.text(822, 479, 'VIBE', 22)
f.text(819, 523, 'ENS', 22)
f.text(822, 567, 'SPIN', 22)
f.selector('fx-mod2-type', 'Mod 2 effect type', 759, 632, ['Phaser', 'Flanger', 'Chorus', 'Vibe', 'Ensemble', 'Spin'])
f.lamp(665, 645)
f.line([[665, 663], [665, 683], [686, 683]], 3)
f.text(757, 685, 'VARIATION ▽', 21)
onRocker('fx-mod2-on', 'Mod 2 on/off', 940, 614, 962, 522)

// Amp sim / EQ
f.text(238, 729, 'ON', 21)
f.lamp(238, 754, 'red', 'fx-amp-on')
knob('fx-amp-drive', 'Amp drive', 318, 830, 3.5)
led(258, 910, 'DRIVE', 313, 'fx-drive-active')
f.knob('fx-eq-frequency', 'EQ mid frequency', 556, 830, 50, { initial: 5 })
f.scale(556, 830, 72, ['200', '250', '400', '600', '1K', '2K', '4K', '6K', '8K'], 20)
led(496, 910, 'FREQ', 535)
f.panel('light', 517, 923, 579, 949, 5)
f.text(548, 937, 'FREQ', 20, { tone: 'dark' })
f.line([[548, 955], [548, 980]], 3)
threeByTwo('fx-amp-model', 764, 734, [751, 793, 836])
f.text(721, 752, 'SMALL', 22)
f.text(745, 794, 'JC', 22)
f.text(727, 836, 'TWIN', 22)
f.panel('redplate', 833, 737, 955, 766, 5)
f.text(894, 752, 'TO ROTARY', 21)
for (const [text, y] of [['LP FILTER', 793], ['HP FILTER', 836]] as const) {
  f.panel('light', 833, y - 15, 940, y + 15, 5)
  f.text(886, y + 1, text, 21, { tone: 'dark' })
}
f.selector('fx-amp-model', 'Amp model and filter', 793, 903, ['Twin', 'JC', 'Small', 'To rotary', 'LP filter', 'HP filter'], { none: 'EQ only' })
f.lamp(699, 915)
f.line([[699, 933], [699, 955], [720, 955]], 3)
f.text(791, 957, 'VARIATION ▽', 21)
knob('fx-eq-bass', 'EQ bass', 318, 1068, 5, DB)
f.text(311, 1146, 'BASS', 22, { tone: 'dim' })
knob('fx-eq-mid', 'EQ mid', 552, 1068, 6, DB)
f.text(522, 1146, 'MID', 22, { tone: 'dim' })
f.panel('light', 550, 1133, 596, 1159, 4)
f.text(573, 1147, 'RES', 20, { tone: 'dark' })
knob('fx-eq-treble', 'EQ treble', 790, 1068, 0, DB)
f.text(783, 1146, 'TREBLE', 22, { tone: 'dim' })
onRocker('fx-amp-on', 'Amp sim and EQ on/off', 937, 1052, 957, 959)

// Delay
knob('fx-delay-tempo', 'Delay tempo', 1129, 310, 3)
led(1070, 390, 'TEMPO', 1129)
mstClk(1070, 433, 'fx-delay-sync')
f.text(1340, 209, 'EFFECTS', 22)
f.text(1289, 245, 'CHOR', 22)
f.text(1295, 287, 'VIBE', 22)
f.text(1297, 329, 'ENS', 22)
f.text(1389, 266, 'FLAM', 22)
f.text(1394, 308, 'SPACE', 22)
f.lamp(1339, 244, 'red', 'fx-delay-effect', [1, 4])
f.lamp(1339, 286, 'red', 'fx-delay-effect', [2, 4, 5])
f.lamp(1339, 328, 'red', 'fx-delay-effect', [3, 5])
f.selector('fx-delay-effect', 'Delay feedback effect', 1338, 394, ['Off', 'Chorus', 'Vibe', 'Ensemble', 'Flam', 'Space'], { initial: 0 })
f.lamp(1274, 460)
f.text(1361, 461, 'VARIATION▽', 21)
knob('fx-delay-feedback', 'Delay feedback', 1572, 246, 7)
led(1501, 328, 'FEEDBACK', 1571)
f.panel('light', 1035, 497, 1212, 683, 14)
f.lamp(1069, 523, 'red', 'fx-delay-tap')
f.text(1139, 524, 'TAP/SET▾', 21, { tone: 'dark' })
f.button('fx-delay-tap', 'Delay tap tempo', 1124, 589, { mode: 'momentary' })
f.lamp(1069, 655)
f.text(1139, 656, 'ANALOG▽', 21, { tone: 'dark' })
f.text(1545, 372, 'FILTER', 22)
f.text(1509, 405, 'HP', 22)
f.lamp(1544, 404, 'red', 'fx-delay-filter', [2, 3])
f.text(1509, 448, 'LP', 22)
f.lamp(1544, 447, 'red', 'fx-delay-filter', [1, 3])
f.text(1579, 426, 'BP', 22)
f.selector('fx-delay-filter', 'Delay filter', 1544, 513, ['Off', 'LP', 'HP', 'BP'], { initial: 0 })
f.lamp(1636, 525)
f.line([[1636, 543], [1636, 566], [1616, 566]], 3)
f.lamp(1462, 567, 'red', 'fx-delay-pingpong')
f.text(1540, 567, 'PING PONG▽', 21)
knob('fx-delay-mix', 'Delay dry/wet', 1343, 609, 2.5)
f.lamp(1262, 690)
f.text(1304, 691, 'DRY', 22)
f.text(1372, 691, 'WET', 22, { tone: 'dim' })
f.text(1473, 621, 'ON', 21)
f.lamp(1473, 649, 'red', 'fx-delay-on')
f.button('fx-delay-on', 'Delay on/off', 1569, 645, { color: 'gray' })
const global = (x: number, y: number, bind: string) => {
  f.panel('redplate', x - 18, y - 16, x + 122, y + 16, 5)
  f.lamp(x, y, 'red', bind)
  f.text(x + 65, y + 1, 'GLOBAL▽', 21)
}
global(1511, 711, 'fx-delay-global')

// Compressor
f.lamp(1041, 783, 'red', 'fx-comp-on')
f.text(1100, 784, 'ACTIVE', 22)
f.knob('fx-comp-amount', 'Compressor amount', 1123, 881, 50, { initial: 1.5 })
f.scale(1123, 881, 70, ZERO_TO_TEN, 20)
f.text(1115, 961, 'AMOUNT', 22, { tone: 'dim' })
led(1061, 989, 'FAST', 1110, 'fx-comp-fast')
f.text(1028, 1064, 'ON', 21)
f.lamp(1028, 1091, 'red', 'fx-comp-on')
f.button('fx-comp-on', 'Compressor on/off', 1121, 1087)
global(1065, 1153, 'fx-comp-global')

// Reverb
f.lamp(1276, 784, 'red', 'fx-reverb-tone', 1)
f.text(1338, 785, 'BRIGHT', 22)
f.lamp(1276, 826, 'red', 'fx-reverb-tone', 2)
f.text(1327, 827, 'DARK', 22)
f.selector('fx-reverb-tone', 'Reverb tone', 1308, 891, ['Neutral', 'Bright', 'Dark'], { initial: 0, w: 108 })
threeByTwo('fx-reverb-type', 1504, 766, [782, 824, 866])
f.text(1408, 783, 'ROOM', 22)
f.text(1404, 825, 'BOOTH', 22)
f.text(1400, 867, 'SPRING', 22)
f.text(1607, 783, 'STAGE', 22)
f.text(1599, 825, 'HALL', 22)
f.text(1599, 867, 'CATH', 22)
f.selector('fx-reverb-type', 'Reverb type', 1533, 935, ['Spring', 'Booth', 'Room', 'Stage', 'Hall', 'Cathedral'])
f.lamp(1626, 947)
f.line([[1626, 965], [1626, 988], [1612, 988]], 3)
f.text(1525, 989, 'VAR|CHORALE▽', 20)
knob('fx-reverb-mix', 'Reverb dry/wet', 1346, 1073, 6.5)
f.lamp(1267, 1153)
f.text(1310, 1154, 'DRY', 22)
f.text(1374, 1154, 'WET', 22, { tone: 'dim' })
f.text(1469, 1064, 'ON', 21)
f.lamp(1469, 1091, 'red', 'fx-reverb-on')
f.button('fx-reverb-on', 'Reverb on/off', 1564, 1087, { color: 'gray' })
global(1508, 1153, 'fx-reverb-global')

f.text(1696, 885, 'HANDMADE IN SWEDEN BY CLAVIA DMI AB  v2.0 Rev.B', 19, { rotate: -90 })

export const effectsFrame = f
