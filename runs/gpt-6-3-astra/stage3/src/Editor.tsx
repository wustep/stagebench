import { useState, useEffect, Fragment, type ReactNode } from 'react'
import type { Binding } from './bindings'
import { bars, destination } from './morph'
import { organModels, waves } from './sections'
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
  ['Routing', 'section-on', 'layer-focus-organ', 'layer-focus-piano', 'layer-focus-synth', 'group'],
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
  ['Output', 'master-level', 'pitch-stick', 'modulation-wheel', 'control-pedal'],
  [
    'Rotary',
    'rotary-organ',
    'rotary-speaker-on',
    'rotary-speaker-drive',
    'rotary-slow-fast',
    'rotary-stop-mode',
  ],
]
export type Change = (id: string, value: number, shift?: boolean, name?: string) => void
export type Panel = { patch: Patch; fields: Record<string, Binding>; change: Change }
export function Column({
  patch: p,
  prefix,
  groups,
  fields,
  change,
  bare,
}: Panel & { prefix: string; groups: string[][]; bare?: boolean }) {
  return (
    <>
      {groups.map(([title, ...entries]) => {
        const ids = entries.map((key) => prefix + '-' + key).filter((id) => fields[id])
        const content = ids.map((id) => {
          const { label: caption, text, value, slider, options, momentary, step } = fields[id]
          const label = caption + (p.morphs.some((m) => m.key === destination(p, id)) ? ' ●' : '')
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
                  step={step ?? 1}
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
              onClick={(e) => change(id, -1, e.shiftKey)}
            >
              {label} <span>{text}</span>
            </button>
          )
        })
        return !ids.length ? null : bare ? (
          <Fragment key={title}>{content}</Fragment>
        ) : (
          <fieldset key={title}>
            <legend>{title}</legend>
            {content}
          </fieldset>
        )
      })}
    </>
  )
}
const section = (synth = false) => [
  [
    'Layers',
    'section-on',
    ...['a', 'b', ...(synth ? ['c'] : [])].flatMap((c) =>
      ['enable', 'focus', 'level', 'zone'].map((k) => 'layer-' + c + '-' + k),
    ),
  ],
  ['Keyboard', 'octave-shift-down', 'octave-shift-up', 'sustped', 'pstick'],
]
const organ = [
  ...section(),
  [
    'Registration',
    'organ-model',
    'vibrato-chorus-on',
    'vibrato-chorus-mode',
    'click',
    'percussion-on',
    'percussion-volume',
    'percussion-decay',
    'percussion-harmonic',
  ],
  ['Drawbars', ...bars.map((c) => c.id.slice(6))],
]
const synth = [
  ...section(true),
  [
    'Oscillators',
    'category',
    'wave',
    'oscillator-control',
    'coarse',
    'fine',
    'to-pitch',
    'oscillator-envelope-amount',
  ],
  [
    'Filter',
    'filter-on',
    'filter-type',
    'filter-frequency',
    'filter-resonance',
    'filter-envelope-amount',
    'drive',
    'tracking',
  ],
  ...['oscillator', 'filter', 'amp'].map((name) => [
    name.toUpperCase() + ' envelope',
    ...['attack', 'decay', 'release', 'velocity'].map((k) => name + '-' + k),
  ]),
  ['Voice', 'voice-mono-legato', 'priority', 'glide', 'unison', 'vibrato', 'vib-rate', 'vib-amount'],
  ['LFO', 'lfo-waveform', 'lfo-destination', 'lfo-rate-time', 'lfo-mod-amount', 'lfo-sync'],
  [
    'Arpeggiator / Gate',
    'arpeggiator-run',
    'arpeggiator-gate',
    'arpeggiator-rate-time',
    'arp-sync',
    'arpeggiator-range',
    'direction',
    'kb-hold',
  ],
]
export function Editor({ patch: p, fields, change, programs }: Panel & { programs: ReactNode }) {
  const [tab, select] = useState(0)
  const target =
    p.target === 2
      ? 'Organ'
      : p.target >= 3
        ? 'Synth ' + (p.synth.group ? 'Group' : 'ABC'[p.target - 3])
        : p.group
          ? 'Group'
          : 'AB'[p.target]
  const column = (prefix: string, groups: string[][]) => (
    <Column patch={p} change={change} fields={fields} prefix={prefix} groups={groups} />
  )
  useEffect(() => {
    if (p.list || p.store || ['clock', 'split', 'transpose'].includes(p.menu)) select(6)
  }, [p.list, p.store, p.menu])
  return (
    <>
      <div className="edit-tabs">
        {[
          'Piano ' + 'AB'[p.focus],
          'Effects ' + target,
          'Output',
          'Organ ' + 'AB'[p.organ.focus],
          'Synth ' + 'ABC'[p.synth.focus],
          'Program',
        ].map((name, i) => (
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
                ? 'FX ' + target + ' · Master clock ' + p.clock + ' BPM' + (!p.effects ? ' · Bypassed' : '')
                : tab === 3
                  ? 'Route Organ directly or select To Rotary in Amp / EQ'
                  : tab === 4
                    ? organModels[p.organ.parts[p.organ.focus].model] + ' · shared FX'
                    : tab === 5
                      ? waves[p.synth.parts[p.synth.focus].wave]
                      : 'Program · ' + p.name + (p.dirty ? ' · E' : '')}
            <button
              onClick={() => {
                select(0)
                if (tab === 6) change('exit', -1)
              }}
              aria-label="Close editor"
            >
              ×
            </button>
          </div>
          <div key={tab} className={tab === 6 ? 'bank' : 'groups'}>
            {tab === 1
              ? column('piano', piano)
              : tab === 2
                ? column('effects', fx)
                : tab === 3
                  ? column('performance', performance)
                  : tab === 4
                    ? column('organ', organ)
                    : tab === 5
                      ? column('synth', synth)
                      : programs}
          </div>
        </div>
      )}
    </>
  )
}
