import { memo } from 'react'
import type { HardwareStore } from '../hardware/model'
import type { Control } from '../hardware/types'
import { PanelButton, PanelSelector } from './Buttons'
import { Drawbar, Encoder, Fader, Knob, PitchStick, Wheel } from './Sliders'

export const ControlView = memo(function ControlView({
  control,
  store,
  originX,
}: {
  control: Control
  store: HardwareStore
  originX: number
}) {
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
})
