import type { api as Api, MediaList } from './api.js'
import type { PendingUpdates } from './pendingUpdates.js'

/** Only what these need from the API, so a test can hand in a stub. */
export interface UpdateApi {
  checkForUpdates: typeof Api.checkForUpdates
  importItems: typeof Api.importItems
}

interface Deps {
  api: UpdateApi
  pending: PendingUpdates
  /**
   * Which source a list is checked against (BL-054): no two lists of one source are checked at once, so each
   * source's own pacing holds and none is asked more than it allows. Home says it from the category's source
   * (TMDB, MusicBrainz, ...) and the community library for a canonical list. Absent, every list is its own
   * kind of source's worth: they go one after another, as before.
   */
  sourceOf?: (list: MediaList) => string
}

/**
 * Who asked. **Explicit** (Home's ⟳, a list's own check, the Reset follow-up) shows everything the source has, dismissed or not. **Automatic**
 * (the check at start, 58.6) leaves out what the reader dismissed (58.5), so it raises a band only for what is new since.
 */
export type CheckMode = 'explicit' | 'automatic'

/** An item's key in a dismissal: its reference at the source, or its title when it has none (a hand-made source). */
const itemKey = (item: { title: string; externalRef?: string | undefined }): string => item.externalRef ?? item.title

/** What a check found, as the pending store keeps it: how many, and which. The automatic mode drops what was dismissed. */
function finding(items: readonly { title: string; externalRef?: string | undefined }[], listId: string, pending: PendingUpdates, mode: CheckMode) {
  const dismissed = new Set(mode === 'automatic' ? pending.dismissedKeys(listId) : [])
  const keys = items.map(itemKey).filter((key) => !dismissed.has(key))

  return { count: keys.length, keys }
}

/** How many lists an explicit check looks at together, at most, when they are of different sources. */
export const CHECK_CONCURRENCY = 4

export interface CheckSummary {
  checked: number
  /** Lists that turned out to have something new. */
  found: number
  failed: { listId: string; title: string; message: string }[]
}

/**
 * Home's explicit check (owner ruling, 10.22c): every list that has a source and is not Complete (BL-130:
 * a Complete list can get no new items, so asking its source is wasted; only the List Status counts, never
 * ticks; Ongoing and unknown are checked), recording each finding the
 * moment it arrives so its band can appear while the rest are still being looked at. A list it cannot reach
 * keeps whatever entry it had and is reported at the end. Returns `null` when a check is already running.
 *
 * Up to `CHECK_CONCURRENCY` lists at once, **never two of the same source** (BL-054, owner: "option 1 is OK,
 * if it's robust"): one at a time took the sum of every wait (19 s for 21 lists), and lists of different
 * sources do not wait on each other. Each source's own pacing still holds, since it only ever sees one
 * list at a time from here. The order is the order shown, except that a list whose source is busy lets the
 * ones behind it go first.
 *
 * Robust by construction: no check is abandoned or left running when the run ends (it ends when every
 * started check has), one list failing or failing to be remembered never stops the others, and a failure to
 * remember a finding is raised after everything has finished, as it was when this ran one at a time.
 */
export async function checkLists(lists: readonly MediaList[], { api, pending, sourceOf }: Deps, mode: CheckMode = 'explicit'): Promise<CheckSummary | null> {
  if (pending.isChecking()) return null
  pending.setChecking(true)

  const summary: CheckSummary = { checked: 0, found: 0, failed: [] }
  const failures: { index: number; failure: CheckSummary['failed'][number] }[] = []
  let remembering: unknown

  const queue = lists.flatMap((list, index) =>
    list.externalRef && list.status !== 'complete' ? [{ list, index, source: sourceOf?.(list) ?? '' }] : [],
  )
  const busy = new Set<string>()
  const running = new Set<Promise<void>>()

  async function check({ list, index }: (typeof queue)[number]): Promise<void> {
    summary.checked += 1

    let found: ReturnType<typeof finding>
    try {
      found = finding((await api.checkForUpdates(list.id, false)).newItems, list.id, pending, mode)
    } catch (cause) {
      failures.push({
        index,
        failure: { listId: list.id, title: list.title, message: cause instanceof Error ? cause.message : String(cause) },
      })
      return
    }

    // Not with the check: failing to remember a finding is not "could not reach the source".
    try {
      await pending.set(list.id, found.count, found.keys)
      if (found.count > 0) summary.found += 1
    } catch (cause) {
      remembering ??= cause
    }
  }

  try {
    while (queue.length > 0 || running.size > 0) {
      // Start what can start: room in the run, and the next list whose source is idle.
      while (running.size < CHECK_CONCURRENCY) {
        const at = queue.findIndex((job) => !busy.has(job.source))
        if (at === -1) break

        const [job] = queue.splice(at, 1)
        busy.add(job!.source)
        const task: Promise<void> = check(job!).finally(() => {
          busy.delete(job!.source)
          running.delete(task)
        })
        running.add(task)
      }

      if (running.size === 0) break
      await Promise.race(running)
    }
  } finally {
    pending.setChecking(false)
  }

  summary.failed = failures.sort((a, b) => a.index - b.index).map((entry) => entry.failure)
  if (remembering !== undefined) throw remembering

  return summary
}

/** At most once a day: the start check waits this long after the last automatic run (58.7). */
export const START_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000

/** Whether the check at start is due: no stamp, a stamp more than 24 hours old, or one in the future (the clock was moved back). */
export function startCheckDue(lastRun: Date | undefined, now: Date): boolean {
  if (!lastRun) return true
  const age = now.getTime() - lastRun.getTime()

  return age < 0 || age > START_CHECK_INTERVAL_MS
}

/**
 * The check at start (58.6, the owner's request of 2026-12-10): the automatic mode over every list that has a source and is not Complete,
 * in the background and **silent**. It never throws and says nothing, whatever happens (nothing new, some lists failed, all failed, offline,
 * a finding that could not be stored): the app's own checks fail silently (10.10), and a band appears as each list is answered, as for ⟳.
 * It applies nothing: Update List stays the reader's press. It does not start while a check is running, so the explicit one wins; pacing is
 * `checkLists`' own (BL-054). **At most once a day** (58.7): it runs only when `startCheckDue`, and stamps when it ends and not every check failed;
 * `now` is injectable for a test.
 */
export async function runStartCheck(lists: readonly MediaList[], deps: Deps, now: () => Date = () => new Date()): Promise<void> {
  if (!startCheckDue(deps.pending.lastAuto(), now())) return

  let summary: CheckSummary | null
  try {
    summary = await checkLists(lists, deps, 'automatic')
  } catch {
    // Silent by design: a start must never complain about a source it could not reach. A finding that could not be stored leaves the day open too.
    return
  }

  // Nothing ran because the reader's own check was running; or every check failed (an offline start does not use the day up). A start with nothing to check stamps.
  if (!summary || (summary.checked > 0 && summary.failed.length === summary.checked)) return

  try {
    await deps.pending.markAuto(now())
  } catch {
    // Not remembering that it ran only means it runs again at the next start.
  }
}

/** One list's own check: records what it found and says how many. A failure goes through. */
export async function checkList(listId: string, { api, pending }: Deps, mode: CheckMode = 'explicit'): Promise<number> {
  const result = await api.checkForUpdates(listId, false)
  const found = finding(result.newItems, listId, pending, mode)
  await pending.set(listId, found.count, found.keys)

  return found.count
}

/**
 * Update List: asks the source again (what was counted may be out of date) and
 * adds what is new as arrivals, so it shows as NEW until marked seen. Items the
 * reader deleted are never among them: a check skips those. Returns how many
 * were added; the entry is cleared once there is nothing left to offer, and
 * kept if the source or the add fails. What the reader had dismissed is forgotten with it (58.5).
 */
export async function applyUpdate(listId: string, { api, pending }: Deps): Promise<number> {
  const result = await api.checkForUpdates(listId, false)

  if (result.newItems.length > 0) {
    await api.importItems(listId, result.newItems, 'import', true)
  }
  await pending.remove(listId)
  await pending.forgetDismissed(listId)

  return result.newItems.length
}
