import { describe, expect, it } from 'vitest'
import { createPanelStore, initialPanelState } from '../src/hardware/panelState'
import { CONTROLS } from '../src/hardware/surface'
import { BINDINGS } from '../src/state/bindings'
import { MODELS, PIANO_TYPES, TIMBRE_CYCLE, modelsOf } from '../src/state/models'
import { AMP_TYPES, DELAY_FILTERS, MOD1_TYPES, MOD2_TYPES, REVERB_TYPES, UNIT_ORDER, delayTimeMs, editTargets, mod1Rate, modelOf, selectedModel } from '../src/state/sound'

function panelAt() {
  let time = 1000
  const panel = createPanelStore({ now: () => time })
  const chain = (id: 'organ' | 'pianoA' | 'pianoB' | 'synthA' | 'synthB' | 'synthC') => panel.sound().fx.chains[id]
  const layer = (id: 'A' | 'B') => panel.sound().piano.layers[id]
  return { panel, chain, layer, wait: (ms: number) => { time += ms } }
}

describe('canonical state', () => {
  it('is where every functional control gets its position, from the first frame on', () => {
    const { panel } = panelAt()
    const start = initialPanelState()
    for (const control of CONTROLS) {
      expect(panel.get(control.id), control.id).toBe(start[control.id])
      if (BINDINGS.has(control.id)) expect(start[control.id], `${control.id} is drawn where the sound is`).toBeCloseTo(control.initial, 2)
    }
  })
  it('gives selectors one position per documented type', () => {
    const states = (id: string) => { const control = CONTROLS.find((each) => each.id === id)!; return 'states' in control ? control.states.length : 0 }
    expect([states('piano.type'), states('effects.mod1-type'), states('effects.mod2-type'), states('effects.amp-type'), states('effects.reverb-type'), states('effects.delay-filter')])
      .toEqual([PIANO_TYPES.length, MOD1_TYPES.length, MOD2_TYPES.length, AMP_TYPES.length, REVERB_TYPES.length, DELAY_FILTERS.length])
    expect(UNIT_ORDER).toEqual(['mod1', 'mod2', 'delay', 'amp', 'comp', 'reverb'])
  })
  it('steps through all six types, remembering the model of each', () => {
    const { panel, layer } = panelAt()
    panel.set('piano.model', 1)
    expect(selectedModel(panel.sound(), 'A')).toBe('electric-grand')
    const seen = PIANO_TYPES.map(() => { const { type } = modelOf(layer('A')); panel.press('piano.type'); return type })
    expect(seen).toEqual([...PIANO_TYPES])
    expect(selectedModel(panel.sound(), 'A')).toBe('electric-grand')
    for (const type of PIANO_TYPES) expect(modelsOf(type).length, type).toBeGreaterThan(0)
    // The dial stops at both ends instead of wrapping or running past the last model.
    panel.set('piano.model', 99)
    expect(panel.get('piano.model')).toBe(1)
    panel.set('piano.model', -5)
    expect(panel.get('piano.model')).toBe(0)
  })
  it('offers each family its own timbres and drops one the next sound does not have', () => {
    const { panel, layer } = panelAt()
    for (const [type, family] of [['Grand', 'acoustic'], ['Electric', 'electric'], ['Clav', 'clav'], ['Misc', 'other']] as const) {
      panel.set('piano.type', PIANO_TYPES.indexOf(type))
      panel.set('piano.timbre', 0)
      const seen = TIMBRE_CYCLE[family].map(() => { const at = layer('A').timbre; panel.press('piano.timbre'); return at })
      expect(seen, type).toEqual(TIMBRE_CYCLE[family])
      expect(layer('A').timbre).toBe(0)
    }
    panel.set('piano.type', PIANO_TYPES.indexOf('Electric'))
    panel.set('piano.timbre', 5)
    panel.set('piano.type', 0)
    expect(panel.describe('piano.timbre')).toBe('Off')
  })
  it('does not offer string resonance or soft release where the instrument has none', () => {
    const { panel } = panelAt()
    panel.set('piano.type', PIANO_TYPES.indexOf('Clav'))
    expect(panel.describe('piano.acoustics')).toBe('Not available for this sound')
    panel.set('piano.type', PIANO_TYPES.indexOf('Electric'))
    panel.press('piano.acoustics')
    expect(panel.describe('piano.acoustics')).toBe('Soft release')
    panel.press('piano.acoustics')
    expect(panel.describe('piano.acoustics')).toBe('Off')
  })
})

describe('layers', () => {
  it('adds, focuses and removes layers from their buttons', () => {
    const { panel, layer } = panelAt()
    const focus = () => panel.sound().piano.focus
    panel.press('piano.layer-b-on')
    expect([layer('A').on, layer('B').on, focus()]).toEqual([true, true, 'B'])
    // Both sound: the focused lamp blinks, the other is steady.
    expect([panel.get('lamp.piano-a'), panel.get('lamp.piano-b')]).toEqual([1, 2])
    panel.press('piano.layer-a-on')
    expect([layer('A').on, layer('B').on, focus()]).toEqual([true, true, 'A'])
    panel.press('piano.layer-a-on')
    expect([layer('A').on, layer('B').on, focus()]).toEqual([false, true, 'B'])
    expect([panel.get('lamp.piano-a'), panel.get('lamp.piano-b')]).toEqual([0, 1])
    panel.press('piano.layer-b-on', { hold: true })
    expect([layer('A').on, layer('B').on]).toEqual([false, false])
  })
  it('edits only the focused layer, while each fader belongs to its own', () => {
    const { panel, layer } = panelAt()
    const a = layer('A')
    panel.press('piano.layer-b-on')
    for (const id of ['piano.type', 'piano.timbre', 'piano.unison', 'piano.kb-touch', 'piano.dyn-comp', 'piano.octave-up', 'piano.acoustics']) panel.press(id)
    expect(layer('A')).toBe(a)
    panel.set('piano.layer-a-level', 2)
    expect([layer('A').level, layer('B').level]).toEqual([2, 4.3])
  })
  it('routes the pedal and the stick with Shift, on the panel or the keyboard', () => {
    const { panel } = panelAt()
    expect(panel.get('lamp.sustped')).toBe(1)
    panel.press('piano.layer-a-on', { shift: true })
    expect([panel.get('lamp.sustped'), panel.sound().piano.layers.A.on]).toEqual([0, true])
    panel.press('effects.shift')
    panel.press('piano.layer-b-on')
    panel.press('effects.shift')
    expect([panel.get('lamp.pstick'), panel.sound().piano.layers.B.on]).toEqual([1, false])
  })
})

describe('effect focus', () => {
  it('keeps settings per layer and shows those of the focused one', () => {
    const { panel, chain } = panelAt()
    panel.set('effects.mod1-amount', 9)
    panel.press('effects.focus-piano')
    expect(panel.sound().fx.focus).toBe('pianoB')
    expect(panel.get('effects.mod1-amount')).toBe(6.6)
    panel.press('effects.mod1-on')
    expect([chain('pianoA').mod1.on, chain('pianoB').mod1.on]).toEqual([false, true])
    panel.press('effects.focus-piano')
    expect([panel.get('effects.mod1-amount'), panel.get('effects.mod1-on')]).toEqual([9, 0])
    // Focusing a layer in the Piano section brings the effects along.
    panel.press('piano.layer-b-on')
    expect([panel.sound().fx.focus, panel.get('effects.mod1-on')]).toEqual(['pianoB', 1])
  })
  it('gives a section one shared set of effects in group mode', () => {
    const { panel, chain } = panelAt()
    panel.set('effects.reverb-mix', 3)
    panel.press('effects.focus-piano', { shift: true })
    expect(panel.describe('effects.focus-piano')).toBe('Group')
    expect(chain('pianoB').reverb.mix).toBe(3)
    panel.press('effects.mod2-on')
    expect([chain('pianoA').mod2.on, chain('pianoB').mod2.on, chain('synthA').mod2.on]).toEqual([true, true, false])
  })
  it('spreads delay, compressor and reverb over every chain in global mode, and nothing else', () => {
    for (const unit of ['delay', 'comp', 'reverb'] as const) {
      const { panel, chain } = panelAt()
      panel.press(`effects.${unit}-on`)
      panel.press(`effects.${unit}-on`, { hold: true })
      expect(panel.get(`lamp.${unit}-global`)).toBe(1)
      for (const id of ['organ', 'pianoA', 'pianoB', 'synthA', 'synthB', 'synthC'] as const) expect(chain(id)[unit], `${unit} ${id}`).toEqual(chain('pianoA')[unit])
      panel.press(`effects.${unit}-on`)
      expect(chain('synthC')[unit].on).toBe(false)
      panel.press('effects.mod1-on')
      expect(chain('pianoB').mod1.on).toBe(false)
      panel.press(`effects.${unit}-on`, { shift: true })
      expect(editTargets(panel.sound().fx, unit)).toEqual(['pianoA'])
    }
  })
})

describe('clocked effects', () => {
  it('reports one delay time everywhere: knob, tap button and engine', () => {
    const { panel, chain, wait } = panelAt()
    const ms = () => delayTimeMs(chain('pianoA').delay, panel.sound().clock)
    panel.set('effects.delay-tempo', 0)
    expect(ms()).toBeCloseTo(1500)
    panel.set('effects.delay-tempo', 10)
    expect(ms()).toBeCloseTo(20)
    for (let tap = 0; tap < 4; tap++) { panel.press('effects.delay-tap'); wait(400) }
    expect(ms()).toBe(400)
    expect(panel.describe('effects.delay-tap')).toBe('400 ms')
    expect(panel.describe('effects.delay-tempo')).toBe('400 ms, 150 BPM')
    // A long pause starts a new count instead of averaging the pause in.
    wait(5000)
    panel.press('effects.delay-tap')
    expect(ms()).toBe(400)
    wait(250)
    panel.press('effects.delay-tap')
    expect(ms()).toBe(250)
  })
  it('follows the clock in note values with Shift, and a tap leaves the clock', () => {
    const { panel, chain, wait } = panelAt()
    panel.set('effects.delay-tempo', 9, { shift: true })
    expect(panel.get('lamp.delay-sync')).toBe(1)
    expect(panel.describe('effects.delay-tempo')).toMatch(/^1\/\d+[DT]?, \d+ ms$/)
    expect(delayTimeMs(chain('pianoA').delay, 120)).toBeCloseTo(delayTimeMs(chain('pianoA').delay, 60) / 2)
    panel.press('effects.delay-tap'); wait(300); panel.press('effects.delay-tap')
    expect([panel.get('lamp.delay-sync'), chain('pianoA').delay.ms]).toEqual([0, 300])
    panel.set('effects.mod1-rate', 10, { shift: true })
    expect(panel.get('lamp.mod1-sync')).toBe(1)
    expect(mod1Rate(chain('pianoA').mod1, 120)).toBeCloseTo(2 * mod1Rate(chain('pianoA').mod1, 60))
    // Ring modulation and auto-wah have nothing to synchronize.
    panel.set('effects.mod1-type', MOD1_TYPES.indexOf('Ring Mod'))
    expect(panel.get('lamp.mod1-sync')).toBe(0)
    expect(panel.describe('effects.mod1-rate')).toMatch(/Hz/)
  })
})

it('names every model once and lists where it comes from', () => {
  expect(new Set(MODELS.map(({ name }) => name)).size).toBe(MODELS.length)
  expect(MODELS.filter(({ source }) => source === 'recorded').map(({ type }) => type)).toEqual(['Grand', 'Grand', 'Upright', 'Electric', 'Electric'])
})
