import { FRAMES, SectionBuilder } from '../builder'
import { CHASSIS } from '../types'
import { layerSwitch, octaveShift, plate } from './shared'

const b = new SectionBuilder('piano', 'Piano', 2924, 3695, CHASSIS.deckHeight).use(FRAMES.piano)

plate(b, { left: -102, top: 125, tabRight: 896, stepTop: 125, right: 896, headerBottom: 257, bottom: 1708 })
b.heading('PIANO', -78, 182, { size: 34, color: 'dark', anchor: 'start' }).left('SECTION', -78, 223, 'dark')
b.text('FX FOCUS', 336, 171, { color: 'dark' }).lamp(336, 210, 'Piano effects focus', 'yellow')
b.text('ON', 510, 171, { color: 'dark' })
b.button('section-on', 'Piano section on', 637, 191, { leds: [[510, 209]] }).left('SOLO▼', 751, 191, 'mute')

b.layerFader('layer-a-level', 'Piano layer A level', -20, 95, 265, 10)
b.layerFader('layer-b-level', 'Piano layer B level', 221, 338, 265, 4.3)
layerSwitch(b, 'layer-a-on', 'Piano', 'A', -70, 904, 'green')
b.lamp(-42, 1108, 'Piano sustain pedal', 'red', true).left('SUSTPED', -14, 1109)
layerSwitch(b, 'layer-b-on', 'Piano', 'B', 172, 904, 'green')
b.lamp(199, 1108, 'Piano pitch stick').left('PSTICK', 228, 1109)

b.text('TIMBRE', 207, 1195)
b.selector('timbre', 'Piano timbre', 10, 1300, ['Off', 'Soft', 'Mid', 'Bright', 'Dyno 1', 'Dyno 2'], {
  tall: true, leds: [[207, 1243, 'red', [3, 4]], [207, 1300, 'red', [2, 4, 5]], [207, 1358, 'red', [1, 5]]],
})
b.right('BRIGHT', 177, 1243).right('MID', 177, 1301).right('SOFT', 177, 1359).left('DYNO1', 238, 1273).left('DYNO2', 238, 1330)
octaveShift(b, 'Piano', 149, 1464, 1541, [true, true, true, true])

b.text('ACOUSTICS', 529, 317).left('SOFT REL', 473, 364).left('STRING RES', 473, 422)
b.selector('acoustics', 'Piano acoustics', 531, 512, ['Off', 'Soft release', 'String resonance', 'Soft release and string resonance'], {
  initial: 2, leds: [[443, 363, 'red', [1, 3]], [443, 421, 'red', [2, 3]]],
})
b.lamp(443, 604, 'Pedal noise', 'red', true).left('PED NOISE▽', 473, 605)
b.text('UNISON', 773, 317).text('2', 734, 363).text('1', 734, 421).text('3', 810, 392)
b.selector('unison', 'Piano unison', 773, 512, ['Off', '1', '2', '3'], { leds: [[773, 363, 'red', [2, 3]], [773, 421, 'red', [1, 3]]] })
b.text('KB TOUCH', 530, 670).right('MED', 500, 718).right('HEAVY', 502, 777).left('LIGHT', 562, 748)
b.selector('kb-touch', 'Piano keyboard touch', 532, 866, ['Heavy', 'Medium', 'Light'], { initial: 1, leds: [[532, 718, 'red', [1, 2]], [532, 776, 'red', [0, 2]]] })
b.text('DYN COMP', 775, 670).text('2', 735, 718).text('1', 735, 777).text('3', 812, 748)
b.selector('dyn-comp', 'Piano dynamic compression', 776, 866, ['Off', '1', '2', '3'], { leds: [[776, 718, 'red', [2, 3]], [776, 776, 'red', [1, 3]]] })

b.group(['PIANO SELECT'], 446, 968, 863, 1684, 489, 819)
b.sixWay('type', 'Piano type', [654, 1242], [614, 1008, 694, 1174], [636, 672], [1034, 1093, 1150], ['Grand', 'Upright', 'Electric', 'Clav', 'Digital', 'Misc'], 0)
b.right('ELECTRIC', 598, 1032).right('UPRIGHT', 598, 1093).right('GRAND', 598, 1153)
b.left('CLAV', 714, 1032).left('DIGITAL', 714, 1093).left('MISC', 714, 1153)
b.text('INFO', 656, 1316)
b.encoder('model', 'Piano model', 655, 1524).right('MODEL', 660, 1633).tag('LIST', 671, 1611, 754, 1653, 'outline')

export const pianoSection = b.build()
