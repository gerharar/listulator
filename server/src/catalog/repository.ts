import { and, asc, count, eq, getTableColumns, inArray, or, sql, type SQL } from 'drizzle-orm'
import { batches } from './batches.js'
import type { PortableDatabase } from '../db/client.js'
import { normalizeItemTags } from './facets.js'
import { InvalidMinutesError } from './durations.js'
import { normalizeUserNote } from './userNotes.js'
import { validMinutes } from './limits.js'
import { InvalidYearError, validYearPair } from './years.js'
import { listCanBeReset } from './resettable.js'
import { pendingCounts } from './runtimes.js'
import { ensureListGroup, findListGroups, placeNewItem, planListGroup } from './groups.js'
import {
  toDismissalPayload,
  toGroupPayload,
  toItemPayload,
  toListPayload,
  toSnapshotPayload,
  type ItemRestore,
  type ListRestore,
} from './restorePayloads.js'
import {
  dismissalTitleKey,
  dismissedItems,
  listItems,
  listSnapshots,
  lists,
  type DismissedItem,
  type ItemSource,
  type List,
  type ListItem,
  type ListSnapshotItem,
  type ListSource,
  type ListStatus,
} from '../db/schema.js'
import { runAtomically } from '../db/atomic.js'
import { itemPositionStatements } from './orderIndex.js'

/**
 * Data access for lists and their items.
 *
 * Every function takes the owning `userId` and filters on it, so scoping is
 * structural rather than something each handler has to remember (SPEC.md §11).
 * Items are reached only through their list, which is where ownership lives.
 *
 * Functions return `undefined` when the target does not exist *or* belongs to
 * someone else — callers cannot distinguish the two, which is what stops the
 * API confirming the existence of other people's lists.
 *
 * Every function is `async`, even though the server's own driver
 * (`better-sqlite3`) is synchronous. The standalone app (`docs/DECISIONS.md`,
 * "Standalone-app distribution") reaches SQLite through Drizzle's
 * `sqlite-proxy` driver, which genuinely returns promises — this file stays
 * the single implementation shared by both by awaiting every call.
 */

export interface CreateListInput {
  title: string
  /** The first-run screen's Try A Sample List makes its list with the mark (H-018). */
  isSample?: boolean
  /** A longer free-text blurb alongside `title`. Null/omitted if not set. */
  description?: string | null
  mediaType: string
  source?: ListSource
  externalRef?: string | null
  /** Production status of the thing the list is about. Null/omitted means unknown. */
  status?: ListStatus | null
  /** The original raw uploaded/pasted YAML text — `source: 'file'` lists only (D4). */
  sourceYaml?: string | null
  /** `title` as it stood at import time — `source: 'api' | 'llm'` lists only (D4). */
  arrivedTitle?: string | null
  /** `description` as it stood at import time — `source: 'api' | 'llm'` lists only (D4). */
  arrivedDescription?: string | null
  /** `status` as it stood at import time — `source: 'api' | 'llm'` lists only (D4). */
  arrivedStatus?: ListStatus | null
  /** When the arrived copy was fetched from its source; set wherever `arrived*` is (task 12.1). */
  snapshotFetchedAt?: Date | null
}

export interface UpdateListInput {
  title?: string
  /** Keep It clears the sample mark (H-018); a sample is made with `CreateListInput.isSample`. */
  isSample?: boolean
  description?: string | null
  mediaType?: string
  source?: ListSource
  externalRef?: string | null
  status?: ListStatus | null
}

export interface CreateListItemInput {
  title: string
  timeToConsumeMinutes: number
  timeToConsumeIsEstimated?: boolean
  /** Defaults to the end of the list. */
  orderIndex?: number
  /** Upstream id, when the source has one. */
  externalRef?: string | null
  /** Defaults to `'import'` — every real caller should pass this explicitly. */
  source?: ItemSource
  /** Release/publish year, when the source knows one. Null if not. */
  year?: number | null
  /** How many of `year`'s last digits are unknown (H-005): 0 (the default), 1 or 2. Checked with `year`. */
  yearUnk?: number | null
  /** Optional grouping label, e.g. "Season 1". Null if not grouped. */
  group?: string | null
  /** Generic per-item display tags (SPEC.md §4), e.g. ["Album", "Live"]. Null if none. */
  tags?: string[] | null
  /** Curator-authored disambiguation prose, capped at 2048 chars. Null if none. Never adapter-set. */
  notes?: string | null
  /** The user's own note (H-003): trimmed, empty is none, at most 2048 characters, else an `InvalidNoteError`. */
  userNote?: string | null
  /** Arrived with a refresh and not yet seen (10.17). Defaults to false. */
  isNew?: boolean
}

export interface UpdateListItemInput {
  title?: string
  orderIndex?: number
  timeToConsumeMinutes?: number
  timeToConsumeIsEstimated?: boolean
  /**
   * The item's year (H-004): a number, or null for none; omit to leave it alone. Sent with `yearUnk` when some digits are
   * unknown; without it the year is exact. `yearUnk` alone, or a pair that does not fit, is an `InvalidYearError`.
   */
  year?: number | null
  yearUnk?: number | null
  /** Join (a string) or leave (null) a group — omit to leave unchanged. */
  group?: string | null
  /** Replace the item's tags (null clears) — omit to leave unchanged (U5). */
  tags?: string[] | null
  /** The user's own note (H-003): a text sets it, null or empty or spaces clears it, omit to leave it alone. */
  userNote?: string | null
}

/**
 * The statement that makes a list, NOT run: a create that fills the list in the same transaction (`createListWithItems`, Phase 53) names
 * the id itself, so the rows that belong to it can be planned before it exists.
 */
export function createListStatement(db: PortableDatabase, userId: string, input: CreateListInput, id?: string) {
  return db
    .insert(lists)
    .values({
      ...(id !== undefined ? { id } : {}),
      userId,
      title: input.title,
      description: input.description ?? null,
      mediaType: input.mediaType,
      source: input.source ?? 'manual',
      externalRef: input.externalRef ?? null,
      status: input.status ?? null,
      sourceYaml: input.sourceYaml ?? null,
      arrivedTitle: input.arrivedTitle ?? null,
      arrivedDescription: input.arrivedDescription ?? null,
      arrivedStatus: input.arrivedStatus ?? null,
      snapshotFetchedAt: input.snapshotFetchedAt ?? null,
      isSample: input.isSample ?? false,
    })
}

export async function createList(
  db: PortableDatabase,
  userId: string,
  input: CreateListInput,
): Promise<List> {
  return await createListStatement(db, userId, input).returning().get()
}

/**
 * Progress toward finishing a list — the unit this whole app is about
 * (SPEC.md §1). Derived on read, never stored, so it cannot drift from the
 * items it summarises.
 */
export interface ListStats {
  totalItems: number
  /** Items that arrived with the last refresh and have not been marked seen (10.17). */
  newItems: number
  consumedItems: number
  /** 0–100, one decimal place. An empty list is 0% — see note below. */
  completionPercent: number
  /** Sum over unconsumed items; durations are never null (SPEC.md §4). */
  timeRemainingMinutes: number
  /** Null when nothing has been consumed yet — "maximally neglected" for ranking. */
  lastConsumedAt: Date | null
  /**
   * Items still waiting for their length to be looked up (task 15.5): the list was built from a listing
   * and the lengths fill in afterwards. Derived, never stored; 0 for a list with nothing to look up.
   * Always set by the repository; optional in the type so a hand-built stats object (a ranking test)
   * need not carry it, and absent means 0.
   */
  runtimesPending?: number
}

/**
 * What the stats need to count `runtimesPending`: which categories can have lengths looked up, and which
 * kinds of item ref (`enrichPrefixesByMediaType`). Absent, the count is 0, so a caller that does not
 * show progress pays nothing.
 */
export interface RuntimeStatsOptions {
  prefixesByMediaType: ReadonlyMap<string, readonly string[]>
  now?: Date
}

/** `canReset`: false where Reset could only fail (no stored file for a file list, a hand-made list); optional so a hand-built fixture need not carry it. */
/**
 * A list as the overview and the single-list read give it. Never carries `sourceYaml`: that is the stored copy of an imported file,
 * can be megabytes, and only Reset reads it (`findList`). Whether it exists is `canReset`.
 */
export type ListWithStats = Omit<List, 'sourceYaml'> & { stats: ListStats; canReset?: boolean }

/**
 * The totals of every list's items, worked out once per list before the lists are joined (BL-075). They used to be worked out by
 * joining every item row to its list and grouping, which made SQLite handle the list's whole row once per item: a list of 10,000
 * items imported from a 700 KB file took the overview 16 to 27 s (36 to 116 s on the desktop), because the stored copy of the file
 * was read 10,000 times. Totalled first, each list row is read once.
 *
 * `listIds` limits the totals to the lists wanted, so one list's read does not total the whole library.
 */
function itemTotals(db: PortableDatabase, listIds: SQL) {
  return db
    .select({
      listId: listItems.listId,
      totalItems: count(listItems.id).as('total_items'),
      // count() over a nullable column counts only non-null values.
      consumedItems: count(listItems.consumedAt).as('consumed_items'),
      newItems: sql<number>`coalesce(sum(${listItems.isNew}), 0)`.as('new_items'),
      timeRemainingMinutes: sql<number>`coalesce(sum(case when ${listItems.consumedAt} is null then ${listItems.timeToConsumeMinutes} else 0 end), 0)`.as(
        'time_remaining_minutes',
      ),
      // Epoch milliseconds as stored; turned into a Date where the row is read.
      lastConsumedAt: sql<number | null>`max(${listItems.consumedAt})`.as('last_consumed_at'),
    })
    .from(listItems)
    .where(listIds)
    .groupBy(listItems.listId)
    .as('totals')
}

/**
 * The list columns, but not `sourceYaml` (the stored copy of an imported file, which can be megabytes; only Reset reads it): whether
 * one is stored is all the overview needs. One query for any number of lists, rather than loading every item to count them.
 */
function statsQuery(db: PortableDatabase, listIds: SQL) {
  const { sourceYaml, ...columns } = getTableColumns(lists)
  void sourceYaml
  const totals = itemTotals(db, listIds)

  return db
    .select({
      ...columns,
      hasStoredFile: sql<number>`${lists.sourceYaml} is not null`,
      totalItems: sql<number>`coalesce(${totals.totalItems}, 0)`,
      consumedItems: sql<number>`coalesce(${totals.consumedItems}, 0)`,
      newItems: sql<number>`coalesce(${totals.newItems}, 0)`,
      timeRemainingMinutes: sql<number>`coalesce(${totals.timeRemainingMinutes}, 0)`,
      lastConsumedAt: sql<number | null>`${totals.lastConsumedAt}`,
    })
    .from(lists)
    .leftJoin(totals, eq(totals.listId, lists.id))
}

type StatsRow = Omit<List, 'sourceYaml'> & {
  hasStoredFile: number
  totalItems: number
  consumedItems: number
  newItems: number
  timeRemainingMinutes: number
  /** Epoch milliseconds, or null when nothing has been consumed. */
  lastConsumedAt: number | null
}

function toListWithStats(row: StatsRow, runtimesPending = 0): ListWithStats {
  const { totalItems, consumedItems, newItems, timeRemainingMinutes, lastConsumedAt, hasStoredFile, ...list } = row

  return {
    ...list,
    canReset: listCanBeReset({ source: list.source, hasStoredFile: Number(hasStoredFile) === 1 }),
    stats: {
      totalItems,
      consumedItems,
      newItems: Number(newItems),
      // An empty list is 0% complete, not 100%. Nothing has been finished, and
      // calling it complete would let empty lists win "I'm tired, boss", which
      // ranks on being nearly done.
      completionPercent:
        totalItems === 0 ? 0 : Math.round((consumedItems / totalItems) * 1000) / 10,
      timeRemainingMinutes: Number(timeRemainingMinutes),
      lastConsumedAt: lastConsumedAt === null ? null : new Date(Number(lastConsumedAt)),
      runtimesPending,
    },
  }
}

export async function findListsWithStats(
  db: PortableDatabase,
  userId: string,
  runtimes?: RuntimeStatsOptions,
): Promise<ListWithStats[]> {
  const rows = await statsQuery(db, inArray(listItems.listId, db.select({ id: lists.id }).from(lists).where(eq(lists.userId, userId))))
    .where(eq(lists.userId, userId))
    // id breaks ties so ordering is total and stable, not just "usually right".
    .orderBy(asc(lists.createdAt), asc(lists.id))
    .all()

  const pending = runtimes
    ? await pendingCounts(db, userId, runtimes.now ?? new Date(), runtimes.prefixesByMediaType)
    : new Map<string, number>()

  return rows.map((row) => toListWithStats(row as StatsRow, pending.get(row.id) ?? 0))
}

export async function findListWithStats(
  db: PortableDatabase,
  userId: string,
  listId: string,
  runtimes?: RuntimeStatsOptions,
): Promise<ListWithStats | undefined> {
  const row = await statsQuery(db, eq(listItems.listId, listId))
    .where(and(eq(lists.id, listId), eq(lists.userId, userId)))
    .get()

  if (!row) return undefined

  const pending = runtimes
    ? await pendingCounts(db, userId, runtimes.now ?? new Date(), runtimes.prefixesByMediaType, listId)
    : undefined

  return toListWithStats(row as StatsRow, pending?.get(listId) ?? 0)
}

/**
 * The `externalRef` of every list the user has that has one, and nothing else: the library picker only needs these to mark what is
 * already added, and a whole row carries the stored file (BL-075).
 */
export async function findListExternalRefs(db: PortableDatabase, userId: string): Promise<string[]> {
  const rows = await db.select({ externalRef: lists.externalRef }).from(lists).where(eq(lists.userId, userId)).all()

  return rows.flatMap((row) => (row.externalRef ? [row.externalRef] : []))
}

/**
 * Each library reference one of the person's lists carries, mapped to that list's id: the List Vault browser flags a list as
 * tracked and opens it from the id. A person who has the same list twice gets the first one made (the order of `findLists`: by
 * `createdAt`, which is to the millisecond, so two made in the same one go by id).
 */
export async function findListIdsByExternalRef(db: PortableDatabase, userId: string): Promise<Map<string, string>> {
  const rows = await db
    .select({ id: lists.id, externalRef: lists.externalRef })
    .from(lists)
    .where(eq(lists.userId, userId))
    .orderBy(asc(lists.createdAt), asc(lists.id))
    .all()

  const byRef = new Map<string, string>()
  for (const row of rows) if (row.externalRef && !byRef.has(row.externalRef)) byRef.set(row.externalRef, row.id)

  return byRef
}

export async function findLists(db: PortableDatabase, userId: string): Promise<List[]> {
  return await db
    .select()
    .from(lists)
    .where(eq(lists.userId, userId))
    .orderBy(asc(lists.createdAt), asc(lists.id))
    .all()
}

export async function findList(
  db: PortableDatabase,
  userId: string,
  listId: string,
): Promise<List | undefined> {
  return await db
    .select()
    .from(lists)
    .where(and(eq(lists.id, listId), eq(lists.userId, userId)))
    .get()
}

export async function updateList(
  db: PortableDatabase,
  userId: string,
  listId: string,
  patch: UpdateListInput,
): Promise<List | undefined> {
  if (!(await findList(db, userId, listId))) return undefined

  return await db
    .update(lists)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(lists.id, listId), eq(lists.userId, userId)))
    .returning()
    .get()
}

/**
 * `updateList`'s statement, NOT run: for a rewrite that has already read the list and knows it is the user's, and that runs all its
 * statements in one transaction (`runAtomically`, Phase 53).
 */
export function updateListStatement(db: PortableDatabase, userId: string, listId: string, patch: UpdateListInput) {
  return db
    .update(lists)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(lists.id, listId), eq(lists.userId, userId)))
}

/** Items go with it — the foreign key cascades (client.ts enables them). */
/**
 * Deletes a list and hands back everything that went with it — its items,
 * groups, snapshot, dismissals and `source_yaml` — so Undo can put it all back.
 */
export async function deleteList(
  db: PortableDatabase,
  userId: string,
  listId: string,
): Promise<ListRestore | undefined> {
  const list = await findList(db, userId, listId)
  if (!list) return undefined

  const restore: ListRestore = {
    list: toListPayload(list),
    items: (await findListItems(db, userId, listId))!.map(toItemPayload),
    groups: ((await findListGroups(db, userId, listId)) ?? []).map(toGroupPayload),
    snapshot: (await findListSnapshot(db, userId, listId)).map(toSnapshotPayload),
    dismissals: (await findDismissals(db, userId, listId)).map(toDismissalPayload),
  }

  await db.delete(lists).where(and(eq(lists.id, listId), eq(lists.userId, userId))).run()

  return restore
}

export async function findListItems(
  db: PortableDatabase,
  userId: string,
  listId: string,
): Promise<ListItem[] | undefined> {
  if (!(await findList(db, userId, listId))) return undefined

  return await db
    .select()
    .from(listItems)
    .where(eq(listItems.listId, listId))
    .orderBy(asc(listItems.orderIndex), asc(listItems.id))
    .all()
}

/**
 * `itemIds` names a mismatched set — missing an item, naming one twice, or
 * naming one from a different list. Distinct from "not found" (the list
 * itself is missing/not yours): this can only happen if a caller's own
 * bookkeeping is wrong, since both UIs always start from this list's own
 * current items.
 */
export class ReorderMismatchError extends Error {}

/**
 * Renumbers a list's items to exactly the order given (task 6.7) — a bulk
 * "set the whole order" rather than a single move-to-position, since at this
 * app's bounded list sizes renumbering everything on every reorder is cheap
 * and avoids fractional/gap-based indexing this scale doesn't justify.
 *
 * Which pairs of items a caller may legally swap (never crossing a season
 * boundary, task 6.6) is a UI-level rule enforced by `ListDetail.tsx`, not
 * re-validated here — this just applies whatever full order it's given, the
 * same trust boundary every other write in this file already has for a
 * single-user app.
 */
export async function reorderListItems(
  db: PortableDatabase,
  userId: string,
  listId: string,
  itemIds: string[],
): Promise<ListItem[] | undefined> {
  const existing = await findListItems(db, userId, listId)
  if (!existing) return undefined

  const existingIds = new Set(existing.map((item) => item.id))
  const isExactSet =
    itemIds.length === existing.length &&
    new Set(itemIds).size === itemIds.length &&
    itemIds.every((id) => existingIds.has(id))

  if (!isExactSet) {
    throw new ReorderMismatchError("itemIds must be exactly this list's current items, each once")
  }

  // All the batches of the move in ONE transaction (53.5c); the answer below is read after it.
  await runAtomically(db, itemPositionStatements(db, listId, itemIds.map((id, index) => ({ id, orderIndex: index })), { touch: new Date() }))

  return findListItems(db, userId, listId)
}

export async function createListItem(
  db: PortableDatabase,
  userId: string,
  listId: string,
  input: CreateListItemInput,
): Promise<ListItem | undefined> {
  if (!(await findList(db, userId, listId))) return undefined

  // The year and its unknown digits must fit together (H-005), and the length is a typed one (H-006, H-007); checked before
  // anything is written.
  const year = validYearPair(input.year ?? null, input.yearUnk ?? 0)
  if (!year) throw new InvalidYearError()
  if (validMinutes(input.timeToConsumeMinutes) === undefined) throw new InvalidMinutesError()
  const userNote = normalizeUserNote(input.userNote)

  // A label gets a group of its own the first time it is used (D3), spelled the way the list already spells it. Its row, the room
  // made for the item and the item itself are ONE transaction (BL-288).
  const label = input.group?.trim()
  const group = label ? await planListGroup(db, listId, label) : undefined
  const place = input.orderIndex === undefined ? await placeNewItem(db, listId, group?.name ?? null) : { orderIndex: input.orderIndex, statements: [] }
  const insert = db
    .insert(listItems)
    .values({
      listId,
      title: input.title,
      // At the end of its own group (BL-003), not `max + 1` of the whole list.
      orderIndex: place.orderIndex,
      timeToConsumeMinutes: input.timeToConsumeMinutes,
      timeToConsumeIsEstimated: input.timeToConsumeIsEstimated ?? true,
      externalRef: input.externalRef ?? null,
      source: input.source ?? 'import',
      year: year.year,
      yearUnk: year.yearUnk,
      group: group?.name ?? null,
      tags: normalizeItemTags(input.tags),
      notes: input.notes ?? null,
      userNote,
      isNew: input.isNew ?? false,
    })
    .returning()
  const results = await runAtomically(db, [...(group?.statements ?? []), ...place.statements, insert])

  return (results.at(-1) as ListItem[])[0]
}

/** Mark all seen (10.17): clears every "new" marker on a list; returns how many. */
export async function markListSeen(
  db: PortableDatabase,
  userId: string,
  listId: string,
  itemIds: readonly string[],
): Promise<number | undefined> {
  if (!(await findList(db, userId, listId))) return undefined

  let cleared = 0
  for (const batch of batches([...new Set(itemIds)])) {
    cleared += (
      await db
        .update(listItems)
        .set({ isNew: false })
        .where(and(eq(listItems.listId, listId), inArray(listItems.id, batch), eq(listItems.isNew, true)))
        .returning({ id: listItems.id })
        .all()
    ).length
  }

  return cleared
}

export async function findListItem(
  db: PortableDatabase,
  userId: string,
  listId: string,
  itemId: string,
): Promise<ListItem | undefined> {
  if (!(await findList(db, userId, listId))) return undefined

  return await db
    .select()
    .from(listItems)
    .where(and(eq(listItems.id, itemId), eq(listItems.listId, listId)))
    .get()
}

export async function updateListItem(
  db: PortableDatabase,
  userId: string,
  listId: string,
  itemId: string,
  patch: UpdateListItemInput,
): Promise<ListItem | undefined> {
  if (!(await findListItem(db, userId, listId, itemId))) return undefined

  if (patch.timeToConsumeMinutes !== undefined && validMinutes(patch.timeToConsumeMinutes) === undefined) throw new InvalidMinutesError()

  // A year edit sets both halves at once (H-004): a year without its unknown digits is exact, so editing 199? to 1994
  // clears them; the digits without a year, or a pair that does not fit, is refused before anything is written.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- both halves come back through `yearFields`, checked, and the note through `noteFields`
  const { year: _year, yearUnk: _yearUnk, userNote: _userNote, ...rest } = patch
  let yearFields: { year?: number | null; yearUnk?: number } = {}
  if (patch.year !== undefined || patch.yearUnk !== undefined) {
    const year = patch.year === undefined ? undefined : validYearPair(patch.year, patch.yearUnk ?? 0)
    if (!year) throw new InvalidYearError()
    yearFields = { year: year.year, yearUnk: year.yearUnk }
  }

  // The user's own note (H-003), as stored; absent leaves it alone, a note over the limit is refused before anything is written.
  const noteFields = patch.userNote === undefined ? {} : { userNote: normalizeUserNote(patch.userNote) }

  // Joining a label the list has no group for yet makes one (D3), spelled the
  // way the list already spells it.
  const label = typeof patch.group === 'string' ? patch.group.trim() : undefined
  const group = label ? { group: (await ensureListGroup(db, listId, label)).name } : {}

  // Tags as stored (U5): trimmed, one spelling each, none as null; absent leaves them alone.
  const tags = patch.tags === undefined ? {} : { tags: normalizeItemTags(patch.tags) }

  // A source that gives no id is matched by title, so a check would call the old title new and add it again: a rename
  // records it as deleted (H-062, 72.4i). Before the write: a record for a title still there hides nothing.
  if (patch.title !== undefined) {
    const before = await findListItem(db, userId, listId, itemId)
    if (before && !before.externalRef && dismissalTitleKey(before.title) !== dismissalTitleKey(patch.title)) {
      await db.insert(dismissedItems).values({ listId, titleKey: dismissalTitleKey(before.title) }).run()
    }
  }

  return await db
    .update(listItems)
    .set({ ...rest, ...yearFields, ...noteFields, ...group, ...tags, updatedAt: new Date() })
    .where(and(eq(listItems.id, itemId), eq(listItems.listId, listId)))
    .returning()
    .get()
}

/**
 * Deleting an item also records that you did not want it, so a refresh stops
 * offering it back. Undone by importing it again — see `clearDismissals`.
 */
export async function deleteListItem(
  db: PortableDatabase,
  userId: string,
  listId: string,
  itemId: string,
): Promise<ItemRestore | undefined> {
  if (!(await findList(db, userId, listId))) return undefined

  // Read first, then both writes in one transaction (BL-177): an item gone but not remembered would be added back by the next check.
  const item = await db
    .select()
    .from(listItems)
    .where(and(eq(listItems.id, itemId), eq(listItems.listId, listId)))
    .get()
  if (!item) return undefined

  const [, [dismissal]] = await runAtomically(db, [
    db
      .delete(listItems)
      .where(and(eq(listItems.id, itemId), eq(listItems.listId, listId))),
    db
      .insert(dismissedItems)
      .values({
        listId,
        titleKey: dismissalTitleKey(item.title),
        ...(item.externalRef ? { externalRef: item.externalRef } : {}),
      })
      .returning(),
  ])

  // Everything needed to put it back — Undo posts this to the restore route.
  return { item: toItemPayload(item), dismissalId: dismissal!.id }
}

export async function findDismissals(
  db: PortableDatabase,
  userId: string,
  listId: string,
): Promise<DismissedItem[]> {
  if (!(await findList(db, userId, listId))) return []

  return await db.select().from(dismissedItems).where(eq(dismissedItems.listId, listId)).all()
}

/**
 * Forgets dismissals for things being added back, so an item restored by a
 * rescan is not silently hidden by the next one.
 */
export async function clearDismissals(
  db: PortableDatabase,
  listId: string,
  items: { title: string; externalRef?: string | undefined }[],
): Promise<void> {
  await clearDismissalsStatement(db, listId, items)?.run()
}

/** `clearDismissals`' statement, NOT run; none when there is nothing to forget. */
export function clearDismissalsStatement(
  db: PortableDatabase,
  listId: string,
  items: { title: string; externalRef?: string | undefined }[],
) {
  if (items.length === 0) return undefined

  const titleKeys = items.map((item) => dismissalTitleKey(item.title))
  const refs = items.map((item) => item.externalRef).filter((ref): ref is string => Boolean(ref))

  return db
    .delete(dismissedItems)
    .where(
      and(
        eq(dismissedItems.listId, listId),
        or(
          inArray(dismissedItems.titleKey, titleKeys),
          ...(refs.length > 0 ? [inArray(dismissedItems.externalRef, refs)] : []),
        ),
      ),
    )
}

export interface CreateListSnapshotItemInput {
  title: string
  timeToConsumeMinutes: number
  timeToConsumeIsEstimated: boolean
  orderIndex: number
  externalRef?: string | null
  year?: number | null
  group?: string | null
  tags?: string[] | null
  notes?: string | null
}

/**
 * Rows per snapshot insert. One statement binding more than 32,766 values is refused: at 11 a row
 * that was 2,979 items, so a bigger list could be made and then fail on its source copy (BL-049).
 * 250 is also the size quickest through the desktop's SQL plugin (DECISIONS "15.9b").
 */
const SNAPSHOT_CHUNK = 250

/**
 * Writes a list's arrived-state snapshot (D4) — `source: 'api' | 'llm'`
 * lists only — in the same import that creates the list's real items. The
 * user's edits, a refresh-add and a sync leave the snapshot untouched, by
 * design, so it stays "what arrived," not "what's here now." Only the source
 * copy's own refresh (`refreshSourceCopy`, Phase 12) replaces it, and only
 * from the source, never from the user's list.
 */
export async function createListSnapshot(
  db: PortableDatabase,
  listId: string,
  items: CreateListSnapshotItemInput[],
): Promise<void> {
  for (const statement of snapshotStatements(db, listId, items)) await statement.run()
}

/** `createListSnapshot`'s statements, NOT run: one insert per `SNAPSHOT_CHUNK` rows. */
export function snapshotStatements(db: PortableDatabase, listId: string, items: readonly CreateListSnapshotItemInput[]) {
  const statements = []
  for (let start = 0; start < items.length; start += SNAPSHOT_CHUNK) {
    statements.push(
      db.insert(listSnapshots).values(
        items.slice(start, start + SNAPSHOT_CHUNK).map((item) => ({
          listId,
          title: item.title,
          orderIndex: item.orderIndex,
          timeToConsumeMinutes: item.timeToConsumeMinutes,
          timeToConsumeIsEstimated: item.timeToConsumeIsEstimated,
          externalRef: item.externalRef ?? null,
          year: item.year ?? null,
          group: item.group ?? null,
          tags: item.tags ?? null,
          notes: item.notes ?? null,
        })),
      ),
    )
  }

  return statements
}

/** Removes a list's arrived-state snapshot rows (the source copy's items): the statement, NOT run. The list and its own items are untouched. */
export function deleteSnapshotStatement(db: PortableDatabase, listId: string) {
  return db.delete(listSnapshots).where(eq(listSnapshots.listId, listId))
}

/** The arrived-state snapshot for one list, in its original order. Empty for any list without one. */
export async function findListSnapshot(
  db: PortableDatabase,
  userId: string,
  listId: string,
): Promise<ListSnapshotItem[]> {
  if (!(await findList(db, userId, listId))) return []

  return await db
    .select()
    .from(listSnapshots)
    .where(eq(listSnapshots.listId, listId))
    .orderBy(asc(listSnapshots.orderIndex), asc(listSnapshots.id))
    .all()
}

/**
 * Sets consumed state explicitly rather than flipping it: a checkbox knows the
 * state it wants, and an explicit set stays correct if the same request is
 * retried or two tabs are open.
 */
export async function setListItemConsumed(
  db: PortableDatabase,
  userId: string,
  listId: string,
  itemId: string,
  consumed: boolean,
  now: Date = new Date(),
): Promise<ListItem | undefined> {
  if (!(await findListItem(db, userId, listId, itemId))) return undefined

  return await db
    .update(listItems)
    // Done is seen (H-062): the NEW marker goes with the tick, and unticking does not bring it back.
    .set({ consumedAt: consumed ? now : null, updatedAt: now, ...(consumed ? { isNew: false } : {}) })
    .where(and(eq(listItems.id, itemId), eq(listItems.listId, listId)))
    .returning()
    .get()
}
