/** The synth section's controls, including the three dials under its display. */
import * as map from '../audio/mapping'
import { arpBpm, rangeOctaves } from '../audio/arp'
import { attackSeconds, cutoffHz } from '../audio/synthVoice'
import { divisionFor } from '../state/clock'
import {
  ARP_DIRECTIONS,
  ARP_MODES,
  DRIVE_LEVELS,
  FILTER_TYPES,
  focusedSynth,
  LAYER_NAMES,
  LFO_DESTINATIONS,
  LFO_WAVES,
  patchSynth,
  patchSynthPart,
  PRIORITIES,
  type SoundState,
  synthLayer,
  type SynthPage,
  TRACKING,
  UNISON,
  VIBRATO_MODES,
  VOICE_MODES,
  WAVE_CATEGORY,
  WAVEFORMS,
} from '../state/sound'
import { type Binding, cycle, flag, layerButton, layerFader, octave, onDown, say, sectionPower } from './common'

const tag = (s: SoundState) => `Synth ${LAYER_NAMES[s.synth.focus]}`
const layer = focusedSynth
type Part = 'oscEnv' | 'filter' | 'amp' | 'lfo' | 'voice' | 'arp'

const onPage = (s: SoundState, synthPage: SynthPage): SoundState => ({ ...s, mode: { ...s.mode, synthPage } })
const clamp = (v: number, min: number, max: number) => Math.round(Math.max(min, Math.min(max, v)) * 100) / 100

const waveText = (s: SoundState) => `${WAVEFORMS[layer(s).wave]} (${WAVE_CATEGORY[WAVEFORMS[layer(s).wave]!]})`
const setWave = (s: SoundState, wave: number) => {
  const next = onPage(patchSynth(s, { wave }), 'osc')
  return say(next, `${tag(s)} ${waveText(next)}`)
}

/** A knob that sets one number of a layer. */
function knob<P extends Part>(part: P, key: string, name: string, format: (v: number, s: SoundState) => string): Binding {
  return {
    read: (s) => (layer(s)[part] as unknown as Record<string, number>)[key]!,
    write(s, value) {
      const next = patchSynthPart(s, part, { [key]: value } as never)
      return say(next, `${tag(s)} ${name} ${format(value, next)}`)
    },
  }
}

/** A button that steps through a list held in one field of a layer part. */
function stepper<P extends Part>(part: P, key: string, names: readonly string[], name: string, page?: SynthPage): Binding {
  const read = (s: SoundState) => (layer(s)[part] as unknown as Record<string, number>)[key]!
  return {
    read,
    press(s) {
      const value = cycle(names.length, read(s))
      const next = patchSynthPart(s, part, { [key]: value } as never)
      return say(page ? onPage(next, page) : next, `${tag(s)} ${name}: ${names[value]}`)
    },
  }
}

/** A button that switches a flag of a layer part. */
function switcher<P extends Part>(part: P, key: string, name: string, page?: SynthPage): Binding {
  const read = (s: SoundState) => (layer(s)[part] as unknown as Record<string, boolean>)[key]!
  return {
    read: (s) => Number(read(s)),
    press(s) {
      const value = !read(s)
      const next = patchSynthPart(s, part, { [key]: value } as never)
      return say(page ? onPage(next, page) : next, `${tag(s)} ${name} ${value ? 'on' : 'off'}`)
    },
  }
}

/** A button that shows an envelope on the display; Shift is its velocity setting. */
function envelopeButton(page: SynthPage, name: string, shift: (s: SoundState) => SoundState): Binding {
  return {
    read: (s) => Number(s.mode.synthPage === page),
    press: (s) => say(onPage(s, page), `${tag(s)} ${name}: dials set attack, decay, release`),
    shift: (s) => onPage(shift(s), page),
  }
}

const velocitySwitch = (part: 'oscEnv' | 'filter', name: string) => (s: SoundState) => {
  const velocity = !layer(s)[part].velocity
  return say(patchSynthPart(s, part, { velocity } as never), `${tag(s)} ${name} velocity ${velocity ? 'on' : 'off'}`)
}

/** VIBRATO steps over the modes this instrument offers (there is no aftertouch). */
const VIBRATO_ORDER = [0, 1, 2, 3, 5]

/* ------------------------------------------------------ the display dials */

interface Dial {
  label: string
  value(s: SoundState): string
  turn(s: SoundState, steps: number): SoundState
}

const envelopeDials = (part: 'oscEnv' | 'filter' | 'amp'): Dial[] =>
  (['a', 'd', 'r'] as const).map((key) => ({
    label: { a: 'Attack', d: 'Decay', r: 'Release' }[key],
    value(s) {
      const v = layer(s)[part][key]
      if (key === 'd' && v >= 10) return 'Sustain'
      const seconds = key === 'a' ? attackSeconds(v) : key === 'd' ? 0.02 + (v / 10) ** 3 * 12 : 0.006 + (v / 10) ** 3 * 10
      return seconds < 1 ? `${Math.round(seconds * 1000)} ms` : `${seconds.toFixed(1)} s`
    },
    turn: (s, steps) => patchSynthPart(s, part, { [key]: clamp(layer(s)[part][key] + steps * 0.25, 0, 10) } as never),
  }))

const listDial = (
  label: string,
  names: readonly string[],
  read: (s: SoundState) => number,
  write: (s: SoundState, value: number) => SoundState,
): Dial => ({
  label,
  value: (s) => names[read(s)]!,
  turn: (s, steps) => write(s, Math.max(0, Math.min(names.length - 1, read(s) + Math.round(steps)))),
})

const numberDial = (
  label: string,
  read: (s: SoundState) => number,
  write: (s: SoundState, value: number) => SoundState,
  min: number,
  max: number,
  step: number,
  unit: string,
): Dial => ({
  label,
  value: (s) => `${read(s) > 0 && min < 0 ? '+' : ''}${read(s)}${unit}`,
  turn: (s, steps) => write(s, clamp(read(s) + steps * step, min, max)),
})

export const SYNTH_DIALS: Readonly<Record<SynthPage, readonly Dial[]>> = {
  osc: [
    listDial('Wave', WAVEFORMS, (s) => layer(s).wave, (s, wave) => patchSynth(s, { wave })),
    numberDial('Coarse', (s) => layer(s).coarse, (s, coarse) => patchSynth(s, { coarse }), -24, 24, 1, ' st'),
    numberDial('Fine', (s) => layer(s).fine, (s, fine) => patchSynth(s, { fine }), -50, 50, 1, ' ct'),
  ],
  oscEnv: envelopeDials('oscEnv'),
  filterEnv: envelopeDials('filter'),
  ampEnv: envelopeDials('amp'),
  filter: [
    listDial('Tracking', TRACKING, (s) => layer(s).filter.tracking, (s, tracking) => patchSynthPart(s, 'filter', { tracking })),
    listDial('Drive', DRIVE_LEVELS, (s) => layer(s).filter.drive, (s, drive) => patchSynthPart(s, 'filter', { drive })),
    listDial('Type', FILTER_TYPES, (s) => layer(s).filter.type, (s, type) => patchSynthPart(s, 'filter', { type })),
  ],
  arp: [
    listDial('Direction', ARP_DIRECTIONS, (s) => layer(s).arp.direction, (s, direction) => patchSynthPart(s, 'arp', { direction })),
    listDial('Mode', ARP_MODES, (s) => layer(s).arp.mode, (s, mode) => patchSynthPart(s, 'arp', { mode })),
    numberDial('Range', (s) => layer(s).arp.range, (s, range) => patchSynthPart(s, 'arp', { range }), 0, 10, 0.5, ''),
  ],
  vibrato: [
    numberDial('Rate', (s) => layer(s).voice.vibratoRate, (s, vibratoRate) => patchSynthPart(s, 'voice', { vibratoRate }), 2, 8, 0.25, ' Hz'),
    numberDial('Amount', (s) => layer(s).voice.vibratoAmount, (s, vibratoAmount) => patchSynthPart(s, 'voice', { vibratoAmount }), 0, 10, 0.5, ''),
    numberDial('Fine', (s) => layer(s).fine, (s, fine) => patchSynth(s, { fine }), -50, 50, 1, ' ct'),
  ],
}

const displayDial = (index: number): Binding => ({
  read: (s) => s.mode.dials[index + 1]!,
  write(s, value) {
    const steps = value - s.mode.dials[index + 1]!
    const dials = s.mode.dials.map((d, i) => (i === index + 1 ? value : d)) as unknown as SoundState['mode']['dials']
    const dial = SYNTH_DIALS[s.mode.synthPage][index]!
    const next = dial.turn({ ...s, mode: { ...s.mode, dials } }, steps)
    return say(next, `${tag(s)} ${dial.label}: ${dial.value(next)}`)
  },
})

export function synthBindings(): Record<string, Binding> {
  return {
    'synth-on': sectionPower('synth'),
    'synth-a-on': layerButton('synth', 0),
    'synth-b-on': layerButton('synth', 1),
    'synth-c-on': layerButton('synth', 2),
    'synth-a-level': layerFader('synth', 0),
    'synth-b-level': layerFader('synth', 1),
    'synth-c-level': layerFader('synth', 2),
    'synth-octave-down': octave('synth', -1),
    'synth-octave-up': octave('synth', 1),
    'synth-dial-1': displayDial(0),
    'synth-dial-2': displayDial(1),
    'synth-dial-3': displayDial(2),
    // Analog is the only mode: Samples and Extern are not offered.
    'synth-mode': {
      read: () => 1,
      press: (s) => say(s, 'Analog mode only: Samples and Extern are not supported'),
    },

    'synth-waveform': onDown(
      (s) => setWave(s, cycle(WAVEFORMS.length, layer(s).wave)),
      (s) => {
        const { on, level, octave: shift, zone } = layer(s)
        const init = { ...synthLayer(on, level), octave: shift, zone }
        return say(patchSynth(s, init), `${tag(s)} sound initialized`)
      },
    ),
    'synth-osc-pitch': {
      read: (s) => Number(s.mode.synthPage === 'osc'),
      press: (s) => say(onPage(s, 'osc'), `${tag(s)} oscillator: dials set wave, coarse, fine pitch`),
      shift(s) {
        const toPitch = !layer(s).oscEnv.toPitch
        return say(patchSynthPart(s, 'oscEnv', { toPitch }), `${tag(s)} envelope to ${toPitch ? 'pitch' : 'Osc Ctrl'}`)
      },
    },
    'synth-osc-envelope': envelopeButton('oscEnv', 'oscillator envelope', velocitySwitch('oscEnv', 'oscillator envelope')),
    'synth-filter-envelope': envelopeButton('filterEnv', 'filter envelope', velocitySwitch('filter', 'filter')),
    'synth-amp-envelope': envelopeButton('ampEnv', 'amp envelope', (s) => {
      const velocity = cycle(4, layer(s).amp.velocity)
      return say(patchSynthPart(s, 'amp', { velocity }), `${tag(s)} amp velocity ${['Off', '1', '2', '3'][velocity]}`)
    }),
    'synth-osc-control': {
      read: (s) => layer(s).oscCtrl,
      write(s, oscCtrl) {
        const pure = WAVE_CATEGORY[WAVEFORMS[layer(s).wave]!] === 'Pure'
        return say(patchSynth(s, { oscCtrl }), `${tag(s)} Osc Ctrl ${oscCtrl.toFixed(1)}${pure ? ' (no effect on Pure waves)' : ''}`)
      },
    },
    'synth-osc-env-amount': knob('oscEnv', 'amount', 'oscillator envelope amount', (v) => v.toFixed(1)),
    'synth-filter-env-amount': knob('filter', 'envAmount', 'filter envelope amount', (v) => v.toFixed(1)),
    'synth-filter-frequency': knob('filter', 'freq', 'filter frequency', (v) => map.hertz(cutoffHz(v))),
    'synth-filter-resonance': knob('filter', 'res', 'resonance', map.percent),
    'synth-filter-type': stepper('filter', 'type', FILTER_TYPES, 'filter', 'filter'),
    'synth-filter-on': switcher('filter', 'on', 'filter', 'filter'),

    'synth-lfo-wave': stepper('lfo', 'wave', LFO_WAVES, 'LFO'),
    'synth-lfo-destination': {
      read: (s) => layer(s).lfo.destination,
      press(s) {
        const destination = layer(s).lfo.destination + 1 >= LFO_DESTINATIONS.length ? -1 : layer(s).lfo.destination + 1
        return say(patchSynthPart(s, 'lfo', { destination }), `${tag(s)} LFO to ${LFO_DESTINATIONS[destination] ?? 'nothing (off)'}`)
      },
    },
    'synth-lfo-amount': knob('lfo', 'amount', 'LFO amount', map.percent),
    'synth-lfo-rate': {
      ...knob('lfo', 'rate', 'LFO rate', (v, s) => (layer(s).lfo.sync ? divisionFor(v).name : map.hertz(map.lfoHz(v)))),
      shift(s) {
        const sync = !layer(s).lfo.sync
        return say(patchSynthPart(s, 'lfo', { sync }), `${tag(s)} LFO ${sync ? 'follows the master clock' : 'free'}`)
      },
    },

    'synth-voice-mode': {
      ...stepper('voice', 'mode', VOICE_MODES, 'voice'),
      shift(s) {
        const priority = cycle(PRIORITIES.length, layer(s).voice.priority)
        return say(patchSynthPart(s, 'voice', { priority }), `${tag(s)} note priority ${PRIORITIES[priority]}`)
      },
    },
    'synth-glide': knob('voice', 'glide', 'glide', map.percent),
    'synth-unison': stepper('voice', 'unison', UNISON, 'unison'),
    'synth-vibrato': {
      read: (s) => layer(s).voice.vibrato,
      press(s) {
        const vibrato = VIBRATO_ORDER[cycle(VIBRATO_ORDER.length, VIBRATO_ORDER.indexOf(layer(s).voice.vibrato))]!
        return say(patchSynthPart(s, 'voice', { vibrato }), `${tag(s)} vibrato: ${VIBRATO_MODES[vibrato]}`)
      },
    },
    'synth-vibrato-menu': onDown((s) => say(onPage(s, 'vibrato'), `${tag(s)} vibrato: dials set rate and amount`)),

    'synth-arp-run': {
      ...switcher('arp', 'run', 'arpeggiator'),
      // KB SYNC: whether a new chord restarts the clock.
      shift(s) {
        const keyboardSync = !s.clock.keyboardSync
        return say({ ...s, clock: { ...s.clock, keyboardSync } }, `Keyboard sync ${keyboardSync ? 'on' : 'off'}`)
      },
    },
    'synth-kb-hold': switcher('arp', 'hold', 'keyboard hold'),
    'synth-arp-mode': stepper('arp', 'mode', ARP_MODES, 'arpeggiator mode', 'arp'),
    'synth-arp-menu': onDown((s) => say(onPage(s, 'arp'), `${tag(s)} arpeggiator: dials set direction, mode, range`)),
    'synth-arp-rate': {
      ...knob('arp', 'rate', 'arp rate', (v, s) => (layer(s).arp.sync ? divisionFor(v).name : `${Math.round(arpBpm(v))} BPM`)),
      shift(s) {
        const sync = !layer(s).arp.sync
        return say(patchSynthPart(s, 'arp', { sync }), `${tag(s)} arpeggiator ${sync ? 'follows the master clock' : 'free'}`)
      },
    },
    'synth-arp-range': knob('arp', 'range', 'arp range', (v, s) =>
      ARP_MODES[layer(s).arp.mode] === 'Gate' ? `gate hardness ${map.percent(v)}` : `${rangeOctaves(v)} octave(s)`,
    ),
  }
}

export const synthLamps: Record<string, Binding> = {
  'synth-fx-focus': flag((s) => s.focus === 'synth'),
  'synth-sustped': flag((s) => s.synth.sustPed),
  'synth-pstick': flag((s) => s.synth.pstick),
  ...Object.fromEntries(
    [0, 1, 2].map((i) => [
      `synth-${'abc'[i]}-focused`,
      flag((s) => s.synth.focus === i && s.synth.layers.filter((l) => l.on).length > 1),
    ]),
  ),
  'synth-arp-sync': flag((s) => layer(s).arp.sync),
  'synth-kb-sync': flag((s) => s.clock.keyboardSync),
  'synth-lfo-sync': flag((s) => layer(s).lfo.sync),
  'synth-to-pitch': flag((s) => layer(s).oscEnv.toPitch),
  'synth-osc-velocity': flag((s) => layer(s).oscEnv.velocity),
  'synth-filter-velocity': flag((s) => layer(s).filter.velocity),
  'synth-amp-velocity-1': flag((s) => [1, 3].includes(layer(s).amp.velocity)),
  'synth-amp-velocity-2': flag((s) => [2, 3].includes(layer(s).amp.velocity)),
  'synth-priority-low': flag((s) => layer(s).voice.priority === 1),
  'synth-priority-high': flag((s) => layer(s).voice.priority === 2),
  'synth-arp-menu': flag((s) => s.mode.synthPage === 'arp'),
  'synth-vibrato-menu': flag((s) => s.mode.synthPage === 'vibrato'),
}
