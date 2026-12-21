/** Echo with feedback, a filter inside the loop, and optional ping-pong. */
import { type Chain, DELAY_FILTERS } from '../../state/sound'
import { delayFeedback, delaySeconds } from '../mapping'
import { rack, ramp } from './rack'

type Settings = Chain['delay']

export function buildDelay(context: BaseAudioContext, settings: Settings) {
  const r = rack(context)
  const input = r.gain()
  const output = r.gain()
  const dry = r.gain()
  const wet = r.gain()
  input.connect(dry)
  dry.connect(output)
  wet.connect(output)

  /**
   * delay -> filter -> (heard, and fed back): the n-th repeat has been through
   * the filter n times, while the dry path never touches it.
   */
  const line = () => {
    const delay = r.delay(delaySeconds(settings.tempo), 2)
    const filter = r.filter('allpass', 1000, 0.7)
    const feedback = r.gain(0)
    delay.connect(filter)
    filter.connect(feedback)
    return { delay, filter, feedback }
  }

  const lines = settings.pingPong ? [line(), line()] : [line()]
  if (settings.pingPong) {
    const [left, right] = lines as [ReturnType<typeof line>, ReturnType<typeof line>]
    const merger = r.keep(context.createChannelMerger(2))
    input.connect(left.delay)
    left.filter.connect(merger, 0, 0)
    right.filter.connect(merger, 0, 1)
    merger.connect(wet)
    left.feedback.connect(right.delay)
    right.feedback.connect(left.delay)
  } else {
    const [only] = lines as [ReturnType<typeof line>]
    input.connect(only.delay)
    only.filter.connect(wet)
    only.feedback.connect(only.delay)
  }

  let filterKind = -1
  const update = (s: Settings) => {
    const mix = s.mix / 10
    ramp(context, dry.gain, Math.cos((mix * Math.PI) / 2))
    ramp(context, wet.gain, Math.sin((mix * Math.PI) / 2))
    const kind = DELAY_FILTERS[s.filter]!
    for (const { delay, filter, feedback } of lines) {
      ramp(context, delay.delayTime, delaySeconds(s.tempo), 0.03)
      ramp(context, feedback.gain, delayFeedback(s.feedback))
      if (filterKind !== s.filter) {
        filter.type = kind === 'LP' ? 'lowpass' : kind === 'HP' ? 'highpass' : kind === 'BP' ? 'bandpass' : 'allpass'
        // Low- and high-pass Q is in dB: -3 adds no gain around the loop.
        const q = kind === 'BP' ? 0.8 : kind === 'Off' ? 0.7 : -3
        filter.Q.value = q
        filter.frequency.value = kind === 'LP' ? 1800 : kind === 'HP' ? 900 : 1100
      }
    }
    filterKind = s.filter
  }
  update(settings)
  return { input, output, update, dispose: r.dispose }
}
