import { describe, expect, it } from 'vitest'
import { NoteEngine } from '../src/audio/noteEngine'
import { recorder } from './support/recorder'

describe('piano.basic-note-lifecycle', () => {
  it('starts on note-on and releases on note-off; node end retires the voice', () => {
    const { source, log, ends } = recorder()
    const engine = new NoteEngine(source)
    engine.noteOn('a', 60, 90)
    expect(engine.snapshot().held.has(60)).toBe(true)
    engine.noteOff('a', 60)
    expect(log).toEqual(['start 1 60 90', 'release 1'])
    expect(engine.voiceStates()).toEqual([{ note: 60, state: 'releasing' }])
    ends[1]!()
    expect(engine.snapshot().voices).toBe(0)
  })

  it('damps the old voice on a repeated note', () => {
    const { source, log } = recorder()
    const engine = new NoteEngine(source)
    engine.noteOn('a', 60, 90)
    engine.noteOn('a', 60, 40)
    expect(log).toEqual(['start 1 60 90', 'release 1', 'start 2 60 40'])
    engine.noteOff('a', 60)
    expect(log.at(-1)).toBe('release 2')
  })

  it('keeps an overlapped note sounding until the last input lets go', () => {
    const { source, log } = recorder()
    const engine = new NoteEngine(source)
    engine.noteOn('pointer:1', 64, 90)
    engine.noteOn('midi:x:0', 64, 90)
    engine.noteOff('pointer:1', 64)
    expect(engine.snapshot().held.has(64)).toBe(true)
    expect(log).not.toContain('release 2')
    engine.noteOff('midi:x:0', 64)
    expect(log).toContain('release 2')
  })

  it('ignores stray note-offs, invalid notes and treats velocity 0 as note-off', () => {
    const { source, log } = recorder()
    const engine = new NoteEngine(source)
    engine.noteOff('a', 60)
    engine.noteOn('a', 200, 90)
    engine.noteOn('a', 60.5, 90)
    expect(log).toEqual([])
    engine.noteOn('a', 60, 90)
    engine.noteOn('a', 60, 0)
    expect(log).toEqual(['start 1 60 90', 'release 1'])
  })

  it('silences and forgets everything on all-notes-off', () => {
    const { source, log, ends } = recorder()
    const engine = new NoteEngine(source)
    engine.noteOn('a', 60, 90)
    engine.noteOn('a', 64, 90)
    engine.setSustain('ui', true)
    engine.allNotesOff()
    expect(log.filter((l) => l.startsWith('kill'))).toEqual(['kill 1', 'kill 2'])
    expect(engine.snapshot()).toMatchObject({ voices: 0, sustain: false })
    expect(engine.snapshot().held.size).toBe(0)
    ends[1]!()
    expect(engine.snapshot().voices).toBe(0)
  })
})
