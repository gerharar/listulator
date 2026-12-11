import { useSyncExternalStore } from 'react'
import { getPreferencesStore, type PreferencesStore } from './preferences/store.js'

/**
 * What a check found for one list: how many new items, and when it looked. `keys` says which items they are (an item's `externalRef`, or its
 * title when it has none), so a dismissal can remember them (58.5); an entry written before that has none and still loads.
 */
export interface PendingUpdate {
  count: number
  checkedAt: string
  keys?: string[]
}

export type PendingMap = Readonly<Record<string, PendingUpdate>>

const KEY = 'updates:pending'
/** `{ listId: [item key, ...] }`: the items the reader dismissed a finding of, so an automatic check raises a band only for what is new since (58.5). */
const DISMISSED_KEY = 'updates:dismissed'
/** When the last automatic run ended (an ISO time), per device: the start check runs at most once a day (58.7). */
const LAST_AUTO_KEY = 'updates:lastAuto'

/** What was dismissed, per list. */
export type DismissedMap = Readonly<Record<string, readonly string[]>>

/** Reads what was stored, keeping the entries it can and dropping the rest — junk must never break Home. */
function parse(text: string | undefined): PendingMap {
  if (!text) return {}

  try {
    const raw: unknown = JSON.parse(text)
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {}

    const kept: Record<string, PendingUpdate> = {}
    for (const [listId, entry] of Object.entries(raw)) {
      const value = entry as Partial<PendingUpdate> | null
      if (
        value &&
        typeof value.count === 'number' &&
        Number.isInteger(value.count) &&
        value.count > 0 &&
        typeof value.checkedAt === 'string'
      ) {
        const keys = Array.isArray(value.keys) ? value.keys.filter((key): key is string => typeof key === 'string') : []
        kept[listId] = { count: value.count, checkedAt: value.checkedAt, ...(keys.length > 0 ? { keys } : {}) }
      }
    }

    return kept
  } catch {
    return {}
  }
}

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
 * The updates a check has found and the reader has neither applied
 * nor dismissed (owner rulings, 10.22c). Kept in the preferences store so they
 * survive a restart — per device, not shared between devices. A dismissal
 * removes the entry and remembers its items (58.5): an explicit check brings it
 * back whole, an automatic one only for what is new since. Also says
 * whether a check is running, so Home's spinner and a list's survive leaving
 * the screen that started it.
 */
export function createPendingUpdates(store: PreferencesStore) {
  let pending: PendingMap = {}
  let dismissed: DismissedMap = {}
  let lastAuto: Date | undefined
  let checking = false
  const listeners = new Set<() => void>()
  const notify = () => listeners.forEach((listener) => listener())

  async function commit(next: PendingMap) {
    pending = next
    notify()
    await store.set(KEY, JSON.stringify(next))
  }

  async function commitDismissed(next: DismissedMap) {
    dismissed = next
    await store.set(DISMISSED_KEY, JSON.stringify(next))
  }

  return {
    async load() {
      pending = parse(await store.get(KEY))
      dismissed = parseDismissed(await store.get(DISMISSED_KEY))
      lastAuto = parseStamp(await store.get(LAST_AUTO_KEY))
      notify()
    },
    /** A new object after every change, so a view can tell. */
    get: (): PendingMap => pending,
    /** Records what a check found; `keys` are the items it is made of (an `externalRef`, or the title). Nothing found removes the entry. */
    async set(listId: string, count: number, keys?: readonly string[]) {
      if (count <= 0) return await this.remove(listId)
      await commit({ ...pending, [listId]: { count, checkedAt: new Date().toISOString(), ...(keys && keys.length > 0 ? { keys: [...keys] } : {}) } })
    },
    async remove(listId: string) {
      if (!(listId in pending)) return
      await commit(Object.fromEntries(Object.entries(pending).filter(([id]) => id !== listId)))
    },
    /**
     * The reader dismisses a finding (58.5): its items are remembered, so an automatic check does not bring them back, and the entry goes. An explicit
     * check still shows them. An entry written before the keys existed just goes.
     */
    async dismiss(listId: string) {
      const keys = pending[listId]?.keys ?? []
      if (keys.length > 0) {
        const merged = [...new Set([...(dismissed[listId] ?? []), ...keys])]
        await commitDismissed({ ...dismissed, [listId]: merged })
      }
      await this.remove(listId)
    },
    /** When the last automatic run ended on this device, or nothing (never, or a stamp that cannot be read). */
    lastAuto: (): Date | undefined => lastAuto,
    /** The automatic run ended at `at`: no start check runs again for 24 hours. */
    async markAuto(at: Date) {
      lastAuto = at
      await store.set(LAST_AUTO_KEY, at.toISOString())
    },
    /** What the reader dismissed for a list: the items an automatic check leaves out. */
    dismissedKeys: (listId: string): readonly string[] => dismissed[listId] ?? [],
    /** Update List took what was there, so what was dismissed no longer means anything. */
    async forgetDismissed(listId: string) {
      if (!(listId in dismissed)) return
      await commitDismissed(Object.fromEntries(Object.entries(dismissed).filter(([id]) => id !== listId)))
    },
    /** Forgets lists that no longer exist. */
    async prune(existingIds: readonly string[]) {
      const known = new Set(existingIds)
      const kept = Object.fromEntries(Object.entries(pending).filter(([id]) => known.has(id)))
      if (Object.keys(kept).length !== Object.keys(pending).length) await commit(kept)
      const keptDismissed = Object.fromEntries(Object.entries(dismissed).filter(([id]) => known.has(id)))
      if (Object.keys(keptDismissed).length !== Object.keys(dismissed).length) await commitDismissed(keptDismissed)
    },
    /** The first `max` pending lists, in the order the lists are shown. */
    visible(orderedListIds: readonly string[], max: number): string[] {
      return orderedListIds.filter((id) => id in pending).slice(0, max)
    },
    isChecking: () => checking,
    setChecking(value: boolean) {
      if (checking === value) return
      checking = value
      notify()
    },
    subscribe(listener: () => void) {
      listeners.add(listener)

      return () => void listeners.delete(listener)
    },
  }
}

export type PendingUpdates = ReturnType<typeof createPendingUpdates>

let shared: PendingUpdates | undefined
let loaded: Promise<void> | undefined

/** The app's one store, loaded from preferences the first time it is asked for. */
export function getPendingUpdates(): PendingUpdates {
  if (!shared) {
    shared = createPendingUpdates(getPreferencesStore())
    loaded = shared.load()
    void loaded.catch(() => {})
  }

  return shared
}

/** For a view: the pending map, re-rendering when it changes. */
export function usePendingMap(pending: PendingUpdates): PendingMap {
  return useSyncExternalStore(pending.subscribe, pending.get)
}

export function useChecking(pending: PendingUpdates): boolean {
  return useSyncExternalStore(pending.subscribe, pending.isChecking)
}
