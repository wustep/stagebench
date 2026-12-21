/** Web MIDI: listens on every input, velocity notes and sustain (CC64). */
export interface MidiInputLike {
  id: string
  name?: string | null
  state?: string
  onmidimessage: ((event: { data: Uint8Array | number[] | null }) => void) | null
}

export interface MidiAccessLike {
  inputs: { forEach(callback: (input: MidiInputLike) => void): void }
  onstatechange: ((event?: unknown) => void) | null
}

export type MidiRequest = (() => Promise<MidiAccessLike>) | null

export interface NoteSink {
  noteOn(source: string, note: number, velocity: number): void
  noteOff(source: string, note: number): void
  setSustain(source: string, down: boolean): void
  releaseSource(prefix: string): void
}

export type MidiPhase = 'unsupported' | 'requesting' | 'denied' | 'no-inputs' | 'connected' | 'disconnected'

export interface MidiStatus {
  phase: MidiPhase
  inputs: number
  message: string
}

const MESSAGES: Record<MidiPhase, string> = {
  unsupported: 'Web MIDI is not supported by this browser',
  requesting: 'Waiting for MIDI permission',
  denied: 'MIDI access denied',
  'no-inputs': 'No MIDI input connected',
  disconnected: 'MIDI input disconnected',
  connected: 'MIDI input connected',
}

export function handleMidiMessage(
  sink: NoteSink,
  inputId: string,
  data: ArrayLike<number> | null,
  onBend: (bend: number) => void = () => {},
  onController: (source: 'wheel' | 'pedal', value: number) => void = () => {},
) {
  if (!data || data.length < 2) return
  const status = data[0]! & 0xf0
  const source = `midi:${inputId}:${data[0]! & 0x0f}`
  const first = data[1]!
  const second = data[2] ?? 0
  if (status === 0x90 && second > 0) sink.noteOn(source, first, second)
  else if (status === 0x80 || status === 0x90) sink.noteOff(source, first)
  else if (status === 0xb0 && first === 64) sink.setSustain(source, second >= 64)
  else if (status === 0xb0 && (first === 120 || first === 123)) sink.releaseSource(source)
  // Modulation wheel and control (expression) pedal.
  else if (status === 0xb0 && first === 1) onController('wheel', second)
  else if (status === 0xb0 && first === 11) onController('pedal', second)
  // Pitch bend, -1..1 around the centre value 8192.
  else if (status === 0xe0) onBend(Math.max(-1, (((second << 7) | first) - 8192) / 8191))
}

export function createMidi(
  request: MidiRequest,
  sink: NoteSink,
  onNote: () => void = () => {},
  onBend: (bend: number) => void = () => {},
  onController: (source: 'wheel' | 'pedal', value: number) => void = () => {},
) {
  let status: MidiStatus = { phase: request ? 'requesting' : 'unsupported', inputs: 0, message: '' }
  status.message = MESSAGES[status.phase]
  let access: MidiAccessLike | null = null
  let pending = false
  let disposed = false
  const attached = new Map<string, MidiInputLike>()
  const listeners = new Set<() => void>()

  const publish = (phase: MidiPhase) => {
    const names = [...attached.values()].map((i) => i.name).filter(Boolean)
    status = {
      phase,
      inputs: attached.size,
      message: phase === 'connected' && names.length ? `MIDI: ${names.join(', ')}` : MESSAGES[phase],
    }
    for (const listener of listeners) listener()
  }

  const detach = (id: string) => {
    const input = attached.get(id)
    if (input) input.onmidimessage = null
    attached.delete(id)
    sink.releaseSource(`midi:${id}:`)
  }

  const scan = () => {
    if (!access || disposed) return
    const present = new Set<string>()
    let lost = false
    access.inputs.forEach((input) => {
      if (input.state === 'disconnected') return
      present.add(input.id)
      if (attached.get(input.id) === input) return
      attached.set(input.id, input)
      input.onmidimessage = (event) => {
        if (event.data && (event.data[0]! & 0xf0) === 0x90) onNote()
        handleMidiMessage(sink, input.id, event.data, onBend, onController)
      }
    })
    for (const id of attached.keys()) {
      if (present.has(id)) continue
      detach(id)
      lost = true
    }
    publish(attached.size ? 'connected' : lost || status.phase === 'disconnected' ? 'disconnected' : 'no-inputs')
  }

  return {
    async connect() {
      if (!request || access || pending || disposed) return
      pending = true
      publish('requesting')
      try {
        const granted = await request()
        if (disposed) return
        access = granted
        access.onstatechange = scan
        scan()
      } catch {
        if (!disposed) publish('denied')
      } finally {
        pending = false
      }
    },
    status: () => status,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    dispose() {
      disposed = true
      for (const id of attached.keys()) detach(id)
      if (access) access.onstatechange = null
      access = null
      listeners.clear()
    },
  }
}
