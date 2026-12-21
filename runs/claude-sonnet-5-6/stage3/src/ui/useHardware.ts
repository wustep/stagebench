import { useCallback, useSyncExternalStore } from 'react'
import type { HardwareStore } from '../hardware/model'
import type { SoundState, SoundStore } from '../state/sound'

export function useControlValue(store: HardwareStore, id: string): number {
  const read = useCallback(() => store.get(id), [store, id])
  return useSyncExternalStore(store.subscribe, read, read)
}

export function useSound(sound: SoundStore): SoundState {
  return useSyncExternalStore(sound.subscribe, sound.get, sound.get)
}
