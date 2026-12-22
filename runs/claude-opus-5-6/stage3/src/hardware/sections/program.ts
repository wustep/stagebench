import { FRAMES, SectionBuilder, roundedRect } from '../builder'
import { PALETTE } from '../palette'
import { CHASSIS } from '../types'

const b = new SectionBuilder('program', 'Program and morph', 3695, 4772, CHASSIS.deckHeight).use(FRAMES.program)
const { panel, light, chassis } = PALETTE

b.box(8, 122, 551, 351, panel).shape(`${roundedRect(b.px(8), b.py(122), 441, 25, 10)}M${b.px(8)} ${b.py(138)}h441v12h-441z`, light)
b.heading('MORPH ASSIGN', 280, 138, { color: 'dark' })
;([['wheel', 'WHEEL', 'Morph assign wheel', 47, 113], ['aftertouch', 'A.T.', 'Morph assign aftertouch', 222, 280], ['control-pedal', 'CTRLPED', 'Morph assign control pedal', 378, 445]] as const)
  .forEach(([id, text, label, led, x]) => {
    // Aftertouch is left out of every phase, so its lamp only shows that the button is down.
    b.button(`morph-${id}`, label, x, 266, { w: 134, leds: id === 'aftertouch' ? [[led, 186, 'green']] : [] }).left(`${text}⏷`, led + 26, 187)
    if (id !== 'aftertouch') b.follow(`morph-${id === 'wheel' ? 'wheel' : 'pedal'}`, led, 186, label, 'green')
  })
b.line([[32, 332], [175, 332]]).text('CLEAR MORPH', 279, 333).line([[383, 332], [526, 332]])

b.button('store', 'Store program', 122, 503, { tone: 'red' }).follow('store', 54, 423, 'Store').left('STORE', 81, 424)
b.text('STORE AS...', 122, 571).text('PAGE NAME', 122, 597, { color: 'dim' })
b.text('MIDI', 294, 450).lamp(294, 491, 'MIDI activity', 'green').text('EXTERN', 294, 548).lamp(294, 583, 'Extern', 'green')

b.box(381, 409, 929, 615, light, 12).box(479, 398, 823, 428, chassis, 11).heading('PRESET LIBRARY', 653, 411)
;(['organ', 'piano', 'synth'] as const).forEach((id, i) => {
  const x = [489, 654, 820][i]!
  b.button(`preset-${id}`, `Preset library ${id}`, x, 532, { w: 134, leds: [[x - 66, 452]] }).left(id.toUpperCase(), x - 40, 453, 'dark')
})
b.line([[571, 597], [638, 597]], '#1d2027').text('SINGLE LAYER', 737, 598, { color: 'dark' }).line([[838, 597], [904, 597]], '#1d2027')

b.display(351, 658, 961, 972)
;[427, 580, 732, 885].forEach((x) => b.line([[x, 1002], [x, 1046]], panel, 7))

b.encoder('dial', 'Program dial', 154, 742).right('PROGRAM', 179, 838).tag('LIST', 189, 819, 268, 856, 'outline')
b.text('◀ PAGE/CAT ▶', 154, 889).text('◀   BANK   ▶', 155, 1025)
b.button('page-left', 'Page left', 74, 959, { w: 132 }).button('page-right', 'Page right', 238, 959, { w: 134 })

b.button('live-mode', 'Live mode', 118, 1161, { tone: 'gray', leds: [[40, 1081]] }).left('LIVE MODE', 65, 1082)
b.lamp(50, 1243, 'Numeric pad').left('NUM PAD', 76, 1244)
b.box(18, 1287, 220, 1508, panel, 12)
b.button('layer-scene', 'Layer scene II', 119, 1402, { leds: [[51, 1323]] }).left('LAYER', 77, 1311).left('SCENE II', 77, 1337)
b.lamp(51, 1484, 'Layer scene pedal').left('PEDAL', 77, 1485)

b.box(284, 1080, 1031, 1507, panel, 10).box(284, 1080, 1031, 1118, light, 6).heading('PROGRAM', 657, 1100, { color: 'dark', size: 22 })
const PAGES = ['SYSTEM', 'SOUND', 'ORGANIZE', 'AUX KB', 'OUTPUT', 'PEDAL', 'MIDI', 'EXTERN']
PAGES.forEach((page, i) => {
  const x = 390 + 178 * (i % 4)
  const y = i < 4 ? 0 : 186.5
  b.button(`program-${i + 1}`, `Program ${i + 1}`, x, 1230 + y, { initial: i === 0 ? 1 : 0, leds: [[x, 1150 + y]] })
  b.left(String(i + 1), x + 25, 1151 + y).text(page, x, 1296 + y, { color: 'dim' })
})

;([['SPLIT', 700], ['MST CLK', 935], ['TRANSP', 1170]] as const).forEach(([t, x]) => {
  b.box(x - 93, 120, x + 93, 152, light, 8).heading(t, x, 137, { color: 'dark' })
})
b.follow('split-low', 627, 185, 'Split low', 'yellow').follow('split-mid', 700, 185, 'Split mid', 'yellow').follow('split-high', 773, 185, 'Split high', 'yellow')
b.text('ON/SET▼', 700, 227).button('split', 'Split on', 700, 291).text('SET KEY', 700, 359)
b.button('master-clock', 'Master clock tap', 935, 266, { leds: [[857, 185]] }).left('TAP/SET▼', 884, 186)
b.lamp(868, 348, 'Pedal tap').left('PEDAL TAP', 893, 349)
b.button('transpose', 'Transpose on', 1170, 266, { leds: [[1092, 185]] }).left('ON/SET▼', 1118, 186).text('PANIC', 1170, 332)
b.text('PROG VIEW', 1170, 390).selector('program-view', 'Program view', 1170, 456, ['Name', 'Focused layers', 'All layers', 'Page'], { initial: 1 }).text('PRESET NAME', 1170, 523)

b.outline(1066, 571, 1275, 1201, 16)
b.button('solo', 'Solo', 1170, 686, { leds: [[1113, 604]] }).left('SOLO', 1141, 605).text('UNDO', 1170, 751)
b.button('section-edit', 'Section edit', 1170, 906, { leds: [[1098, 827]] }).left('SECTION', 1125, 814).left('EDIT⏷', 1125, 840).text('LAYER INIT', 1170, 973)
b.text('MON/COPY', 1170, 1037).button('monitor-copy', 'Monitor and copy', 1170, 1104).text('PASTE⏷', 1170, 1170)
b.box(1121, 1245, 1256, 1508, light, 10).text('SHIFT', 1188, 1271, { color: 'dark' }).text('EXIT', 1188, 1481, { color: 'dark' })
b.button('shift', 'Shift', 1188, 1374, { tone: 'gray', tall: true })

export const programSection = b.build()
