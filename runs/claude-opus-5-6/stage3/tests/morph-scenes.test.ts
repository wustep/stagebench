import { describe, expect, it } from 'vitest'
import { createPanelStore, type PanelStore } from '../src/hardware/panelState'
import { CONTROLS_BY_ID } from '../src/hardware/surface'
import { MORPHABLE, destinationsOf, morphed } from '../src/state/morph'
import { isEdited, programSound, toggleScene } from '../src/state/programs'
import { transposition } from '../src/state/keyboard'

function panelAt() {
  let time = 1000
  const panel = createPanelStore({ now: () => time })
  return { panel, wait: (ms: number) => { time += ms } }
}
/** Wheel to `value` for the time `source` is assigning. */
const assign = (panel: PanelStore, source: 'wheel' | 'control-pedal', moves: ReadonlyArray<readonly [string, number]>) => {
  panel.press(`program.morph-${source}`, { hold: true })
  for (const [id, value] of moves) panel.set(id, value)
  panel.release(`program.morph-${source}`)
}
const wheel = (panel: PanelStore, value: number) => panel.set('performance.mod-wheel', value)
const pedal = (panel: PanelStore, value: number) => panel.change((sound) => ({ ...sound, pedal: value }))

describe('morph assignments', () => {
  it('takes a parameter from where it is to where it was moved, in proportion to the wheel', () => {
    const { panel } = panelAt()
    panel.set('organ.drawbar-8', 2)
    assign(panel, 'wheel', [['organ.drawbar-8', 8], ['synth.filter-frequency', 0.3]])
    const at = (value: number) => { wheel(panel, value); const { organ, synth } = morphed(panel.sound()); return [organ.layers.A.drawbars[2]!, synth.layers.A.filter.freq] }
    expect(at(0)).toEqual([2, 3.3])
    const half = at(5)
    expect(half[0]).toBeCloseTo(5)
    expect(half[1]).toBeCloseTo(1.8)
    const full = at(10)
    expect(full[0]).toBeCloseTo(8)
    expect(full[1]).toBeCloseTo(0.3)
    // The drawbar itself and what is stored stay put; the LED graph follows the sound.
    expect(panel.get('organ.drawbar-8')).toBe(2)
    expect(panel.get('graph.organ.drawbar-8')).toBeCloseTo(8)
    expect(panel.get('end.organ.drawbar-8')).toBe(8)
  })
  it('works for every morphable control, on both sources', () => {
    for (const id of MORPHABLE) {
      for (const source of ['wheel', 'control-pedal'] as const) {
        const { panel } = panelAt()
        const before = programSound(panel.sound())
        const control = CONTROLS_BY_ID.get(id)!
        const start = panel.get(id)
        const end = 'max' in control ? (start > (control.min + control.max) / 2 ? control.min : control.max) : 1
        assign(panel, source, [[id, end]])
        expect(panel.get(`lamp.morph.${id}`), id).toBe(1)
        const name = source === 'wheel' ? 'wheel' : 'pedal'
        expect(Object.keys(panel.sound().morph[name]), id).toEqual([...destinationsOf(panel.sound(), id)])
        expect({ ...programSound(panel.sound()), morph: before.morph }, id).toEqual(before)
        expect(morphed(panel.sound())).toBe(panel.sound())
        if (source === 'wheel') wheel(panel, 10)
        else pedal(panel, 10)
        const heard = morphed(panel.sound())
        expect({ ...programSound(heard), morph: before.morph }, id).not.toEqual(before)
      }
    }
  })
  it('adds both sources up and stays in range', () => {
    const { panel } = panelAt()
    panel.set('synth.osc-control', 4)
    assign(panel, 'wheel', [['synth.osc-control', 9]])
    assign(panel, 'control-pedal', [['synth.osc-control', 10]])
    const heard = () => morphed(panel.sound()).synth.layers.A.oscCtrl
    wheel(panel, 4)
    pedal(panel, 5)
    expect(heard()).toBeCloseTo(4 + 2 + 3)
    wheel(panel, 10)
    pedal(panel, 10)
    expect(heard()).toBe(10)
    wheel(panel, 0)
    pedal(panel, 0)
    expect(heard()).toBe(4)
  })
  it('ends with the hand on the button, or latches on a double tap', () => {
    const { panel, wait } = panelAt()
    panel.press('program.morph-wheel', { hold: true })
    expect(panel.get('lamp.morph-wheel')).toBe(2)
    panel.release('program.morph-wheel')
    expect(panel.get('lamp.morph-wheel')).toBe(0)
    panel.press('program.morph-wheel')
    wait(200)
    panel.press('program.morph-wheel')
    expect(panel.get('lamp.morph-wheel')).toBe(2)
    panel.set('piano.layer-a-level', 3)
    wait(2000)
    panel.press('program.morph-wheel')
    expect(panel.get('lamp.morph-wheel')).toBe(1)
    expect(panel.get('piano.layer-a-level')).toBe(10)
    // One source at a time.
    panel.press('program.morph-wheel')
    wait(1000)
    panel.press('program.morph-control-pedal')
    expect([panel.get('lamp.morph-wheel'), panel.get('lamp.morph-pedal')]).toEqual([1, 2])
  })
  it('shows the end of the range while assigning, and takes an assignment away when moved back', () => {
    const { panel } = panelAt()
    panel.press('program.morph-wheel', { hold: true })
    panel.set('synth.filter-resonance', 9)
    expect(panel.get('synth.filter-resonance')).toBe(9)
    panel.release('program.morph-wheel')
    expect(panel.get('synth.filter-resonance')).toBe(5)
    expect(panel.describe('synth.filter-resonance')).toContain('wheel to 9.0')
    assign(panel, 'wheel', [['synth.filter-resonance', 5]])
    expect(panel.get('lamp.morph.synth.filter-resonance')).toBe(0)
  })
  it('clears a source with Shift and leaves the other', () => {
    const { panel } = panelAt()
    assign(panel, 'wheel', [['synth.lfo-rate', 9], ['effects.reverb-mix', 1]])
    assign(panel, 'control-pedal', [['synth.lfo-rate', 1]])
    panel.press('program.morph-wheel', { shift: true })
    expect(panel.sound().morph).toEqual({ wheel: {}, pedal: { 'synth.A.lfo-rate': 1 } })
    expect(panel.sound().desk.assign).toBeNull()
  })
  it('does not turn a control that no morph reaches into an assignment', () => {
    const { panel } = panelAt()
    assign(panel, 'wheel', [['effects.eq-bass', 12], ['performance.master-level', 4]])
    expect(panel.sound().morph.wheel).toEqual({})
    expect([panel.get('effects.eq-bass'), panel.get('performance.master-level')]).toEqual([12, 4])
  })
  it('is stored with the program and belongs to the layer it was made for', () => {
    const { panel } = panelAt()
    panel.press('synth.layer-b-on')
    assign(panel, 'wheel', [['synth.filter-frequency', 9]])
    expect(isEdited(panel.sound())).toBe(true)
    expect(panel.sound().morph.wheel).toEqual({ 'synth.B.filter-frequency': 9 })
    panel.press('synth.layer-a-on')
    expect(panel.get('lamp.morph.synth.filter-frequency')).toBe(0)
    panel.press('program.store')
    panel.press('program.program-8')
    panel.press('program.store')
    panel.press('program.program-1')
    expect(panel.sound().morph.wheel).toEqual({})
    panel.press('program.program-8')
    expect(panel.sound().morph.wheel).toEqual({ 'synth.B.filter-frequency': 9 })
  })
})

describe('Layer Scenes', () => {
  it('switch which layers are on and nothing else', () => {
    const { panel } = panelAt()
    panel.set('organ.drawbar-8', 3)
    const one = programSound(panel.sound())
    panel.press('program.layer-scene')
    expect(panel.get('program.layer-scene')).toBe(1)
    panel.press('piano.section-on')
    panel.press('organ.section-on')
    panel.press('synth.section-on')
    panel.press('synth.layer-c-on')
    panel.set('organ.drawbar-4', 7)
    const ons = () => { const { piano, organ, synth } = panel.sound(); return [piano.on, organ.on, synth.on, synth.layers.C.on] }
    expect(ons()).toEqual([false, true, true, true])
    panel.press('program.layer-scene')
    expect(ons()).toEqual([true, false, false, false])
    // An edit made in one scene is there in the other: scenes hold switches, not sounds.
    expect(panel.get('organ.drawbar-4')).toBe(7)
    expect(panel.sound().piano).toEqual(one.piano)
    panel.press('program.layer-scene')
    expect(ons()).toEqual([false, true, true, true])
  })
  it('come back exactly after any number of switches', () => {
    const { panel } = panelAt()
    panel.press('program.program-7')
    panel.press('program.page-right')
    const start = panel.sound()
    const twice = toggleScene(toggleScene(start))
    expect(programSound(twice)).toEqual(programSound(start))
    expect(twice.piano.layers.A).toBe(start.piano.layers.A)
  })
  it('are stored with the program', () => {
    const { panel } = panelAt()
    panel.press('program.layer-scene')
    panel.press('piano.layer-b-on')
    panel.press('program.store')
    panel.press('program.store')
    panel.press('program.program-2')
    panel.press('program.program-1')
    expect([panel.get('program.layer-scene'), panel.sound().piano.layers.B.on]).toEqual([1, true])
    panel.press('program.layer-scene')
    expect(panel.sound().piano.layers.B.on).toBe(false)
  })
})

describe('Master Clock and Transpose', () => {
  it('takes its tempo from four taps or more, and from the dial, between 30 and 300', () => {
    const { panel, wait } = panelAt()
    const tap = (times: number, gap: number) => { for (let i = 0; i < times; i++) { panel.press('program.master-clock'); wait(gap) } }
    tap(3, 400)
    expect(panel.sound().clock).toBe(120)
    tap(1, 400)
    expect(panel.sound().clock).toBe(150)
    wait(3000)
    tap(6, 100)
    expect(panel.sound().clock).toBe(300)
    panel.press('program.master-clock', { hold: true })
    panel.set('program.dial', 5)
    expect(panel.sound().clock).toBe(30)
    panel.set('program.dial', 98)
    expect([panel.sound().clock, panel.describe('program.master-clock')]).toEqual([98, '98 BPM'])
    panel.press('program.program-1')
    expect(panel.sound().clockSync).toBe(true)
    panel.press('program.shift')
    expect(panel.sound().desk.mode).toBe('play')
  })
  it('drives everything that is synced to it', () => {
    const { panel } = panelAt()
    for (const id of ['effects.delay-tempo', 'effects.mod1-rate', 'synth.lfo-rate', 'synth.arp-rate']) {
      panel.set(id, 9.9, { shift: true })
      expect(panel.describe(id), id).toMatch(id === 'effects.delay-tempo' ? /ms|BPM|1\// : /at 120 BPM/)
    }
    panel.change((sound) => ({ ...sound, clock: 60 }))
    expect(panel.describe('synth.arp-rate')).toContain('60 BPM')
  })
  it('transposes by up to six semitones either way, and only while on', () => {
    const { panel } = panelAt()
    panel.press('program.transpose', { hold: true })
    panel.set('program.dial', 9)
    expect(transposition(panel.sound())).toBe(6)
    panel.set('program.dial', -9)
    expect(transposition(panel.sound())).toBe(-6)
    panel.press('program.shift')
    panel.press('program.transpose')
    expect(transposition(panel.sound())).toBe(0)
    panel.press('program.transpose')
    expect(transposition(panel.sound())).toBe(-6)
  })
})
