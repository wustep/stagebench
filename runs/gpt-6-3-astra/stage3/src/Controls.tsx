import { memo, useRef, useEffect, type PointerEvent } from 'react'
import type { Binding } from './bindings'
import type { Change } from './Editor'
import type { Control } from './hardware'

export function Materials() {
  const finishes: Record<string, string[]> = {
    metal: ['#5a0c13', '#b54850', '#93242e', '#831520', '#640c15'],
    dial: ['#58534e', '#3c3837', '#242223', '#110f11'],
    black: ['#524e50', '#302c2c', '#241f21', '#5d5758', '#242123', '#141213'],
    ivory: ['#d8d0cb', '#a59e9d', '#b7afad', '#d2c9c1', '#a29a98'],
    whiteBar: ['#e4dfd6', '#f7f6f0', '#e5e0d7', '#fdfbf2', '#e9e6dc', '#bcb5ac'],
    red: ['#dc6056', '#963029', '#af3730'],
    wheel: ['#1c1616', '#928887', '#fdfbf9', '#ada3a1', '#534747', '#c6b7b3', '#2b2120'],
    wood: ['#6c2f0f', '#e5a555', '#f2b767', '#b65c28', '#793614'],
    lever: ['#151515', '#302e29', '#22231f', '#121111'],
    panel: ['#414754', '#38414d', '#343b45'],
    trim: ['#f0f6fd', '#a7b5c8', '#475464'],
  }
  return (
    <svg width="0" height="0" aria-hidden="true" className="defs">
      <defs>
        {Object.entries(finishes).map(([name, stops]) => (
          <linearGradient
            key={name}
            id={name}
            x2={name === 'lever' || name === 'wood' ? 1 : 0}
            y2={name === 'lever' || name === 'wood' ? 0 : 1}
          >
            {stops.map((color, i) => (
              <stop key={i} offset={i / (stops.length - 1)} stopColor={color} />
            ))}
          </linearGradient>
        ))}
      </defs>
    </svg>
  )
}

function Switch({ c, on }: { c: Control; on: boolean }) {
  if (c.finish === 'print')
    return <rect x={-c.w / 2} y={-c.h / 2} width={c.w} height={c.h} fill="transparent" />
  const face = c.finish === 'black' ? 'lever' : c.finish
  return (
    <g transform={c.h > c.w ? 'rotate(90)' : undefined}>
      <path d="M-13.5 -7h27v14h-27z" fill="#0b0b0c" />
      <rect x="-12.7" y="-6.3" width="25.4" height="12.7" fill={'url(#' + face + ')'} opacity=".78" />
      <rect x="-10.8" y="-5" width="21.6" height="11.8" rx="5" fill="#050405" />
      <g transform={on ? 'translate(0 1.3)' : undefined}>
        <rect
          x="-10"
          y="-5.6"
          width="20"
          height="10.4"
          rx="5"
          fill={on && c.finish === 'red' ? '#ef493b' : 'url(#' + face + ')'}
          stroke={on ? '#e98463' : '#171618'}
          strokeWidth=".58"
        />
        <path d="M-9 0Q-9 -5 -4 -5H5Q9 -5 9 -1" fill="none" stroke="white" opacity=".25" strokeWidth=".7" />
      </g>
    </g>
  )
}
function Dial({ c, v }: { c: Control; v: number }) {
  const angle = v * 2.7 - 135
  const encoder = c.kind === 'encoder'
  return (
    <>
      {encoder && c.band === 'synth' && <circle r="12.5" fill="url(#trim)" />}
      {c.name === 'Master level' && <circle r="13.5" cy="-1.5" cx="1.5" fill="#f5eddf" />}
      <circle cy="2" r="11.5" fill="#100f0e" />
      <circle r="11.1" fill="url(#dial)" />
      <circle
        r="10"
        fill="none"
        stroke="#181819"
        strokeDasharray=".52 4.72"
        strokeWidth="2.6"
        opacity=".68"
      />
      <circle cx="1.6" cy="-1" r="9.1" fill="#3d3936" stroke="#302b28" strokeWidth=".38" />
      <g transform={`rotate(${angle})`}>
        {encoder ? (
          <path d="M0 -7v-3" stroke="#efe8df" strokeWidth="1.85" />
        ) : (
          <path d="M0 -11L1 -8V-.7" stroke="#eeeae4" strokeWidth="2.35" fill="none" />
        )}
      </g>
    </>
  )
}
function Slide({ c, v }: { c: Control; v: number }) {
  const draw = c.kind === 'drawbar',
    y = draw ? (v - 50) * 0.63 - 1 : (50 - v) * 0.68
  const fill = draw && c.finish === 'ivory' ? 'whiteBar' : c.finish
  return (
    <>
      <rect
        x="-2.6"
        y={draw ? -29 : -41}
        width="5.2"
        height={draw ? 75 : 80}
        fill="#09090b"
        stroke="#515052"
        strokeWidth=".6"
      />
      <path d={draw ? 'M1 -28v74' : 'M1 -40v79'} stroke="#231f21" />
      <g transform={`translate(0 ${y})`} className="raised">
        {draw ? (
          <>
            <rect x="-11" y="-21" width="22" height="46" rx="3" fill="#100e10" />
            <rect x="-10.3" y="-22" width="20.6" height="45" rx="2.6" fill={'url(#' + fill + ')'} />
            <path d="M-9 3h18M-10 -17h20" stroke="white" opacity=".2" />
            <rect x="-10" width="19" height="9" rx="1" fill={'url(#' + fill + ')'} />
          </>
        ) : (
          <>
            <rect x="-9" y="-6" width="18" height="15" rx="2" fill="#111" />
            <rect
              x="-8.6"
              y="-7"
              width="17.2"
              height="13.5"
              rx="2"
              fill="url(#ivory)"
              stroke="#675f5e"
              strokeWidth=".7"
            />
            <path d="M-7 -5h14" stroke="white" opacity=".45" />
          </>
        )}
      </g>
    </>
  )
}
function Part({ c, v }: { c: Control; v: number }) {
  switch (c.kind) {
    case 'button':
      return <Switch c={c} on={!!v} />
    case 'encoder':
    case 'knob':
      return <Dial c={c} v={v} />
    case 'wheel':
      return (
        <g transform="rotate(-16)">
          <rect x="-6" y="-42" width="12" height="84" rx="6" fill="#080508" />
          <rect x="-4.6" y="-39" width="9.2" height="78" rx="5" fill="url(#wheel)" />
          <rect
            x="-4.5"
            y={31 - v * 0.65}
            width="9"
            height="4"
            rx="2"
            fill="#483a39"
            stroke="#c8bebb"
            strokeWidth=".6"
          />
        </g>
      )
    case 'stick':
      return (
        <g transform="rotate(-16)">
          <rect x="-25" y="-10" width="50" height="20" fill="#0b0403" />
          <g transform={`translate(${(v - 50) * 0.24} 0)`}>
            <rect x="-21" y="-9" width="40" height="18" rx="2" fill="url(#wood)" />
            <path d="M-20 7l23 -15M-14 7l24 -14M-11 7L14 -7" opacity=".24" stroke="#ffd49c" fill="none" />
          </g>
        </g>
      )
    default:
      return <Slide c={c} v={v} />
  }
}

type Props = { c: Control; v: number; change: Change; field?: Binding; inspect: (id: string) => void }
export const Input = memo(
  function Input({ c, v, field, change, inspect }: Props) {
    const drag = useRef<{ id: number; x: number; y: number; start: number; moved: boolean } | null>(null)
    const binary = c.kind === 'button',
      horizontal = c.kind === 'stick',
      draw = c.kind === 'drawbar'
    const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
    useEffect(() => () => clearTimeout(timer.current), [])
    const long = ['program-split', 'program-master-clock-tap-set', 'program-transpose'].includes(c.id)
    const source = !!field && c.id.startsWith('program-morph-assign-')
    const endless = c.id === 'program-program-dial'
    const increment = field?.step ?? (c.kind === 'encoder' ? 1 : 5)
    function pointer(e: PointerEvent<SVGGElement>) {
      const p = drag.current
      if (!p || p.id !== e.pointerId || binary) return
      const dx = e.clientX - p.x,
        dy = e.clientY - p.y
      const distance = horizontal
        ? dx
        : draw
          ? dy
          : -dy + (c.kind === 'wheel' || c.kind === 'fader' ? 0 : dx)
      if (p.moved || Math.abs(distance) > 1) {
        p.moved = true
        const travel =
          c.kind === 'drawbar'
            ? 63
            : c.kind === 'fader'
              ? 68
              : c.kind === 'wheel'
                ? 65
                : horizontal
                  ? 24
                  : 0
        const scale = e.currentTarget.getScreenCTM?.()?.a ?? 1
        const factor = travel ? 100 / Math.max(travel * scale, 30) : 1
        change(c.id, p.start + distance * factor, e.shiftKey)
      }
    }
    function step(shift = false) {
      change(
        c.id,
        binary
          ? field
            ? -1
            : 1 - v
          : endless
            ? v + 1
            : v >= 100
              ? 100 - Math.max(1, increment)
              : Math.min(100, v + (field?.step ?? 10)),
        shift,
      )
    }
    function cancel() {
      clearTimeout(timer.current)
      if (source && drag.current) change('morph-release', -1)
      if (horizontal && drag.current?.moved) change(c.id, 50)
      drag.current = null
    }
    const label = field?.label ?? c.name
    const description = field?.text ?? (v ? 'pressed' : 'released') + ' · unsupported'
    return (
      <g
        id={c.id}
        data-control={c.kind}
        role={binary ? 'button' : 'slider'}
        aria-label={label}
        aria-description={description}
        data-value={description}
        data-live={field ? 'true' : undefined}
        aria-valuetext={binary ? undefined : field?.text}
        onPointerEnter={() => inspect(c.id)}
        onFocus={() => inspect(c.id)}
        aria-pressed={binary && !field?.momentary ? !!v : undefined}
        aria-valuemin={binary ? undefined : 0}
        aria-valuemax={binary ? undefined : draw ? 8 : 100}
        aria-valuenow={
          binary ? undefined : draw ? Math.round(v * 0.8) / 10 : endless ? ((v % 101) + 101) % 101 : v
        }
        aria-orientation={binary ? undefined : horizontal ? 'horizontal' : 'vertical'}
        tabIndex={0}
        transform={`translate(${c.x} ${c.y})`}
        onKeyDown={(e) => {
          const moves: Record<string, number> = {
            ArrowUp: v + increment,
            ArrowRight: v + increment,
            ArrowDown: v - increment,
            ArrowLeft: v - increment,
            Home: 0,
            End: 100,
            PageUp: v + 20,
            PageDown: v - 20,
          }
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault()
            if (!e.repeat) step(e.shiftKey)
          } else if (endless && (e.key === 'Home' || e.key === 'End')) {
            e.preventDefault()
            change('program-dial-limit', moves[e.key], e.shiftKey)
          } else if (!binary && e.key in moves) {
            e.preventDefault()
            change(c.id, moves[e.key], e.shiftKey)
          }
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return
          e.currentTarget.focus({ preventScroll: true })
          e.currentTarget.setPointerCapture?.(e.pointerId)
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, start: v, moved: false }
          if (source) change(c.id, -3, e.shiftKey)
          else if (long && !e.shiftKey)
            timer.current = setTimeout(() => {
              if (drag.current) {
                drag.current.moved = true
                change(c.id, -2)
              }
            }, 430)
          else if (binary) step(e.shiftKey)
        }}
        onPointerMove={pointer}
        onPointerUp={(e) => {
          if (drag.current?.id !== e.pointerId) return
          if ((!binary || (long && !e.shiftKey)) && !drag.current.moved) step(e.shiftKey)
          cancel()
        }}
        onLostPointerCapture={cancel}
        onPointerCancel={cancel}
        onClick={(e) => {
          if (e.detail === 0) step(e.shiftKey)
        }}
      >
        <title>
          {label} · {description}
        </title>
        <g
          className={c.kind === 'button' ? 'pressedPart' : c.kind === 'fader' || draw ? '' : 'raised'}
          pointerEvents="none"
        >
          <Part c={c} v={field?.momentary ? 0 : v} />
        </g>
        <rect
          className="hit"
          x={-c.w / 2}
          y={-c.h / 2}
          width={c.w}
          height={c.h}
          rx="1.5"
          fill="transparent"
        />
      </g>
    )
  },
  (previous, next) =>
    previous.c === next.c &&
    previous.change === next.change &&
    previous.inspect === next.inspect &&
    previous.v === next.v &&
    previous.field?.text === next.field?.text &&
    previous.field?.step === next.field?.step &&
    previous.field?.label === next.field?.label &&
    previous.field?.momentary === next.field?.momentary,
)
