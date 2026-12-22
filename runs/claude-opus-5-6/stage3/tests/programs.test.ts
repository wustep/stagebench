import { describe, expect, it } from 'vitest'
import { createPanelStore, type PanelStore } from '../src/hardware/panelState'
import { BINDINGS } from '../src/state/bindings'
import { FACTORY_COUNT } from '../src/state/factory'
import { CHARACTERS, NAME_LENGTH, PROGRAMS, isEdited, locationName, moveCursor, programAt, programSound, sameContent, setName } from '../src/state/programs'
import { PROGRAM_KEYS, type SoundState } from '../src/state/sound'
import { decodeProgram, encodeProgram, slotKey } from '../src/state/storage'
import { fakeStorage } from './fakes'

const at = (panel: PanelStore) => locationName(panel.sound().library.at)
const stored = (panel: PanelStore, index: number, live = false) => programAt(panel.sound().library, { live, index })
const edited = (panel: PanelStore) => isEdited(panel.sound())
/** Turns every bound knob, fader and button of the sound somewhere else. */
const scramble = (panel: PanelStore) => {
  for (const id of ['piano.layer-b-on', 'organ.section-on', 'organ.layer-b-on', 'synth.section-on', 'synth.layer-c-on', 'program.split', 'program.transpose', 'performance.rotary-organ', 'performance.rotary-speed',
    'effects.delay-on', 'effects.reverb-on', 'organ.vibrato-type', 'organ.percussion-on', 'organ.model', 'synth.lfo-destination', 'synth.voice-mode', 'synth.arp-run', 'synth.unison', 'synth.filter-on']) panel.press(id)
  for (const [id, value] of [['organ.drawbar-4', 6], ['synth.filter-frequency', 7.7], ['synth.arp-rate', 2], ['synth.osc-control', 9], ['effects.reverb-mix', 3.3], ['piano.layer-a-level', 4.4], ['performance.rotary-drive', 5]] as const) panel.set(id, value)
  panel.press('program.master-clock', { hold: true })
  panel.set('program.dial', 97)
  panel.press('program.shift')
  panel.press('program.morph-wheel')
  panel.set('synth.filter-resonance', 9)
  panel.press('program.morph-wheel', { shift: false })
  panel.press('program.shift')
  panel.press('program.layer-scene')
}

describe('programs', () => {
  it('has 32 slots, at least eight of them made up, each a different sound', () => {
    const { slots, live } = createPanelStore().sound().library
    expect(slots).toHaveLength(PROGRAMS)
    expect(live).toHaveLength(8)
    expect(FACTORY_COUNT).toBeGreaterThanOrEqual(8)
    for (let a = 0; a < FACTORY_COUNT; a++) for (let b = 0; b < a; b++) expect(sameContent(slots[a]!.sound, slots[b]!.sound), `${slots[a]!.name} / ${slots[b]!.name}`).toBe(false)
    for (const { name } of slots) { expect(name.length).toBeLessThanOrEqual(NAME_LENGTH); for (const letter of name) expect(CHARACTERS + '|', name).toContain(letter) }
  })
  it('gets every stored setting back, in every section', () => {
    const panel = createPanelStore()
    panel.press('program.program-6')
    scramble(panel)
    const wanted = programSound(panel.sound())
    const positions = panel.snapshot()
    panel.press('program.store')
    panel.press('program.page-right')
    panel.press('program.store')
    expect(at(panel)).toBe('2.6')
    expect(programSound(panel.sound())).toEqual(wanted)
    panel.press('program.program-1')
    expect(programSound(panel.sound())).not.toEqual(wanted)
    panel.press('program.program-6')
    expect(programSound(panel.sound())).toEqual(wanted)
    // Every control stands where it did, apart from the ones that say which program this is.
    const sound = (snapshot: ReturnType<PanelStore['snapshot']>) => Object.fromEntries(Object.entries(snapshot).filter(([id]) => !/^program\.(program-\d|dial|store|page|master-clock)/.test(id)))
    expect(sound(panel.snapshot())).toEqual(sound(positions))
  })
  it('survives being written out and read back, key for key', () => {
    const panel = createPanelStore()
    scramble(panel)
    const program = { name: 'Everything', sound: programSound(panel.sound()) }
    const model = stored(createPanelStore(), 0)
    expect(decodeProgram(encodeProgram(program), model)).toEqual(program)
    expect(Object.keys(program.sound).toSorted()).toEqual([...PROGRAM_KEYS].toSorted())
  })
  it('repairs damaged storage instead of loading nonsense', () => {
    const model = stored(createPanelStore(), 0)
    expect(decodeProgram('{"version":1', model)).toBeNull()
    expect(decodeProgram(null, model)).toBeNull()
    expect(decodeProgram('[]', model)).toBeNull()
    const damaged = JSON.parse(encodeProgram(model))
    damaged.sound.clock = 'fast'
    damaged.sound.organ.layers.A.model = 'Kazoo'
    damaged.sound.synth.layers.B.filter = 7
    damaged.sound.morph.wheel = { 'synth.A.nothing': 4, 'organ.A.level': 3 }
    delete damaged.sound.rotary
    const read = decodeProgram(JSON.stringify(damaged), model)!
    expect({ ...read.sound, morph: null }).toEqual({ ...model.sound, morph: null })
    expect(read.sound.morph.wheel).toEqual({ 'organ.A.level': 3 })
  })
  it('leaves Master Level and the wheel where they are', () => {
    const panel = createPanelStore()
    panel.set('performance.master-level', 4)
    panel.set('performance.mod-wheel', 6)
    panel.press('program.program-3')
    expect([panel.get('performance.master-level'), panel.get('performance.mod-wheel')]).toEqual([4, 6])
  })
})

describe('storing', () => {
  it('stores only after the second press, to the place chosen in between', () => {
    const panel = createPanelStore()
    panel.set('piano.layer-a-level', 3)
    const before = panel.sound().library
    panel.press('program.store')
    expect(panel.get('lamp.store')).toBe(2)
    panel.set('program.dial', 20)
    expect(panel.sound().library).toBe(before)
    // The destination can be heard before it is replaced.
    expect(panel.get('piano.layer-a-level')).toBe(10)
    panel.press('program.store')
    expect(panel.get('lamp.store')).toBe(0)
    expect(at(panel)).toBe('3.5')
    expect(stored(panel, 20).sound.piano.layers.A.level).toBe(3)
    expect(stored(panel, 0).sound.piano.layers.A.level).toBe(10)
    expect(edited(panel)).toBe(false)
  })
  it('can be cancelled, keeping the edits and storing nothing', () => {
    const panel = createPanelStore()
    panel.set('piano.layer-a-level', 3)
    const before = panel.sound().library
    panel.press('program.store')
    panel.press('program.program-5')
    panel.press('program.shift')
    expect(panel.sound().library).toBe(before)
    expect(panel.sound().desk).toMatchObject({ mode: 'play', store: null })
    expect(panel.get('piano.layer-a-level')).toBe(3)
    expect([at(panel), edited(panel), panel.sound().shift]).toEqual(['1.1', true, false])
  })
  it('names a program with the dial: change, insert and delete characters', () => {
    const panel = createPanelStore()
    panel.press('program.store', { shift: true })
    expect(panel.sound().desk.naming.text).toBe('Concert Grand')
    const letter = (character: string) => panel.set('program.dial', CHARACTERS.indexOf(character))
    letter('B')
    expect(panel.sound().desk.naming.text).toBe('Boncert Grand')
    panel.press('program.program-2') // insert
    letter('A')
    expect(panel.sound().desk.naming.text).toBe('ABoncert Grand')
    panel.press('program.page-right')
    panel.press('program.program-3') // delete
    expect(panel.sound().desk.naming.text).toBe('Aoncert Grand')
    panel.press('program.store')
    expect(panel.sound().desk).toMatchObject({ mode: 'store', store: { name: 'Aoncert Grand' } })
    panel.press('program.program-8')
    panel.press('program.store')
    expect(stored(panel, 7).name).toBe('Aoncert Grand')
    expect(stored(panel, 0).name).toBe('Concert Grand')
  })
  it('keeps names within the display, and never empty', () => {
    const panel = createPanelStore()
    panel.press('program.store', { shift: true })
    panel.change((sound: SoundState) => setName(sound, 'x'.repeat(40)))
    expect(panel.sound().desk.naming.text).toHaveLength(NAME_LENGTH)
    panel.change((sound: SoundState) => moveCursor(sound, 99))
    expect(panel.sound().desk.naming.cursor).toBe(NAME_LENGTH - 1)
    panel.change((sound: SoundState) => setName(sound, '   '))
    panel.press('program.store')
    panel.press('program.store')
    expect(stored(panel, 0).name).toBe('Untitled')
  })
})

describe('Live Mode', () => {
  it('stores as it goes and is back after a reload', () => {
    const storage = fakeStorage()
    const panel = createPanelStore({ storage })
    panel.press('program.live-mode')
    panel.press('program.program-3')
    expect(at(panel)).toBe('L3')
    panel.set('piano.layer-a-level', 2.5)
    panel.press('synth.section-on')
    expect(edited(panel)).toBe(false)
    panel.press('program.program-4')
    panel.press('program.program-3')
    expect(panel.get('piano.layer-a-level')).toBe(2.5)
    const again = createPanelStore({ storage: fakeStorage(storage.entries) })
    expect(at(again)).toBe('L3')
    expect(again.get('piano.layer-a-level')).toBe(2.5)
    expect(programSound(again.sound())).toEqual(programSound(panel.sound()))
  })
  it('keeps the eight slots apart and leaves programs alone', () => {
    const storage = fakeStorage()
    const panel = createPanelStore({ storage })
    const slots = panel.sound().library.slots
    panel.press('program.live-mode')
    for (let i = 1; i <= 8; i++) { panel.press(`program.program-${i}`); panel.set('performance.rotary-drive', i) }
    expect(panel.sound().library.live.map(({ sound }) => sound.rotary.drive)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect(panel.sound().library.slots).toBe(slots)
    expect([...storage.entries.keys()].filter((key) => key.includes('program'))).toEqual([])
    panel.press('program.live-mode')
    expect(at(panel)).toBe('1.1')
    panel.press('program.live-mode')
    expect(at(panel)).toBe('L8')
  })
  it('writes stored programs too, and only the slot that changed', () => {
    const storage = fakeStorage()
    const panel = createPanelStore({ storage })
    panel.press('piano.type')
    expect(storage.entries.size).toBe(0)
    panel.press('program.store')
    panel.press('program.program-2')
    panel.press('program.store')
    expect([...storage.entries.keys()].filter((key) => key.startsWith('stage73.program'))).toEqual([slotKey(false, 1)])
    expect(createPanelStore({ storage }).sound().piano.layers.A.type).toBe('Upright')
  })
  it('copies between Live and programs with Store', () => {
    const panel = createPanelStore()
    panel.press('program.live-mode')
    panel.set('piano.layer-a-level', 1)
    panel.press('program.store')
    panel.press('program.live-mode')
    panel.press('program.program-7')
    panel.press('program.store')
    expect(at(panel)).toBe('1.7')
    expect(stored(panel, 6).sound.piano.layers.A.level).toBe(1)
  })
})

describe('edits', () => {
  it('shows E exactly while the panel differs from what is stored', () => {
    const panel = createPanelStore()
    expect(edited(panel)).toBe(false)
    panel.set('effects.reverb-mix', 2)
    expect(edited(panel)).toBe(true)
    panel.set('effects.reverb-mix', 6.6)
    expect(edited(panel)).toBe(false)
    // Things a program does not hold, or that change no sound.
    panel.set('performance.master-level', 3)
    panel.set('performance.pitch-stick', 5)
    panel.set('performance.mod-wheel', 5)
    panel.press('effects.focus-organ')
    panel.press('program.program-view')
    panel.press('synth.filter-type')
    expect(edited(panel)).toBe(false)
  })
  it('is marked by every control that is part of a program', () => {
    // One tap alone sets no tempo; opening a page of the display changes no sound.
    const passive = /^(performance\.(pitch|mod|master)|program\.(shift|dial|page|program|store|live|solo|morph|master-clock)|effects\.(shift|focus|delay-tap))|^synth\.(waveform|osc-pitch|osc-envelope|filter-type|filter-envelope|amp-envelope|lfo-waveform|arp-menu|vibrato-menu)$/
    for (const id of BINDINGS.keys()) {
      if (passive.test(id)) continue
      const panel = createPanelStore()
      const value = panel.get(id)
      if (BINDINGS.get(id)!.press && !id.startsWith('synth.soft')) panel.press(id)
      else { panel.set(id, value + 1); if (panel.get(id) === value) panel.set(id, value - 1) }
      expect(edited(panel), id).toBe(true)
    }
  })
  it('drops edits on a program change, and brings them back with Undo', () => {
    const panel = createPanelStore()
    panel.set('piano.layer-a-level', 2)
    panel.press('program.program-2')
    panel.press('program.program-1')
    expect(panel.get('piano.layer-a-level')).toBe(10)
    panel.press('program.solo', { shift: true })
    expect([at(panel), panel.get('piano.layer-a-level'), edited(panel)]).toEqual(['1.1', 2, true])
    const settled = panel.sound()
    panel.press('program.solo', { shift: true })
    expect(panel.sound()).toBe(settled)
  })
})

describe('navigation', () => {
  it('reaches all 32 programs with the page and program buttons', () => {
    const panel = createPanelStore()
    const seen = new Set<string>()
    for (let page = 0; page < 4; page++) {
      for (let button = 1; button <= 8; button++) {
        panel.press(`program.program-${button}`)
        expect(at(panel)).toBe(`${page + 1}.${button}`)
        expect(Array.from({ length: 8 }, (_, i) => panel.get(`program.program-${i + 1}`))).toEqual(Array.from({ length: 8 }, (_, i) => Number(i + 1 === button)))
        seen.add(at(panel))
      }
      panel.press('program.page-right')
    }
    expect(seen.size).toBe(PROGRAMS)
    expect(at(panel)).toBe('1.8')
    panel.press('program.page-left')
    expect(at(panel)).toBe('4.8')
  })
  it('steps through the bank with the dial and stops at both ends', () => {
    const panel = createPanelStore()
    panel.set('program.dial', 1)
    expect(at(panel)).toBe('1.2')
    panel.set('program.dial', 99)
    expect(at(panel)).toBe('4.8')
    panel.set('program.dial', -3)
    expect(at(panel)).toBe('1.1')
  })
  it('opens the numbered list with Shift + dial and closes it with Exit', () => {
    const panel = createPanelStore()
    panel.set('program.dial', 1, { shift: true })
    expect([panel.sound().desk.mode, at(panel)]).toEqual(['list', '1.1'])
    panel.set('program.dial', 1)
    expect(at(panel)).toBe('1.2')
    panel.press('program.shift')
    expect([panel.sound().desk.mode, panel.sound().shift]).toEqual(['play', false])
  })
})
