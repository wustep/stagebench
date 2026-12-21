// @vitest-environment node
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { MODELS, PRIMARY_MODELS } from '../src/audio/library'
import { SAMPLE_ZONES } from '../src/audio/sampleMap.generated'
import type { SampleZone } from '../src/audio/types'
import { KEYS } from '../src/hardware/keybed'

const details = JSON.parse(readFileSync('IMPLEMENTATION_DETAILS.json', 'utf8'))
const sets: Record<string, readonly SampleZone[]> = SAMPLE_ZONES
const all = Object.values(sets).flat()

describe('bundled sample sets', () => {
  it('declares exactly the audio files that are bundled, and uses every one', () => {
    const declared = details.audio.files.map((f: { path: string }) => f.path).sort()
    const bundled = readdirSync('public', { recursive: true, encoding: 'utf8' })
      .filter((f) => /\.(ogg|wav|flac|mp3|m4a)$/.test(f))
      .map((f) => `public/${f}`)
      .sort()
    expect(declared).toEqual(bundled)
    expect(all.map((z) => `public/${z.url}`).sort()).toEqual(bundled)
    for (const zone of all) expect(existsSync(`public/${zone.url}`)).toBe(true)
  })

  it('names a pack recording for each file and credits every source', () => {
    for (const file of details.audio.files) {
      expect(file.origin).toBe('pack')
      expect(file.packFile).toMatch(/^(grand|upright|electric)\/.+\.(flac|wav)$/)
    }
    expect(details.audio.sampleSources.map((s: { id: string }) => s.id).sort()).toEqual([
      'greg-sullivan-e-pianos',
      'learman-rhodes-gm',
      'salamander-grand-v3',
      'upright-piano-kw',
    ])
    const credits = readFileSync('src/ui/StatusBar.tsx', 'utf8')
    for (const name of ['Alexander Holm', 'Greg Sullivan', 'FreePats', 'Jeff Learman']) expect(credits).toContain(name)
    for (const generated of details.audio.generatedSources) expect(generated.description).toMatch(/[Nn]ot (a )?recording/)
  })

  it('records every sampled model and synthesizes the rest', () => {
    for (const model of MODELS) expect(Boolean(sets[model.id]?.length), model.id).toBe(!model.synth)
    for (const id of PRIMARY_MODELS) expect(sets[id]!.length).toBeGreaterThanOrEqual(15)
  })

  it('has enough roots that no key is stretched far', () => {
    const reach = (id: string, limit: number) => {
      for (const key of KEYS) {
        expect(Math.min(...sets[id]!.map((z) => Math.abs(z.root - key.note))), `${id} ${key.name}`).toBeLessThanOrEqual(limit)
      }
    }
    reach('grand', 1)
    reach('upright', 2)
    reach('rhodes', 4)
    // The pack's highest Wurlitzer recording is G#6, eight semitones below E7.
    reach('wurlitzer', 8)
    reach('cp80', 5)
  })

  it('has velocity layers wherever the pack has them', () => {
    for (const key of KEYS) {
      const near = sets.grand!.filter((z) => Math.abs(z.root - key.note) <= 1)
      expect(new Set(near.map((z) => z.layer)).size, key.name).toBe(4)
    }
    expect(new Set(sets.upright!.map((z) => z.layer)).size).toBe(2)
    expect(new Set(sets.wurlitzer!.map((z) => z.layer)).size).toBeGreaterThanOrEqual(3)
    // The Rhodes was recorded at one dynamic; velocity comes from gain and filtering.
    expect(new Set(sets.rhodes!.map((z) => z.layer)).size).toBe(1)
    for (const zone of sets.rhodes!) expect(zone.loopEnd!).toBeGreaterThan(zone.loopStart!)
  })
})
