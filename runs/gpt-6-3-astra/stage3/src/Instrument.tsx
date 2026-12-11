import { positions, activePoints } from './settings'
import { memo, useCallback, useState } from 'react'
import { controls, initialPanel, keys, sections, setValue, unsupported, variant } from './hardware'
import { Materials, Input } from './Controls'
import { Print } from './Print'
import type { Panel, Change } from './Editor'
import type { AudioStatus } from './audio'
import type { Notes } from './notes'

type Surface = Panel & { inspect: (id: string) => void; status: AudioStatus; fault?: number }
const Deck = memo(function Deck({ patch, fields, change: apply, inspect, status, fault }: Surface) {
  const [state, set] = useState(initialPanel)
  const change = useCallback<Change>(
    (id, value, shift) => {
      if (!unsupported.has(id)) apply(id, value, shift)
      else set((prev) => setValue(prev, id, value))
    },
    [apply],
  )
  return (
    <div className="deck" style={{ height: variant.deck + '%' }}>
      <Materials />
      <svg viewBox="0 0 1802 314" preserveAspectRatio="none" className="shell" aria-hidden="true">
        {[
          58, 108, 116, 288, 314, 340, 368, 395, 422, 449, 476, 620, 728, 782, 901, 1183, 1463, 1688, 1695,
          1743,
        ].map((x) => (
          <rect key={x} x={x - 6} y="13" rx="4" width="12" height="11" fill="url(#black)" />
        ))}
        {[535, 1228].map((x) => (
          <g key={x} transform={`translate(${x} 1)`}>
            <path d="M-6 16L0 0H36L43 16Z" fill="#514f4d" stroke="#191819" />
            <circle r="5" cx="12" cy="10" />
          </g>
        ))}
        <path d="M30 17L1772 14V311H35Z" fill="#50070f" />
        <path d="M30 17L1772 14L1768 311H35Z" fill="url(#rail)" />
        <defs>
          <linearGradient id="rail" x2="0" y2="1">
            {[
              '#762026',
              '#ac4347',
              '#bf595b',
              '#9b2832',
              '#8a1c28',
              '#841520',
              '#6f1019',
              '#40080d',
              '#2d0808',
            ].map((c, i) => (
              <stop key={i} offset={[0, 0.025, 0.045, 0.09, 0.29, 0.92, 0.96, 0.987, 1][i]} stopColor={c} />
            ))}
          </linearGradient>
        </defs>
        <g fill="#fff1e7" fontSize="4.2" textAnchor="middle">
          <text x="306" y="50">
            MONITOR IN　 HEADPHONES　　 OUT 1　 ―　 OUT 2　　 OUT 3　 ―　 OUT 4
          </text>
          <text x="450" y="50">
            CONTROL　　 ORGAN　　 SUSTAIN　　 TRIPLE
          </text>
          <text x="450" y="55">
            PEDAL　　　 SWELL　　　 PEDAL　　　 PEDAL
          </text>
          <text x="718" y="50">
            MIDI IN　　 MIDI OUT　　 ROTOR PEDAL　　　 USB　　 FOOT SWITCH
          </text>
          <text x="1151" y="49">
            AC IN　　　　　　　　　　　　　 POWER ON/OFF
          </text>
        </g>
        {positions.map((midi, i) => (
          <circle
            key={i}
            cx={1802 * (0.0295 + (0.941 * keys[midi - 28].left) / 100)}
            cy="291"
            r="2.15"
            stroke="#300c12"
            strokeWidth=".75"
            data-split={midi}
            fill={activePoints(patch).some((point) => point.note === midi) ? '#ffc643' : '#5e5051'}
          />
        ))}
      </svg>
      {sections.map((s) => (
        <section
          key={s.id}
          id={s.id}
          aria-label={s.name}
          style={{ left: s.x / 18.02 + '%', width: (s.end - s.x) / 18.02 + '%' }}
        >
          <svg viewBox={s.x + ' 0 ' + (s.end - s.x) + ' 256'} preserveAspectRatio="none">
            <Print band={s.id} p={patch} status={status} fault={fault} />
            {controls
              .filter((c) => c.band === s.id)
              .map((c) => (
                <Input
                  key={c.id}
                  c={c}
                  v={fields[c.id]?.value ?? state[c.id]}
                  field={fields[c.id]}
                  inspect={inspect}
                  change={change}
                />
              ))}
          </svg>
        </section>
      ))}
    </div>
  )
})
interface Playing {
  notes: Notes
  active: Set<number>
}
function Keybed({ notes, active }: Playing) {
  return (
    <div
      className="bed"
      style={{ height: 100 - variant.deck + '%' }}
      role="group"
      aria-label="73 hammer action keys, E1 to E7"
    >
      <div className="keys">
        {keys.map((k) => {
          const release = (id: number) => notes.up('pointer-' + id)
          return (
            <button
              id={k.id}
              data-midi={k.midi}
              key={k.id}
              className={k.black ? 'black' : 'white'}
              aria-pressed={active.has(k.midi)}
              aria-label={k.name}
              title={k.name}
              style={{
                left: k.left + '%',
                width: k.width + '%',
                height: k.black ? variant.blackLength + '%' : '100%',
              }}
              onPointerDown={(e) => {
                if (e.button !== 0) return
                e.preventDefault()
                e.currentTarget.setPointerCapture?.(e.pointerId)
                const rect = e.currentTarget.getBoundingClientRect()
                const depth = rect.height
                  ? Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height))
                  : 0.55
                notes.down('pointer-' + e.pointerId, k.midi, Math.round(63 + depth * 60))
              }}
              onPointerUp={(e) => release(e.pointerId)}
              onLostPointerCapture={(e) => release(e.pointerId)}
              onPointerCancel={(e) => release(e.pointerId)}
              onKeyDown={(e) => {
                if (['Enter', ' '].includes(e.key)) {
                  e.preventDefault()
                  if (!e.repeat) notes.down('focus-' + k.id, k.midi, 96)
                }
              }}
              onKeyUp={(e) => {
                if (['Enter', ' '].includes(e.key)) notes.up('focus-' + k.id)
              }}
              onBlur={() => notes.up('focus-' + k.id)}
              onClick={(e) => {
                if (e.detail === 0) notes.tap(k.midi)
              }}
            />
          )
        })}
      </div>
    </div>
  )
}
export function Instrument({ notes, active, ...surface }: Playing & Surface) {
  return (
    <div
      className="instrument"
      aria-label={variant.name}
      role="group"
      style={{ aspectRatio: variant.aspect }}
    >
      <div className="case" />
      <div className="cheek left" />
      <div className="cheek right" />
      <Deck {...surface} />
      <Keybed notes={notes} active={active} />
    </div>
  )
}
