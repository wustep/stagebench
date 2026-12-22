import { UNIT_ORDER, reachesRotary, type ChainId, type FxChain, type SoundState, type UnitId } from '../state/sound'
import { delayUnit } from './effects/delay'
import { AMP, compressor } from './effects/dynamics'
import { MOD1, MOD2 } from './effects/modulation'
import { reverb } from './effects/reverb'
import type { Rotary } from './effects/rotary'
import { Slot, type Clock } from './graph'

/** One of the six effect chains, in the documented order: the units, then the rotary speaker. */
export class EffectChain {
  readonly input: AudioNode
  readonly output: AudioNode
  private readonly slots: Record<UnitId, Slot<never>>
  private readonly rotarySlot: Slot<SoundState['rotary']>

  constructor(context: BaseAudioContext, clock: Clock, private readonly rotary: Rotary, private readonly id: ChainId, private state: SoundState) {
    this.slots = Object.fromEntries(UNIT_ORDER.map((unit) => [unit, new Slot(context, clock)])) as unknown as Record<UnitId, Slot<never>>
    this.rotarySlot = new Slot(context, clock)
    const path = [...UNIT_ORDER.map((unit) => this.slots[unit]), this.rotarySlot]
    path.reduce((from, to) => { from.output.connect(to.input); return to })
    this.input = path[0]!.input
    this.output = this.rotarySlot.output
    this.update()
  }

  apply(state: SoundState) {
    const before = this.state
    this.state = state
    if (state.fx.chains[this.id] !== before.fx.chains[this.id] || state.fx.on !== before.fx.on || state.rotary !== before.rotary || state.clock !== before.clock) this.update()
  }

  private update() {
    const { slots } = this
    const { clock, fx: { on, chains } } = this.state
    const chain = chains[this.id]
    const key = <U extends UnitId>(unit: U, name: string) => (on && chain[unit].on ? name : null)
    ;(slots.mod1 as Slot<{ mod1: FxChain['mod1']; clock: number }>).apply(key('mod1', chain.mod1.type), MOD1[chain.mod1.type], { mod1: chain.mod1, clock })
    ;(slots.mod2 as Slot<FxChain['mod2']>).apply(key('mod2', chain.mod2.type), MOD2[chain.mod2.type], chain.mod2)
    ;(slots.delay as Slot<{ delay: FxChain['delay']; clock: number }>).apply(key('delay', 'delay'), delayUnit, { delay: chain.delay, clock })
    ;(slots.amp as Slot<FxChain['amp']>).apply(key('amp', chain.amp.type), AMP[chain.amp.type], chain.amp)
    ;(slots.comp as Slot<FxChain['comp']>).apply(key('comp', 'comp'), compressor, chain.comp)
    ;(slots.reverb as Slot<FxChain['reverb']>).apply(key('reverb', chain.reverb.type), reverb(chain.reverb.type), chain.reverb)
    this.rotarySlot.apply(reachesRotary(this.state, this.id) ? 'rotary' : null, this.rotary.lane, this.state.rotary)
  }

  /** Effect processors in existence, including ones fading out. */
  get processors() { return UNIT_ORDER.reduce((sum, unit) => sum + this.slots[unit].size, this.rotarySlot.size) }
  dispose() { for (const slot of [...Object.values(this.slots), this.rotarySlot]) slot.dispose() }
}
