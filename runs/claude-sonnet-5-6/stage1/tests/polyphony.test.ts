import { describe, expect, it } from 'vitest'
import { NoteEngine } from '../src/audio/noteEngine'
import { layerForVelocity, levelForVelocity } from '../src/audio/sampler'
import { recorder } from './support/recorder'

describe('piano.basic-sustain-polyphony', () => {
  it('holds released notes while the pedal is down and drops them when it lifts', () => {
    const { source, log } = recorder()
    const engine = new NoteEngine(source)
    engine.setSustain('midi:x:0', true)
    engine.noteOn('a', 60, 90)
    engine.noteOff('a', 60)
    expect(log).toEqual(['start 1 60 90'])
    expect(engine.voiceStates()).toEqual([{ note: 60, state: 'sustained' }])
    engine.setSustain('midi:x:0', false)
    expect(log.at(-1)).toBe('release 1')
  })

  it('does not release a key still held when the pedal lifts', () => {
    const { source, log } = recorder()
    const engine = new NoteEngine(source)
    engine.noteOn('a', 60, 90)
    engine.setSustain('ui', true)
    engine.setSustain('ui', false)
    expect(log).toEqual(['start 1 60 90'])
  })

  it('stays down until every pedal source lifts', () => {
    const { source } = recorder()
    const engine = new NoteEngine(source)
    engine.setSustain('ui', true)
    engine.setSustain('key:space', true)
    engine.setSustain('ui', false)
    expect(engine.snapshot().sustain).toBe(true)
    engine.setSustain('key:space', false)
    expect(engine.snapshot().sustain).toBe(false)
  })

  it('sounds many voices at once and never exceeds the limit', () => {
    const { source } = recorder()
    const engine = new NoteEngine(source, 8)
    for (let n = 0; n < 30; n += 1) engine.noteOn('a', 40 + n, 90)
    expect(engine.snapshot().voices).toBe(8)
    expect(engine.voiceStates().map((v) => v.note)).toEqual([62, 63, 64, 65, 66, 67, 68, 69])
  })

  it('steals releasing voices first, then sustained, then the oldest held', () => {
    const { source, log } = recorder()
    const engine = new NoteEngine(source, 3)
    engine.noteOn('a', 60, 90)
    engine.noteOn('a', 62, 90)
    engine.noteOn('a', 64, 90)
    engine.noteOff('a', 64) // voice 3 releasing
    engine.noteOn('a', 65, 90)
    expect(log).toContain('kill 3')
    engine.setSustain('ui', true)
    engine.noteOff('a', 62) // voice 2 sustained
    engine.noteOn('a', 67, 90)
    expect(log).toContain('kill 2')
    engine.noteOn('a', 69, 90) // all held: oldest goes
    expect(log).toContain('kill 1')
  })

  it('maps velocity to louder levels and brighter layers', () => {
    const levels = Array.from({ length: 127 }, (_, i) => levelForVelocity(i + 1))
    levels.slice(1).forEach((level, i) => expect(level).toBeGreaterThan(levels[i]!))
    expect(levelForVelocity(127) - levelForVelocity(20)).toBeGreaterThan(18)
    expect([1, 50, 90, 127].map(layerForVelocity)).toEqual([3, 7, 10, 13])
  })
})
