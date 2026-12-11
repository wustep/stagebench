export const organModels = ['B3', 'Vox', 'Farf', 'Pipe 1', 'B3 Bass', 'Pipe 2']
export const scanner = ['C1', 'C2', 'C3', 'V1', 'V2', 'V3']
export const categories = ['Pure', 'Sync', 'Multi', 'Super', 'FM-H']
export const families = [
  ['Sine', 'Triangle', 'Saw', 'Square', 'Pulse 33', 'Pulse 10', 'White Noise'],
  ['Sync Saw', 'Sync Square'],
  ['Multi Saw', 'Multi Saw 8ve'],
  ['Super Saw', 'Super Square'],
  ['FM 2-op (algorithm A)'],
]
export const waves = families.flat()
export const category = (wave: number) => families.findIndex((row) => row.includes(waves[wave]))
export const filterTypes = ['LP12', 'LP24', 'HP', 'BP']
export const shapes = ['Triangle', 'Saw down', 'Saw up', 'Square', 'Sample & Hold']
export const destinations = ['Off', 'Osc Pitch', 'Osc Ctrl', 'Filter Freq']
export const modes = ['Poly', 'Mono', 'Legato']
export const priorities = ['Off', 'Low', 'High']
export const vibrato = ['Off', 'On', 'Wheel']
export const patterns = ['Arp', 'Poly', 'Gate']
export const directions = ['Up', 'Down', 'Up/Down', 'Random']
export const subdivisions = ['1/2', '1/2T', '1/4', '1/4T', '1/8', '1/8T', '1/16', '1/16T']
export const beats = (value: number) =>
  [2, 4 / 3, 1, 2 / 3, 0.5, 1 / 3, 0.25, 1 / 6][Math.round(value * 0.07)]
export const zones = () => ({ from: 0, to: 3 })
export function organPart(i: number) {
  return {
    enabled: i === 0,
    level: i ? 59 : 77,
    octave: 0,
    zone: zones(),
    model: i ? 1 : 0,
    bars: i ? [6, 7, 8, 4, 2, 2, 2, 5, 6] : [8, 6, 8, 5, 3, 4, 2, 2, 1],
    vibrato: false,
    scanner: 2,
    percussion: false,
    soft: false,
    fast: true,
    third: true,
    click: true,
  }
}
export type OrganPart = ReturnType<typeof organPart>
function envelope(decay: number, attack = 4) {
  return { attack, decay, release: 40, velocity: 0 }
}
export type Envelope = ReturnType<typeof envelope>
export function synthPart(i: number) {
  return {
    enabled: i === 0,
    level: [82, 58, 70][i],
    octave: 0,
    zone: zones(),
    wave: [11, 13, 2][i],
    coarse: 0,
    fine: 0,
    control: 34,
    oscAmount: 50,
    pitchEnv: false,
    filter: true,
    filterType: 0,
    freq: 70,
    res: 18,
    tracking: 0,
    drive: 0,
    filterAmount: 32,
    oscEnv: envelope(45),
    filterEnv: envelope(58),
    ampEnv: { ...envelope(100), velocity: 1 },
    lfoShape: 0,
    lfoDest: 0,
    lfoRate: 33,
    lfoAmount: 36,
    lfoSync: false,
    voice: 0,
    priority: 0,
    glide: 36,
    unison: 0,
    vib: 0,
    vibRate: 5,
    vibAmount: 5,
    arp: 0,
    arpRate: 60,
    arpSync: false,
    range: 2,
    hardness: 60,
    direction: 0,
    run: false,
    hold: false,
  }
}
export type SynthPart = ReturnType<typeof synthPart>
export const lfoHz = (s: SynthPart, clock: number) =>
  s.lfoSync ? clock / 60 / beats(s.lfoRate) : 0.1 * 200 ** (s.lfoRate / 100)
export const arpHz = (s: SynthPart, clock: number) =>
  s.arpSync ? clock / 60 / beats(s.arpRate) : (30 + s.arpRate * 5.7) / 60
export const cutoff = (v: number) => 30 * 600 ** (v / 100)
export const seconds = (v: number) => 0.003 * 2000 ** (v / 100)
