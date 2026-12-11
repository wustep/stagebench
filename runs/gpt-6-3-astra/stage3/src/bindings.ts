import {
  privateChain,
  type Bus,
  amps,
  colors,
  division,
  echoSeconds,
  filters,
  layers,
  midHz,
  mod1Names,
  mod2Names,
  models,
  settings,
  shared,
  spaces,
  tones,
  touches,
  types,
  type Global,
  type Layer,
  type Patch,
} from './settings'
import { assign, destination } from './morph'
import { performanceBindings, register } from './performance'
import { synthBindings } from './synthBindings'

// Both the engraved panel and the large-control editor use this same projection.
// Setters run only on a fresh patch, never on the object being rendered.
export type Binding = {
  label: string
  value: number
  text: string
  options?: string[]
  momentary?: boolean
  slider?: boolean
  command?: boolean
  step?: number
  set: (value: number, shift: boolean, now: number) => void
}
export function focus(p: Patch, i: Layer) {
  p.target = p.focus = i
}
function toggleGlobal(p: Patch, key: Global) {
  if (!p.global[key]) {
    const unit = settings(p, p.target, key)
    Object.assign(p.common[key], unit, { on: true })
  }
  p.global[key] = !p.global[key]
}
export function bindings(p: Patch) {
  const all: Record<string, Binding> = {}
  const { add, choice: choose, toggle, slider } = register(all)
  const a = p.parts[p.focus]
  toggle(
    'piano-section-on',
    p.on,
    () => {
      p.on = !p.on
      if (p.on) focus(p, p.focus)
    },
    'Piano section on',
  )
  for (const i of layers) {
    const l = p.parts[i],
      prefix = 'piano-layer-' + 'ab'[i]
    slider(prefix + '-level', l.level, (v) => (l.level = v))
    toggle(
      prefix + '-on',
      l.enabled,
      (shift) => {
        if (shift || !l.enabled || p.focus === i) l.enabled = !l.enabled
        focus(p, i)
        if (!l.enabled && p.parts[1 - i].enabled) focus(p, i === 0 ? 1 : 0)
      },
      '',
      (l.enabled ? 'On' : 'Off') + (p.focus === i ? ' · focus' : ''),
    )
    toggle(prefix + '-focus', p.focus === i, () => focus(p, i), 'Focus ' + 'AB'[i])
    toggle(
      prefix + '-enable',
      l.enabled,
      () => {
        l.enabled = !l.enabled
        focus(p, i)
      },
      'Layer ' + 'AB'[i],
    )
  }
  toggle('piano-sustped', a.sustain, () => (a.sustain = !a.sustain), 'SUSTPED')
  toggle('piano-pstick', a.stick, () => (a.stick = !a.stick), 'PSTICK')
  choose('piano-piano-type', a.type, types, (v) => {
    a.type = v
    if (v !== 2 && a.tone > 3) a.tone = 0
    if (v === 3) a.soft = false
  })
  const four = ['Off', '1', '2', '3']
  choose('piano-unison', a.unison, four, (v) => (a.unison = v))
  choose('piano-dynamic-compression', a.comp, four, (v) => (a.comp = v), 'Dyn Comp')
  choose('piano-kb-touch', a.touch, touches, (v) => (a.touch = v))
  choose('piano-timbre', a.tone, a.type === 2 ? tones : tones.slice(0, 4), (v) => (a.tone = v))
  choose(
    'piano-acoustics-soft-release-string-resonance',
    a.type === 3 ? +a.res : +a.soft + 2 * +a.res,
    a.type === 3 ? ['Off', 'String Res'] : ['Off', 'Soft Release', 'String Res', 'Both'],
    (v) => {
      a.soft = a.type !== 3 && !!(v & 1)
      a.res = a.type === 3 ? !!v : !!(v & 2)
    },
    'Acoustics',
  )
  slider('performance-master-level', p.master, (v) => (p.master = v))
  slider('performance-pitch-stick', p.bend, (v) => (p.bend = v), '', (p.bend - 50) * 4 + ' cents')
  const rotor = p.rotor
  slider('performance-rotary-speaker-drive', rotor.drive, (v) => (rotor.drive = v))
  toggle('performance-rotary-speaker-on', rotor.on, () => (rotor.on = !rotor.on))
  toggle('performance-rotary-stop-mode', rotor.stop, () => (rotor.stop = !rotor.stop))
  toggle(
    'performance-rotary-slow-fast',
    rotor.fast,
    () => (rotor.fast = !rotor.fast),
    '',
    rotor.fast ? 'Fast' : rotor.stop ? 'Stopped' : 'Slow',
  )
  toggle('effects-section-on', p.effects, () => (p.effects = !p.effects), 'Layer effects on')
  toggle('effects-shift', p.shift, () => (p.shift = !p.shift), 'Effects Shift')
  function group() {
    const synth = p.target >= 3
    if (p.target === 2) return
    const a = synth ? p.synth : p
    if (!a.group) a.grouped = structuredClone(privateChain(p, p.target))
    a.group = !a.group
  }
  if (p.target !== 2)
    toggle(
      'effects-group',
      p.target >= 3 ? p.synth.group : p.group,
      group,
      p.target >= 3 ? 'Synth group' : 'Piano group',
    )
  for (const [i, name] of ['Piano', 'Organ', 'Synth'].entries()) {
    const active = i === 0 ? p.target < 2 : i === 1 ? p.target === 2 : p.target >= 3
    const index = i === 0 ? p.target : p.target - 3
    const grouped = i === 0 ? p.group : i === 2 && p.synth.group
    toggle(
      'effects-layer-focus-' + name.toLowerCase(),
      active,
      (shift) => {
        if (shift && i === 1) {
          p.effects = false
          return
        }
        p.target =
          active && shift
            ? p.target
            : ((i === 1
                ? 2
                : i === 0
                  ? active && !shift
                    ? 1 - p.target
                    : p.focus
                  : 3 + (active && !shift ? (index + 1) % 3 : p.synth.focus)) as Bus)
        if (shift) group()
      },
      '',
      active ? (grouped ? 'Group' : i === 1 ? 'Organ' : name + ' ' + 'ABC'[index]) : 'Off',
    )
  }
  const m = settings(p, p.target, 'mod1'),
    n = settings(p, p.target, 'mod2'),
    amp = settings(p, p.target, 'ampEq')
  const d = settings(p, p.target, 'delay'),
    c = settings(p, p.target, 'compressor'),
    r = settings(p, p.target, 'reverb')
  for (const [i, u] of [m, n].entries()) {
    const name = 'Mod ' + (i + 1),
      id = 'effects-mod-' + (i + 1) + '-'
    choose(id + 'variation', u.type, i ? mod2Names : mod1Names, (v) => (u.type = v), name + ' type')
    slider(
      id + 'rate',
      u.rate,
      (v) => (u.rate = v),
      !i && u.type === 3 ? 'A-Wah sensitivity' : name + ' rate',
      !i && m.sync && ![2, 3].includes(m.type) ? division(m.rate) + ' beats' : u.rate + '%',
    )
    slider(id + 'amount', u.amount, (v) => (u.amount = v))
    toggle(id + 'on', u.on, () => (u.on = !u.on))
  }
  toggle('effects-mod-1-sync', m.sync, () => (m.sync = !m.sync), 'Mod 1 clock sync')
  toggle('effects-amp-eq-on', amp.on, () => (amp.on = !amp.on))
  choose('effects-amp-simulator-variation', amp.type, amps, (v) => (amp.type = v), 'Amp / EQ type')
  slider('effects-amp-drive', amp.drive, (v) => (amp.drive = v))
  slider('effects-eq-frequency', amp.freq, (v) => (amp.freq = v), '', Math.round(midHz(amp.freq)) + ' Hz')
  for (const k of ['bass', 'mid', 'treble'] as const) {
    const res = k === 'mid' && [4, 5].includes(amp.type)
    slider(
      'effects-eq-' + k,
      amp[k],
      (v) => (amp[k] = v),
      res ? 'Resonance' : '',
      res ? amp[k] + '%' : ((amp[k] - 50) * 0.3).toFixed(1) + ' dB',
    )
  }
  for (const k of shared) {
    const u = settings(p, p.target, k)
    toggle(
      'effects-' + k + '-on',
      u.on,
      (shift) => (shift ? toggleGlobal(p, k) : (u.on = !u.on)),
      '',
      (u.on ? 'On' : 'Off') + (p.global[k] ? ' · Global' : ''),
    )
    toggle(
      'effects-' + k + '-global',
      p.global[k],
      () => toggleGlobal(p, k),
      k[0].toUpperCase() + k.slice(1) + ' global',
    )
  }
  slider(
    'effects-delay-tempo',
    d.sync ? d.division : Math.round((d.bpm - 40) / 2.6),
    (v) => {
      if (d.sync) d.division = v
      else d.bpm = Math.round(40 + 2.6 * v)
    },
    '',
    (d.sync ? division(d.division) + ' beats' : d.bpm + ' BPM') +
      ' · ' +
      Math.round(1000 * echoSeconds(p, d)) +
      ' ms',
  )
  slider('effects-delay-feedback', d.feedback, (v) => (d.feedback = v))
  slider('effects-delay-mix', d.mix, (v) => (d.mix = v))
  choose(
    'effects-delay-filter-ping-pong',
    d.filter,
    filters,
    (v) => (d.filter = v),
    'Delay feedback filter',
  )
  toggle('effects-delay-sync', d.sync, () => (d.sync = !d.sync), 'Delay clock sync')
  add(
    'effects-delay-tap-set',
    0,
    (p.lastTap !== null ? 'Tap · ' : '') + p.clock + ' BPM',
    (_, __, now) => {
      const elapsed = now - (p.lastTap ?? now)
      if (elapsed >= 200 && elapsed <= 1500) {
        p.clock = Math.round(60000 / elapsed)
        d.bpm = p.clock
      }
      p.lastTap = now
    },
    { momentary: true },
  )
  slider('effects-compressor-amount', c.amount, (v) => (c.amount = v))
  toggle('effects-compressor-fast', c.fast, () => (c.fast = !c.fast), 'Compressor fast')
  slider('effects-reverb-mix', r.mix, (v) => (r.mix = v))
  choose('effects-reverb-bright-dark', r.color, colors, (v) => (r.color = v))
  choose('effects-reverb-variation', r.type, spaces, (v) => (r.type = v), 'Reverb type')
  performanceBindings(p, all)
  synthBindings(p, all)
  return all
}
export function edit(p: Patch, id: string, value = -1, shift = false, now = performance.now()) {
  const next = structuredClone(p)
  const b = bindings(next)[id]
  if (!b || b.command) return p
  const key = destination(next, id)
  if (next.assign && key) {
    assign(next, key, Math.max(0, Math.min(100, value)))
    return next
  }
  // The shifted variation, pedal noise, ping-pong and analog legends are panel only.
  const decorativeShift =
    (shift || p.shift) &&
    (id.endsWith('-variation') ||
      id.endsWith('-ping-pong') ||
      id.endsWith('-tap-set') ||
      id.startsWith('piano-acoustics-') ||
      [
        'synth-kb-hold',
        'synth-arpeggiator-menu',
        'synth-arpeggiator-gate',
        'synth-lfo-waveform',
        'synth-filter-type',
        'performance-rotary-speaker-on',
        'performance-rotary-stop-mode',
        'organ-percussion-on',
        'program-live-mode',
        'program-solo',
      ].includes(id))
  if (!decorativeShift)
    b.set(b.slider ? Math.min(100, Math.max(0, Math.round(value))) : value, shift || p.shift, now)
  if (p.shift && id !== 'effects-shift') next.shift = false
  return next
}
export function model(p: Patch) {
  return models[p.parts[p.focus].type]
}
