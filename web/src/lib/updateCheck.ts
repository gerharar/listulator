import type { api as Api, MediaList } from './api.js'
import type { UpdateState } from './updateState.js'

/** Only what these need from the API, so a test can hand in a stub. */
export interface UpdateApi {
  checkForUpdates: typeof Api.checkForUpdates
  importItems: typeof Api.importItems
}

interface Deps {
  api: UpdateApi
  updates: UpdateState
  /**
   * Which source a list is checked against (BL-054): no two lists of one source are checked at once, so each
   * source's own pacing holds and none is asked more than it allows. Home says it from the category's source
   * (TMDB, MusicBrainz, ...) and the community library for a canonical list. Absent, every list is its own
   * kind of source's worth: they go one after another, as before.
   */
  sourceOf?: (list: MediaList) => string
}

/** How many lists a check looks at together, at most, when they are of different sources. */
export const CHECK_CONCURRENCY = 4

export interface CheckSummary {
  checked: number
  /** The lists that got new items, and how many, in the order they are shown. */
  added: { listId: string; title: string; count: number }[]
  failed: { listId: string; title: string; message: string }[]
}

/**
 * One list's check (H-062): asks its source what the list does not have and adds it at once, as arrivals (NEW); says
 * how many. Items the reader deleted are never among them (the check skips those, and so those dismissed before 3.0).
 * **One run per list at a time**: the list's own check and the start-up one can meet, and both would add; the second
 * gets the first's answer. A failure goes through.
 */
export function checkList(listId: string, { api, updates }: Deps): Promise<number> {
  return updates.once(listId, async () => {
    const dismissed = new Set(updates.dismissedKeys(listId))
    const items = (await api.checkForUpdates(listId, false)).newItems.filter((item) => !dismissed.has(item.externalRef ?? item.title))
    // The add asks once more what the list lacks (72.4k), so what it hands back is what really arrived.
    return items.length > 0 ? (await api.importItems(listId, items, 'import', true)).length : 0
  })
}

/**
 * Every list that has a source and is not Complete (BL-130: a Complete list can get no new items, so asking its
 * source is wasted; only the List Status counts, never ticks; Ongoing and unknown are checked). A list it cannot reach
 * or add to is reported at the end. Returns `null` when a check is already running.
 *
 * Up to `CHECK_CONCURRENCY` lists at once, **never two of the same source** (BL-054, owner: "option 1 is OK,
 * if it's robust"): one at a time took the sum of every wait (19 s for 21 lists), and lists of different
 * sources do not wait on each other. Each source's own pacing still holds, since it only ever sees one
 * list at a time from here. The order is the order shown, except that a list whose source is busy lets the
 * ones behind it go first. No check is abandoned or left running when the run ends.
 */
export async function checkLists(lists: readonly MediaList[], deps: Deps): Promise<CheckSummary | null> {
  const { updates, sourceOf } = deps
  if (updates.isChecking()) return null
  updates.setChecking(true)

  let checked = 0
  const added: { index: number; entry: CheckSummary['added'][number] }[] = []
  const failed: { index: number; entry: CheckSummary['failed'][number] }[] = []

  const queue = lists.flatMap((list, index) =>
    list.externalRef && list.status !== 'complete' ? [{ list, index, source: sourceOf?.(list) ?? '' }] : [],
  )
  const busy = new Set<string>()
  const running = new Set<Promise<void>>()

  async function check({ list, index }: (typeof queue)[number]): Promise<void> {
    checked += 1
    const { id: listId, title } = list
    try {
      const count = await checkList(listId, deps)
      if (count > 0) added.push({ index, entry: { listId, title, count } })
    } catch (cause) {
      failed.push({ index, entry: { listId, title, message: cause instanceof Error ? cause.message : String(cause) } })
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
    updates.setChecking(false)
  }

  const inShownOrder = <T>(found: { index: number; entry: T }[]) => found.sort((a, b) => a.index - b.index).map(({ entry }) => entry)

  return { checked, added: inShownOrder(added), failed: inShownOrder(failed) }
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
 * The check at start (58.6; adds since H-062): `checkLists` in the background. It never throws, and a failure is silent
 * (10.10); what it added is returned for the caller to say, and nothing is said when that is nothing. It does not start
 * while a check is running, so the reader's own wins. **At most once a day** (58.7): it runs only when `startCheckDue`,
 * and stamps when it ends and not every check failed; `now` is injectable for a test. `null` when it did not run.
 */
export async function runStartCheck(lists: readonly MediaList[], deps: Deps, now: () => Date = () => new Date()): Promise<CheckSummary | null> {
  if (!startCheckDue(deps.updates.lastAuto(), now())) return null

  const summary = await checkLists(lists, deps)

  // Nothing ran because the reader's own check was running; or every check failed (an offline start does not use the day up). A start with nothing to check stamps.
  if (!summary || (summary.checked > 0 && summary.failed.length === summary.checked)) return summary

  try {
    await deps.updates.markAuto(now())
  } catch {
    // Not remembering that it ran only means it runs again at the next start.
  }

  return summary
}
