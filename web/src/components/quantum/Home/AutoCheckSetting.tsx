import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { setAutoCheck } from '../../../lib/preferences/autoCheck.js'
import type { PreferencesStore } from '../../../lib/preferences/store.js'

interface AutoCheckValue {
  on: boolean
  setOn: (on: boolean) => void
}

/** On, and nothing to write: a screen drawn outside the shell (a test) behaves as the default does. */
const STANDALONE: AutoCheckValue = { on: true, setOn: () => undefined }

const AutoCheckContext = createContext<AutoCheckValue>(STANDALONE)

/**
 * Whether the `updates:auto` preference is on, and the switch for it (58.8). `on` is the value App read at start; the state lives here, as `TimeLeftProvider` keeps its own,
 * so the Settings checkbox changes it at once. With a `store` a change is also written; without one (a test) it only changes. Home reads it once, when it first shows lists.
 */
export function AutoCheckProvider({ on, store, children }: { on: boolean; store?: PreferencesStore; children: ReactNode }) {
  const [current, setCurrent] = useState(on)
  const setOn = useCallback(
    (next: boolean) => {
      setCurrent(next)
      if (store) void setAutoCheck(store, next)
    },
    [store],
  )
  const value = useMemo<AutoCheckValue>(() => ({ on: current, setOn }), [current, setOn])

  return <AutoCheckContext.Provider value={value}>{children}</AutoCheckContext.Provider>
}

/** The setting and its switch: the Settings checkbox uses both, the shell reads `on` to tell Home whether to check at start. */
export function useAutoCheckSetting(): AutoCheckValue {
  return useContext(AutoCheckContext)
}
