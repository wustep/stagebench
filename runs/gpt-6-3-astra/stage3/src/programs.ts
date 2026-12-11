import { location, defaults, session, sceneFlags, type Patch, type Source } from './settings'
import { edit } from './bindings'

export type StoragePort = Pick<Storage, 'getItem' | 'setItem'>
const storageKey = 'stage4.bank.3'
export function record(p: Patch) {
  const sound: Partial<Patch> = { ...p }
  for (const key of Object.keys(session()) as (keyof Patch)[]) delete sound[key]
  return structuredClone(sound as Omit<Patch, keyof ReturnType<typeof session>>)
}
export type Program = ReturnType<typeof record>
export { location }
function factory(_: unknown, i: number) {
  const p = defaults(),
    a = p.parts[0],
    o = p.organ.parts[0],
    s = p.synth.parts[0]
  const n = i >= 32 ? 0 : i
  p.name =
    [
      'Concert Grand',
      'Velvet Tines',
      'Gospel Rotor',
      'Vox Club',
      'Wide Horizon',
      'Clockwork',
      'Bass & Keys',
      'After Hours',
      'Cathedral',
      'Farf Combo',
      'Sync Lead',
      'FM Glass',
    ][n] ?? 'Studio ' + location(i)
  if (i >= 32) p.name = 'Live Grand ' + (i - 31)
  if (n === 1) {
    a.type = 2
    a.tone = 4
    a.fx.mod2.on = true
  }
  if ([2, 3, 8, 9].includes(n)) {
    p.on = false
    p.organ.on = true
    p.target = 2
    o.model = n === 2 ? 0 : n === 3 ? 1 : n === 8 ? 3 : 2
    o.percussion = n === 2
    o.vibrato = n !== 8
    p.rotor.organ = n === 2
    p.organ.fx.reverb.on = true
    p.organ.fx.reverb.type = n === 8 ? 5 : 0
    if (n === 2) p.morphs.push({ key: 'rotor.fast', source: 'wheel', end: 1 })
  }
  if ([4, 5, 6, 7, 10, 11].includes(n)) {
    p.synth.on = true
    p.on = n === 6 || n === 7
    p.target = 3
    s.fx.reverb.on = n !== 6
    if (n === 4) {
      s.ampEnv.attack = 66
      s.ampEnv.release = 80
      s.unison = 2
      s.freq = 48
      p.morphs.push({ key: 'synth.0.freq', source: 'wheel', end: 96 })
    }
    if (n === 5) {
      s.wave = 9
      s.run = true
      s.arpSync = true
      s.direction = 2
      s.ampEnv.decay = 55
      s.fx.delay.on = true
      s.fx.delay.sync = true
      s.fx.delay.division = 50
    }
    if (n === 6) {
      p.split = true
      p.points[1].width = 6
      s.zone.to = 0
      a.zone.from = 1
      s.wave = 3
      s.freq = 38
      s.voice = 1
      s.octave = -1
    }
    if (n === 7) {
      a.type = 2
      s.level = 33
      s.freq = 43
      s.ampEnv.attack = 53
      p.organ.on = true
      o.level = 24
    }
    if (n === 10) {
      s.wave = 7
      s.voice = 2
      s.vib = 2
      s.oscAmount = 75
    }
    if (n === 11) {
      s.wave = 13
      s.ampEnv.decay = 75
      s.oscAmount = 67
    }
  }
  p.alternate = sceneFlags(p)
  p.alternate[2] = !p.synth.on
  if (!p.on && !p.organ.on) p.alternate[0] = true
  return record(p)
}

function valid(value: unknown, template: unknown): boolean {
  if (Array.isArray(template))
    return (
      Array.isArray(value) &&
      (!template.length ||
        (value.length === template.length && template.every((item, i) => valid(value[i], item))))
    )
  if (template && typeof template === 'object')
    return (
      !!value &&
      typeof value === 'object' &&
      Object.entries(template).every(([k, v]) => valid(Reflect.get(value, k), v))
    )
  return typeof value === typeof template
}
function restore(p: Patch, sound: Program, slot: number): Patch {
  const { master, bend, wheel, pedal, dial, list } = p
  return { ...session(), master, bend, wheel, pedal, dial, list, slot, ...structuredClone(sound) }
}
export class Bank {
  slots = Array.from({ length: 40 }, factory)
  patch = defaults()
  private source?: Patch
  private regular = 0
  private live = 32
  private lastSource = ''
  private lastPress = -Infinity
  private latched = false
  private issue = ''
  constructor(
    private storage?: StoragePort,
    private now = () => performance.now(),
  ) {
    try {
      const data = storage?.getItem(storageKey)
      if (data) {
        const saved = JSON.parse(data)
        if (
          saved.version !== 3 ||
          !Array.isArray(saved.slots) ||
          saved.slots.length !== 40 ||
          !saved.slots.every((s: unknown) => valid(s, this.slots[0]))
        )
          throw Error()
        this.slots = saved.slots
      }
    } catch {
      this.issue = 'Could not read bank · factory settings loaded'
    }
    this.patch = restore(this.patch, this.slots[0], 0)
    this.patch.notice = this.issue
  }
  private save(slot: number, sound: Program) {
    this.slots[slot] = sound
    try {
      this.storage?.setItem(storageKey, JSON.stringify({ version: 3, slots: this.slots }))
      this.issue = ''
    } catch {
      this.issue = 'Storage unavailable · session only'
    }
  }
  private select(slot: number) {
    const p = this.patch
    if (slot < 0 || slot >= 40) return
    if (slot >= 32) this.live = slot
    else this.regular = slot
    this.patch = restore(p, this.slots[slot], slot)
    if (this.source) {
      this.patch.store = 'destination'
      this.patch.naming = p.naming
    }
    this.latched = false
  }
  private store(as: boolean) {
    const p = this.patch
    if (!this.source) {
      p.menu = ''
      this.source = structuredClone({ ...p, shift: false, menu: '', list: false })
      p.naming = p.name
      p.store = as ? 'name' : 'destination'
      p.list = false
    } else if (p.store === 'name') {
      p.naming = p.naming.trim() || this.source.name
      p.store = 'destination'
    } else {
      const sound = record(this.source)
      sound.name = p.naming.trim() || this.source.name
      this.save(p.slot, sound)
      this.source = undefined
      this.select(p.slot)
      this.patch.notice = 'Stored ' + location(p.slot)
    }
  }
  private cancel() {
    const p = this.patch
    if (this.source) {
      this.patch = { ...this.source, master: p.master, wheel: p.wheel, pedal: p.pedal, bend: p.bend }
      if (this.patch.slot < 32) this.regular = this.patch.slot
      else this.live = this.patch.slot
      this.source = undefined
    } else {
      p.assign = ''
      p.menu = ''
      p.list = false
      p.shift = false
      this.latched = false
    }
  }
  private morph(source: Source, shift: boolean, now: number, latch: boolean) {
    const p = this.patch
    if (shift) {
      p.morphs = p.morphs.filter((m) => m.source !== source)
      p.assign = ''
      this.latched = false
    } else if (p.assign === source && this.latched) {
      p.assign = ''
      this.latched = false
    } else {
      this.latched = latch || (this.lastSource === source && now - this.lastPress < 420)
      p.assign = source
    }
    this.lastPress = now
    this.lastSource = source
  }
  // One dispatcher for the panel, editor and MIDI. Audition uses a separate
  // working copy so selecting a destination cannot overwrite the source.
  change(id: string, v = -1, shift = false, name?: string) {
    const now = this.now()
    const p = (this.patch = { ...this.patch, notice: '' })
    shift ||= p.shift
    if (id !== 'effects-shift') p.shift = false
    if (p.menu === 'model') p.menu = ''
    const slot = p.slot
    const live = slot >= 32
    const source = id.endsWith('wheel') ? 'wheel' : 'pedal'
    const select = (i: number) => this.select(live ? 32 + (((i % 8) + 8) % 8) : ((i % 32) + 32) % 32)
    if (id === 'program-shift' || id === 'exit') {
      if (this.source || p.menu || p.list || p.assign || id === 'exit') this.cancel()
      else p.shift = !shift
    } else if (id === 'name') p.naming = (name ?? '').slice(0, 24)
    else if (id === 'program-store' || id === 'store-as') this.store(shift || id === 'store-as')
    else if (id === 'recall') this.select(v)
    else if (id === 'program-live-mode' && !shift) this.select(live ? this.regular : this.live)
    else if (/^program-program-[1-8]$/.test(id) && !shift) {
      this.select(Math.floor(slot / 8) * 8 + Number(id.at(-1)) - 1)
      if (this.patch.slot === slot) this.patch.notice = 'Recalled ' + this.patch.name
    } else if (id.startsWith('program-page-') && !shift)
      select(slot + (id.endsWith('next') ? 1 : -1) * (live ? 1 : 8))
    else if (id === 'program-program-view' || id === 'list') p.list = !p.list
    else if (id === 'program-dial-limit') {
      p.dial = v
      if (shift) {
        p.list = true
        p.menu = ''
      } else if (p.menu === 'clock') p.clock = v ? 300 : 30
      else if (p.menu === 'transpose') {
        p.transpose = v ? 6 : -6
        p.transposing = true
      } else this.select(live ? (v ? 39 : 32) : v ? 31 : 0)
    } else if (id === 'program-program-dial') {
      const delta = Math.round(v) - p.dial
      p.dial = Math.round(v)
      if (shift) {
        p.list = true
        p.menu = ''
      } else if (p.menu === 'clock') p.clock = Math.min(300, Math.max(30, p.clock + delta))
      else if (p.menu === 'transpose') {
        p.transpose = Math.min(6, Math.max(-6, p.transpose + delta))
        p.transposing = true
      } else if (delta) select(slot + delta)
    } else if (id === 'program-master-clock-tap-set') {
      if (v === -2) p.menu = 'clock'
      else {
        p.taps = [...p.taps.filter((t) => now - t <= 6200), now].slice(-4)
        if (p.taps.length === 4)
          p.clock = Math.max(30, Math.min(300, Math.round(180000 / (now - p.taps[0]))))
      }
    } else if (id === 'program-transpose' && !shift) {
      if (v === -2) p.menu = 'transpose'
      else {
        p.transposing = !p.transposing
        if (p.transposing && !p.transpose) p.menu = 'transpose'
        else p.menu = ''
      }
    } else if (id === 'panic' || (id === 'program-transpose' && shift)) {
      p.bend = 50
      p.wheel = p.pedal = 0
      p.assign = ''
      p.solo = false
      p.menu = ''
      p.notice = 'Panic · all notes off'
      this.latched = false
    } else if (id === 'program-split' && v === -2) {
      p.split = true
      p.menu = 'split'
    } else if (id === 'program-solo' && !shift) p.solo = !p.solo
    else if (id === 'morph-release') {
      if (!this.latched) {
        p.assign = ''
        p.notice = 'Double-tap to latch ' + this.lastSource
      }
    } else if (id === 'program-morph-assign-wheel' || id === 'program-morph-assign-control-pedal')
      this.morph(source, shift, now, v === -1)
    else if (id === 'unassign') {
      p.morphs = p.morphs.filter((_, i) => i !== v)
    } else this.patch = edit(p, id, v, shift, now)
    const next = this.patch
    const sound = record(next)
    next.dirty = JSON.stringify(sound) !== JSON.stringify(this.slots[next.slot])
    if (next.slot >= 32 && next.dirty && !this.source) {
      this.save(next.slot, sound)
      next.dirty = false
    }
    if (this.issue) next.notice = this.issue
    return next
  }
}
