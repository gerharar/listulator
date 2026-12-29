import { useSyncExternalStore } from 'react'
import { getPreferencesStore, type PreferencesStore } from './preferences/store.js'

/**
 * `{ listId: [item key, ...] }`: findings the reader dismissed before 3.0 (58.5). Only read since H-062: they count as
 * deleted, so a check never adds them. A key is an item's `externalRef`, or its title when it has none.
 */
const DISMISSED_KEY = 'updates:dismissed'
/** What a check had found and nobody applied, before 3.0: removed, since the next check simply adds it (H-062). */
const OLD_PENDING_KEY = 'updates:pending'
/** When the last automatic run ended (an ISO time), per device: the start check runs at most once a day (58.7). */
const LAST_AUTO_KEY = 'updates:lastAuto'

export type DismissedMap = Readonly<Record<string, readonly string[]>>

/** Reads what was dismissed, keeping the lists and keys it can: junk must never break Home. */
function parseDismissed(text: string | undefined): DismissedMap {
  if (!text) return {}

  try {
    const raw: unknown = JSON.parse(text)
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {}

    const kept: Record<string, string[]> = {}
    for (const [listId, keys] of Object.entries(raw)) {
      if (!Array.isArray(keys)) continue
      const strings = keys.filter((key): key is string => typeof key === 'string')
      if (strings.length > 0) kept[listId] = strings
    }

    return kept
  } catch {
    return {}
  }
}

/** An ISO time stored as text; anything else is no stamp. */
function parseStamp(text: string | undefined): Date | undefined {
  if (!text || !/^\d{4}-\d\d-\d\dT/.test(text)) return undefined
  const at = new Date(text)

  return Number.isNaN(at.getTime()) ? undefined : at
}

/**
 * What update checks share across screens: whether one is running (so Home's spinner and a list's survive leaving the
 * screen that started it), the one run per list, who wants to hear that a list got items, and two things kept per device.
 */
export function createUpdateState(store: PreferencesStore) {
  let dismissed: DismissedMap = {}
  let lastAuto: Date | undefined
  let checking = false
  const listeners = new Set<() => void>()
  const addedListeners = new Set<(listId: string, count: number) => void>()
  const runs = new Map<string, Promise<number>>()

  return {
    async load() {
      dismissed = parseDismissed(await store.get(DISMISSED_KEY))
      lastAuto = parseStamp(await store.get(LAST_AUTO_KEY))
      await store.delete?.(OLD_PENDING_KEY)
    },
    dismissedKeys: (listId: string): readonly string[] => dismissed[listId] ?? [],
    /** Forgets lists that no longer exist. */
    async prune(existingIds: readonly string[]) {
      const known = new Set(existingIds)
      const kept = Object.fromEntries(Object.entries(dismissed).filter(([id]) => known.has(id)))
      if (Object.keys(kept).length === Object.keys(dismissed).length) return
      dismissed = kept
      await store.set(DISMISSED_KEY, JSON.stringify(kept))
    },
    /**
     * Runs a list's check-and-add, or joins the one already under way for it, and tells `onAdded` what it brought.
     * `run` says how many items it added.
     */
    once(listId: string, run: () => Promise<number>): Promise<number> {
      let current = runs.get(listId)
      if (!current) {
        current = run()
          .then((count) => {
            if (count > 0) addedListeners.forEach((listener) => listener(listId, count))

            return count
          })
          .finally(() => runs.delete(listId))
        runs.set(listId, current)
      }

      return current
    },
    onAdded(listener: (listId: string, count: number) => void) {
      addedListeners.add(listener)

      return () => void addedListeners.delete(listener)
    },
    /** When the last automatic run ended on this device, or nothing (never, or a stamp that cannot be read). */
    lastAuto: (): Date | undefined => lastAuto,
    /** The automatic run ended at `at`: no start check runs again for 24 hours. */
    async markAuto(at: Date) {
      lastAuto = at
      await store.set(LAST_AUTO_KEY, at.toISOString())
    },
    isChecking: () => checking,
    setChecking(value: boolean) {
      if (checking === value) return
      checking = value
      listeners.forEach((listener) => listener())
    },
    subscribe(listener: () => void) {
      listeners.add(listener)

      return () => void listeners.delete(listener)
    },
  }
}

export type UpdateState = ReturnType<typeof createUpdateState>

let shared: UpdateState | undefined

/** The app's one, loaded from preferences the first time it is asked for. */
export function getUpdateState(): UpdateState {
  if (!shared) {
    shared = createUpdateState(getPreferencesStore())
    void shared.load().catch(() => {})
  }

  return shared
}

export function useChecking(updates: UpdateState): boolean {
  return useSyncExternalStore(updates.subscribe, updates.isChecking)
}
