/** Which morph destinations a panel control edits, given what has focus. */
import { editTargets, type SoundState, type Unit } from '../state/sound'
import type { EFFECT_DESTINATIONS } from '../state/morph'

const EFFECTS: Readonly<Record<string, keyof typeof EFFECT_DESTINATIONS>> = {
  'fx-mod1-rate': 'mod1.rate',
  'fx-mod1-amount': 'mod1.amount',
  'fx-mod2-amount': 'mod2.amount',
  'fx-delay-tempo': 'delay.tempo',
  'fx-delay-feedback': 'delay.feedback',
  'fx-delay-mix': 'delay.mix',
  'fx-eq-frequency': 'amp.freq',
  'fx-amp-drive': 'amp.drive',
  'fx-reverb-mix': 'reverb.mix',
}

const SYNTH: Readonly<Record<string, string>> = {
  'synth-lfo-rate': 'lfoRate',
  'synth-lfo-amount': 'lfoAmount',
  'synth-osc-control': 'oscCtrl',
  'synth-filter-frequency': 'freq',
  'synth-filter-resonance': 'res',
  'synth-arp-rate': 'arpRate',
}

const LEVEL = /^(piano|organ|synth)-([abc])-level$/

export function morphTargets(state: SoundState, id: string): string[] {
  const effect = EFFECTS[id]
  if (effect) return editTargets(state, effect.split('.')[0] as Unit).map((bus) => `fx.${bus}.${effect}`)
  const level = LEVEL.exec(id)
  if (level) return [`${level[1]}.${'abc'.indexOf(level[2]!)}.level`]
  if (id.startsWith('organ-drawbar-')) return [`organ.${state.organ.focus}.bar.${Number(id.slice(14)) - 1}`]
  if (SYNTH[id]) return [`synth.${state.synth.focus}.${SYNTH[id]}`]
  return id === 'rotary-speed' ? ['rotary.speed'] : []
}
