import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { setPeekBackground } from '../../../lib/preferences/peekBackground.js'
import type { PreferencesStore } from '../../../lib/preferences/store.js'
import { useBackgroundPeek } from '../../../lib/useBackgroundPeek.js'

interface PeekValue {
  on: boolean
  setOn: (on: boolean) => void
}

/** On, and nothing to write: a screen drawn outside the shell (a test) behaves as the default does. */
const STANDALONE: PeekValue = { on: true, setOn: () => undefined }

const PeekContext = createContext<PeekValue>(STANDALONE)

/**
 * Whether the `peekBackground` preference is on, and the switch for it (canvas H-054). `on` is the value App read at start; the state lives here, as
 * `TimeLeftProvider` keeps its own. The hold itself is listened for here, so the Settings checkbox takes effect at once.
 */
export function PeekProvider({ on, store, children }: { on: boolean; store?: PreferencesStore; children: ReactNode }) {
  const [current, setCurrent] = useState(on)
  useBackgroundPeek(current)
  const setOn = useCallback(
    (next: boolean) => {
      setCurrent(next)
      if (store) void setPeekBackground(store, next)
    },
    [store],
  )
  const value = useMemo<PeekValue>(() => ({ on: current, setOn }), [current, setOn])

  return <PeekContext.Provider value={value}>{children}</PeekContext.Provider>
}

/** The setting and its switch, for the Settings checkbox. */
export function usePeekSetting(): PeekValue {
  return useContext(PeekContext)
}
