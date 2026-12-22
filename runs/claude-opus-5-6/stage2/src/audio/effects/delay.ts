import { delayTimeMs, type DelayFilter, type FxChain } from '../../state/sound'
import { balance, connect, glide, type Build } from '../graph'

export interface DelaySettings { delay: FxChain['delay']; clock: number }
const LONGEST = 4

/**
 * Echo with the filter inside the loop: every repeat passes it once more than the one before, and the dry
 * path never does. Two lines carry the same signal, so a new time fades across instead of bending the pitch.
 */
export const delayUnit: Build<DelaySettings> = (kit, { delay, clock }) => {
  const seconds = (next: DelaySettings) => delayTimeMs(next.delay, next.clock) / 1000
  const feedback = (next: FxChain['delay']) => (next.feedback / 10) * 0.94
  const level = balance(delay.mix / 10)
  const [input, output, dry, wet, loop, tap, filtered, back] = [
    kit.gain(), kit.gain(), kit.gain(level.dry), kit.gain(level.wet), kit.gain(), kit.gain(), kit.gain(), kit.gain(feedback(delay)),
  ]
  connect(input, dry, output)
  connect(filtered, wet, output)

  const lines = [0, 1].map((i) => {
    const line = kit.delay(seconds({ delay, clock }), LONGEST)
    const fade = kit.gain(i === 0 ? 1 : 0)
    connect(loop, line, fade, tap)
    return { line, fade }
  })
  const paths: Record<DelayFilter, readonly AudioNode[]> = {
    Off: [], LP: [kit.filter('lowpass', 1900, -3)], HP: [kit.filter('highpass', 700, -3)],
    BP: [kit.filter('bandpass', 1000, 0.9)],
  }
  const choices = (Object.keys(paths) as DelayFilter[]).map((name) => {
    const gain = kit.gain(name === delay.filter ? 1 : 0)
    connect(tap, ...paths[name], gain, filtered)
    return { name, gain }
  })

  // Ping pong: everything enters on the left and changes sides on each pass.
  const [straight, crossed, sides, swapped] = [
    kit.gain(delay.pingPong ? 0 : 1), kit.gain(delay.pingPong ? 1 : 0),
    kit.add(kit.context.createChannelSplitter(2)), kit.add(kit.context.createChannelMerger(2)),
  ]
  const [plainIn, leftIn] = [kit.gain(delay.pingPong ? 0 : 1), kit.mono(delay.pingPong ? 1 : 0)]
  const toLeft = kit.add(kit.context.createChannelMerger(2))
  connect(input, plainIn, loop)
  connect(input, leftIn)
  leftIn.connect(toLeft, 0, 0)
  toLeft.connect(loop)
  connect(filtered, back)
  connect(back, straight, loop)
  back.connect(sides)
  sides.connect(swapped, 0, 1)
  sides.connect(swapped, 1, 0)
  connect(swapped, crossed, loop)

  let time = seconds({ delay, clock })
  let active = 0
  let busy = false
  let wanted = time
  const retime = () => {
    if (busy || wanted === time) return
    time = wanted
    busy = true
    const at = kit.clock.now()
    active = 1 - active
    lines[active]!.line.delayTime.setValueAtTime(time, at)
    glide(lines[active]!.fade.gain, 1, at + 0.004, 0.01)
    glide(lines[1 - active]!.fade.gain, 0, at + 0.004, 0.01)
    cancel = kit.clock.later(0.08, () => { busy = false; retime() })
  }
  let cancel = () => undefined as void
  const disposeKit = kit.dispose.bind(kit)
  kit.dispose = () => { cancel(); disposeKit() }

  return { input, output, update(next) {
    const at = kit.clock.now()
    wanted = seconds(next)
    retime()
    glide(back.gain, feedback(next.delay), at)
    glide(dry.gain, balance(next.delay.mix / 10).dry, at)
    glide(wet.gain, balance(next.delay.mix / 10).wet, at)
    for (const { name, gain } of choices) glide(gain.gain, name === next.delay.filter ? 1 : 0, at)
    for (const node of [straight, plainIn]) glide(node.gain, next.delay.pingPong ? 0 : 1, at)
    for (const node of [crossed, leftIn]) glide(node.gain, next.delay.pingPong ? 1 : 0, at)
  } }
}
