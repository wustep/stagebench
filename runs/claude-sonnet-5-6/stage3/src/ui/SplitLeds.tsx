/** Split-point LEDs above the keybed, one at each permitted position. */
import { KEYBED_GEOMETRY, KEYS } from '../hardware/keybed'
import { SPLIT_POSITIONS, type SoundStore } from '../state/sound'
import { activePoints, noteName, WIDTH_NAMES } from '../state/zones'
import { cssVars } from './place'
import { useSound } from './useHardware'

export function SplitLeds({ sound }: { sound: SoundStore }) {
  const points = activePoints(useSound(sound))
  return (
    <div className="split-leds" role="group" aria-label="Split points">
      {SPLIT_POSITIONS.map((note) => {
        const key = KEYS[note - KEYBED_GEOMETRY.lowNote]!
        const point = points.find((p) => p.note === note)
        const label = point ? `Split at ${noteName(note)}, crossfade ${WIDTH_NAMES[point.width]}` : `Split position ${noteName(note)}`
        return (
          <span
            key={note}
            role="img"
            aria-label={label}
            aria-hidden={point ? undefined : true}
            className={`lamp lamp-round split-led ${point ? `on ${point.width ? 'lamp-amber' : 'lamp-green'}` : ''}`}
            style={cssVars({ '--x': key.x, '--y': KEYBED_GEOMETRY.top - 14 })}
            data-split={note}
            data-lit={point ? true : undefined}
          />
        )
      })}
    </div>
  )
}
