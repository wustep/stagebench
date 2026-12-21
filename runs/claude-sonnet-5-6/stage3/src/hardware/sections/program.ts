import { createFrame } from '../frame'

// Crop: origin (5000,640), 0.7333 photo px per unit.
const f = createFrame('program', 5000, 640, 1100 / 1500)

const wide = { w: 180, h: 94 }
const momentary = { ...wide, mode: 'momentary' as const }


// Morph assign
f.panel('dark', 8, 80, 610, 334, 14)
f.panel('light', 8, 80, 610, 115, 14)
f.text(310, 97, 'MORPH ASSIGN', 27, { face: 'title', tone: 'dark' })
for (const [id, label, legend, lampX, textX, x] of [
  ['morph-wheel', 'Morph assign wheel', 'WHEEL ⯯', 52, 142, 124],
  ['morph-aftertouch', 'Morph assign aftertouch', 'A.T. ⯯', 246, 312, 309],
  ['morph-pedal', 'Morph assign control pedal', 'CTRLPED ⯯', 418, 521, 492],
] as const) {
  f.lamp(lampX, 152, 'green', id)
  f.text(textX, 153, legend, 27)
  f.button(id, label, x, 240, id === 'morph-aftertouch' ? wide : momentary)
}
f.line([[34, 313], [195, 313]], 5)
f.line([[424, 313], [584, 313]], 5)
f.text(309, 314, 'CLEAR MORPH', 27)

// Split, master clock, transpose
for (const [title, x1, x2] of [['SPLIT', 672, 878], ['MST CLK', 932, 1140], ['TRANSP', 1193, 1399]] as const) {
  f.panel('light', x1, 80, x2, 113, 12)
  f.text((x1 + x2) / 2, 97, title, 27, { face: 'title', tone: 'dark' })
}
f.lamp(695, 150, 'amber', 'split-low')
f.lamp(776, 150, 'amber', 'split')
f.lamp(857, 150, 'amber', 'split-high')
f.text(776, 198, 'ON/SET ▾', 26)
f.button('split', 'Split on/set', 776, 268, momentary)
f.text(776, 343, 'SET KEY', 26)
f.lamp(949, 150, 'red', 'master-clock')
f.text(1050, 151, 'TAP/SET ▾', 26)
f.button('master-clock', 'Master clock tap/set', 1036, 240, momentary)
f.lamp(961, 330)
f.text(1063, 330, 'PEDAL TAP', 26)
f.lamp(1209, 150, 'red', 'transpose')
f.text(1307, 151, 'ON/SET ▾', 26)
f.button('transpose', 'Transpose on/set, panic', 1296, 240, wide)
f.text(1296, 312, 'PANIC', 26)
f.text(1296, 376, 'PROG VIEW', 26)
f.button('program-view', 'Program view', 1296, 452, momentary)
f.text(1296, 523, 'PRESET NAME', 26)

// Store
f.lamp(60, 413, 'red', 'store', undefined, 'round', 'store')
f.text(135, 414, 'STORE', 26)
f.button('store', 'Store', 135, 503, { ...wide, color: 'red' })
f.text(135, 576, 'STORE AS...', 26)
f.text(135, 605, 'PAGE NAME', 26, { tone: 'dim' })
f.text(325, 443, 'MIDI', 26)
f.lamp(325, 490)
f.text(325, 552, 'EXTERN', 26)
f.lamp(325, 591)

// Preset library
f.panel('light', 420, 398, 1030, 628, 16)
f.panel('redplate', 540, 382, 908, 415, 12)
f.text(725, 399, 'PRESET LIBRARY', 27, { face: 'title' })
for (const [id, label, legend, lampX, textX, x] of [
  ['preset-organ', 'Preset library organ', 'ORGAN', 469, 546, 541],
  ['preset-piano', 'Preset library piano', 'PIANO', 652, 725, 725],
  ['preset-synth', 'Preset library synth', 'SYNTH', 833, 909, 908],
] as const) {
  f.lamp(lampX, 446, 'red', id)
  f.text(textX, 447, legend, 26, { tone: 'dark' })
  f.button(id, label, x, 535, wide)
}
f.line([[634, 606], [705, 606]], 3)
f.text(817, 607, 'SINGLE LAYER', 26, { tone: 'dark' })

// Primary program OLED, dial and page buttons
f.oled('program', 390, 676, 1064, 1024)
for (const x of [474, 643, 812, 981]) f.panel('slot', x - 4, 1055, x + 4, 1103, 2)
f.encoder('program-dial', 'Program dial', 170, 768, 72)
f.text(125, 873, 'PROGRAM', 26)
f.panel('outline', 210, 852, 297, 894, 8)
f.text(253, 873, 'LIST', 26)
f.text(170, 929, '◀ PAGE/CAT ▶', 26)
f.button('page-left', 'Page / category previous, bank down', 82, 1008, momentary)
f.button('page-right', 'Page / category next, bank up', 263, 1008, momentary)
f.text(172, 1080, '◀   BANK   ▶', 26)

// Live mode and layer scene
f.lamp(44, 1143, 'red', 'live-mode')
f.text(145, 1144, 'LIVE MODE', 26)
f.button('live-mode', 'Live mode', 130, 1232, { ...wide, color: 'gray' })
f.lamp(56, 1322)
f.text(148, 1323, 'NUM PAD', 26)
f.panel('dark', 20, 1372, 244, 1618, 12)
f.lamp(56, 1411, 'red', 'layer-scene')
f.text(128, 1397, 'LAYER', 26)
f.text(142, 1428, 'SCENE II', 26)
f.button('layer-scene', 'Layer scene II', 131, 1500, wide)
f.lamp(56, 1590)
f.text(128, 1591, 'PEDAL', 26)

// Eight program buttons
f.panel('dark', 316, 1143, 1142, 1615, 14)
f.panel('light', 316, 1143, 1142, 1184, 14)
f.text(729, 1163, 'PROGRAM', 27, { face: 'title', tone: 'dark' })
const CAPTIONS = ['SYSTEM', 'SOUND', 'ORGANIZE', 'AUX KB', 'OUTPUT', 'PEDAL', 'MIDI', 'EXTERN']
CAPTIONS.forEach((caption, i) => {
  const x = [431, 628, 826, 1023][i % 4]!
  const row = i < 4 ? 0 : 1
  const id = `program-${i + 1}`
  f.lamp(x, row === 0 ? 1219 : 1425, 'red', id)
  f.text(x + 37, row === 0 ? 1220 : 1426, String(i + 1), 28)
  f.button(id, `Program button ${i + 1}`, x, row === 0 ? 1310 : 1515, wide)
  f.text(x, row === 0 ? 1380 : 1587, caption, 26, { tone: 'dim' })
})

// Solo / section edit / copy group and shift
f.panel('frame', 1182, 578, 1412, 1275, 18)
f.lamp(1233, 615, 'red', 'solo')
f.text(1310, 616, 'SOLO', 26)
f.button('solo', 'Solo, undo', 1296, 705, wide)
f.text(1296, 777, 'UNDO', 26)
f.lamp(1214, 861, 'red', 'section-edit')
f.text(1306, 846, 'SECTION', 26)
f.text(1306, 876, 'EDIT ⯯', 26)
f.button('section-edit', 'Section edit, layer init', 1296, 951, wide)
f.text(1296, 1023, 'LAYER INIT', 26)
f.text(1296, 1094, 'MON/COPY', 26)
f.button('monitor-copy', 'Monitor / copy, paste', 1296, 1169, momentary)
f.text(1296, 1241, 'PASTE ⯯', 26)
f.panel('light', 1242, 1325, 1392, 1615, 12)
f.text(1317, 1351, 'SHIFT', 26, { tone: 'dark' })
f.button('program-shift', 'Program shift, exit', 1317, 1468, { w: 95, h: 185, color: 'gray', mode: 'momentary' })
f.text(1317, 1584, 'EXIT', 26, { tone: 'dark' })

export const programFrame = f
