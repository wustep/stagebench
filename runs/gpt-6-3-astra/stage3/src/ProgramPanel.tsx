import { location, type Program } from './programs'
import { activePoints } from './settings'
import { Column, type Panel } from './Editor'
export function ProgramPanel({ patch: p, change, fields, slots }: Panel & { slots: Program[] }) {
  const bank = p.slot >= 32 ? 32 : Math.floor(p.slot / 8) * 8
  const panel = { patch: p, change, fields }
  const list = p.list ? slots.slice(0, 32) : slots.slice(bank, bank + 8)
  return (
    <div className="programs">
      <div className="actions">
        <button id="store" onClick={() => change('program-store', -1)}>
          {p.store === 'destination' ? 'Confirm Store' : p.store ? 'Choose destination' : 'Store'}
        </button>
        {!p.store && (
          <button id="store-as" onClick={() => change('store-as', -1)}>
            Store As…
          </button>
        )}
        <button id="live" aria-pressed={p.slot >= 32} onClick={() => change('program-live-mode', -1)}>
          Live Mode
        </button>
        <button id="list" aria-pressed={p.list} onClick={() => change('list', -1)}>
          List
        </button>
        <button id="prev" onClick={() => change('program-page-previous', -1)}>
          ‹ Page
        </button>
        <button id="next" onClick={() => change('program-page-next', -1)}>
          Page ›
        </button>
        <button id="exit" onClick={() => change('exit', -1)}>
          Exit
        </button>
        <button id="panic" onClick={() => change('panic', -1)}>
          Panic
        </button>
      </div>
      {p.store === 'name' ? (
        <label>
          Program name{' '}
          <input
            id="name"
            autoFocus
            maxLength={24}
            value={p.naming}
            onChange={(e) => change('name', 0, false, e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') change('program-store', -1)
            }}
          />
        </label>
      ) : p.store ? (
        <p>
          Store “{p.naming}” in {location(p.slot)} · Select a destination to audition before confirming.
        </p>
      ) : (
        <p>
          {p.slot >= 32
            ? 'Live edits save automatically.'
            : 'Store to keep edits before changing programs.'}{' '}
          · Scene {p.scene ? 'II' : 'I'} · {activePoints(p).length + 1}{' '}
          {activePoints(p).length ? 'zones' : 'zone'} · {p.clock} BPM
        </p>
      )}
      <div className="slots">
        {list.map((sound, i) => {
          const slot = p.list ? i : bank + i
          return (
            <button
              key={slot}
              id={'slot-' + slot}
              aria-pressed={slot === p.slot}
              onClick={() => change('recall', slot)}
            >
              {location(slot)} {sound.name}
            </button>
          )
        })}
      </div>
      <div className="groups">
        <Column
          {...panel}
          prefix="program"
          groups={[
            [
              'Performance',
              'layer-scene',
              'split',
              'solo',
              'master-clock-tap-set',
              'tempo',
              'kb-sync',
              'semitones',
            ],
            [
              'Split points',
              'point-0',
              'point-0-width',
              'point-1',
              'point-1-width',
              'point-2',
              'point-2-width',
            ],
          ]}
        />
        <fieldset>
          <legend>Zones · left to right</legend>
          {['organ', 'piano', 'synth'].map((section) => (
            <Column
              key={section}
              {...panel}
              prefix={section}
              groups={[['', 'layer-a-zone', 'layer-b-zone', 'layer-c-zone']]}
              bare
            />
          ))}
        </fieldset>
        <fieldset>
          <legend>Morph · tap to assign</legend>
          <Column
            {...panel}
            prefix="program"
            groups={[['', 'morph-assign-wheel', 'morph-assign-control-pedal']]}
            bare
          />
          <Column
            {...panel}
            prefix="performance"
            groups={[['', 'modulation-wheel', 'control-pedal']]}
            bare
          />
          {p.morphs.map(({ key, source, end }, i) => (
            <button key={key + source} onClick={() => change('unassign', i)}>
              {source} · {key} → {end} ×
            </button>
          ))}
        </fieldset>
      </div>
    </div>
  )
}
