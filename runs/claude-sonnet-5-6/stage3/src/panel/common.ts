/** What a binding is, and the pieces every section shares. */
import * as map from '../audio/mapping'
import {
  LAYER_NAMES,
  patchLayer,
  patchOrgan,
  patchSynth,
  patchSynthPart,
  type LayerIndex,
  type SoundSection,
  type SoundState,
} from '../state/sound'
import { layerZone, zoneChoices, zoneCount } from '../state/zones'

export type Command = 'panic'

export interface BindingContext {
  /** Milliseconds, for tap tempo and button holds. */
  now(): number
  command(name: Command): void
}

export interface Binding {
  read(state: SoundState): number
  /** A knob, fader or stick moved, or a momentary button went down (1) or up (0). */
  write?(state: SoundState, value: number): SoundState
  press?(state: SoundState): SoundState
  /** The function printed with a triangle, reached with Shift. */
  shift?(state: SoundState): SoundState
}

export const say = (state: SoundState, readout: string): SoundState => ({ ...state, readout })

export const flag = (read: (s: SoundState) => boolean | number): Binding => ({ read: (s) => Number(read(s)) })

/** A momentary button that acts when it goes down. */
export const onDown = (act: (s: SoundState) => SoundState, shift?: Binding['shift']): Binding => ({
  read: () => 0,
  write: (s, down) => (down ? act(s) : s),
  shift,
})

export const toggle = (
  read: (s: SoundState) => boolean,
  change: (s: SoundState, on: boolean) => SoundState,
  name: string,
): Binding => ({
  read: (s) => Number(read(s)),
  press: (s) => say(change(s, !read(s)), `${name} ${read(s) ? 'off' : 'on'}`),
})

export const cycle = (count: number, index: number, steps = 1) => (((index + steps) % count) + count) % count

export const sectionName = { piano: 'Piano', organ: 'Organ', synth: 'Synth' } as const

const patchAny = (s: SoundState, section: SoundSection, index: number, patch: object) =>
  section === 'piano'
    ? patchLayer(s, index as LayerIndex, patch)
    : section === 'organ'
      ? patchOrgan(s, patch, index as LayerIndex)
      : patchSynth(s, patch, index)

const focusLayer = (s: SoundState, section: SoundSection, index: number): SoundState => ({
  ...s,
  focus: section,
  [section]: { ...s[section], focus: index },
})

const sectionOn = (s: SoundState, section: SoundSection, on: boolean): SoundState => ({
  ...s,
  [section]: { ...s[section], on },
})

export function sectionPower(section: SoundSection): Binding {
  return {
    read: (s) => Number(s[section].on),
    press(s) {
      const on = !s[section].on
      let next = sectionOn(s, section, on)
      // A section switched on with no layer on would be silent.
      if (on && !next[section].layers.some((l) => l.on)) next = patchAny(next, section, next[section].focus, { on: true })
      return say(next, `${sectionName[section]} section ${on ? 'on' : 'off'}`)
    },
  }
}

/** Off: switch on and focus. On but not focused: focus. Focused: switch off. */
export function layerButton(section: SoundSection, index: number): Binding {
  const id = LAYER_NAMES[index]!
  const name = `${sectionName[section]} layer ${id}`
  const key = index === 0 ? 'sustPed' : index === 1 ? 'pstick' : null
  return {
    read: (s) => Number(s[section].on && s[section].layers[index]!.on),
    press(s) {
      const layer = s[section].layers[index]!
      if (!s[section].on || !layer.on) {
        let next = s
        // Turning on a section by one of its layers brings only that layer.
        if (!s[section].on) {
          next = sectionOn(next, section, true)
          for (const i of s[section].layers.keys()) next = patchAny(next, section, i, { on: false })
        }
        next = patchAny(next, section, index, { on: true })
        return say(focusLayer(next, section, index), `${name} on`)
      }
      if (s.focus !== section || s[section].focus !== index) return say(focusLayer(s, section, index), `${name} focus`)
      const next = patchAny(s, section, index, { on: false })
      const other = next[section].layers.findIndex((l) => l.on)
      return say(focusLayer(next, section, other < 0 ? index : other), `${name} off`)
    },
    shift: key
      ? (s) => {
          const value = !s[section][key]
          return say(
            { ...s, [section]: { ...s[section], [key]: value } },
            `${sectionName[section]} ${key === 'sustPed' ? 'SUSTPED' : 'PSTICK'} ${value ? 'on' : 'off'}`,
          )
        }
      : undefined,
  }
}

export const layerFader = (section: SoundSection, index: number): Binding => ({
  read: (s) => s[section].layers[index]!.level,
  write: (s, level) =>
    say(patchAny(s, section, index, { level }), `${sectionName[section]} ${LAYER_NAMES[index]} level ${map.percent(level)}`),
})

/** Octave shift; with Shift, the KB ZONE of the focused layer. */
export function octave(section: SoundSection, step: number): Binding {
  return onDown(
    (s) => {
      const index = s[section].focus
      const next = Math.max(-1, Math.min(1, s[section].layers[index]!.octave + step))
      return say(
        patchAny(s, section, index, { octave: next }),
        `${sectionName[section]} ${LAYER_NAMES[index]} octave ${next > 0 ? '+' : ''}${next}`,
      )
    },
    (s) => {
      const index = s[section].focus
      const layer = s[section].layers[index]!
      const count = zoneCount(s)
      if (count < 2) return say(s, 'Switch SPLIT on to assign keyboard zones')
      const choices = zoneChoices(count)
      const current = layerZone(s, layer)
      const at = choices.findIndex((z) => z[0] === current[0] && z[1] === current[1])
      const zone = choices[cycle(choices.length, at, step)]!
      const text = zone[0] === zone[1] ? `zone ${zone[0] + 1}` : `zones ${zone[0] + 1}-${zone[1] + 1}`
      return say(patchAny(s, section, index, { zone }), `${sectionName[section]} ${LAYER_NAMES[index]}: ${text} of ${count}`)
    },
  )
}

export { patchSynthPart }
