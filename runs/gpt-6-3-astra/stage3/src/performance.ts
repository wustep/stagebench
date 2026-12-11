import {
  location,
  activePoints,
  positions,
  splitNotes,
  switchScene,
  type Bus,
  type Patch,
} from './settings'
import { bars } from './morph'
import { organModels, scanner } from './sections'
import { controls } from './hardware'
import type { Binding } from './bindings'
export const clamp = (v: number, max = 100) => Math.min(max, Math.max(0, Math.round(v)))
const tempos = Array.from({ length: 271 }, (_, i) => i + 30 + ' BPM')
const labels = Object.fromEntries(controls.map((c) => [c.id, c.name]))
export function register(all: Record<string, Binding>) {
  function add(id: string, value: number, text: string, set: Binding['set'], attrs: Partial<Binding> = {}) {
    all[id] = { value, text, set, label: labels[id] || id, ...attrs }
  }
  function toggle(
    id: string,
    on: boolean,
    set: (shift: boolean) => void,
    label = labels[id],
    text = on ? 'On' : 'Off',
  ) {
    add(id, +on, text, (_, shift) => set(shift), { label: label || labels[id] })
  }
  function choice(
    id: string,
    value: number,
    options: string[],
    set: (x: number) => void,
    label = labels[id],
  ) {
    add(id, value, options[value], (v) => set(v < 0 ? (value + 1) % options.length : v), {
      options,
      momentary: true,
      label: label || labels[id],
    })
  }
  function slider(
    id: string,
    value: number,
    set: (x: number) => void,
    label = labels[id],
    text = Math.round(value) + '%',
  ) {
    add(id, Math.round(value), text, set, { slider: true, label: label || labels[id] })
  }
  return { add, toggle, choice, slider }
}
export function performanceBindings(p: Patch, all: Record<string, Binding>) {
  const { add, toggle, choice, slider } = register(all)
  // Bank commands run in the dispatcher, never as patch setters.
  function command(id: string, on: boolean, text: string, label = labels[id], momentary = false) {
    add(
      id,
      +on,
      text,
      () => {
        throw Error('Bank command requires dispatcher')
      },
      { label, momentary, command: true },
    )
  }
  const number = location(p.slot)
  for (let i = 0; i < 8; i++)
    command(
      'program-program-' + (i + 1),
      p.slot % 8 === i,
      p.slot % 8 === i
        ? p.notice.startsWith('Recalled')
          ? p.notice
          : 'Selected ' + number
        : 'Recall ' + location(Math.floor(p.slot / 8) * 8 + i),
      undefined,
      true,
    )
  for (const id of ['page-next', 'page-previous']) command('program-' + id, false, number, undefined, true)
  command('program-store', !!p.store, p.store || 'Store')
  command('store-as', false, 'Name', 'Store As')
  command('program-live-mode', p.slot >= 32, number)
  command('program-program-view', p.list, p.list ? 'Numeric list' : 'Program')
  command('program-solo', p.solo, p.solo ? 'Focused layer' : 'All layers')
  command(
    'program-shift',
    p.shift,
    p.shift ? 'Shift active' : p.store ? 'Cancel Store' : p.menu || p.list || p.assign ? 'Exit' : 'Shift',
    undefined,
    true,
  )
  command(
    'program-master-clock-tap-set',
    false,
    p.clock + ' BPM · ' + p.taps.length + ' taps',
    undefined,
    true,
  )
  command('program-transpose', p.transposing, p.transposing ? p.transpose + ' st' : 'Off')
  command('panic', false, 'All notes off', 'Panic')
  command(
    'program-morph-assign-wheel',
    p.assign === 'wheel',
    p.assign === 'wheel' ? 'Assign' : p.notice.endsWith('wheel') ? p.notice : 'Wheel',
    undefined,
    true,
  )
  command(
    'program-morph-assign-control-pedal',
    p.assign === 'pedal',
    p.assign === 'pedal' ? 'Assign' : p.notice.endsWith('pedal') ? p.notice : 'CC11',
    undefined,
    true,
  )
  add(
    'program-program-dial',
    p.dial,
    p.menu === 'clock' ? p.clock + ' BPM' : p.menu === 'transpose' ? p.transpose + ' st' : number,
    () => {
      throw Error('Use Bank')
    },
    { slider: true, command: true, step: 1 },
  )
  slider('performance-modulation-wheel', p.wheel, (v) => (p.wheel = v))
  slider('performance-control-pedal', p.pedal, (v) => (p.pedal = v), 'Control pedal · CC11')
  slider(
    'piano-model',
    p.modelDial,
    (v) => {
      p.modelDial = v
      p.menu = 'model'
    },
    'Model',
    '1 of 1',
  )
  toggle('performance-rotary-organ', p.rotor.organ, () => (p.rotor.organ = !p.rotor.organ), 'Rotary Organ')
  toggle('program-layer-scene', !!p.scene, () => switchScene(p), 'Layer scene', p.scene ? 'II' : 'I')
  toggle('program-split', p.split, () => {
    p.split = !p.split
    if (p.split && !p.points.some((a) => a.on)) p.points[1].on = true
  })
  toggle('program-kb-sync', p.kbSync, () => (p.kbSync = !p.kbSync), 'Keyboard sync')
  choice('program-tempo', p.clock - 30, tempos, (v) => (p.clock = v + 30), 'Master clock')
  choice(
    'program-semitones',
    p.transpose + 6,
    Array.from({ length: 13 }, (_, i) => i - 6 + ' st'),
    (v) => {
      p.transpose = v - 6
      p.transposing = !!p.transpose
    },
    'Transpose',
  )
  p.points.forEach((point, i) => {
    const id = 'program-point-' + i,
      label = ['Low', 'Mid', 'High'][i]
    choice(
      id,
      point.on ? positions.indexOf(point.note) + 1 : 0,
      ['Off', ...splitNotes],
      (v) => {
        if (!v) point.on = false
        else {
          const note = positions[v - 1]
          const conflict = p.points.some(
            (other, j) => other.on && ((j < i && other.note >= note) || (j > i && other.note <= note)),
          )
          if (conflict) {
            p.notice = 'Keep Low below Mid below High'
            return
          }
          point.note = note
          point.on = true
        }
        p.split = p.points.some((a) => a.on)
      },
      label + ' split',
    )
    choice(
      id + '-width',
      point.width / 6,
      ['Off', '±6', '±12'],
      (v) => (point.width = v * 6),
      label + ' fade',
    )
  })
  const count = activePoints(p).length + 1
  const ranges = Array.from({ length: count }, (_, i) =>
    Array.from({ length: count - i }, (_, j) => ({ from: i, to: i + j })),
  ).flat()
  for (const band of ['piano', 'organ', 'synth'] as const) {
    const section = band === 'piano' ? p : p[band]
    const part = section.parts[section.focus]
    for (const [i, a] of section.parts.entries()) {
      const prefix = band + '-layer-' + 'abc'[i]
      const index = ranges.findIndex(
        (r) => r.from === Math.min(a.zone.from, count - 1) && r.to === Math.min(a.zone.to, count - 1),
      )
      choice(
        prefix + '-zone',
        index,
        ranges.map((r) => (r.from === r.to ? String(r.from + 1) : r.from + 1 + '–' + (r.to + 1))),
        (v) => (a.zone = { ...ranges[v] }),
        band[0].toUpperCase() + band.slice(1) + ' ' + 'ABC'[i] + ' zone',
      )
      if (band === 'piano') continue
      const focus = () => {
        section.focus = i
        p.target = (band === 'organ' ? 2 : 3 + i) as Bus
      }
      slider(prefix + '-level', a.level, (v) => (a.level = v))
      toggle(
        prefix + '-on',
        section.on && a.enabled,
        (shift) => {
          if (!section.on) {
            section.on = true
            a.enabled = true
          } else if (shift || !a.enabled || section.focus === i) a.enabled = !a.enabled
          focus()
        },
        undefined,
        (section.on && a.enabled ? 'On' : 'Off') + (section.focus === i ? ' · focus' : ''),
      )
      all[prefix + '-on'].momentary = true
      toggle(
        prefix + '-enable',
        a.enabled,
        () => {
          a.enabled = !a.enabled
          focus()
        },
        'Layer ' + 'ABC'[i],
      )
      toggle(prefix + '-focus', section.focus === i, focus, 'Focus ' + 'ABC'[i])
    }
    for (const sign of [-1, 1]) {
      const id = band + '-octave-shift-' + (sign === 1 ? 'up' : 'down')
      add(
        id,
        +(part.octave === sign),
        part.octave * 12 + ' st',
        (_, shift) => {
          if (shift) {
            const field = all[band + '-layer-' + 'abc'[section.focus] + '-zone']
            field.set((field.value + sign + ranges.length) % ranges.length, false, 0)
          } else part.octave = clamp(part.octave + sign + 1, 2) - 1
        },
        { momentary: true },
      )
    }
    if (band === 'piano') continue
    const a = p[band]
    toggle(
      band + '-section-on',
      a.on,
      () => {
        a.on = !a.on
        if (a.on) {
          if (!a.parts.some((x) => x.enabled)) a.parts[a.focus].enabled = true
          p.target = (band === 'organ' ? 2 : 3 + a.focus) as Bus
        }
      },
      band === 'organ' ? 'Organ section on' : 'Synth section on',
    )
    toggle(band + '-sustped', a.sustain, () => (a.sustain = !a.sustain), 'SUSTPED')
    toggle(band + '-pstick', a.stick, () => (a.stick = !a.stick), 'PSTICK')
  }
  const o = p.organ.parts[p.organ.focus]
  choice('organ-organ-model', o.model, organModels, (v) => (o.model = v))
  choice('organ-vibrato-chorus-mode', o.scanner, scanner, (v) => (o.scanner = v))
  toggle('organ-vibrato-chorus-on', o.vibrato, () => (o.vibrato = !o.vibrato))
  toggle('organ-percussion-on', o.percussion, () => (o.percussion = !o.percussion))
  toggle(
    'organ-percussion-volume',
    o.soft,
    () => (o.soft = !o.soft),
    'Percussion volume',
    o.soft ? 'Soft' : 'Normal',
  )
  toggle(
    'organ-percussion-decay',
    o.fast,
    () => (o.fast = !o.fast),
    'Percussion decay',
    o.fast ? 'Fast' : 'Slow',
  )
  toggle(
    'organ-percussion-harmonic',
    o.third,
    () => (o.third = !o.third),
    'Percussion harmonic',
    o.third ? 'Third' : 'Second',
  )
  toggle('organ-click', o.click, () => (o.click = !o.click), 'B3 key click')
  bars.forEach(({ id }, i) => {
    const v = o.bars[i]
    slider(
      id,
      v * 12.5,
      (x) => (o.bars[i] = Math.round(0.08 * x)),
      undefined,
      v.toFixed(1) + (o.model === 2 ? (v > 4 ? ' · On' : ' · Off') : ''),
    )
    all[id].step = 12.5
  })
}
