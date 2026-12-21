import { act, render } from '@testing-library/react'
import App from '../../src/App'
import type { StageDeps } from '../../src/instrument/controller'
import { fakeDeps } from './fakes'

/** Mounts the app on fake boundaries and waits for loading and MIDI. */
export async function renderApp(overrides: Partial<StageDeps> = {}) {
  const fakes = fakeDeps(overrides)
  const view = render(<App deps={fakes.deps} />)
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
  return { ...fakes, ...view }
}

export const byId = (id: string) => {
  const node = document.getElementById(id)
  if (!node) throw new Error(`No element #${id}`)
  return node
}
