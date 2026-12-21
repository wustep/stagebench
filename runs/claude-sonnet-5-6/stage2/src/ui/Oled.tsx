import { modelOf } from '../audio/library'
import type { PianoStatus } from '../audio/types'
import { focusedLayer, LAYER_IDS, PIANO_TYPES, type SoundStore, timbreName } from '../state/sound'
import { useSound } from './useHardware'

/**
 * The only two displays. They report what actually works: the program OLED
 * shows the focused piano layer, the synth OLED says it is not implemented.
 */
export function OledContent({ id, piano, sound }: { id: 'program' | 'synth'; piano: PianoStatus; sound: SoundStore }) {
  const state = useSound(sound)
  if (id === 'synth') {
    return (
      <>
        <span className="oled-bar">SYNTH</span>
        <span className="oled-title">Not active</span>
        <span>Not implemented</span>
        <span>No synth sound</span>
      </>
    )
  }
  const layer = focusedLayer(state)
  const model = modelOf(layer)
  const load = piano.models[model.id]
  const headline =
    piano.phase === 'error' ? 'NO AUDIO' : load?.phase === 'ready' ? 'READY' : load?.phase === 'fallback' ? 'FALLBACK' : 'LOADING'
  const title =
    piano.phase === 'error'
      ? 'No sound'
      : load?.phase === 'fallback' && load.loaded === 0
        ? 'Fallback tone'
        : load?.phase === 'loading'
          ? `${model.name} ${load.loaded}/${load.total}`
          : model.name
  const layers = state.piano.layers
    .map((l, i) => `${i === state.piano.focus ? '▸' : ' '}${LAYER_IDS[i]} ${l.on ? PIANO_TYPES[l.type] : 'off'}`)
    .join('  ')
  const detail = [
    state.piano.on ? null : 'Piano off',
    load?.phase === 'fallback' ? 'Piano not found' : null,
    layer.octave ? `Oct ${layer.octave > 0 ? '+' : ''}${layer.octave}` : null,
    timbreName(layer) === 'Off' ? null : timbreName(layer),
  ].filter(Boolean)
  return (
    <>
      <span>PIANO {headline}</span>
      <span className="oled-title">{title}</span>
      <span className="oled-rule">{detail.length ? detail.join(' · ') : layers}</span>
      <span>{state.readout || (detail.length ? layers : 'Dry piano')}</span>
    </>
  )
}
