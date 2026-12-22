// @vitest-environment node
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SETS } from '../src/audio/sampleSets'
import { MODELS } from '../src/state/models'

const details = JSON.parse(readFileSync('IMPLEMENTATION_DETAILS.json', 'utf8'))
const files = readdirSync('public', { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && /\.(ogg|wav|mp3|flac|m4a|sf2|sfz)$/i.test(entry.name))
  .map((entry) => join(entry.parentPath, entry.name))
interface Declared { path: string; origin: string; packFile: string; processing: string }

describe('bundled recordings', () => {
  it('declares every audio file, and only files that exist', () => {
    const declared = (details.audio.files as Declared[]).map(({ path }) => path)
    expect(declared.toSorted()).toEqual(files.toSorted())
  })
  it('credits the pack source of every file, and no source that is unused', () => {
    const credited = (details.audio.sampleSources as Array<{ id: string }>).map(({ id }) => id)
    const used = (details.audio.files as Declared[]).map(({ path, origin, packFile, processing }) => {
      expect(origin, path).toBe('pack')
      expect(processing, path).toMatch(/Vorbis/)
      return packFile.split('/')[1]!
    })
    expect([...new Set(used)].toSorted()).toEqual(credited.toSorted())
  })
  it('loads every recorded model from files in the bundle', () => {
    for (const { id, source } of MODELS) {
      const { samples } = SETS[id]
      if (source !== 'recorded') continue
      expect(samples.length, id).toBeGreaterThan(10)
      for (const { file } of samples) expect(files, file).toContain(`public/samples/${id}/${file}`)
    }
  })
  it('loads both pipe ranks from files in the bundle', () => {
    for (const id of ['pipe-flute', 'pipe-principal'] as const) {
      expect(SETS[id].samples.length, id).toBeGreaterThan(10)
      for (const { file } of SETS[id].samples) expect(files, file).toContain(`public/samples/${id}/${file}`)
    }
  })
})
