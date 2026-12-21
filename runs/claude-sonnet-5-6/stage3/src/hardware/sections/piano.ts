import { createFrame } from '../frame'

// Crop: origin (4200,640), 1 photo px per unit.
const f = createFrame('piano', 4200, 640, 1)

f.panel('dark', 28, 52, 750, 1200, 22)
f.panel('light', 28, 52, 750, 149, 16)
f.text(45, 92, 'PIANO', 40, { face: 'title', tone: 'dark', align: 'left' })
f.text(45, 122, 'SECTION', 22, { tone: 'dark', align: 'left' })
f.text(343, 83, 'FX FOCUS', 22, { tone: 'dark' })
f.lamp(343, 112, 'amber', 'piano-fx-focus')
f.text(469, 83, 'ON', 22, { tone: 'dark' })
f.lamp(469, 112, 'red', 'piano-on')
f.button('piano-on', 'Piano section on/off', 562, 98)
f.text(682, 98, 'SOLO ▼', 21, { tone: 'dark' })

f.fader('piano-a-level', 'Piano layer A level', 85, 180, 520, 170, 10)
f.fader('piano-b-level', 'Piano layer B level', 260, 180, 520, 345, 4)
for (const [layer, x] of [['a', 0], ['b', 175]] as const) {
  f.text(64 + x, 590, layer.toUpperCase(), 30, { face: 'title' })
  f.text(125 + x, 591, 'AUX KB', 21, { tone: 'dim' })
  f.lamp(186 + x, 590, 'amber')
  f.panel('light', 50 + x, 616, 197 + x, 649, 8)
  f.lamp(79 + x, 632, 'green', `piano-${layer}-on`, undefined, 'round', `piano-${layer}-focused`)
  f.text(137 + x, 633, 'ON/OFF ▾', 21, { tone: 'dark' })
  f.button(`piano-${layer}-on`, `Piano layer ${layer.toUpperCase()} on/off`, 123 + x, 698, { color: 'gray' })
}
f.lamp(69, 764, 'red', 'piano-sustped')
f.text(137, 764, 'SUSTPED', 22)
f.lamp(244, 764, 'red', 'piano-pstick')
f.text(302, 764, 'PSTICK', 22)

f.text(250, 826, 'TIMBRE', 22)
f.selector('piano-timbre', 'Piano timbre', 107, 903, ['Off', 'Soft', 'Mid', 'Bright', 'Dyno 1', 'Dyno 2'], { w: 68, h: 132, initial: 0 })
f.lamp(250, 860, 'red', 'piano-timbre', [3, 4])
f.text(189, 860, 'BRIGHT', 22)
f.lamp(250, 902, 'red', 'piano-timbre', [2, 4, 5])
f.text(208, 902, 'MID', 22)
f.lamp(250, 944, 'red', 'piano-timbre', [1, 5])
f.text(202, 944, 'SOFT', 22)
f.text(308, 882, 'DYNO1', 22)
f.text(309, 924, 'DYNO2', 22)

f.text(207, 1021, '◀ OCTAVE SHIFT ▶', 21)
f.button('piano-octave-down', 'Piano octave shift down', 139, 1078, { mode: 'momentary' })
f.button('piano-octave-up', 'Piano octave shift up', 274, 1078, { mode: 'momentary' })
f.text(207, 1131, '◀ KB ZONE ▶', 21)
;[146, 188, 230, 272].forEach((x, i) => f.lamp(x, 1166, 'green', `piano-zone-${i}`))

f.text(484, 189, 'ACOUSTICS', 22)
f.selector('piano-acoustics', 'Piano acoustics', 485, 331, ['Off', 'Soft release', 'String resonance', 'Soft release and string resonance'], { initial: 0 })
f.lamp(420, 223, 'red', 'piano-acoustics', [1, 3])
f.text(478, 223, 'SOFT REL', 22)
f.lamp(420, 266, 'red', 'piano-acoustics', [2, 3])
f.text(502, 266, 'STRING RES', 22)
f.lamp(421, 397)
f.text(505, 398, 'PED NOISE ▽', 22)

f.text(661, 189, 'UNISON', 22)
f.selector('piano-unison', 'Piano unison', 661, 331, ['Off', '1', '2', '3'], { initial: 0 })
f.text(632, 223, '2', 22)
f.lamp(660, 223, 'red', 'piano-unison', [2, 3])
f.text(632, 265, '1', 22)
f.lamp(660, 265, 'red', 'piano-unison', [1, 3])
f.text(688, 244, '3', 22)

f.text(485, 446, 'KB TOUCH', 22)
f.selector('piano-kb-touch', 'Piano keyboard touch', 485, 589, ['Heavy', 'Medium', 'Light'], { initial: 0 })
f.text(440, 480, 'MED', 22)
f.lamp(486, 480, 'red', 'piano-kb-touch', [1, 2])
f.text(431, 522, 'HEAVY', 22)
f.lamp(486, 522, 'red', 'piano-kb-touch', [0, 2])
f.text(537, 501, 'LIGHT', 22)

f.text(661, 446, 'DYN COMP', 22)
f.selector('piano-dyn-comp', 'Piano dynamics compression', 662, 589, ['Off', '1', '2', '3'], { initial: 0 })
f.text(632, 480, '2', 22)
f.lamp(662, 480, 'red', 'piano-dyn-comp', [2, 3])
f.text(632, 522, '1', 22)
f.lamp(662, 522, 'red', 'piano-dyn-comp', [1, 3])
f.text(688, 501, '3', 22)

f.panel('frame', 423, 660, 727, 1180, 26)
f.panel('dark', 462, 648, 690, 676, 0)
f.text(575, 662, 'PIANO SELECT', 23, { face: 'title' })
const TYPES = ['Grand', 'Upright', 'Electric', 'Clav', 'Digital', 'Misc']
f.arrows('piano-type', 545, 690, 603, 812, [
  [561, 795, 'left'],
  [561, 752, 'left'],
  [561, 708, 'left'],
  [585, 708, 'right'],
  [585, 752, 'right'],
  [585, 795, 'right'],
])
f.text(486, 708, 'ELECTRIC', 22)
f.text(487, 752, 'UPRIGHT', 22)
f.text(497, 795, 'GRAND', 22)
f.text(642, 708, 'CLAV', 22)
f.text(656, 752, 'DIGITAL', 22)
f.text(644, 795, 'MISC', 22)
f.selector('piano-type', 'Piano type', 574, 861, TYPES, { initial: 0 })
f.text(576, 913, 'INFO', 21)
f.encoder('piano-model', 'Piano model dial', 576, 1065, 52)
f.text(548, 1143, 'MODEL', 22)
f.panel('outline', 586, 1127, 647, 1159, 6)
f.text(616, 1143, 'LIST', 21)

export const pianoFrame = f
