import { act, render } from '@testing-library/react'
import App from '../src/App'
import { createPanelStore } from '../src/hardware/panelState'
import type { Instrument } from '../src/instrument'
import { fakeEnvironment } from './fakes'

/** Mounts the whole app on fakes and waits for loading and MIDI to settle. */
export async function mountApp(options?: Parameters<typeof fakeEnvironment>[0]) {
  const fakes = fakeEnvironment(options)
  const panel = createPanelStore({ storage: options?.storage })
  let instrument!: Instrument
  const view = render(<App environment={fakes.environment} panel={panel} onInstrument={(created) => { instrument = created }} />)
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)) })
  const key = (midi: number) => view.container.querySelector<HTMLElement>(`[data-midi="${midi}"]`)!
  return { ...fakes, ...view, panel, instrument, key }
}
