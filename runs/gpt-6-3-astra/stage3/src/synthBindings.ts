import type { Patch } from './settings'
import type { Binding } from './bindings'
import { register } from './performance'
import {
  synthPart,
  categories,
  category,
  waves,
  families,
  filterTypes,
  modes,
  priorities,
  patterns,
  directions,
  vibrato,
  shapes,
  destinations,
  lfoHz,
  arpHz,
  subdivisions,
  cutoff,
  seconds,
} from './sections'
export function synthBindings(p: Patch, all: Record<string, Binding>) {
  const s = p.synth.parts[p.synth.focus]
  const { toggle, slider, choice, add } = register(all)
  const four = ['Off', '1', '2', '3']
  const wave = (v: number) => (s.wave = v)
  const family = (v: number) => wave(waves.indexOf(families[v][v === 0 ? 2 : 0]))
  const menu = (id: string, title: string, alternate?: () => void) => {
    toggle(
      'synth-' + id,
      p.synthMenu === title,
      (shift) => {
        if (shift && alternate) alternate()
        else p.synthMenu = p.synthMenu === title ? 'Waveform' : title
      },
      undefined,
      p.synthMenu === title ? 'Editing ' + title : 'Show ' + title,
    )
  }
  const rate = (sync: boolean, x: number, hz: number, arp = false) =>
    sync ? subdivisions[Math.round(x * 0.07)] : arp ? Math.round(hz * 60) + ' BPM' : hz.toFixed(2) + ' Hz'
  choice('synth-wave', s.wave, waves, wave, 'Waveform')
  choice('synth-category', category(s.wave), categories, family, 'Category')
  slider(
    'synth-oscillator-control',
    s.control,
    (v) => (s.control = v),
    'Osc Ctrl',
    (s.control / 10).toFixed(1) + (category(s.wave) === 0 ? ' · Pure inactive' : ''),
  )
  slider(
    'synth-oscillator-envelope-amount',
    s.oscAmount,
    (v) => (s.oscAmount = v),
    'Osc Env Amt',
    ((s.oscAmount - 50) / 5).toFixed(1),
  )
  slider('synth-filter-envelope-amount', s.filterAmount, (v) => (s.filterAmount = v), 'Filter Env Amt')
  slider(
    'synth-filter-frequency',
    s.freq,
    (v) => (s.freq = v),
    'Filter frequency',
    Math.round(cutoff(s.freq)) + ' Hz',
  )
  slider('synth-filter-resonance', s.res, (v) => (s.res = v))
  toggle('synth-filter-on', s.filter, () => (s.filter = !s.filter))
  choice('synth-filter-type', s.filterType, filterTypes, (v) => {
    s.filterType = v
    p.synthMenu = 'Filter'
  })
  choice('synth-tracking', s.tracking, ['Off', '1/3', '2/3', '1'], (v) => (s.tracking = v), 'KB tracking')
  choice('synth-drive', s.drive, four, (v) => (s.drive = v), 'Filter drive')
  toggle('synth-to-pitch', s.pitchEnv, () => (s.pitchEnv = !s.pitchEnv), 'Env to pitch')
  for (const [i, env] of [s.oscEnv, s.filterEnv, s.ampEnv].entries()) {
    const name = ['oscillator', 'filter', 'amp'][i]
    const vel = i === 2 ? four : ['Off', 'On']
    menu(
      name + '-envelope',
      ['Osc ADR', 'Filter ADR', 'Amp ADR'][i],
      () => (env.velocity = (env.velocity + 1) % vel.length),
    )
    choice('synth-' + name + '-velocity', env.velocity, vel, (v) => (env.velocity = v), 'Velocity')
    for (const k of ['attack', 'decay', 'release'] as const) {
      slider(
        'synth-' + name + '-' + k,
        env[k],
        (v) => (env[k] = v),
        k[0].toUpperCase() + k.slice(1),
        k === 'decay' && env[k] === 100 ? 'Sustain' : Math.round(seconds(env[k]) * 1000) + ' ms',
      )
    }
  }
  choice(
    'synth-coarse',
    s.coarse + 24,
    Array.from({ length: 49 }, (_, i) => i - 24 + ' st'),
    (v) => (s.coarse = v - 24),
    'Coarse',
  )
  slider('synth-fine', s.fine + 50, (v) => (s.fine = v - 50), 'Fine', s.fine + ' cents')
  menu('oscillator-pitch-sample', 'Pitch', () => (s.pitchEnv = !s.pitchEnv))
  menu('mode', 'Analog')
  add(
    'synth-waveform',
    0,
    p.synthMenu + ' · ' + waves[s.wave],
    (_, shift) => {
      if (shift) {
        const { enabled, level, zone, fx, octave } = s
        Object.assign(s, synthPart(0), { enabled, level, zone, fx, octave })
      } else if (p.synthMenu === 'Waveform') wave((s.wave + 1) % waves.length)
      p.synthMenu = 'Waveform'
    },
    { momentary: true },
  )
  choice('synth-lfo-waveform', s.lfoShape, shapes, (v) => {
    s.lfoShape = v
    p.synthMenu = 'LFO'
  })
  choice('synth-lfo-destination', s.lfoDest, destinations, (v) => (s.lfoDest = v))
  slider(
    'synth-lfo-rate-time',
    s.lfoRate,
    (v) => (s.lfoRate = v),
    'LFO rate',
    rate(s.lfoSync, s.lfoRate, lfoHz(s, p.clock)),
  )
  slider('synth-lfo-mod-amount', s.lfoAmount, (v) => (s.lfoAmount = v))
  toggle('synth-lfo-sync', s.lfoSync, () => (s.lfoSync = !s.lfoSync), 'LFO clock sync')
  slider('synth-glide', s.glide, (v) => (s.glide = v))
  choice('synth-unison', s.unison, four, (v) => (s.unison = v))
  choice('synth-priority', s.priority, priorities, (v) => (s.priority = v), 'Priority')
  choice('synth-voice-mono-legato', s.voice, modes, (v) => (s.voice = v))
  const voice = all['synth-voice-mono-legato']
  const set = voice.set
  voice.set = (v, shift, t) => (shift ? (s.priority = (s.priority + 1) % 3) : set(v, shift, t))
  choice('synth-vibrato', s.vib, vibrato, (v) => (s.vib = v))
  slider(
    'synth-vib-rate',
    ((s.vibRate - 2) * 100) / 6,
    (v) => (s.vibRate = 2 + v * 0.06),
    'Vibrato rate',
    s.vibRate.toFixed(2) + ' Hz',
  )
  slider(
    'synth-vib-amount',
    s.vibAmount * 10,
    (v) => (s.vibAmount = v / 10),
    'Vibrato amount',
    s.vibAmount.toFixed(1),
  )
  menu('vibrato-menu', 'Vibrato')
  toggle('synth-kb-hold', s.hold, () => (s.hold = !s.hold))
  toggle('synth-arpeggiator-run', s.run, (shift) => {
    if (shift) p.kbSync = !p.kbSync
    else s.run = !s.run
  })
  choice('synth-arpeggiator-gate', s.arp, patterns, (v) => (s.arp = v))
  toggle('synth-arp-sync', s.arpSync, () => (s.arpSync = !s.arpSync), 'Arp clock sync')
  slider(
    'synth-arpeggiator-rate-time',
    s.arpRate,
    (v) => (s.arpRate = v),
    'Arp rate',
    rate(s.arpSync, s.arpRate, arpHz(s, p.clock), true),
  )
  if (s.arp === 2) slider('synth-arpeggiator-range', s.hardness, (v) => (s.hardness = v), 'Gate hardness')
  else
    slider(
      'synth-arpeggiator-range',
      ((s.range - 1) * 100) / 3,
      (v) => (s.range = 1 + Math.round(v * 0.03)),
      'Arpeggiator range',
      s.range + ' oct',
    )
  if (s.arp !== 2) all['synth-arpeggiator-range'].step = 100 / 3
  choice('synth-direction', s.direction, directions, (v) => (s.direction = v), 'Direction')
  menu('arpeggiator-menu', 'Arp')
  const byMenu: Record<string, string[]> = {
    Waveform: ['coarse', 'category', 'wave'],
    Analog: ['category', 'wave', 'oscillator-control'],
    Pitch: ['coarse', 'fine', 'priority'],
    Filter: ['filter-type', 'tracking', 'drive'],
    LFO: ['lfo-waveform', 'lfo-destination', 'lfo-rate-time'],
    Vibrato: ['vibrato', 'vib-rate', 'vib-amount'],
    Arp: ['arpeggiator-gate', 'direction', 'arpeggiator-range'],
  }
  for (const [i, prefix] of ['oscillator', 'filter', 'amp'].entries())
    byMenu[['Osc ADR', 'Filter ADR', 'Amp ADR'][i]] = ['attack', 'decay', 'release'].map(
      (k) => prefix + '-' + k,
    )
  for (const [i, name] of ['type', 'category', 'wave'].entries()) {
    const id = 'synth-oscillator-' + name
    const target = all['synth-' + byMenu[p.synthMenu][i]]
    const count = target.options?.length ?? 101
    const scale = 100 / (count - 1)
    add(
      id,
      Math.round(target.value * scale),
      target.label + ' · ' + target.text,
      (v, shift, now) => target.set(Math.round(v / scale), shift, now),
      { slider: true, step: target.step ?? scale },
    )
  }
}
