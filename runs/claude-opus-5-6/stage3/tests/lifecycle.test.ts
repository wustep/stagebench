import { describe, expect, it } from 'vitest'
import { NoteLifecycle, type StopMode } from '../src/notes/lifecycle'

function setup(maxVoices?: number) {
  const log: string[] = []
  const ends: Array<() => void> = []
  const notes = new NoteLifecycle({
    start(midi, velocity, onEnded) {
      const id = ends.push(onEnded) - 1
      log.push(`on ${midi}@${velocity}`)
      return { stop: (mode: StopMode) => void log.push(`${mode} ${midi}#${id}`) }
    },
  }, maxVoices)
  const take = () => log.splice(0)
  return { notes, take, end: (id: number) => ends[id]!() }
}

describe('note lifecycle', () => {
  it('starts on note-on and releases on note-off', () => {
    const { notes, take, end } = setup()
    notes.noteOn('a', 60, 100)
    expect(notes.snapshot()).toMatchObject({ voices: 1, held: new Set([60]) })
    notes.noteOff('a', 60)
    expect(take()).toEqual(['on 60@100', 'release 60#0'])
    expect(notes.snapshot().voices).toBe(1) // still fading
    end(0)
    expect(notes.snapshot().voices).toBe(0)
  })
  it('treats velocity zero as note-off', () => {
    const { notes, take } = setup()
    notes.noteOn('a', 60, 100)
    notes.noteOn('a', 60, 0)
    expect(take()).toEqual(['on 60@100', 'release 60#0'])
  })
  it('damps the previous strike when a note repeats', () => {
    const { notes, take } = setup()
    notes.noteOn('a', 60, 100)
    notes.noteOff('a', 60)
    notes.noteOn('a', 60, 70)
    notes.noteOn('a', 60, 50)
    expect(take()).toEqual(['on 60@100', 'release 60#0', 'on 60@70', 'retrigger 60#1', 'on 60@50'])
  })
  it('keeps an overlapping note until its last holder lets go', () => {
    const { notes, take } = setup()
    notes.noteOn('pointer:1', 60, 100)
    notes.noteOn('midi:x:0', 60, 80)
    take()
    notes.noteOff('pointer:1', 60)
    expect(take()).toEqual([])
    notes.noteOff('midi:x:0', 60)
    expect(take()).toEqual(['release 60#1'])
  })
  it('ignores note-off for a note the source does not hold', () => {
    const { notes, take } = setup()
    notes.noteOn('a', 60, 100)
    notes.noteOff('b', 60)
    expect(take()).toEqual(['on 60@100'])
  })
  it('all-notes-off cuts everything and forgets keys and pedals', () => {
    const { notes, take } = setup()
    notes.setSustain('p', true)
    notes.noteOn('a', 60, 100)
    notes.noteOn('a', 64, 100)
    notes.noteOff('a', 60)
    take()
    notes.allNotesOff()
    expect(take()).toEqual(['cut 60#0', 'cut 64#1'])
    expect(notes.snapshot()).toEqual({ held: new Set(), sustain: false, voices: 0 })
  })
})

describe('sustain and polyphony', () => {
  it('holds released notes until the pedal lifts, but not notes still held', () => {
    const { notes, take } = setup()
    notes.noteOn('a', 60, 100)
    notes.noteOn('a', 64, 100)
    notes.setSustain('p', true)
    notes.noteOff('a', 60)
    take()
    notes.setSustain('p', false)
    expect(take()).toEqual(['release 60#0'])
    notes.noteOff('a', 64)
    expect(take()).toEqual(['release 64#1'])
  })
  it('stays down until every pedal source is up', () => {
    const { notes, take } = setup()
    notes.setSustain('midi', true)
    notes.setSustain('computer', true)
    notes.noteOn('a', 60, 100)
    notes.noteOff('a', 60)
    notes.setSustain('midi', false)
    expect(take()).toEqual(['on 60@100'])
    notes.setSustain('computer', false)
    expect(take()).toEqual(['release 60#0'])
  })
  it('releases only what one source owned', () => {
    const { notes, take } = setup()
    notes.noteOn('midi:x:0', 60, 100)
    notes.noteOn('pointer:1', 64, 100)
    notes.setSustain('midi:x:0', true)
    take()
    notes.releaseSource('midi:x:')
    expect(take()).toEqual(['release 60#0'])
    expect(notes.snapshot()).toMatchObject({ sustain: false, held: new Set([64]) })
  })
  it('steals releasing voices first, then pedal-held, then the oldest key', () => {
    const { notes, take } = setup(3)
    notes.noteOn('a', 60, 100)
    notes.noteOn('a', 61, 100)
    notes.noteOn('a', 62, 100)
    notes.noteOff('a', 62)
    take()
    notes.noteOn('a', 63, 100)
    expect(take()).toEqual(['cut 62#2', 'on 63@100'])
    notes.setSustain('p', true)
    notes.noteOff('a', 61)
    notes.noteOn('a', 64, 100)
    expect(take()).toEqual(['cut 61#1', 'on 64@100'])
    notes.noteOn('a', 65, 100)
    expect(take()).toEqual(['cut 60#0', 'on 65@100'])
    expect(notes.snapshot().voices).toBe(3)
  })
})
