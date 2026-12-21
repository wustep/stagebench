import { createFrame } from '../frame'

// Crop: origin (2500,640), 1 photo px per unit.
const f = createFrame('organ', 2500, 640, 1)

f.panel('dark', 13, 105, 1712, 1200, 22)
f.panel('light', 13, 55, 722, 150, 16)
f.panel('light', 13, 105, 1705, 149, 8)
f.text(32, 93, 'ORGAN', 40, { face: 'title', tone: 'dark', align: 'left' })
f.text(32, 123, 'SECTION', 22, { tone: 'dark', align: 'left' })
f.text(327, 86, 'FX FOCUS', 22, { tone: 'dark' })
f.lamp(327, 115, 'amber', 'organ-fx-focus')
f.text(453, 86, 'ON', 22, { tone: 'dark' })
f.lamp(453, 115, 'red', 'organ-on')
f.button('organ-on', 'Organ section on/off', 545, 101)
f.text(666, 101, 'SOLO ▼', 21, { tone: 'dark' })

f.fader('organ-a-level', 'Organ layer A level', 70, 185, 520, 155, 7)
f.fader('organ-b-level', 'Organ layer B level', 245, 185, 520, 330, 5)
for (const [layer, x] of [['a', 0], ['b', 175]] as const) {
  f.text(49 + x, 592, layer.toUpperCase(), 30, { face: 'title' })
  f.text(110 + x, 593, 'AUX KB', 21, { tone: 'dim' })
  f.lamp(172 + x, 592, 'amber')
  f.panel('light', 36 + x, 618, 183 + x, 651, 8)
  f.lamp(65 + x, 634, 'green', `organ-${layer}-on`, undefined, 'round', `organ-${layer}-focused`)
  f.text(123 + x, 635, 'ON/OFF ▾', 21, { tone: 'dark' })
  f.button(`organ-${layer}-on`, `Organ layer ${layer.toUpperCase()} on/off`, 109 + x, 700, { color: 'gray' })
}
f.lamp(57, 766, 'red', 'organ-sustped')
f.text(123, 766, 'SUSTPED', 22)
f.lamp(231, 766, 'red', 'organ-pstick')
f.text(289, 766, 'PSTICK', 22)

f.lamp(152, 855, 'red', 'organ-preset')
f.text(213, 856, 'PRESET', 22)
f.button('organ-preset', 'Organ drawbar preset', 199, 920)
f.text(199, 973, 'SYNC ▽', 21)
f.text(199, 1023, '◀ OCTAVE SHIFT ▶', 21)
f.button('organ-octave-down', 'Organ octave shift down', 131, 1080, { mode: 'momentary' })
f.button('organ-octave-up', 'Organ octave shift up', 266, 1080, { mode: 'momentary' })
f.text(199, 1133, '◀ KB ZONE ▶', 21)
;[138, 180, 222, 264].forEach((x, i) => f.lamp(x, 1168, 'green', `organ-zone-${i}`))

// Organ model
f.panel('frame', 428, 190, 715, 508, 18)
f.panel('dark', 500, 180, 636, 215, 0)
f.text(567, 179, 'ORGAN', 23, { face: 'title' })
f.text(567, 201, 'MODEL', 23, { face: 'title' })
const MODELS = ['B3', 'Vox', 'Farf', 'Pipe 1', 'Pipe 2', 'B3 Bass']
f.arrows('organ-model', 540, 257, 597, 378, [
  [556, 360, 'left'],
  [556, 316, 'left'],
  [556, 272, 'left'],
  [580, 272, 'right'],
  [580, 316, 'right'],
  [580, 360, 'right'],
])
f.text(505, 272, 'FARF', 22)
f.text(507, 316, 'VOX', 22)
f.text(515, 360, 'B3', 22)
f.text(636, 272, 'PIPE1', 22)
f.text(636, 316, 'PIPE2', 22)
f.text(621, 350, 'B3', 22)
f.text(636, 370, 'BASS', 22)
f.selector('organ-model', 'Organ model', 567, 431, MODELS)

// Vibrato / chorus
f.panel('frame', 718, 190, 1113, 508, 18)
f.panel('dark', 802, 178, 1028, 202, 0)
f.text(915, 189, 'VIB/CHORUS', 23, { face: 'title' })
f.selector('organ-vib-type', 'Vibrato/chorus type', 842, 302, ['V1', 'C1', 'V2', 'C2', 'V3', 'C3'])
f.arrows('organ-vib-type', 935, 272, 1056, 329, [
  [1038, 315, 'down'],
  [995, 315, 'down'],
  [953, 315, 'down'],
  [953, 288, 'up'],
  [995, 288, 'up'],
  [1038, 288, 'up'],
])
for (const [label, x] of [['C2', 953], ['V3', 995], ['C3', 1040]] as const) f.text(x, 253, label, 22)
for (const [label, x] of [['V2', 953], ['C1', 997], ['V1', 1039]] as const) f.text(x, 349, label, 22)
f.text(830, 432, 'ON', 21)
f.lamp(832, 462, 'red', 'organ-vib-on')
f.button('organ-vib-on', 'Vibrato/chorus on/off', 920, 448, { color: 'gray' })

// B3 percussion
f.panel('frame', 1118, 190, 1667, 508, 18)
f.panel('dark', 1256, 178, 1524, 202, 0)
f.text(1390, 189, 'B3 PERCUSSION', 23, { face: 'title' })
for (const [id, label, title, legend, x] of [
  ['organ-perc-soft', 'Percussion volume soft', 'VOLUME', 'SOFT', 1229],
  ['organ-perc-fast', 'Percussion decay fast', 'DECAY', 'FAST', 1389],
  ['organ-perc-third', 'Percussion harmonic third', 'HARMONIC', 'THIRD', 1550],
] as const) {
  f.text(x, 219, title, 22)
  f.lamp(x - 54, 252, 'red', id)
  f.text(x + 5, 253, legend, 22)
  f.button(id, label, x + 1, 317)
}
f.lamp(1176, 383)
f.text(1233, 384, 'POLY ▽', 22)
f.text(1462, 431, 'ON', 21)
f.lamp(1463, 461, 'red', 'organ-perc-on')
f.button('organ-perc-on', 'Percussion on/off', 1552, 447, { color: 'gray' })

// Nine drawbars, each with its LED graph
const DRAWBARS = [
  { foot: "16'", legend: 'BASS16', sub: "16'", color: 'black', value: 8 },
  { foot: "5⅓'", legend: 'STR16', sub: "8'", color: 'black', value: 6 },
  { foot: "8'", legend: 'FLUTE8', sub: "4'", color: 'white', value: 8 },
  { foot: "4'", legend: 'OBOE8', sub: "2'", color: 'white', value: 4 },
  { foot: "2⅔'", legend: 'TRMP8', sub: 'II', color: 'black', value: 3 },
  { foot: "2'", legend: 'STR8', sub: 'III', color: 'white', value: 3 },
  { foot: "1⅗'", legend: 'FLUTE4', sub: 'IV', color: 'black', value: 6 },
  { foot: "1⅓'", legend: 'STR4', sub: '', color: 'black', value: 3 },
  { foot: "1'", legend: '2 2/3', sub: '∿–∿', color: 'white', value: 5 },
] as const

export const DRAWBAR_IDS = DRAWBARS.map((_, i) => `organ-drawbar-${i + 1}`)

DRAWBARS.forEach((bar, i) => {
  const ladder = 498 + 145.7 * i
  f.text(ladder - 13, 548, bar.legend, 19)
  f.text(ladder - 13, 569, bar.sub, 19)
  f.panel('light', ladder - 56, 588, ladder + 30, 935, 4)
  f.panel('slot', ladder - 17, 596, ladder + 21, 930, 2)
  for (let n = 0; n < 8; n += 1) f.text(ladder - 40, 618 + 42.3 * n, String(n + 1), 27, { tone: 'dark' })
  f.panel('recess', ladder - 82, 738, ladder - 64, 1115, 3)
  for (let n = 1; n <= 8; n += 1) {
    const lit = Array.from({ length: 9 - n }, (_, k) => n + k)
    f.lamp(ladder + 2, 618 + 42.3 * (n - 1), 'red', DRAWBAR_IDS[i]!, lit, 'square')
  }
  f.drawbar(DRAWBAR_IDS[i]!, `Organ drawbar ${bar.foot}`, ladder - 73, bar.color, bar.value)
  f.text(ladder - 68, 1180, bar.foot, 23)
})

export const organFrame = f
export const DRAWBAR_LADDERS = DRAWBARS.map((_, i) => 498 + 145.7 * i)
