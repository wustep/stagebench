import { useCallback, useSyncExternalStore } from 'react'
import type { HardwareStore } from '../hardware/model'

export function useControlValue(store: HardwareStore, id: string): number {
  const read = useCallback(() => store.get(id), [store, id])
  return useSyncExternalStore(store.subscribe, read, read)
}
