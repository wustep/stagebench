import { useState } from 'react'
import type { Binding } from './bindings'
import { models, type Patch } from './settings'

const piano = [
  [
    'Layers',
    'layer-a-enable',
    'layer-b-enable',
    'layer-a-focus',
    'layer-b-focus',
    'layer-a-level',
    'layer-b-level',
  ],
  ['Piano', 'section-on', 'piano-type', 'octave-shift-down', 'octave-shift-up', 'sustped', 'pstick'],
  [
    'Response',
    'kb-touch',
    'dynamic-compression',
    'timbre',
    'unison',
    'acoustics-soft-release-string-resonance',
  ],
]
const fx = [
  ['Routing', 'section-on', 'layer-focus-piano', 'group'],
  ['Mod 1', 'mod-1-on', 'mod-1-variation', 'mod-1-rate', 'mod-1-amount', 'mod-1-sync'],
  ['Mod 2', 'mod-2-on', 'mod-2-variation', 'mod-2-rate', 'mod-2-amount'],
  [
    'Delay',
    'delay-on',
    'delay-global',
    'delay-tempo',
    'delay-tap-set',
    'delay-sync',
    'delay-feedback',
    'delay-mix',
    'delay-filter-ping-pong',
  ],
  [
    'Amp / EQ',
    'amp-eq-on',
    'amp-simulator-variation',
    'amp-drive',
    'eq-frequency',
    'eq-bass',
    'eq-mid',
    'eq-treble',
  ],
  ['Compressor', 'compressor-on', 'compressor-global', 'compressor-amount', 'compressor-fast'],
  ['Reverb', 'reverb-on', 'reverb-global', 'reverb-variation', 'reverb-bright-dark', 'reverb-mix'],
]
const performance = [
  ['Output', 'master-level', 'pitch-stick'],
  ['Rotary', 'rotary-speaker-on', 'rotary-speaker-drive', 'rotary-slow-fast', 'rotary-stop-mode'],
]
export type Change = (id: string, value: number, shift?: boolean) => void
export type Panel = { patch: Patch; fields: Record<string, Binding>; change: Change }
export function Editor({ patch: p, fields, change }: Panel) {
  const [tab, select] = useState(0)
  const target = p.preview || (p.group ? 'Group' : 'AB'[p.target])
  const column = (prefix: string, groups: string[][]) =>
    groups.map(([title, ...entries]) => {
      const ids = entries.map((key) => prefix + '-' + key).filter((id) => fields[id])
      return ids.length ? (
        <fieldset key={title}>
          <legend>{title}</legend>
          {ids.map((id) => {
            const { label, text, value, slider, options, momentary } = fields[id]
            const key = 'edit-' + id
            if (options)
              return (
                <label key={id}>
                  {label}
                  <select id={key} value={value} onChange={(e) => change(id, +e.target.value)}>
                    {options.map((name, j) => (
                      <option key={name} value={j}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
              )
            if (slider)
              return (
                <label key={id}>
                  {label} <b>{text}</b>
                  <input
                    type="range"
                    id={key}
                    value={value}
                    aria-valuetext={text}
                    onPointerUp={() => {
                      if (id === 'performance-pitch-stick') change(id, 50)
                    }}
                    onChange={(e) => change(id, +e.target.value)}
                  />
                </label>
              )
            return (
              <button
                key={id}
                id={key}
                aria-pressed={momentary ? undefined : !!value}
                onClick={() => change(id, -1)}
              >
                {label} <span>{text}</span>
              </button>
            )
          })}
        </fieldset>
      ) : null
    })
  return (
    <>
      <div className="edit-tabs">
        {['Piano ' + 'AB'[p.focus], 'Effects ' + target, 'Output'].map((name, i) => (
          <button
            key={i}
            id={'editor-' + i}
            aria-expanded={tab === i + 1}
            aria-pressed={tab === i + 1}
            onClick={() => select(tab === i + 1 ? 0 : i + 1)}
          >
            {name}
          </button>
        ))}
      </div>
      {!!tab && (
        <div className="editor">
          <div className="edit-caption">
            {tab === 1
              ? 'Layer ' + 'AB'[p.focus] + ' · ' + models[p.parts[p.focus].type]
              : tab === 2
                ? p.preview
                  ? p.preview + ' is panel only. Select Piano to edit.'
                  : 'FX ' + target + ' · Tap clock ' + p.clock + ' BPM' + (!p.effects ? ' · Bypassed' : '')
                : 'Route via Amp / EQ → To Rotary'}
            <button onClick={() => select(0)} aria-label="Close editor">
              ×
            </button>
          </div>
          <div key={tab} className="groups">
            {tab === 1
              ? column('piano', piano)
              : tab === 2
                ? column('effects', fx)
                : column('performance', performance)}
          </div>
        </div>
      )}
    </>
  )
}
