// @vitest-environment node
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { GRAND_ZONES } from '../src/audio/sampleMap.generated'
import { KEYS } from '../src/hardware/keybed'

const details = JSON.parse(readFileSync('IMPLEMENTATION_DETAILS.json', 'utf8'))

describe('bundled sample set', () => {
  it('declares exactly the audio files that are bundled', () => {
    const declared = details.audio.files.map((f: { path: string }) => f.path).sort()
    const bundled = readdirSync('public', { recursive: true, encoding: 'utf8' })
      .filter((f) => /\.(ogg|wav|flac|mp3|m4a)$/.test(f))
      .map((f) => `public/${f}`)
      .sort()
    expect(declared).toEqual(bundled)
    expect(GRAND_ZONES.map((z) => `public/${z.url}`).sort()).toEqual(bundled)
    for (const zone of GRAND_ZONES) expect(existsSync(`public/${zone.url}`)).toBe(true)
  })

  it('names a pack recording for each file and credits its author', () => {
    for (const file of details.audio.files) {
      expect(file.origin).toBe('pack')
      expect(file.packFile).toMatch(/^grand\/salamander-grand-v3\/Samples\/[A-G]#?\dv\d+\.flac$/)
    }
    expect(details.audio.sampleSources).toEqual([
      expect.objectContaining({ id: 'salamander-grand-v3', license: 'CC-BY-3.0' }),
    ])
    expect(readFileSync('src/ui/StatusBar.tsx', 'utf8')).toContain('Alexander Holm')
  })

  it('covers every key within one semitone with four velocity layers', () => {
    for (const key of KEYS) {
      const near = GRAND_ZONES.filter((z) => Math.abs(z.root - key.note) <= 1)
      expect(new Set(near.map((z) => z.layer)).size, key.name).toBe(4)
    }
  })
})
