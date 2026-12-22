import type { RotaryState } from '../../state/sound'
import { Kit, connect, glide, type Build, type Clock } from '../graph'
import { overdrive } from './dynamics'

/** Turns per second, and how long each rotor takes to follow a speed change. The drum is the heavy one. */
const HORN = { slow: 0.8, fast: 6.7, tau: 0.45 }
const DRUM = { slow: 0.67, fast: 5.7, tau: 1.5 }
/** `blend` places the speed anywhere between slow (or standing still) and fast; the switch is either end. */
const speed = (rotor: typeof HORN, { fast, stopMode, blend = Number(fast) }: RotaryState) => {
  const slow = stopMode ? 0 : rotor.slow
  return slow + (rotor.fast - slow) * blend
}

/**
 * The one rotary speaker. Its two rotors, their speed and the drive setting are shared by everything routed
 * here. Each routed layer runs through a lane of its own that those rotors turn, which is what lets the
 * layer's fader stay behind the rotary, as the signal order requires.
 */
export class Rotary {
  private motion: { kit: Kit; horn: OscillatorNode[]; drum: OscillatorNode[] } | null = null
  private readonly lanes = new Set<Kit>()

  constructor(private readonly context: BaseAudioContext, private readonly clock: Clock, private state: RotaryState) {}

  apply(state: RotaryState) {
    if (this.motion && (state.fast !== this.state.fast || state.stopMode !== this.state.stopMode || state.blend !== this.state.blend)) {
      const at = this.clock.now()
      for (const turn of this.motion.horn) glide(turn.frequency, speed(HORN, state), at, HORN.tau)
      for (const turn of this.motion.drum) glide(turn.frequency, speed(DRUM, state), at, DRUM.tau)
    }
    this.state = state
  }

  private rotors() {
    if (!this.motion) {
      const kit = new Kit(this.context, this.clock)
      // Two microphones about a third of a turn apart, and each rotor's distance and direction.
      const turns = (rotor: typeof HORN) => [0, Math.PI / 2, 2.2, 2.2 + Math.PI / 2].map((phase) => kit.lfo(speed(rotor, this.state), phase))
      this.motion = { kit, horn: turns(HORN), drum: turns(DRUM) }
    }
    return this.motion
  }

  readonly lane: Build<RotaryState> = (kit, state) => {
    const { horn, drum } = this.rotors()
    this.lanes.add(kit)
    const dispose = kit.dispose.bind(kit)
    kit.dispose = () => {
      dispose()
      this.lanes.delete(kit)
      if (this.lanes.size === 0) { this.motion?.kit.dispose(); this.motion = null }
    }
    const input = kit.mono()
    const output = kit.gain(0.5)
    const drive = overdrive(kit, state.drive, { name: 'rotary', knee: 0.3, bias: 0.1, gain: 1.2 })
    const [above, below] = [kit.filter('highpass', 800, -3), kit.filter('lowpass', 800, -3)]
    const horned = kit.filter('peaking', 2200, 0.8, 4)
    connect(input, drive.input)
    connect(drive.output, above, horned)
    connect(drive.output, below)
    const rotor = (from: AudioNode, turns: OscillatorNode[], doppler: number, base: number, swell: number, width: number, polarity: number) => {
      for (const side of [0, 1]) {
        const line = kit.delay(base)
        kit.modulate(turns[side * 2]!, line.delayTime, doppler)
        const level = kit.gain(polarity * (1 - swell))
        kit.modulate(turns[side * 2 + 1]!, level.gain, polarity * swell)
        connect(from, line, level, kit.pan(side ? width : -width), output)
      }
    }
    const treble = kit.filter('lowpass', 7000, 0)
    horned.connect(treble)
    rotor(treble, horn, 0.00032, 0.0012, 0.34, 0.85, -1)
    rotor(below, drum, 0.00012, 0.0009, 0.2, 0.45, 1)
    return { input, output, update: (next) => drive.update(next.drive) }
  }
  /** Lanes in existence, for checking that nothing is left behind. */
  get size() { return this.lanes.size }
}
