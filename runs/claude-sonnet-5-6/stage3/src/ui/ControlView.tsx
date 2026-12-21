import { memo } from 'react'
import type { Control } from '../hardware/types'
import type { PanelStore } from '../panel/panelStore'
import { UNSUPPORTED } from '../panel/unsupported'
import { PanelButton, PanelSelector } from './Buttons'
import { MorphLed } from './Morph'
import { Drawbar, Encoder, Fader, Knob, PitchStick, Wheel } from './Sliders'

export const ControlView = memo(function ControlView({
  control,
  store,
  originX,
}: {
  control: Control
  store: PanelStore
  originX: number
}) {
  return (
    <>
      <Kind control={control} store={store} originX={originX} />
      {!UNSUPPORTED[control.id] && control.kind !== 'button' && control.kind !== 'encoder' && (
        <MorphLed control={control} store={store} originX={originX} />
      )}
    </>
  )
})

function Kind({ control, store, originX }: { control: Control; store: PanelStore; originX: number }) {
  const shared = { store, originX }
  switch (control.kind) {
    case 'button':
      return <PanelButton control={control} {...shared} />
    case 'selector':
      return <PanelSelector control={control} {...shared} />
    case 'knob':
      return <Knob control={control} {...shared} />
    case 'encoder':
      return <Encoder control={control} {...shared} />
    case 'fader':
      return <Fader control={control} {...shared} />
    case 'drawbar':
      return <Drawbar control={control} {...shared} />
    case 'wheel':
      return <Wheel control={control} {...shared} />
    case 'stick':
      return <PitchStick control={control} {...shared} />
  }
}
