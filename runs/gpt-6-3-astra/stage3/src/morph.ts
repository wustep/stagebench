import { privateChain, type Chain, type Patch } from './settings'
import { controls } from './hardware'
export const bars = controls.filter((c) => c.kind === 'drawbar')
const synthParams: Record<string, 'lfoRate' | 'control' | 'lfoAmount' | 'freq' | 'res' | 'arpRate'> = {
  'lfo-rate-time': 'lfoRate',
  'oscillator-control': 'control',
  'lfo-mod-amount': 'lfoAmount',
  'filter-frequency': 'freq',
  'filter-resonance': 'res',
  'arpeggiator-rate-time': 'arpRate',
}
const effects: Record<string, [keyof Chain, string]> = {
  'mod-1-rate': ['mod1', 'rate'],
  'mod-1-amount': ['mod1', 'amount'],
  'mod-2-amount': ['mod2', 'amount'],
  'delay-tempo': ['delay', 'bpm'],
  'delay-feedback': ['delay', 'feedback'],
  'delay-mix': ['delay', 'mix'],
  'eq-frequency': ['ampEq', 'freq'],
  'amp-drive': ['ampEq', 'drive'],
  'reverb-mix': ['reverb', 'mix'],
}
export function destination(p: Patch, id: string) {
  if (id === 'performance-rotary-slow-fast') return 'rotor.fast'
  if (id.endsWith('-level') && id.includes('-layer-'))
    return id.split('-')[0] + '.' + 'abc'.indexOf(id.split('-')[2]) + '.level'
  const bar = bars.findIndex((c) => c.id === id)
  if (bar >= 0) return 'organ.' + p.organ.focus + '.bar' + bar
  if (id.startsWith('synth-') && synthParams[id.slice(6)])
    return 'synth.' + p.synth.focus + '.' + synthParams[id.slice(6)]
  if (id.startsWith('effects-') && effects[id.slice(8)]) {
    const [unit, key] = effects[id.slice(8)]
    const owner =
      unit in p.global && p.global[unit as keyof typeof p.global]
        ? 'global'
        : privateChain(p, p.target) === p.grouped
          ? 'pianoGroup'
          : privateChain(p, p.target) === p.synth.grouped
            ? 'synthGroup'
            : p.target
    return 'fx.' + owner + '.' + unit + '.' + key
  }
  return ''
}
type Target = { value: number; set: (value: number) => void; max: number }
function targets(p: Patch) {
  const map = new Map<string, Target>()
  function bind(key: string, value: number, set: Target['set'], max = 100) {
    map.set(key, { value, set, max })
  }
  bind(
    'rotor.fast',
    +p.rotor.fast,
    (v) => {
      p.speed = v
      p.rotor.fast = v >= 0.5
    },
    1,
  )
  p.parts.forEach((a, i) => bind('piano.' + i + '.level', a.level, (x) => (a.level = x)))
  p.organ.parts.forEach((a, i) => {
    bind('organ.' + i + '.level', a.level, (x) => (a.level = x))
    a.bars.forEach((v, j) => bind('organ.' + i + '.bar' + j, v, (x) => (a.bars[j] = x), 8))
  })
  p.synth.parts.forEach((a, i) => {
    for (const k of [...Object.values(synthParams), 'level'] as const)
      bind('synth.' + i + '.' + k, a[k], (x) => (a[k] = x))
  })
  function rack(chain: Chain, owner: string | number) {
    for (const [unit, k] of Object.values(effects)) {
      const key = 'fx.' + owner + '.' + unit + '.' + k
      const a = chain[unit]
      if (k === 'bpm') {
        const d = chain.delay
        bind(key, d.sync ? d.division : (d.bpm - 40) / 2.6, (v) => {
          if (d.sync) d.division = v
          else d.bpm = 40 + v * 2.6
        })
      } else bind(key, Reflect.get(a, k), (v) => Reflect.set(a, k, v))
    }
  }
  ;[...p.parts, p.organ, ...p.synth.parts].forEach((a, i) => rack(a.fx, i))
  rack(p.common, 'global')
  rack(p.grouped, 'pianoGroup')
  rack(p.synth.grouped, 'synthGroup')
  return map
}
export function assign(p: Patch, key: string, v: number) {
  const a = targets(p).get(key)
  if (!p.assign || !a) return
  const end =
    a.max === 1
      ? p.morphs.some((m) => m.key === key && m.source === p.assign)
        ? a.value
        : 1 - a.value
      : a.max === 8
        ? Math.round(v * 0.08)
        : Math.round(v)
  p.morphs = p.morphs.filter((m) => m.key !== key || m.source !== p.assign)
  if (Math.round(a.value) !== end) p.morphs.push({ source: p.assign, key, end })
}
export function effective(p: Patch) {
  if (!p.morphs.length && !p.solo) return p
  const next = structuredClone(p)
  const map = targets(next)
  const deltas = new Map<string, number>()
  for (const m of p.morphs) {
    const a = map.get(m.key)
    if (!a) continue
    const range = next.ranges[m.key] ?? [a.value, a.value]
    next.ranges[m.key] = [Math.min(range[0], m.end), Math.max(range[1], m.end)]
    const movement = (m.end - a.value) * (m.source === p.assign ? 1 : p[m.source] / 100)
    deltas.set(m.key, (deltas.get(m.key) ?? 0) + movement)
  }
  for (const [key, delta] of deltas) {
    const a = map.get(key)!
    a.set(Math.max(0, Math.min(a.max, a.value + delta)))
  }
  if (p.solo) {
    next.on &&= p.target < 2
    next.organ.on &&= p.target === 2
    next.synth.on &&= p.target >= 3
    next.parts.forEach((a, i) => (a.enabled &&= i === p.target))
    next.organ.parts.forEach((a, i) => (a.enabled &&= i === p.organ.focus))
    next.synth.parts.forEach((a, i) => (a.enabled &&= i + 3 === p.target))
  }
  return next
}
