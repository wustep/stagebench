/** The shared rotary speaker: drive, then a treble horn and a bass rotor. */
import type { SoundState } from '../../state/sound'
import { curve, rack, ramp } from './rack'

type Settings = SoundState['rotary']

/** A morph gives `amount`: the speed part way from slow (or stop) to fast. */
export const rotorSpeeds = ({ fast, stopMode, amount }: Pick<Settings, 'fast' | 'stopMode' | 'amount'>) => {
  const position = amount ?? Number(fast)
  const slow = stopMode ? { horn: 0, bass: 0 } : { horn: 0.83, bass: 0.67 }
  return { horn: slow.horn + (6.7 - slow.horn) * position, bass: slow.bass + (5.8 - slow.bass) * position }
}

export function buildRotary(context: BaseAudioContext, settings: Settings) {
  const r = rack(context)
  const input = r.gain()
  const output = r.gain()
  const pre = r.gain()
  const tube = r.shaper(curve((x) => Math.tanh(8 * x)))
  const post = r.gain()
  input.connect(pre)
  pre.connect(tube)
  tube.connect(post)

  const speeds = rotorSpeeds(settings)
  const horn = r.lfo(speeds.horn)
  const hornQuarter = r.lfo(speeds.horn, 'sine', 0.25)
  const bass = r.lfo(speeds.bass)

  const lows = r.filter('lowpass', 800, -3)
  const highs = r.filter('highpass', 800, -3)
  post.connect(lows)
  post.connect(highs)

  const drum = r.gain(0.85)
  lows.connect(drum)
  r.modulate(bass, drum.gain, 0.15)
  drum.connect(output)

  // Two microphones a quarter turn apart: Doppler shift and level.
  const merger = r.keep(context.createChannelMerger(2))
  ;[horn, hornQuarter].forEach((lfo, channel) => {
    const doppler = r.delay(0.0016, 0.02)
    r.modulate(lfo, doppler.delayTime, 0.0007)
    const level = r.gain(0.75)
    r.modulate(lfo, level.gain, 0.3)
    highs.connect(doppler)
    doppler.connect(level)
    level.connect(merger, 0, channel)
  })
  merger.connect(output)

  const update = (s: Settings) => {
    const k = 1 + (s.drive / 10) ** 1.5 * 25
    ramp(context, pre.gain, k / 8)
    ramp(context, post.gain, k ** -0.7)
    const next = rotorSpeeds(s)
    // The light horn gets up to speed well before the heavy bass rotor.
    ramp(context, horn.frequency, next.horn, 0.5)
    ramp(context, hornQuarter.frequency, next.horn, 0.5)
    ramp(context, bass.frequency, next.bass, 1.4)
  }
  update(settings)
  return { input, output, update, dispose: r.dispose }
}
