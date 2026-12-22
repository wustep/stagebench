import {
  choice, fixed, hertz, knob, lamp, layerButton, layerLamp, leftOut, levelFader, octaveButton, second, toggle, zoneLamps, type Binding,
} from './bindingKit'
import { editDesk } from './programs'
import { MOD_DIVISIONS, divisionAt, type SoundState } from './sound'
import {
  ARP_DIVISIONS, ARP_MODES, DIRECTIONS, DRIVE, ENV_STEPS, FILTER_TYPES, FM_PARTIALS, LFO_DESTINATIONS, LFO_WAVES, OSC_CTRL, PRIORITIES, TRACKING, VIBRATO_DELAYS,
  VIBRATO_MODES, VIBRATO_OFFERED, VOICE_MODES, WAVES, WAVE_CATEGORIES, arpBpm, attackSeconds, categoryOf, cutoffHz, decaySeconds, editSynth, editSynthGroup,
  editSynthLayer, glideSeconds, lfoHz, plainSynth, rangeSemitones, releaseSeconds, type Envelope, type Quarter, type SynthPage, type WaveName,
} from './synth'

const focused = ({ synth }: SoundState) => synth.layers[synth.focus]

// ---- the display and its dials -----------------------------------------------------------------------

/** One of the three dials on the page that is showing. */
export interface SoftDial { label: string; max: number; min?: number; get(state: SoundState): number; set(state: SoundState, value: number): SoundState; text(state: SoundState): string }

const named = (label: string, names: readonly string[], get: SoftDial['get'], set: SoftDial['set']): SoftDial => ({
  label, max: names.length - 1, get, set, text: (state) => names[get(state)]!,
})
export const seconds = (value: number) => (value === Infinity ? 'Sustain' : value < 1 ? `${Math.max(1, Math.round(value * 1000))} ms` : `${value.toFixed(1)} s`)
const envelope = (group: 'oscEnv' | 'filterEnv' | 'ampEnv'): SoftDial[] => ([['attack', attackSeconds], ['decay', decaySeconds], ['release', releaseSeconds]] as const).map(([key, time]) => ({
  label: key.toUpperCase(), max: ENV_STEPS, get: (state) => focused(state)[group][key],
  set: (state, value) => editSynthGroup(state, group, { [key]: value } as Partial<Envelope>), text: (state) => seconds(time(focused(state)[group][key])),
}))
const setWave = (state: SoundState, wave: WaveName) => editSynthLayer(state, { wave })
const ANALOG = WAVE_CATEGORIES.slice(0, 4)
const TYPE = named('TYPE', ['Analog', 'FM-H'], (state) => Number(categoryOf(focused(state).wave) === 'FM-H'), (state, value) => setWave(state, value ? 'FM 2-op' : 'Saw'))
const CATEGORY = named('CAT', ANALOG, (state) => ANALOG.indexOf(categoryOf(focused(state).wave)), (state, value) => setWave(state, WAVES[ANALOG[value]!][0]))
const PARTIAL = named('PARTIAL', FM_PARTIALS.map(String), (state) => focused(state).partial, (state, partial) => editSynthLayer(state, { partial }))
const waveDial = (state: SoundState): SoftDial => {
  const names = WAVES[categoryOf(focused(state).wave)] as readonly WaveName[]
  return named('WAVE', names, (now) => names.indexOf(focused(now).wave), (now, value) => setWave(now, names[value]!))
}
const plus = (value: number) => `${value > 0 ? '+' : ''}${value}`

export function softDials(state: SoundState): ReadonlyArray<SoftDial | null> {
  switch (state.desk.synthPage) {
    case 'waveform': return categoryOf(focused(state).wave) === 'FM-H' ? [TYPE, null, PARTIAL] : [TYPE, CATEGORY, waveDial(state)]
    case 'pitch': return [
      { label: 'PITCH', min: -24, max: 24, get: (now) => focused(now).coarse, set: (now, coarse) => editSynthLayer(now, { coarse }), text: (now) => `${plus(focused(now).coarse)} st` },
      { label: 'FINE', min: -50, max: 50, get: (now) => focused(now).fine, set: (now, fine) => editSynthLayer(now, { fine }), text: (now) => `${plus(focused(now).fine)} ct` }, null,
    ]
    case 'oscEnv': case 'filterEnv': case 'ampEnv': return envelope(state.desk.synthPage)
    case 'filter': return [
      named('TYPE', FILTER_TYPES, (now) => FILTER_TYPES.indexOf(focused(now).filter.type), (now, value) => editSynthGroup(now, 'filter', { type: FILTER_TYPES[value]! })),
      named('KBD TRK', TRACKING, (now) => focused(now).filter.tracking, (now, value) => editSynthGroup(now, 'filter', { tracking: value as Quarter })),
      named('DRIVE', DRIVE, (now) => focused(now).filter.drive, (now, value) => editSynthGroup(now, 'filter', { drive: value as Quarter })),
    ]
    case 'lfo': return [named('WAVE', LFO_WAVES, (now) => LFO_WAVES.indexOf(focused(now).lfo.wave), (now, value) => editSynthGroup(now, 'lfo', { wave: LFO_WAVES[value]! })), null, null]
    case 'arp': return [null, named('DIRECTION', DIRECTIONS, (now) => DIRECTIONS.indexOf(focused(now).arp.direction), (now, value) => editSynthGroup(now, 'arp', { direction: DIRECTIONS[value]! })), null]
    case 'vibrato': return [
      { label: 'RATE', max: 60, get: (now) => Math.round((focused(now).vibrato.rate - 2) * 10), set: (now, value) => editSynthGroup(now, 'vibrato', { rate: 2 + value / 10 }), text: (now) => `${fixed(focused(now).vibrato.rate)} Hz` },
      { label: 'AMOUNT', max: 10, get: (now) => focused(now).vibrato.amount, set: (now, amount) => editSynthGroup(now, 'vibrato', { amount }), text: (now) => String(focused(now).vibrato.amount) },
      named('DLY TIME', VIBRATO_DELAYS.map((time) => `${time} s`), (now) => focused(now).vibrato.delay, (now, delay) => editSynthGroup(now, 'vibrato', { delay })),
    ]
  }
}
const softDial = (index: number): Binding => ({
  get: (state) => softDials(state)[index]?.get(state) ?? 0,
  set: (state, value) => {
    const dial = softDials(state)[index]
    return dial ? dial.set(state, Math.min(dial.max, Math.max(dial.min ?? 0, value))) : state
  },
  describe: (state) => { const dial = softDials(state)[index]; return dial ? dial.text(state) : 'Not used on this page' },
})

// ---- the panel -----------------------------------------------------------------------------------------

/** A red-framed button: opens its page in the Synth display. */
const pageButton = (page: SynthPage, extra: Partial<Binding> = {}): Binding => ({
  get: ({ desk }) => Number(desk.synthPage === page), press: (state) => editDesk(state, { synthPage: page }),
  describe: ({ desk }) => (desk.synthPage === page ? 'Shown in the display' : 'Press to show'), ...extra,
})
const syncTurn = (group: 'lfo' | 'arp') => ({ shiftTurn: (state: SoundState, up: boolean) => editSynthGroup(state, group, { sync: up }) })

export const synth: Record<string, Binding> = {
  'synth.section-on': toggle(({ synth: { on } }) => on, (state, on) => editSynth(state, { on })),
  'synth.layer-a-level': levelFader('synthA'), 'synth.layer-b-level': levelFader('synthB'), 'synth.layer-c-level': levelFader('synthC'),
  'synth.layer-a-on': layerButton('synthA', (state) => editSynth(state, { sustPed: !state.synth.sustPed })),
  'synth.layer-b-on': layerButton('synthB', (state) => editSynth(state, { pitchStick: !state.synth.pitchStick })),
  'synth.layer-c-on': layerButton('synthC', (state) => state),
  'synth.octave-down': octaveButton('synth', -1), 'synth.octave-up': octaveButton('synth', 1),
  'synth.kb-hold': toggle(({ synth: { kbHold } }) => kbHold, (state, kbHold) => editSynth(state, { kbHold }), leftOut),
  'synth.soft-dial-1': softDial(0), 'synth.soft-dial-2': softDial(1), 'synth.soft-dial-3': softDial(2),

  'synth.waveform': pageButton('waveform', { shiftPress: (state) => editSynthLayer(state, plainSynth(focused(state))) }),
  'synth.osc-pitch': pageButton('pitch', second((state) => editSynthGroup(state, 'oscEnv', { toPitch: !focused(state).oscEnv.toPitch }))),
  'synth.osc-control': knob((state) => focused(state).oscCtrl, (state, oscCtrl) => editSynthLayer(state, { oscCtrl }), (state) => {
    const effect = OSC_CTRL[categoryOf(focused(state).wave)]
    return `${effect === 'No effect' ? '' : `${effect} `}${fixed(focused(state).oscCtrl)}${effect === 'No effect' ? `, no effect on ${focused(state).wave}` : ''}`
  }),
  'synth.osc-envelope': pageButton('oscEnv', second((state) => editSynthGroup(state, 'oscEnv', { velocity: !focused(state).oscEnv.velocity }))),
  'synth.osc-envelope-amount': knob((state) => focused(state).oscEnv.amount, (state, amount) => editSynthGroup(state, 'oscEnv', { amount }),
    (state) => `${plus(Number(fixed(focused(state).oscEnv.amount)))} to ${focused(state).oscEnv.toPitch ? 'pitch' : 'Osc Ctrl'}`),

  'synth.lfo-waveform': pageButton('lfo', leftOut),
  'synth.lfo-destination': choice(LFO_DESTINATIONS, (state) => focused(state).lfo.destination, (state, destination) => editSynthGroup(state, 'lfo', { destination })),
  'synth.lfo-mod-amount': knob((state) => focused(state).lfo.amount, (state, amount) => editSynthGroup(state, 'lfo', { amount })),
  'synth.lfo-rate': { ...knob((state) => focused(state).lfo.rate, (state, rate) => editSynthGroup(state, 'lfo', { rate }), (state) => {
    const { sync, rate } = focused(state).lfo
    return sync ? `${divisionAt(MOD_DIVISIONS, rate)[0]} at ${state.clock} BPM` : `${lfoHz(rate) < 10 ? lfoHz(rate).toFixed(2) : lfoHz(rate).toFixed(1)} Hz`
  }), ...syncTurn('lfo') },

  'synth.filter-on': toggle((state) => focused(state).filter.on, (state, on) => editSynthGroup(state, 'filter', { on })),
  'synth.filter-type': pageButton('filter', leftOut),
  'synth.filter-envelope': pageButton('filterEnv', second((state) => editSynthGroup(state, 'filterEnv', { velocity: !focused(state).filterEnv.velocity }))),
  'synth.filter-envelope-amount': knob((state) => focused(state).filterEnv.amount, (state, amount) => editSynthGroup(state, 'filterEnv', { amount })),
  'synth.filter-frequency': knob((state) => focused(state).filter.freq, (state, freq) => editSynthGroup(state, 'filter', { freq }), (state) => hertz(cutoffHz(focused(state).filter.freq))),
  'synth.filter-resonance': knob((state) => focused(state).filter.res, (state, res) => editSynthGroup(state, 'filter', { res })),
  'synth.amp-envelope': pageButton('ampEnv', second((state) => editSynthGroup(state, 'ampEnv', { velocity: ((focused(state).ampEnv.velocity + 1) % 4) as Quarter }))),

  'synth.voice-mode': {
    ...choice(VOICE_MODES, (state) => focused(state).voice.mode, (state, mode) => editSynthGroup(state, 'voice', { mode })),
    ...second((state) => editSynthGroup(state, 'voice', { priority: PRIORITIES[(PRIORITIES.indexOf(focused(state).voice.priority) + 1) % 3]! })),
    describe: (state) => { const { mode, priority } = focused(state).voice; return `${mode}${priority === 'Off' ? '' : `, ${priority.toLowerCase()} note first`}` },
  },
  'synth.glide': knob((state) => focused(state).voice.glide, (state, glide) => editSynthGroup(state, 'voice', { glide }), (state) => {
    const time = glideSeconds(focused(state).voice.glide)
    return `${time === 0 ? 'Off' : `${seconds(time)} per octave`}${focused(state).voice.mode === 'Poly' ? ', mono and legato only' : ''}`
  }),
  'synth.unison': { ...choice(['Off', '1', '2', '3'], (state) => String(focused(state).voice.unison || 'Off'), (state, name) => editSynthGroup(state, 'voice', { unison: (Number(name) || 0) as Quarter })) },
  'synth.vibrato': {
    get: (state) => VIBRATO_MODES.indexOf(focused(state).vibrato.mode),
    // Pedal and Aftertouch have a lamp but are not offered.
    set: (state, value) => ((VIBRATO_OFFERED as readonly number[]).includes(value) ? editSynthGroup(state, 'vibrato', { mode: VIBRATO_MODES[value]! }) : state),
    press: (state) => {
      const at = (VIBRATO_OFFERED as readonly number[]).indexOf(VIBRATO_MODES.indexOf(focused(state).vibrato.mode))
      return editSynthGroup(state, 'vibrato', { mode: VIBRATO_MODES[VIBRATO_OFFERED[(at + 1) % VIBRATO_OFFERED.length]!]! })
    },
    describe: (state) => focused(state).vibrato.mode,
  },
  'synth.vibrato-menu': pageButton('vibrato'),

  'synth.arp-run': toggle((state) => focused(state).arp.run, (state, run) => editSynthGroup(state, 'arp', { run }), second((state) => editSynthGroup(state, 'arp', { kbSync: !focused(state).arp.kbSync }))),
  'synth.arp-mode': { ...choice(ARP_MODES, (state) => focused(state).arp.mode, (state, mode) => editSynthGroup(state, 'arp', { mode })), ...leftOut },
  'synth.arp-rate': { ...knob((state) => focused(state).arp.rate, (state, rate) => editSynthGroup(state, 'arp', { rate }), (state) => {
    const { sync, rate } = focused(state).arp
    return sync ? `${divisionAt(ARP_DIVISIONS, rate)[0]} at ${state.clock} BPM` : `${arpBpm(rate)} BPM`
  }), ...syncTurn('arp') },
  'synth.arp-range': knob((state) => focused(state).arp.range, (state, range) => editSynthGroup(state, 'arp', { range }), (state) => {
    const { mode, range } = focused(state).arp
    if (mode === 'Gate') return `Hardness ${fixed(range)}`
    const semitones = rangeSemitones(range)
    return semitones === 0 ? 'Played notes only' : `${Math.floor(semitones / 12)} oct ${semitones % 12} st`
  }),
  'synth.arp-menu': pageButton('arp', leftOut),
}

export const synthLamps = {
  'lamp.synth-a': layerLamp('synthA'), 'lamp.synth-b': layerLamp('synthB'), 'lamp.synth-c': layerLamp('synthC'),
  'lamp.synth-sustped': lamp((state) => state.synth.sustPed), 'lamp.synth-pstick': lamp((state) => state.synth.pitchStick),
  'lamp.arp-kb-sync': lamp((state) => focused(state).arp.kbSync), 'lamp.arp-sync': lamp((state) => focused(state).arp.sync),
  'lamp.lfo-sync': lamp((state) => focused(state).lfo.sync),
  'lamp.env-to-pitch': lamp((state) => focused(state).oscEnv.toPitch), 'lamp.osc-env-velocity': lamp((state) => focused(state).oscEnv.velocity),
  'lamp.filter-env-velocity': lamp((state) => focused(state).filterEnv.velocity),
  // Two lamps for four settings: none, 1, 2, both.
  'lamp.amp-velocity-1': lamp((state) => focused(state).ampEnv.velocity % 2 === 1), 'lamp.amp-velocity-2': lamp((state) => focused(state).ampEnv.velocity >= 2),
  'lamp.priority-low': lamp((state) => focused(state).voice.priority === 'Low'), 'lamp.priority-high': lamp((state) => focused(state).voice.priority === 'High'),
  ...zoneLamps('synth'),
}
