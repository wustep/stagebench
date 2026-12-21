/** The whole keyboard: one continuous chassis, six sections and the keybed. */
import { memo } from 'react'
import type { PianoStatus } from '../audio/types'
import { PHOTO_ORIGIN } from '../hardware/frame'
import { INSTRUMENT, REAR_LEGENDS, SECTIONS } from '../hardware/layout'
import type { SectionSpec } from '../hardware/types'
import type { StageController } from '../instrument/controller'
import type { PanelStore } from '../panel/panelStore'
import { modelOf } from '../audio/library'
import { focusedLayer } from '../state/sound'
import { useSound } from './useHardware'
import { ControlView } from './ControlView'
import { DecorView } from './DecorView'
import { Keybed } from './Keybed'
import { cssVars, place } from './place'
import { SplitLeds } from './SplitLeds'

const CHASSIS = {
  x: 0,
  y: INSTRUMENT.chassisTop,
  w: INSTRUMENT.width,
  h: INSTRUMENT.height - INSTRUMENT.chassisTop,
}

/** Connector stubs that rise above the back edge: [x, width, height]. */
const NUBS = [
  [1990, 40, 26], [2075, 40, 26], [2160, 40, 26], [2245, 40, 26], [2330, 40, 26], [2415, 40, 26],
  [2500, 40, 26], [2715, 40, 26], [2800, 40, 26], [2900, 44, 26], [3230, 44, 26],
  [3660, 150, 62], [7120, 150, 62], [6970, 60, 30],
] as const

/** Small indicator windows along the front of the deck. */
const CHASSIS_DOTS = [1235, 1830, 2623, 3218, 4010, 4605, 5402, 5996, 6790, 7386, 8180]

const Section = memo(function Section({
  section,
  store,
  piano,
  alert,
}: {
  section: SectionSpec
  store: PanelStore
  piano?: PianoStatus
  /** The selected model could not load: its type lamp flashes (manual p. 24). */
  alert?: boolean
}) {
  return (
    <section
      className={`abs section section-${section.id}${alert ? ' type-alert' : ''}`}
      style={place({ x: section.x, y: 0, w: section.w, h: INSTRUMENT.deckHeight })}
      aria-label={section.label}
      data-section={section.id}
      data-fraction={(section.w / INSTRUMENT.width).toFixed(4)}
    >
      {section.decor.map((item, i) => (
        <DecorView key={i} item={item} store={store} originX={section.x} piano={item.kind === 'oled' ? piano : undefined} sound={item.kind === 'oled' ? store.sound : undefined} />
      ))}
      {section.controls.map((control) => (
        <ControlView key={control.id} control={control} store={store} originX={section.x} />
      ))}
    </section>
  )
})

export function Instrument({
  store,
  controller,
  piano,
  held,
}: {
  store: PanelStore
  controller: StageController
  piano: PianoStatus
  held: ReadonlySet<number>
}) {
  const layer = focusedLayer(useSound(store.sound))
  const failed = piano.models[modelOf(layer).id]?.phase === 'fallback'
  return (
    <div className="instrument" role="group" aria-label="Nord Stage 4 73" data-testid="instrument">
      <div className="instrument-body">
        {NUBS.map(([x, w, h]) => (
          <span key={x} aria-hidden="true" className="abs decor nub" style={place({ x, y: INSTRUMENT.chassisTop - h, w, h: h + 20 })} />
        ))}
        <div className="abs chassis" style={place(CHASSIS)} data-testid="chassis" aria-hidden="true" />
        <span className="abs decor cheek cheek-left" aria-hidden="true" style={place({ x: 0, y: 190, w: 180, h: 2722 })} />
        <span className="abs decor cheek cheek-right" aria-hidden="true" style={place({ x: 8833, y: 190, w: 180, h: 2722 })} />
        <span className="abs decor key-well" aria-hidden="true" style={place({ x: 250, y: 1546, w: 8518, h: 1340 })} />
        {REAR_LEGENDS.map(([x, y, text]) => (
          <span
            key={text}
            aria-hidden="true"
            className="text text-white rear"
            style={cssVars({ '--x': x - PHOTO_ORIGIN.x, '--y': y - PHOTO_ORIGIN.y, '--size': 24 })}
          >
            {text}
          </span>
        ))}
        {SECTIONS.map((section) => (
          <Section
            key={section.id}
            section={section}
            store={store}
            piano={section.id === 'program' || section.id === 'synth' ? piano : undefined}
            alert={section.id === 'piano' && failed}
          />
        ))}
        {CHASSIS_DOTS.map((x) => (
          <span
            key={x}
            aria-hidden="true"
            className="lamp lamp-round lamp-amber chassis-lamp"
            style={cssVars({ '--x': x, '--y': 1456 })}
          />
        ))}
        <Keybed controller={controller} held={held} />
        <SplitLeds sound={store.sound} />
      </div>
    </div>
  )
}
