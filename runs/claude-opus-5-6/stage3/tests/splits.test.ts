import { describe, expect, it } from 'vitest'
import { createPanelStore, type PanelStore } from '../src/hardware/panelState'
import { LayeredNotes } from '../src/notes/layeredNotes'
import { PART_IDS, PARTS, SPLIT_KEYS, SPLIT_NAMES, SPLIT_POINTS, editPlayable, editSplitPoint, partById, partSounds, playable, settledZones, zoneGain, zoneGroups, type PartId, type SplitState } from '../src/state/keyboard'

/** The panel and the note router, with players that only write down what they are asked to do. */
function stage() {
  const panel = createPanelStore()
  const log: Array<{ part: PartId; key: number; gain: number; ended?: string }> = []
  const notes = new LayeredNotes({
    player: (part) => ({ start(key, _velocity, onEnded, gain = 1) {
      const entry: (typeof log)[number] = { part, key, gain }
      log.push(entry)
      return { stop: (mode) => { entry.ended = mode; onEnded() } }
    } }),
    setPedal: () => undefined,
  }, panel.sound())
  panel.subscribe(() => notes.apply(panel.sound()))
  /** Which layers answer a key. */
  const heard = (key: number) => {
    log.length = 0
    notes.noteOn('t', key, 90)
    const parts = log.map(({ part }) => part)
    notes.noteOff('t', key)
    return parts
  }
  return { panel, notes, log, heard }
}
const all = (panel: PanelStore) => { for (const id of ['organ.section-on', 'synth.section-on', 'piano.layer-b-on', 'organ.layer-b-on', 'synth.layer-b-on', 'synth.layer-c-on']) panel.press(id) }
const zoned = (panel: PanelStore, zones: Partial<Record<PartId, readonly [number, number]>>) =>
  panel.change((sound) => Object.entries(zones).reduce((state, [id, range]) => editPlayable(state, partById(id as PartId), { zones: range! }), sound))
const points = (low: number | null, mid: number | null, high: number | null, crossfade: 0 | 6 | 12 = 0): SplitState => ({
  on: true, points: { low: { position: low, crossfade }, mid: { position: mid, crossfade }, high: { position: high, crossfade } },
})

describe('layer routing', () => {
  it('plays exactly the layers that are switched on, all seven if need be', () => {
    const { panel, heard } = stage()
    expect(heard(60)).toEqual(['A'])
    all(panel)
    expect(heard(60)).toEqual([...PART_IDS])
    panel.press('organ.section-on')
    expect(heard(60)).toEqual(['A', 'B', 'synthA', 'synthB', 'synthC'])
    panel.press('piano.layer-a-on', { hold: true })
    expect(heard(60)).toEqual(['B', 'synthA', 'synthB', 'synthC'])
  })
  it('gives every layer a level, an octave and an on switch of its own', () => {
    for (const part of PARTS) {
      const panel = createPanelStore()
      const control = `${part.section}.layer-${part.layer.toLowerCase()}`
      const others = () => PARTS.filter(({ id }) => id !== part.id).map((other) => playable(panel.sound(), other))
      panel.set(`${control}-on`, 1)
      const before = others()
      panel.set(`${control}-level`, 3.3)
      panel.press(`${part.section}.octave-up`)
      expect(playable(panel.sound(), part)).toMatchObject({ on: true, level: 3.3, octave: 1 })
      expect(others()).toEqual(before)
    }
  })
  it('lets a layer go when it is switched off, without touching the others', () => {
    const { panel, notes, log } = stage()
    all(panel)
    notes.noteOn('t', 60, 90)
    panel.press('synth.layer-b-on', { hold: true })
    expect(log.filter(({ ended }) => ended).map(({ part }) => part)).toEqual(['synthB'])
    notes.noteOff('t', 60)
    expect(log.every(({ ended }) => ended === 'release')).toBe(true)
  })
  it('connects the sustain pedal and the pitch stick section by section', () => {
    const { panel, notes, log } = stage()
    all(panel)
    expect(['piano', 'organ', 'synth'].map((name) => panel.sound()[name as 'piano'].sustPed)).toEqual([true, false, true])
    notes.setSustain('p', true)
    notes.noteOn('t', 60, 90)
    notes.noteOff('t', 60)
    expect(log.filter(({ ended }) => ended).map(({ part }) => part)).toEqual(['organA', 'organB'])
    panel.press('organ.layer-a-on', { shift: true })
    panel.press('organ.layer-b-on', { shift: true })
    expect([panel.get('lamp.organ-sustped'), panel.get('lamp.organ-pstick')]).toEqual([1, 1])
  })
  it('leaves only the focused layer in Solo, and gives everything back', () => {
    const { panel, heard } = stage()
    all(panel)
    panel.press('program.solo')
    expect(heard(60)).toHaveLength(1)
    panel.press('piano.layer-a-on')
    expect(heard(60)).toEqual(['A'])
    panel.press('program.solo')
    expect(heard(60)).toEqual([...PART_IDS])
  })
  it('stops every voice of every layer on Panic, and centres what could be stuck', () => {
    const { panel, notes, log } = stage()
    all(panel)
    panel.press('synth.kb-hold')
    notes.setSustain('p', true)
    for (const key of [40, 60, 80]) notes.noteOn('t', key, 90)
    notes.noteOff('t', 60)
    panel.set('performance.pitch-stick', 7)
    panel.press('program.transpose', { shift: true })
    expect(log).toHaveLength(21)
    // The organ is not on the pedal, so its middle key had already been let go.
    expect(log.filter(({ ended }) => ended !== 'cut').map(({ part, key, ended }) => `${part}${key} ${ended}`)).toEqual(['organA60 release', 'organB60 release'])
    expect(notes.snapshot()).toMatchObject({ sustain: false, voices: 0 })
    expect(panel.get('performance.pitch-stick')).toBe(0)
    // And the panel still plays.
    notes.noteOn('t', 62, 90)
    expect(log).toHaveLength(28)
  })
})

describe('KB Hold', () => {
  it('keeps synth notes until the next chord, and only synth notes', () => {
    const { panel, notes, log } = stage()
    panel.press('synth.section-on')
    panel.press('synth.kb-hold')
    const sounding = () => log.filter(({ ended }) => !ended).map(({ part, key }) => `${part}${key}`)
    for (const key of [60, 64]) notes.noteOn('t', key, 90)
    for (const key of [60, 64]) notes.noteOff('t', key)
    expect(sounding()).toEqual(['synthA60', 'synthA64'])
    notes.noteOn('t', 65, 90)
    notes.noteOn('t', 69, 90)
    expect(sounding()).toEqual(['A65', 'synthA65', 'A69', 'synthA69'])
    for (const key of [65, 69]) notes.noteOff('t', key)
    panel.press('synth.kb-hold')
    expect(sounding()).toEqual([])
  })
})

describe('split zones', () => {
  it('names the eleven positions of the spec', () => {
    expect([...SPLIT_NAMES]).toEqual(['C2', 'F2', 'C3', 'F3', 'C4', 'F4', 'C5', 'F5', 'C6', 'F6', 'C7'])
    expect([...SPLIT_KEYS]).toEqual([36, 41, 48, 53, 60, 65, 72, 77, 84, 89, 96])
  })
  it('divides the keyboard at one, two or three points, the key itself belonging to the upper zone', () => {
    expect(zoneGroups(points(null, 4, null))).toEqual([[0, 1], [2, 3]])
    expect(zoneGroups(points(1, 4, 8))).toEqual([[0, 0], [1, 1], [2, 2], [3, 3]])
    const split = points(1, 4, 8)
    const zoneOf = (key: number) => [0, 1, 2, 3].filter((zone) => zoneGain(split, [zone, zone], key) === 1)
    expect([28, 40, 41, 59, 60, 83, 84, 100].map(zoneOf)).toEqual([[0], [0], [1], [1], [2], [2], [3], [3]])
    // No key falls between the zones, or into two of them.
    for (let key = 28; key <= 100; key++) expect(zoneOf(key)).toHaveLength(1)
  })
  it('sends each key to the layers of its zone only', () => {
    const { panel, heard } = stage()
    all(panel)
    for (const id of ['low', 'mid', 'high'] as const) panel.change((sound) => editSplitPoint(sound, id, { position: { low: 1, mid: 4, high: 8 }[id] }))
    zoned(panel, { A: [0, 0], B: [1, 1], organA: [2, 2], organB: [3, 3], synthA: [0, 1], synthB: [2, 3], synthC: [1, 2] })
    panel.press('program.split')
    expect([30, 50, 70, 90].map(heard)).toEqual([['A', 'synthA'], ['B', 'synthA', 'synthC'], ['organA', 'synthB', 'synthC'], ['organB', 'synthB']])
    panel.press('program.split')
    expect(heard(30)).toEqual([...PART_IDS])
  })
  it.each([6, 12] as const)('crossfades over ±%i semitones at constant power', (width) => {
    const split = points(null, 4, null, width)
    const [below, above] = [[0, 1], [2, 3]].map((zones) => (key: number) => zoneGain(split, zones as [number, number], key)) as [(key: number) => number, (key: number) => number]
    for (let key = 28; key <= 100; key++) {
      expect(below(key) ** 2 + above(key) ** 2).toBeCloseTo(1, 6)
      if (key > 28) { expect(above(key)).toBeGreaterThanOrEqual(above(key - 1)); expect(below(key)).toBeLessThanOrEqual(below(key - 1)) }
    }
    expect([below(60 - width - 1), above(60 - width - 1), below(60 + width), above(60 + width)]).toEqual([1, 0, 0, 1])
    expect(above(59)).toBeGreaterThan(0.6)
    expect(above(59)).toBeLessThan(0.8)
    // A layer on both sides is not affected.
    expect(zoneGain(split, [0, 3], 60)).toBe(1)
  })
  it('lets a key go in the zone it was struck in, wherever the split is by then', () => {
    const { panel, notes, log } = stage()
    panel.press('program.split')
    zoned(panel, { A: [0, 1] })
    notes.noteOn('t', 50, 90)
    zoned(panel, { A: [2, 3] })
    notes.noteOff('t', 50)
    expect(log).toEqual([{ part: 'A', key: 50, gain: 1, ended: 'release' }])
  })
  it('is set from the panel: SET page, soft buttons, dial, SET KEY and the zone buttons', () => {
    const { panel } = stage()
    panel.press('program.split', { hold: true })
    expect(panel.sound().desk.mode).toBe('split')
    panel.press('program.program-2') // Low
    panel.set('program.dial', 2)
    panel.press('program.program-1') // to the crossfade row
    panel.set('program.dial', 1)
    expect(panel.sound().split.points.low).toEqual({ position: 2, crossfade: 6 })
    panel.press('program.program-4') // High
    expect(panel.sound().split.points.high.position).toBe(7)
    panel.press('program.program-4')
    expect(panel.sound().split.points.high.position).toBeNull()
    panel.press('program.shift')
    panel.press('program.split')
    expect(SPLIT_POINTS.map((id) => panel.get(`lamp.split-${id}`))).toEqual([1, 1, 0])
    expect(SPLIT_KEYS.flatMap((_, i) => (panel.get(`lamp.split-key-${i}`) ? SPLIT_NAMES[i]! : []))).toEqual(['C3', 'C4'])
    const lamps = () => [1, 2, 3, 4].map((zone) => panel.get(`lamp.piano-zone-${zone}`))
    expect(lamps()).toEqual([1, 1, 1, 1])
    panel.press('piano.octave-down', { shift: true })
    expect(lamps()).not.toEqual([1, 1, 1, 1])
    for (let i = 0; i < 9; i++) panel.press('piano.octave-down', { shift: true })
    expect(lamps()).toEqual([1, 0, 0, 0])
    const seen = new Set([lamps().join('')])
    for (let i = 0; i < 9; i++) { panel.press('piano.octave-up', { shift: true }); seen.add(lamps().join('')) }
    // Every run of neighbouring zones; the two above C4 act as one, since High is off.
    expect([...seen].toSorted()).toEqual(['0011', '0100', '0111', '1000', '1100', '1111'])
    expect(panel.sound().piano.layers.A.octave).toBe(0)
  })
  it('never lets the points cross', () => {
    const panel = createPanelStore()
    const place = (id: 'low' | 'mid' | 'high', position: number) => panel.change((sound) => editSplitPoint(sound, id, { position }))
    place('low', 9)
    expect(panel.sound().split.points.low.position).toBe(3)
    place('high', 0)
    expect(panel.sound().split.points.high.position).toBe(5)
    place('mid', 9)
    expect(SPLIT_POINTS.map((id) => panel.sound().split.points[id].position)).toEqual([3, 4, 5])
  })
  it('keeps a stored zone meaningful when split points come and go', () => {
    expect(settledZones(points(null, 4, null), [3, 3])).toEqual([2, 3])
    expect(settledZones(points(1, 4, 8), [3, 3])).toEqual([3, 3])
    expect(settledZones({ ...points(1, 4, 8), on: false }, [3, 3])).toEqual([0, 3])
  })
})

it('agrees with itself about which layers sound', () => {
  const panel = createPanelStore()
  expect(PARTS.filter((part) => partSounds(panel.sound(), part)).map(({ id }) => id)).toEqual(['A'])
})
