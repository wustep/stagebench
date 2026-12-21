import { useEffect, useState, useSyncExternalStore } from 'react'
import { createHardwareStore } from './hardware/model'
import { browserDeps } from './instrument/browserDeps'
import { createStageController, type StageDeps } from './instrument/controller'
import { Instrument } from './ui/Instrument'
import { StatusBar } from './ui/StatusBar'

export default function App({ deps }: { deps?: StageDeps }) {
  const [controller] = useState(() => createStageController(deps ?? browserDeps()))
  const [store] = useState(() => createHardwareStore())
  const stage = useSyncExternalStore(controller.subscribe, controller.snapshot)
  const [zoomed, setZoomed] = useState(false)

  useEffect(() => {
    controller.start()
    return () => controller.stop()
  }, [controller])

  return (
    <main className="studio">
      <h1 className="sr-only">Nord Stage 4 73</h1>
      <div className={zoomed ? 'stage stage-zoomed' : 'stage'}>
        <Instrument store={store} controller={controller} piano={stage.piano} held={stage.held} />
      </div>
      <StatusBar controller={controller} stage={stage} zoomed={zoomed} onZoom={() => setZoomed((z) => !z)} />
    </main>
  )
}
