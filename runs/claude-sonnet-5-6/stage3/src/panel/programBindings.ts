/**
 * The Program section: selecting, browsing, storing and naming, Live Mode,
 * splits, scenes, morph sources, master clock, transpose, Solo and Panic.
 */
import { clampBpm, tapBpm } from '../state/clock'
import {
  aimStore,
  beginStore,
  cancelStore,
  confirmStore,
  currentProgram,
  NAME_CHARACTERS,
  NAME_LENGTH,
  PAGE_SIZE,
  PROGRAM_COUNT,
  selectProgram,
  slotLabel,
  undoSelect,
} from '../state/programs'
import { toggleScene } from '../state/scenes'
import type { Menu, SoundState } from '../state/sound'
import { movePoint, noteName, POINT_NAMES, togglePoint, WIDTH_NAMES } from '../state/zones'
import { type Binding, type BindingContext, cycle, flag, onDown, say } from './common'

/** Held this long, a button does its "press and hold" function (ms). */
export const HOLD_MS = 500
const MORPH_HOLD_MS = 350
const DOUBLE_TAP_MS = 500

const withMenu = (s: SoundState, menu: Menu | null): SoundState => ({ ...s, mode: { ...s.mode, menu } })

export const exitMenu = (s: SoundState) =>
  s.mode.menu?.kind === 'store' ? cancelStore(s) : withMenu(s, null)

const announce = (s: SoundState) => {
  const { bank } = s
  const where = bank.liveMode ? `Live ${bank.liveSlot + 1}` : slotLabel(bank.slot)
  return say(s, `${where} ${currentProgram(s).name}`)
}

/** Selects a program and leaves any menu that is not the list. */
function choose(s: SoundState, slot: number, live = s.bank.liveMode) {
  const menu = s.mode.menu?.kind === 'list' ? s.mode.menu : null
  return announce(withMenu(selectProgram(s, slot, live), menu))
}

const storeText = (s: SoundState) => {
  const menu = s.mode.menu
  if (menu?.kind !== 'store') return s
  const where = menu.live ? `Live ${menu.slot + 1}` : slotLabel(menu.slot)
  return say(s, `Store "${menu.name}" to ${where}? STORE confirms, Shift/Exit cancels`)
}

const splitText = (s: SoundState, index: number) => {
  const point = s.split.points[index]!
  const text = point.on ? `${noteName(point.note)}, crossfade ${WIDTH_NAMES[point.width]}` : 'off'
  return say(s, `Split ${POINT_NAMES[index]}: ${text}`)
}

function editName(menu: Extract<Menu, { kind: 'name' }>, change: (chars: string[], cursor: number) => number | void) {
  const chars = [...menu.name]
  while (chars.length <= menu.cursor) chars.push(' ')
  const cursor = change(chars, menu.cursor) ?? menu.cursor
  return {
    kind: 'name' as const,
    name: chars.join('').slice(0, NAME_LENGTH),
    cursor: Math.max(0, Math.min(NAME_LENGTH - 1, cursor)),
  }
}

/** The program dial: browses programs, or sets whatever the display is editing. */
function turnDial(s: SoundState, steps: number): SoundState {
  const menu = s.mode.menu
  switch (menu?.kind) {
    case 'store':
      return storeText(aimStore(s, menu.live, menu.slot + steps))
    case 'name': {
      const next = editName(menu, (chars, cursor) => {
        const at = NAME_CHARACTERS.indexOf(chars[cursor]!)
        chars[cursor] = NAME_CHARACTERS[cycle(NAME_CHARACTERS.length, at, steps)]!
      })
      return say(withMenu(s, next), `Name: ${next.name}`)
    }
    case 'split': {
      const next = movePoint(s, menu.point, Math.sign(steps) * Math.ceil(Math.abs(steps)))
      return splitText(next, menu.point)
    }
    case 'clock': {
      const bpm = clampBpm(s.clock.bpm + steps)
      return say({ ...s, clock: { ...s.clock, bpm } }, `Master clock ${bpm} BPM`)
    }
    case 'transpose': {
      const semitones = Math.max(-6, Math.min(6, s.transpose.semitones + Math.round(steps)))
      return say({ ...s, transpose: { on: true, semitones } }, `Transpose ${semitones > 0 ? '+' : ''}${semitones}`)
    }
    default: {
      const current = s.bank.liveMode ? s.bank.liveSlot : s.bank.slot
      return choose(s, current + steps)
    }
  }
}

const dial: Binding = {
  read: (s) => s.mode.dials[0],
  write(s, value) {
    const steps = value - s.mode.dials[0]
    const dials = [value, ...s.mode.dials.slice(1)] as unknown as SoundState['mode']['dials']
    let next: SoundState = { ...s, mode: { ...s.mode, dials } }
    // Shift + dial opens the numeric list of all programs.
    if (s.shift) next = { ...withMenu(next, { kind: 'list' }), shift: false }
    return turnDial(next, steps)
  },
}

function programButton(index: number): Binding {
  return {
    read(s) {
      const menu = s.mode.menu
      if (menu?.kind === 'store') return Number(menu.slot % PAGE_SIZE === index)
      const slot = s.bank.liveMode ? s.bank.liveSlot : s.bank.slot
      return Number(slot % PAGE_SIZE === index)
    },
    press(s) {
      const menu = s.mode.menu
      if (menu?.kind === 'store') {
        const page = menu.live ? 0 : Math.floor(menu.slot / PAGE_SIZE)
        return storeText(aimStore(s, menu.live, page * PAGE_SIZE + index))
      }
      if (menu?.kind === 'name') {
        // Button 1 inserts a space at the cursor, button 2 deletes.
        if (index > 1) return say(s, 'Naming: 1 insert, 2 delete, dial changes, page buttons move')
        const next = editName(menu, (chars, cursor) => {
          if (index === 0) chars.splice(cursor, 0, ' ')
          else chars.splice(cursor, 1)
        })
        return say(withMenu(s, next), `Name: ${next.name}`)
      }
      if (menu?.kind === 'split') {
        if (index < 3) {
          const points = s.split.points.map((p, i) => (i === menu.point ? { ...p, width: [0, 6, 12][index]! } : p))
          return splitText({ ...s, split: { ...s.split, points: points as never } }, menu.point)
        }
        if (index === 3) return splitText(togglePoint(s, menu.point), menu.point)
        if (index < 7) return splitText(withMenu(s, { kind: 'split', point: index - 4 }), index - 4)
        return withMenu(s, null)
      }
      const page = s.bank.liveMode ? 0 : Math.floor(s.bank.slot / PAGE_SIZE)
      return choose(s, page * PAGE_SIZE + index)
    },
  }
}

const pageButton = (direction: -1 | 1): Binding =>
  onDown((s) => {
    const menu = s.mode.menu
    if (menu?.kind === 'store') {
      return storeText(aimStore(s, menu.live, menu.slot + direction * (menu.live ? 1 : PAGE_SIZE)))
    }
    if (menu?.kind === 'name') {
      return withMenu(s, { ...menu, cursor: Math.max(0, Math.min(NAME_LENGTH - 1, menu.cursor + direction)) })
    }
    if (menu?.kind === 'split') {
      const point = cycle(3, menu.point, direction)
      return splitText(withMenu(s, { kind: 'split', point }), point)
    }
    if (s.bank.liveMode) return say(s, 'Live Mode has a single page of eight slots')
    return choose(s, cycle(PROGRAM_COUNT, s.bank.slot, direction * PAGE_SIZE))
  })

export function programBindings(context: BindingContext): Record<string, Binding> {
  let splitDown: number | null = null
  let clockTaps: number[] = []
  let morphDown = 0
  const lastTap = { wheel: -Infinity, pedal: -Infinity }

  const openSplit = (s: SoundState) => {
    const first = Math.max(0, s.split.points[1].on ? 1 : s.split.points.findIndex((p) => p.on))
    return splitText(withMenu({ ...s, split: { ...s.split, on: true } }, { kind: 'split', point: first }), first)
  }

  const morphSource = (source: 'wheel' | 'pedal', name: string): Binding => ({
    read: (s) => Number(s.mode.armed?.source === source),
    write(s, down) {
      const { armed } = s.mode
      const arm = (next: SoundState['mode']['armed']) => ({ ...s, mode: { ...s.mode, armed: next } })
      const now = context.now()
      if (down) {
        if (armed?.source === source && armed.latched) return say(arm(null), `${name} morph assign done`)
        morphDown = now
        return say(arm({ source, latched: false, used: false }), `${name} morph: move controls to their end values`)
      }
      if (armed?.source !== source || armed.latched) return s
      // Released after a hold, or after moving something: assignment is over.
      if (armed.used || now - morphDown >= MORPH_HOLD_MS) return say(arm(null), `${name} morph assign done`)
      if (now - lastTap[source] < DOUBLE_TAP_MS) {
        lastTap[source] = -Infinity
        return say(arm({ ...armed, latched: true }), `${name} morph latched: move controls, then tap again`)
      }
      lastTap[source] = now
      return say(arm(null), `Hold ${name}, or double-tap to latch`)
    },
    shift(s) {
      return say({ ...s, morph: { ...s.morph, [source]: {} }, mode: { ...s.mode, armed: null } }, `${name} morph cleared`)
    },
  })

  return {
    'program-dial': dial,
    ...Object.fromEntries(Array.from({ length: PAGE_SIZE }, (_, i) => [`program-${i + 1}`, programButton(i)])),
    'page-left': pageButton(-1),
    'page-right': pageButton(1),
    'program-view': onDown((s) =>
      s.mode.menu?.kind === 'list'
        ? withMenu(s, null)
        : say(withMenu(exitMenu(s), { kind: 'list' }), 'Program list: the dial selects'),
    ),

    'live-mode': {
      read: (s) => Number(s.bank.liveMode),
      press(s) {
        const menu = s.mode.menu
        // While storing it chooses which memory is the destination.
        if (menu?.kind === 'store') return storeText(aimStore(s, !menu.live, menu.live ? s.bank.slot : s.bank.liveSlot))
        const live = !s.bank.liveMode
        return choose(s, live ? s.bank.liveSlot : s.bank.slot, live)
      },
    },

    store: {
      read: (s) => Number(s.mode.menu?.kind === 'store' || s.mode.menu?.kind === 'name'),
      press(s) {
        const menu = s.mode.menu
        if (menu?.kind === 'store') {
          const done = confirmStore(s)
          return say(done, `Stored "${menu.name}" to ${menu.live ? `Live ${menu.slot + 1}` : slotLabel(menu.slot)}`)
        }
        if (menu?.kind === 'name') return storeText(beginStore(withMenu(s, null), menu.name.trimEnd() || 'Untitled'))
        return storeText(beginStore(withMenu(s, null), currentProgram(s).name))
      },
      // STORE AS: name first, then the destination.
      shift(s) {
        const base = exitMenu(s)
        return say(
          withMenu(base, { kind: 'name', name: currentProgram(base).name, cursor: 0 }),
          'Store As: dial changes, page buttons move, 1 inserts, 2 deletes, STORE continues',
        )
      },
    },

    split: {
      read: (s) => Number(s.split.on),
      write(s, down) {
        if (down) {
          splitDown = context.now()
          return s
        }
        if (splitDown === null) return s
        const held = context.now() - splitDown
        splitDown = null
        if (held >= HOLD_MS) return openSplit(s)
        if (s.mode.menu?.kind === 'split') return say(withMenu(s, null), 'Split settings closed')
        const on = !s.split.on
        const next = { ...s, split: { ...s.split, on } }
        return say(next, on ? 'Split on (hold to edit points and crossfades)' : 'Split off')
      },
      shift: openSplit,
    },

    'layer-scene': {
      read: (s) => s.scene.active,
      press(s) {
        const next = toggleScene(s)
        return say(next, `Layer Scene ${next.scene.active ? 'II' : 'I'}`)
      },
    },

    'morph-wheel': morphSource('wheel', 'Wheel'),
    'morph-pedal': morphSource('pedal', 'Control pedal'),

    'master-clock': onDown((s) => {
      const now = context.now()
      if (clockTaps.length && now - clockTaps[clockTaps.length - 1]! > 2000) clockTaps = []
      clockTaps = [...clockTaps, now].slice(-5)
      const bpm = tapBpm(clockTaps) ?? s.clock.bpm
      const next = withMenu({ ...exitMenu(s), clock: { ...s.clock, bpm } }, { kind: 'clock' })
      const hint = clockTaps.length < 4 ? `tap ${4 - clockTaps.length} more or turn the dial` : 'tapped'
      return say(next, `Master clock ${bpm} BPM (${hint})`)
    }),

    transpose: {
      read: (s) => Number(s.transpose.on),
      press(s) {
        const base = exitMenu(s)
        if (base.transpose.on) return say({ ...base, transpose: { ...base.transpose, on: false } }, 'Transpose off')
        const next = { ...base, transpose: { ...base.transpose, on: true } }
        return say(withMenu(next, { kind: 'transpose' }), `Transpose ${base.transpose.semitones}: the dial sets ±6`)
      },
      shift(s) {
        context.command('panic')
        return say({ ...s, bend: 0 }, 'Panic: all notes off')
      },
    },

    solo: {
      read: (s) => Number(s.solo),
      press: (s) => say({ ...s, solo: !s.solo }, s.solo ? 'Solo off' : 'Solo: only the focused layer sounds'),
      // UNDO: back to the program that was left, edits and all.
      shift(s) {
        if (!s.bank.undo) return say(s, 'Nothing to undo')
        return say(withMenu(undoSelect(s), null), 'Undo: discarded edits restored')
      },
    },
  }
}

export const programLamps: Record<string, Binding> = {
  'split-low': flag((s) => s.split.on && s.split.points[0].on),
  'split-high': flag((s) => s.split.on && s.split.points[2].on),
}
