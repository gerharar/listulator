import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from 'react'
import { DEFAULT_MOEBIUS_OPTIONS, setMoebiusOption, type MoebiusOptions } from '../../../lib/preferences/moebiusOptions.js'
import type { PreferencesStore } from '../../../lib/preferences/store.js'

interface MoebiusOptionsValue {
  options: MoebiusOptions
  set: <Name extends keyof MoebiusOptions>(name: Name, value: MoebiusOptions[Name]) => void
}

/** The defaults, and nothing to write or to change on the page: what is drawn outside the shell (a test) behaves as the default does. */
const STANDALONE: MoebiusOptionsValue = { options: DEFAULT_MOEBIUS_OPTIONS, set: () => undefined }

const MoebiusOptionsContext = createContext<MoebiusOptionsValue>(STANDALONE)

/** The classes the options write; all are rules of `html.theme-moebius` only, so under another theme they change nothing. */
const CLASSES = ['mb-dashed', 'ramp-slant', 'ramp-sun'] as const

/**
 * Moebius's three options and their switch (M-002, Settings → Theme). `initial` is what App read at start; the state lives here, so a change is on the page
 * at once: `mb-dashed` and `ramp-slant` / `ramp-sun` on `<html>` (`moebius-states.css`, `moebius-heads.css`), and the tape, which `Tape` asks about. Written
 * in a layout effect, so a stored choice is on the page before the first frame.
 */
export function MoebiusOptionsProvider({ initial, store, children }: { initial: MoebiusOptions; store?: PreferencesStore; children: ReactNode }) {
  const [options, setOptions] = useState(initial)
  const set = useCallback<MoebiusOptionsValue['set']>(
    (name, value) => {
      setOptions((current) => ({ ...current, [name]: value }))
      if (store) void setMoebiusOption(store, name, value)
    },
    [store],
  )
  const value = useMemo<MoebiusOptionsValue>(() => ({ options, set }), [options, set])

  useLayoutEffect(() => {
    const root = document.documentElement
    root.classList.toggle('mb-dashed', options.dashed)
    root.classList.toggle('ramp-slant', options.fill === 'slant')
    root.classList.toggle('ramp-sun', options.fill === 'sun')
  }, [options.dashed, options.fill])

  useLayoutEffect(() => () => document.documentElement.classList.remove(...CLASSES), [])

  return <MoebiusOptionsContext.Provider value={value}>{children}</MoebiusOptionsContext.Provider>
}

export function useMoebiusOptions(): MoebiusOptionsValue {
  return useContext(MoebiusOptionsContext)
}
