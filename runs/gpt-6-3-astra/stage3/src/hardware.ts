// Horizontal coordinates are in a 1:5 study of the 9013 px instrument crop.
// The control artwork starts 40 units below the rear edge.
export const variant = {
  name: 'Nord Stage 4 73',
  action: 'hammer action',
  aspect: 3.0951,
  deck: 54,
  blackLength: 61,
}
export const sections = [
  { id: 'performance', name: 'Performance', x: 0, end: 242.2 },
  { id: 'organ', name: 'Organ', x: 242.2, end: 588.2 },
  { id: 'piano', name: 'Piano', x: 588.2, end: 735.25 },
  { id: 'program', name: 'Program and morph', x: 735.25, end: 951.5 },
  { id: 'synth', name: 'Synth', x: 951.5, end: 1384 },
  { id: 'effects', name: 'Layer effects', x: 1384, end: 1730 },
] as const
export type Section = (typeof sections)[number]
export type Band = Section['id']
export const displays = [
  { section: 'program', x: 799, y: 105, w: 99, h: 51 },
  { section: 'synth', x: 1087, y: 40, w: 99, h: 51 },
] as const

const pitches = 'C C♯ D D♯ E F F♯ G G♯ A A♯ B'.split(' ')
let whites = 0
export const keys = Array.from({ length: 73 }, (_, i) => {
  const midi = 28 + i,
    pitch = pitches[midi % 12],
    black = pitch.includes('♯')
  const width = ((black ? 0.64 : 1) * 100) / 43
  const left = black ? (whites * 100) / 43 - width / 2 : whites++ * width
  return { id: 'key-' + midi, midi, name: pitch + (Math.floor(midi / 12) - 1), left, width, black }
})
export const keyMap = Object.fromEntries('AWSEDFTGYHUJKOLP'.split('').map((k, i) => ['Key' + k, 60 + i]))

type Kind = 'button' | 'knob' | 'encoder' | 'drawbar' | 'fader' | 'wheel' | 'stick'
type Finish = 'print' | 'black' | 'ivory' | 'red' | 'brown'
export type Control = {
  id: string
  band: Band
  name: string
  kind: Kind
  x: number
  y: number
  w: number
  h: number
  initial: number
  finish: Finish
  legend: string
  ticks: string
}
const inventory: Control[] = []
function bank(band: Band) {
  const add = (
    name: string,
    kind: Kind,
    x: number,
    y: number,
    w: number,
    h: number,
    initial = 0,
    finish: Finish = 'black',
    legend = '',
    ticks = '',
  ) => {
    const id = band + '-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
    inventory.push({ id, band, name, kind, x, y, w, h, initial, finish, legend, ticks })
  }
  const button = (name: string, x: number, y: number, finish: Finish = 'black', vertical = false) =>
    add(name, 'button', x, y, vertical ? 14 : 27, vertical ? 27 : 14, 0, finish)
  const knob = (name: string, x: number, y: number, value: number, legend: string, ticks = 'normal') =>
    add(name, 'knob', x, y, 24, 24, value, 'black', legend, ticks)
  const encoder = (name: string, x: number, y: number) => add(name, 'encoder', x, y, 24, 24, 45)
  if (band !== 'performance' && band !== 'program') {
    const x = { organ: 351, piano: 694, synth: 1099, effects: 1516 }[band]
    button('Section on', x, 26)
    if (band !== 'effects') {
      const start = { organ: 255, piano: 598, synth: 967 }[band]
      if (band !== 'piano') {
        const center = band === 'organ' ? 281 : 991
        add('SUSTPED', 'button', center - 18, 159, 31, 9, 0, 'print')
        add('PSTICK', 'button', center + 15, 159, 30, 9, 0, 'print')
      }
      const levels = { organ: [77, 59], piano: [96, 53], synth: [94, 18, 70] }[band]
      levels.forEach((v, i) => {
        const letter = 'ABC'[i],
          pos = start + i * 35
        add('Layer ' + letter + ' level', 'fader', pos, 77, 26, 84, v)
        button('Layer ' + letter + ' on', pos + 8, 146, 'ivory')
      })
      const oct = band === 'synth' ? 991 : start + 26
      button('Octave shift down', oct - 13.5, 222)
      button('Octave shift up', oct + 13.5, 222)
    }
  }
  switch (band) {
    case 'performance':
      add('Pitch stick', 'stick', 85, 26, 54, 24, 50, 'brown')
      add('Modulation wheel', 'wheel', 144, 84, 34, 84, 20)
      add('Master level', 'knob', 220, 49, 26, 26, 94)
      knob('Rotary speaker drive', 220, 112, 17, 'DRIVE')
      add('Rotary organ', 'button', 222, 138, 32, 9, 0, 'print')
      button('Rotary speaker on', 222, 150, 'ivory')
      button('Rotary stop mode', 222, 190)
      button('Rotary slow fast', 222, 226)
      break
    case 'organ':
      button('Organ model', 355, 93)
      button('Vibrato chorus mode', 410, 66)
      button('Vibrato chorus on', 426, 96, 'ivory')
      button('Percussion volume', 488, 70)
      button('Percussion decay', 520, 70)
      button('Percussion harmonic', 552, 70)
      button('Percussion on', 552, 96, 'ivory')
      button('Preset', 281, 190)
      ;[92, 34, 100, 51, 34, 63, 86, 46, 63].forEach((v, i) =>
        add(
          'Drawbar ' +
            (i + 1) +
            ' ' +
            ['16', '5 1/3', '8', '4', '2 2/3', '2', '1 3/5', '1 1/3', '1'][i] +
            ' feet',
          'drawbar',
          326 + i * 29.2,
          183,
          25,
          106,
          v,
          i === 0 || i === 1 || i === 4 || i === 6 ? 'black' : 'ivory',
        ),
      )
      break
    case 'piano':
      add('SUSTPED', 'button', 608, 159, 31, 9, 0, 'print')
      add('PSTICK', 'button', 641, 159, 30, 9, 0, 'print')
      button('Acoustics soft release string resonance', 678, 73)
      button('Unison', 714, 73)
      button('KB touch', 678, 124)
      button('Dynamic compression', 714, 124)
      button('Timbre', 603, 187, 'black', true)
      button('Piano type', 696, 178)
      encoder('Model', 696, 220)
      break
    case 'program':
      ;['Wheel', 'Aftertouch', 'Control pedal'].forEach((s, i) =>
        button('Morph assign ' + s, 760 + 27 * i, 42),
      )
      button('Split', 855, 46)
      button('Master clock tap set', 894, 41)
      button('Transpose', 932, 41)
      button('Store', 761, 80, 'red')
      ;['Organ', 'Piano', 'Synth'].forEach((s, i) => button(s + ' preset library', 821 + 27 * i, 85))
      button('Program view', 932, 72)
      button('Solo', 932, 110)
      button('Section edit', 932, 146)
      button('Monitor copy', 932, 178)
      button('Shift', 935, 221, 'ivory', true)
      encoder('Program dial', 767, 119)
      button('Page previous', 753, 154)
      button('Page next', 780, 154)
      button('Live mode', 761, 187, 'ivory')
      button('Layer scene', 761, 226)
      for (let i = 0; i < 8; i++)
        button('Program ' + (i + 1), 805 + (i % 4) * 29, 198 + 30 * Math.floor(i / 4))
      break
    case 'synth':
      add('Arp sync', 'button', 1257, 89, 28, 8, 0, 'print')
      add('LFO sync', 'button', 1055, 238, 28, 8, 0, 'print')
      button('KB hold', 975, 186)
      button('Arpeggiator run', 1010, 186, 'red')
      ;['Type', 'Category', 'Wave'].forEach((s, i) => encoder('Oscillator ' + s, 1089 + i * 47, 137))
      button('Mode', 1213, 71)
      button('Waveform', 1219, 125, 'black', true)
      knob('Arpeggiator rate time', 1257, 64, 59, 'RATE/TIME')
      button('Arpeggiator gate', 1295, 75)
      knob('Arpeggiator range', 1338, 64, 50, 'RANGE', 'range')
      button('Arpeggiator menu', 1368, 69, 'black', true)
      button('Voice mono legato', 1255, 135)
      knob('Glide', 1296, 124, 72, 'GLIDE')
      button('Vibrato', 1338, 137)
      button('Vibrato menu', 1367, 132, 'black', true)
      button('LFO waveform', 1051, 180)
      knob('LFO rate time', 1055, 213, 33, 'RATE/TIME')
      knob('LFO mod amount', 1099, 182, 66, 'MOD AMT')
      button('LFO destination', 1099, 233)
      button('Oscillator pitch sample', 1146, 181)
      button('Oscillator envelope', 1195, 181)
      knob('Oscillator control', 1146, 220, 34, 'OSC CTRL', 'inverse')
      knob('Oscillator envelope amount', 1195, 220, 64, 'ENV AMT', 'bipolar')
      button('Filter type', 1241, 181)
      button('Filter envelope', 1281, 181)
      knob('Filter envelope amount', 1322, 178, 46, 'ENV AMT')
      knob('Filter frequency', 1248, 220, 31, 'FREQ', 'inverse')
      knob('Filter resonance', 1298, 219, 50, 'RES/FREQ HP')
      button('Filter on', 1327, 226, 'black', true)
      button('Amp envelope', 1364, 181)
      button('Unison', 1362, 233)
      break
    case 'effects':
      ;['Organ', 'Piano', 'Synth'].forEach((s, i) => button('Layer focus ' + s, 1404, [77, 126, 176][i]))
      button('Shift', 1404, 222, 'ivory', true)
      for (let i = 0; i < 2; i++) {
        const y = i * 56,
          prefix = 'Mod ' + (i + 1) + ' '
        knob(prefix + 'rate', 1446, 64 + y, i ? 60 : 24, 'RATE')
        knob(prefix + 'amount', 1494, 64 + y, i ? 20 : 62, 'AMOUNT')
        button(prefix + 'variation', 1534, 78 + y)
        button(prefix + 'on', 1570, 74 + y, 'ivory', true)
      }
      knob('Amp drive', 1446, 173, 33, 'DRIVE')
      knob('EQ frequency', 1494, 173, 50, 'FREQ', 'hz')
      button('Amp simulator variation', 1540, 187)
      button('Amp EQ on', 1569, 216, 'ivory', true)
      ;['Bass', 'Mid', 'Treble'].forEach((s, i) =>
        knob('EQ ' + s, 1445 + i * 47, 220, [64, 67, 50][i], s.toUpperCase(), 'eq'),
      )
      knob('Delay tempo', 1609, 68, 21, 'TEMPO')
      button('Delay effects variation', 1649, 85)
      knob('Delay feedback', 1696, 56, 61, 'FEEDBACK')
      button('Delay filter ping pong', 1691, 109)
      button('Delay tap set', 1606, 124)
      knob('Delay mix', 1650, 129, 21, 'DRY    WET')
      add('Mod 1 sync', 'button', 1445, 90, 29, 8, 0, 'print')
      add('Delay sync', 'button', 1606, 94, 28, 9, 0, 'print')
      add('Compressor fast', 'button', 1606, 205, 30, 9, 0, 'print')
      button('Delay on', 1695, 135, 'ivory')
      knob('Compressor amount', 1606, 182, 13, 'AMOUNT')
      button('Compressor on', 1606, 224)
      button('Reverb bright dark', 1648, 184)
      button('Reverb variation', 1688, 193)
      knob('Reverb mix', 1650, 220, 59, 'DRY    WET')
      button('Reverb on', 1695, 224, 'ivory')
  }
}
sections.forEach((s) => bank(s.id))
export const controls: readonly Control[] = inventory
export type PanelState = Record<string, number>
export const initialPanel: PanelState = Object.fromEntries(controls.map((c) => [c.id, c.initial]))
export const setValue = (state: PanelState, id: string, value: number): PanelState => ({
  ...state,
  [id]: Math.min(100, Math.max(0, Math.round(value))),
})

// Only these controls use local presentation state. Secondary Shift legends
// are handled separately from their working primary actions.
export const unsupported = new Set([
  'organ-preset',
  'program-morph-assign-aftertouch',
  'program-organ-preset-library',
  'program-piano-preset-library',
  'program-synth-preset-library',
  'program-section-edit',
  'program-monitor-copy',
  'effects-delay-effects-variation',
])
