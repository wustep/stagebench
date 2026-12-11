import type { Sound, Voice } from './notes'

export type Load = (path: string) => Promise<ArrayBuffer>
export type AudioStatus =
  | 'Loading · synth fallback'
  | 'Grand ready'
  | 'Sample error · synth fallback'
  | 'Audio unavailable'
  | 'Audio suspended · tap to resume'

// Keep the middle register's natural tuning. Compensate for the grand's
// measured upward stretch in the treble (A4 through C8, in minor thirds).
const trebleCents = [3, 3, 3, 5, 7, 9, 11, 15, 15, 21, 21, 27, 31, 38]
export function synthetic(ctx: BaseAudioContext, note: number) {
  const rate = ctx.sampleRate
  const buffer = ctx.createBuffer(1, rate * 4, rate)
  const samples = buffer.getChannelData(0)
  const hz = 440 * 2 ** ((note - 69) / 12)
  for (const [order, weight] of [
    [1, 0.33],
    [2, 0.14],
    [3, 0.079],
    [4, 0.037],
    [6, 0.025],
  ]) {
    if (hz * order >= rate * 0.47) break
    const step = (Math.PI * 2 * hz * order * (1 + 0.0001 * (order - 1))) / rate
    const decay = Math.exp(-(1 + 0.52 * order + hz * 0.0006) / rate)
    for (let i = 0, a = weight; i < samples.length; i++, a *= decay) {
      samples[i] +=
        Math.sin(step * i) * a * Math.min(1, i / (0.003 * rate), (samples.length - i) / (0.04 * rate))
    }
  }
  return buffer
}

// Match attack energy across velocity layers while retaining differences in spectrum.
function level(buffer: AudioBuffer) {
  const n = Math.min(buffer.length, Math.round(buffer.sampleRate * 0.32))
  let power = 0,
    peak = 0
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const a = buffer.getChannelData(c)
    for (let i = 0; i < n; i++) {
      power += a[i] * a[i]
      peak = Math.max(peak, Math.abs(a[i]))
    }
  }
  return Math.min(0.72 / peak, 0.14 / Math.sqrt(power / (n * buffer.numberOfChannels)), 12)
}
export class Piano implements Sound {
  private bank = new Map<string, { buffer: AudioBuffer; gain: number }>()
  private playing = new Set<Voice>()
  private disposed = false
  private bus: GainNode
  private ceiling: WaveShaperNode
  constructor(
    private ctx: BaseAudioContext,
    private time = () => ctx.currentTime,
  ) {
    this.bus = ctx.createGain()
    this.bus.gain.value = 0.46
    this.ceiling = ctx.createWaveShaper()
    this.ceiling.curve = Float32Array.from({ length: 4097 }, (_, i) => {
      const x = i / 2048 - 1
      return Math.abs(x) < 0.65 ? x : Math.sign(x) * (0.65 + 0.29 * Math.tanh((Math.abs(x) - 0.65) / 0.29))
    })
    this.bus.connect(this.ceiling).connect(ctx.destination)
  }
  get count() {
    return this.playing.size
  }
  async load(load: Load) {
    const cuts = Array.from({ length: 30 }, (_, i) => 21 + i * 3).flatMap((n) => [n + '-7', n + '-13'])
    const bank = new Map<string, { buffer: AudioBuffer; gain: number }>()
    await Promise.all(
      cuts.map(async (id) => {
        const data = await load('./grand/' + id + '.ogg')
        const buffer = await this.ctx.decodeAudioData(data)
        bank.set(id, { buffer, gain: level(buffer) })
      }),
    )
    if (!this.disposed) this.bank = bank
  }
  play(note: number, velocity: number, end: () => void): Voice {
    const root = Math.min(108, Math.max(21, 3 * Math.round(note / 3)))
    const cut = this.bank.get(root + '-' + (velocity < 88 ? 7 : 13))
    const source = this.ctx.createBufferSource(),
      gain = this.ctx.createGain()
    source.buffer = cut?.buffer ?? synthetic(this.ctx, note)
    const stretch = trebleCents[(root - 69) / 3] ?? 0
    source.playbackRate.value = cut ? 2 ** ((note - root - stretch / 100) / 12) : 1
    const amplitude = (cut?.gain ?? 1) * (0.025 + 0.975 * (velocity / 127) ** 1.4)
    source.connect(gain).connect(this.bus)
    const start = this.time()
    gain.gain.setValueAtTime(amplitude, start)
    let stop = Infinity
    const disconnect = () => {
      source.onended = null
      source.disconnect()
      gain.disconnect()
      this.playing.delete(voice)
    }
    const voice: Voice = {
      release: (fast) => {
        if (this.disposed) {
          source.stop()
          disconnect()
          return
        }
        const now = this.time(),
          tail = fast ? 0.024 : 0.31
        if (now + tail >= stop) return
        // Preserve continuity even when panic interrupts an existing release.
        if (stop === Infinity) gain.gain.setValueAtTime(amplitude, now)
        else if (gain.gain.cancelAndHoldAtTime) gain.gain.cancelAndHoldAtTime(now)
        else {
          const current = gain.gain.value
          gain.gain.cancelScheduledValues(now)
          gain.gain.setValueAtTime(current, now)
        }
        gain.gain.exponentialRampToValueAtTime(amplitude * 0.0001, now + tail)
        stop = now + tail
        source.stop(stop)
      },
    }
    source.onended = () => {
      disconnect()
      end()
    }
    this.playing.add(voice)
    source.start(start)
    return voice
  }
  silence() {
    this.playing.forEach((v) => v.release(true))
  }
  dispose() {
    this.disposed = true
    this.silence()
    this.bus.disconnect()
    this.ceiling.disconnect()
    this.playing.clear()
    this.bank.clear()
  }
}

export interface Device extends Sound {
  unlock(): void
  close(): void
}
export function audioDevice(
  report: (s: AudioStatus) => void,
  create = () => new AudioContext({ latencyHint: 'interactive' }),
  load: Load = async (path) => {
    const res = await fetch(path)
    if (!res.ok) throw Error('Sample missing')
    return res.arrayBuffer()
  },
): Device {
  let ctx: AudioContext
  try {
    ctx = create()
  } catch {
    report('Audio unavailable')
    return { unlock() {}, close() {}, silence() {}, play: () => ({ release() {} }) }
  }
  const piano = new Piano(ctx)
  let closed = false,
    status: AudioStatus = 'Loading · synth fallback'
  function show(s: AudioStatus) {
    status = s
    if (!closed) report(s)
  }
  show(status)
  void piano.load(load).then(
    () => show('Grand ready'),
    () => show('Sample error · synth fallback'),
  )
  function unlock() {
    if (ctx.state === 'suspended')
      void ctx.resume().then(
        () => {
          if (!closed) report(status)
        },
        () => {
          if (!closed) report('Audio suspended · tap to resume')
        },
      )
  }
  return {
    unlock,
    play(note, v, end) {
      unlock()
      return piano.play(note, v, end)
    },
    silence() {
      piano.silence()
    },
    close() {
      closed = true
      piano.dispose()
      void ctx.close()
    },
  }
}
