import { midHz, type AmpType, type FxChain } from '../../state/sound'
import { connect, curve, glide, preset, type Build, type Kit } from '../graph'

type Amp = FxChain['amp']

/** Clean up to a point, then rounding off: the louder it is driven, the more of the wave is rounded. */
const saturate = (knee: number) => (x: number) => {
  const level = Math.abs(x)
  return level <= knee ? x : Math.sign(x) * (knee + (1 - knee) * Math.tanh((level - knee) / (1 - knee)))
}
const RANGE = 12
/** Overdrive. `drive` 0 to 10 sets how far the signal is pushed; the output is brought back to a similar level. */
export function overdrive(kit: Kit, drive: number, voice: { name: string; knee: number; bias: number; gain: number }) {
  const push = (d: number) => voice.gain * (1 + 34 * (d / 10) ** 2)
  const level = (d: number) => push(d) ** -0.6
  const shape = saturate(voice.knee)
  const before = kit.gain(push(drive) / RANGE)
  const shaper = kit.shaper(curve(`drive-${voice.name}`, (x) => shape(x * RANGE + voice.bias) - shape(voice.bias), 16385))
  const after = kit.gain(level(drive))
  // An uneven curve leaves an offset that follows the signal; take it out again.
  const settle = kit.filter('highpass', 18, -3)
  connect(before, shaper, settle, after)
  return { input: before, output: after, update(next: number) {
    glide(before.gain, push(next) / RANGE, kit.clock.now())
    glide(after.gain, level(next), kit.clock.now())
  } }
}

/** Amplifier and speaker colours: what is boosted before the tubes, and what the cabinet does afterwards. */
const AMPS: Record<'Twin' | 'JC' | 'Small', { voice: Parameters<typeof overdrive>[2]; before(kit: Kit): AudioNode[]; cabinet(kit: Kit): AudioNode[]; level: number }> = {
  Twin: {
    voice: { name: 'twin', knee: 0.25, bias: 0.12, gain: 1.6 }, level: 0.8,
    before: (kit) => [kit.filter('highshelf', 1800, 0, 7), kit.filter('peaking', 420, 0.8, -4)],
    cabinet: (kit) => [kit.filter('highpass', 75, 0), kit.filter('peaking', 130, 1, 3), kit.filter('peaking', 2900, 1.1, 5), kit.filter('lowpass', 5600, 1)],
  },
  JC: {
    voice: { name: 'jc', knee: 0.7, bias: 0, gain: 1.1 }, level: 0.95,
    before: (kit) => [kit.filter('highshelf', 3200, 0, 10)],
    cabinet: (kit) => [kit.filter('highpass', 110, 0), kit.filter('peaking', 700, 0.9, -5), kit.filter('peaking', 4600, 1.2, 4), kit.filter('lowpass', 9500, 0)],
  },
  Small: {
    voice: { name: 'small', knee: 0.12, bias: 0.25, gain: 3 }, level: 0.62,
    before: (kit) => [kit.filter('highpass', 200, 0)],
    cabinet: (kit) => [kit.filter('highpass', 270, 2), kit.filter('peaking', 1150, 1.3, 8), kit.filter('lowpass', 3300, 2), kit.filter('lowpass', 4200, 0)],
  },
}
const TUBE = { name: 'tube', knee: 0.45, bias: 0.05, gain: 1 }

/** Three-band EQ, overdrive, and then an amplifier, a 24 dB filter, or nothing. */
const amp = (type: AmpType): Build<Amp> => (kit, settings) => {
  const filterType = type === 'LP24 Filter' ? 'lowpass' : type === 'HP24 Filter' ? 'highpass' : null
  const model = type === 'Twin' || type === 'JC' || type === 'Small' ? AMPS[type] : null
  const bass = kit.filter('lowshelf', 100, 0, settings.bass)
  const treble = kit.filter('highshelf', 4000, 0, settings.treble)
  const drive = overdrive(kit, settings.drive, model?.voice ?? TUBE)
  const output = kit.gain(model?.level ?? 1)

  // With a filter selected the Mid knobs become cutoff and resonance.
  const resonance = (mid: number) => 2.3 + ((mid + 15) / 30) * 20
  const trim = (mid: number) => 1 - 0.4 * ((mid + 15) / 30)
  const mid = filterType ? null : kit.filter('peaking', midHz(settings.freq), 0.9, settings.mid)
  const steep = filterType && { gentle: kit.filter(filterType, midHz(settings.freq), -5.3), sharp: kit.filter(filterType, midHz(settings.freq), resonance(settings.mid)), trim: kit.gain(trim(settings.mid)) }

  connect(bass, ...(mid ? [mid] : []), treble, ...(model?.before(kit) ?? []), drive.input)
  connect(drive.output, ...(model?.cabinet(kit) ?? []), ...(steep ? [steep.gentle, steep.sharp, steep.trim] : []), output)
  return { input: bass, output, update(next) {
    const at = kit.clock.now()
    glide(bass.gain, next.bass, at)
    glide(treble.gain, next.treble, at)
    drive.update(next.drive)
    if (mid) {
      glide(mid.gain, next.mid, at)
      glide(mid.frequency, midHz(next.freq), at)
    }
    if (steep) {
      for (const stage of [steep.gentle, steep.sharp]) glide(stage.frequency, midHz(next.freq), at)
      glide(steep.sharp.Q, resonance(next.mid), at)
      glide(steep.trim.gain, trim(next.mid), at)
    }
  } }
}
export const AMP: Record<AmpType, Build<Amp>> = {
  'EQ only': amp('EQ only'), Twin: amp('Twin'), JC: amp('JC'), Small: amp('Small'),
  // The send itself is the rotary slot at the end of the chain; here it is the plain EQ and drive.
  'To Rotary': amp('EQ only'), 'LP24 Filter': amp('LP24 Filter'), 'HP24 Filter': amp('HP24 Filter'),
}

/** Turns loud down and, through the node's own make-up gain, quiet up. */
export const compressor: Build<FxChain['comp']> = (kit, settings) => {
  const node = kit.add(kit.context.createDynamicsCompressor())
  const targets = ({ amount, fast }: FxChain['comp']) => [
    [node.threshold, -6 - 3.6 * amount], [node.ratio, 1 + 1.4 * amount], [node.knee, 8],
    [node.attack, fast ? 0.001 : 0.006], [node.release, fast ? 0.045 : 0.32],
  ] as const
  for (const [param, value] of targets(settings)) preset(param, value, kit.clock.now())
  return { input: node, output: node, update(next) {
    for (const [param, value] of targets(next)) glide(param, value, kit.clock.now())
  } }
}
