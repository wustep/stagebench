import { memo } from 'react'
import type { LedSource, Print, Rect } from '../hardware/types'
import { REGISTER_OFF, REGISTER_ON } from '../state/bindingsOrgan'
import { useControlValue } from './hooks'

type Of<T extends Print['type']> = Extract<Print, { type: T }>

function Text({ print }: { print: Of<'text'> }) {
  const move = `translate(${print.x} ${print.y})`
  return (
    <text
      className={`print ${print.font} ${print.color}`} fontSize={print.size} textAnchor={print.anchor}
      transform={print.vertical ? `${move} rotate(-90)` : print.stretch ? `${move} scale(${print.stretch} 1)` : move}
      dy={print.size * (print.font === 'heading' ? 0.4 : 0.35)} textLength={print.fit}
    >
      {print.text}
    </text>
  )
}

/** Renders a lamp for a control-driven source, subscribing only when there is a control to follow. */
function Lit({ source, children }: { source: LedSource; children: (on: boolean, blink?: boolean) => React.ReactNode }) {
  return 'lit' in source ? children(source.lit) : <Follow source={source}>{children}</Follow>
}
function Follow({ source, children }: { source: Extract<LedSource, { control: string }>; children: (on: boolean, blink?: boolean) => React.ReactNode }) {
  const value = useControlValue(source.control)
  return children(source.on.includes(value), value === 2 && source.control.startsWith('lamp.'))
}

const Led = ({ print }: { print: Of<'led'> }) => (
  <Lit source={print.source}>
    {(on, blink) => (
      <g className={`led ${print.color}`} data-on={on} data-blink={blink || undefined} data-led={print.label}>
        {on && <circle className="led-glow" cx={print.x} cy={print.y} r={19} />}
        <circle className="led-body" cx={print.x} cy={print.y} r={10.5} />
      </g>
    )}
  </Lit>
)

const ARROWS = { left: 'M9 -11V11L-10 0z', right: 'M-9 -11V11L10 0z', up: 'M-11 9H11L0 -10z', down: 'M-11 -9H11L0 10z' }
const Arrow = ({ print }: { print: Of<'arrow'> }) => (
  <Lit source={print.source}>
    {(on) => <path className="led-arrow" data-on={on} data-for={'control' in print.source ? print.source.control : undefined} d={ARROWS[print.dir]} transform={`translate(${print.x} ${print.y})`} />}
  </Lit>
)

/** Shows the level that is heard, and dimly how far a morph would take it. */
function Ladder({ print }: { print: Of<'ladder'> }) {
  const value = useControlValue(`graph.${print.control}`)
  const set = useControlValue(print.control)
  const end = useControlValue(`end.${print.control}`)
  const segmentsAt = (position: number) => Math.round((position / print.max) * print.segments)
  // Registers that are switches light one half of the graph or the other.
  const half = print.segments / 2
  const register = value === REGISTER_ON || value === REGISTER_OFF
  const lit = register ? half : segmentsAt(value)
  const isLit = (step: number) => (register ? (value === REGISTER_ON ? step >= half : step < half) : step < lit)
  const [low, high] = end < 0 || register ? [0, 0] : [Math.min(segmentsAt(set), segmentsAt(end)), Math.max(segmentsAt(set), segmentsAt(end))]
  /** Counted from where the graph fills up. */
  const step = (i: number) => (print.from === 'top' ? i : print.segments - 1 - i)
  const pitch = (print.h - 14) / print.segments
  return (
    <g className={`ladder ${print.color}`} data-ladder={print.control} data-lit={lit}>
      <rect x={print.x} y={print.y} width={print.w} height={print.h} rx={3} className="ladder-well" />
      {Array.from({ length: print.segments }, (_, i) => (
        <rect
          key={i} className="ladder-segment" x={print.x + 5} width={print.w - 10} y={print.y + 7 + i * pitch + pitch * 0.17} height={pitch * 0.66}
          data-on={isLit(step(i))} data-range={step(i) >= low && step(i) < high || undefined}
        />
      ))}
    </g>
  )
}

/** Everything printed or glowing on a section: plates, legends, LEDs. Decorative; controls carry the names. */
export const Printing = memo(function Printing({ prints, box }: { prints: readonly Print[]; box: Rect }) {
  return (
    <svg className="printing" viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} width={box.w} height={box.h} aria-hidden="true" focusable="false">
      {prints.map((print, i) => {
        switch (print.type) {
          case 'text': return <Text key={i} print={print} />
          case 'shape': return <path key={i} d={print.d} fill={print.fill ?? 'none'} stroke={print.stroke} strokeWidth={print.strokeWidth} strokeLinejoin="round" />
          case 'led': return <Led key={i} print={print} />
          case 'arrow': return <Arrow key={i} print={print} />
          case 'ladder': return <Ladder key={i} print={print} />
        }
      })}
    </svg>
  )
})
