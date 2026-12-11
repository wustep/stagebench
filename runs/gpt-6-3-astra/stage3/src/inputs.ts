import { keyMap } from './hardware'
import type { Notes } from './notes'

export type RequestMidi = () => Promise<MIDIAccess>
export function connect(
  notes: Notes,
  unlock: () => void,
  show: (message: string) => void,
  win: Window,
  request?: RequestMidi,
  move?: (id: string, value: number) => void,
  registerReset?: (reset: () => void) => void,
) {
  const ports = new Map<MIDIInput, () => void>()
  const held = new Set<string>()
  const queues = new Map<string, string[]>()
  let disposed = false,
    serial = 0,
    detach = () => {}
  function reset() {
    held.clear()
    queues.clear()
    notes.clear()
  }
  registerReset?.(reset)
  function message(id: string, e: MIDIMessageEvent) {
    if (!e.data) return
    const [status, n, v] = e.data
    const type = status & 240,
      channel = id + '-' + (status & 15)
    if (type === 176) {
      if (n === 11 || n === 1)
        move?.(
          n === 11 ? 'performance-control-pedal' : 'performance-modulation-wheel',
          Math.round((v * 100) / 127),
        )
      if (n === 64) notes.pedal(channel, v >= 64)
      if (n === 120 || n === 123) reset()
    } else if (type === 224) move?.('performance-pitch-stick', Math.round(((n + 128 * v) * 100) / 16383))
    else if (type === 144 || type === 128) {
      const key = channel + '-' + n
      // FIFO pairs repeated note-ons including those already stolen or naturally ended.
      const pending = queues.get(key) ?? []
      if (type === 144 && v > 0) {
        const owner = 'midi-' + serial++
        pending.push(owner)
        queues.set(key, pending)
        notes.down(owner, n, v)
      } else {
        const owner = pending.shift()
        if (owner) notes.up(owner)
        if (!pending.length) queues.delete(key)
      }
    }
  }
  function attach(access: MIDIAccess) {
    if (disposed) return
    function refresh() {
      const available = new Set([...access.inputs.values()].filter((p) => p.state !== 'disconnected'))
      let disconnected = false
      for (const [port, remove] of ports) {
        if (!available.has(port)) {
          disconnected = true
          remove()
          ports.delete(port)
        }
      }
      if (disconnected) reset()
      for (const port of available) {
        if (ports.has(port)) continue
        const receive = (e: MIDIMessageEvent) => message(port.id, e)
        if (port.addEventListener) {
          port.addEventListener('midimessage', receive)
          ports.set(port, () => port.removeEventListener('midimessage', receive))
        } else {
          port.onmidimessage = receive
          ports.set(port, () => {
            port.onmidimessage = null
          })
        }
      }
      show(ports.size ? 'MIDI · ' + ports.size + ' connected' : 'MIDI disconnected')
    }
    if (access.addEventListener) {
      access.addEventListener('statechange', refresh)
      detach = () => access.removeEventListener('statechange', refresh)
    } else {
      access.onstatechange = refresh
      detach = () => {
        access.onstatechange = null
      }
    }
    refresh()
  }
  if (request)
    void Promise.resolve()
      .then(request)
      .then(attach)
      .catch(() => {
        if (!disposed) show('MIDI denied or unavailable')
      })
  else show('MIDI unavailable')
  function down(e: KeyboardEvent) {
    if (e.repeat || e.altKey || e.metaKey || e.ctrlKey || e.defaultPrevented || held.has(e.code)) return
    if ((e.target as Element)?.closest?.('select,textarea,input:not([type=range])')) return
    if (
      e.code === 'Space' &&
      (e.target as Element)?.closest?.('button,[role=button],[role=slider],summary')
    )
      return
    if (!(e.code in keyMap) && e.code !== 'Space') return
    e.preventDefault()
    held.add(e.code)
    if (e.code === 'Space') notes.pedal('space', true)
    else notes.down(e.code, keyMap[e.code], 96)
  }
  function up(e: KeyboardEvent) {
    if (!held.delete(e.code)) return
    if (e.code === 'Space') notes.pedal('space', false)
    else notes.up(e.code)
  }
  function visibility() {
    if (win.document.hidden) reset()
  }
  win.addEventListener('pointerdown', unlock, true)
  win.addEventListener('click', unlock, true)
  win.addEventListener('keydown', unlock, true)
  win.addEventListener('keydown', down)
  win.addEventListener('keyup', up)
  win.addEventListener('blur', reset)
  win.addEventListener('pagehide', reset)
  win.document.addEventListener('visibilitychange', visibility)
  return () => {
    disposed = true
    detach()
    ports.forEach((remove) => remove())
    ports.clear()
    win.removeEventListener('pointerdown', unlock, true)
    win.removeEventListener('click', unlock, true)
    win.removeEventListener('keydown', unlock, true)
    win.removeEventListener('keydown', down)
    win.removeEventListener('keyup', up)
    win.removeEventListener('blur', reset)
    win.removeEventListener('pagehide', reset)
    win.document.removeEventListener('visibilitychange', visibility)
    reset()
  }
}
