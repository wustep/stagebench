/** Printed legends, panel fills, lamps and displays. Never interactive. */
import { memo } from 'react'
import type { PianoStatus } from '../audio/types'
import type { HardwareStore } from '../hardware/model'
import type { Decor } from '../hardware/types'
import { type PanelStore, parseMorph } from '../panel/panelStore'
import type { SoundStore } from '../state/sound'
import { OledContent } from './Oled'
import { cssVars, place } from './place'
import { useControlValue } from './useHardware'

type Of<K extends Decor['kind']> = Extract<Decor, { kind: K }>

const Lamp = ({ item, store, originX }: { item: Of<'lamp'>; store: HardwareStore; originX: number }) => {
  const value = useControlValue(store, item.bind?.id ?? '')
  const blinking = useControlValue(store, item.blink ?? '') === 1 && item.blink !== undefined
  const index = item.bind?.index
  // A drawbar's LED graph also shows how far a morph carries it.
  const morphText = item.shape === 'square' && item.bind ? (store as PanelStore).morph?.(item.bind.id) : ''
  const span = parseMorph(morphText ?? '')
  const step = Array.isArray(index) ? Math.min(...index) : 0
  const morphed = span !== null && step > span.from && step <= Math.ceil(span.to)
  const lit = !item.bind
    ? false
    : index === undefined
      ? value === 1
      : typeof index === 'number'
        ? value === index
        : index.includes(value)
  return (
    <span
      aria-hidden="true"
      className={`lamp lamp-${item.shape} lamp-${item.color}${lit ? ' on' : ''}${lit && blinking ? ' blink' : ''}${morphed ? ' morph' : ''}`}
      data-morph={morphed || undefined}
      style={cssVars({ '--x': item.x - originX, '--y': item.y })}
      data-lamp={item.bind?.id}
      data-lit={lit || undefined}
      data-blink={(lit && blinking) || undefined}
    />
  )
}

const Arrows = ({ item, store, originX }: { item: Of<'arrows'>; store: HardwareStore; originX: number }) => {
  const value = useControlValue(store, item.bind)
  return (
    <span aria-hidden="true" className="abs decor arrows" style={place(item, originX)} data-lamp={item.bind}>
      {item.cells.map(([x, y, direction], i) => (
        <i
          key={`${x}-${y}`}
          className={`arrow arrow-${direction}${i === value ? ' on' : ''}`}
          style={cssVars({ '--x': x, '--y': y })}
        />
      ))}
    </span>
  )
}

function Scale({ item, originX }: { item: Of<'scale'>; originX: number }) {
  return (
    <>
      {item.labels.map((label, i) => {
        const degrees = item.from + ((item.to - item.from) * i) / (item.labels.length - 1)
        const radians = (degrees * Math.PI) / 180
        return (
          <span
            key={label}
            aria-hidden="true"
            className={`text text-${item.tone}`}
            style={cssVars({
              '--x': Math.round(item.x - originX + Math.sin(radians) * item.r),
              '--y': Math.round(item.y - Math.cos(radians) * item.r),
              '--size': item.size,
            })}
          >
            {label}
          </span>
        )
      })}
    </>
  )
}

export const DecorView = memo(function DecorView({
  item,
  store,
  originX,
  piano,
  sound,
}: {
  item: Decor
  store: HardwareStore
  originX: number
  piano?: PianoStatus
  sound?: SoundStore
}) {
  switch (item.kind) {
    case 'panel':
      return (
        <span
          aria-hidden="true"
          className={`abs decor panel panel-${item.tone}`}
          style={{ ...place(item, originX), ...cssVars({ '--r': item.r ?? 14 }) }}
        />
      )
    case 'text':
      return (
        <span
          aria-hidden="true"
          className={`text text-${item.tone ?? 'white'} face-${item.face ?? 'legend'}${item.align === 'left' ? ' text-left' : ''}`}
          style={cssVars({
            '--x': item.x - originX,
            '--y': item.y,
            '--size': item.size,
            '--spacing': item.spacing ?? 0,
            '--rotate': `${item.rotate ?? 0}deg`,
          })}
        >
          {item.text}
        </span>
      )
    case 'lamp':
      return <Lamp item={item} store={store} originX={originX} />
    case 'arrows':
      return <Arrows item={item} store={store} originX={originX} />
    case 'scale':
      return <Scale item={item} originX={originX} />
    case 'line': {
      const xs = item.points.map((p) => p[0])
      const ys = item.points.map((p) => p[1])
      const pad = item.width
      const box = {
        x: Math.min(...xs) - pad,
        y: Math.min(...ys) - pad,
        w: Math.max(...xs) - Math.min(...xs) + pad * 2,
        h: Math.max(...ys) - Math.min(...ys) + pad * 2,
      }
      return (
        <svg
          aria-hidden="true"
          className="abs decor"
          style={place(box, originX)}
          viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
          preserveAspectRatio="none"
        >
          <polyline points={item.points.map((p) => p.join(',')).join(' ')} fill="none" stroke="#d5d9e0" strokeWidth={item.width} />
        </svg>
      )
    }
    case 'oled':
      return (
        <div
          className={`abs oled oled-${item.id}`}
          style={place(item, originX)}
          data-oled={item.id}
          role="group"
          aria-label={item.id === 'program' ? 'Program OLED' : 'Synth OLED'}
        >
          {piano && sound && <OledContent id={item.id} piano={piano} sound={sound} />}
        </div>
      )
  }
})
