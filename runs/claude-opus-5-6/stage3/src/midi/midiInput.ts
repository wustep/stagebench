export type MidiStatus =
  | { kind: 'unsupported' }
  | { kind: 'requesting' }
  | { kind: 'denied' }
  | { kind: 'no-device' }
  | { kind: 'connected'; names: readonly string[] }
  | { kind: 'disconnected'; name: string }

export interface MidiHandlers {
  noteOn(source: string, midi: number, velocity: number): void
  noteOff(source: string, midi: number): void
  sustain(source: string, down: boolean): void
  allNotesOff(source: string): void
  /** Pitch bend, -1 to 1. */
  bend(value: number): void
  /** Modulation wheel (CC 1) and control pedal (CC 11), 0 to 1. */
  wheel(value: number): void
  pedal(value: number): void
}

export type RequestMidi = (() => Promise<MIDIAccess>) | null

/** Source prefix owning everything one port plays, so unplugging it releases exactly its notes. */
const portSource = (portId: string) => `midi:${portId}:`

/** Listens to every connected input. Safe to `start` again after a refusal. */
export class MidiInputs {
  private access: MIDIAccess | null = null
  private readonly ports = new Map<string, MIDIInput>()
  private status: MidiStatus = { kind: 'requesting' }
  private disposed = false

  constructor(private readonly request: RequestMidi, private readonly handlers: MidiHandlers, private readonly onStatus: (status: MidiStatus) => void) {}

  getStatus() { return this.status }

  async start() {
    if (!this.request) return this.set({ kind: 'unsupported' })
    this.set({ kind: 'requesting' })
    try {
      const access = await this.request()
      if (this.disposed) return
      this.access = access
      access.onstatechange = () => this.sync()
      this.sync()
    } catch {
      if (!this.disposed) this.set({ kind: 'denied' })
    }
  }

  dispose() {
    this.disposed = true
    if (this.access) this.access.onstatechange = null
    for (const port of this.ports.values()) port.onmidimessage = null
    this.ports.clear()
    this.access = null
  }

  private sync() {
    const present = new Map<string, MIDIInput>()
    this.access?.inputs.forEach((port) => { if (port.state !== 'disconnected') present.set(port.id, port) })
    let lost: string | null = null
    for (const [id, port] of this.ports) {
      if (present.has(id)) continue
      port.onmidimessage = null
      this.ports.delete(id)
      this.handlers.allNotesOff(portSource(id))
      lost = port.name ?? 'MIDI input'
    }
    for (const [id, port] of present) {
      this.ports.set(id, port)
      port.onmidimessage = (event) => this.receive(id, event.data)
    }
    if (this.ports.size > 0) this.set({ kind: 'connected', names: [...this.ports.values()].map((port) => port.name ?? 'MIDI input') })
    else if (lost) this.set({ kind: 'disconnected', name: lost })
    else if (this.status.kind !== 'disconnected') this.set({ kind: 'no-device' })
  }

  private receive(portId: string, data: Uint8Array | null) {
    if (!data || data.length < 3) return
    const [status, first, second] = data as unknown as [number, number, number]
    const source = `${portSource(portId)}${status & 0x0f}`
    switch (status & 0xf0) {
      case 0x90: return second > 0 ? this.handlers.noteOn(source, first, second) : this.handlers.noteOff(source, first)
      case 0x80: return this.handlers.noteOff(source, first)
      case 0xe0: {
        const raw = first + second * 128 - 8192
        return this.handlers.bend(raw < 0 ? raw / 8192 : raw / 8191)
      }
      case 0xb0:
        if (first === 1) this.handlers.wheel(second / 127)
        else if (first === 11) this.handlers.pedal(second / 127)
        else if (first === 64) this.handlers.sustain(source, second >= 64)
        else if (first === 121) this.handlers.sustain(source, false)
        else if (first === 120 || first >= 123) this.handlers.allNotesOff(source)
    }
  }

  private set(status: MidiStatus) {
    this.status = status
    this.onStatus(status)
  }
}
