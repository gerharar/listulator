import type { PortableDatabase } from '../db/client.js'
import { withListLock } from './listLock.js'
import { newFromSource } from './newFromSource.js'
import { findDismissals, findListItems } from './repository.js'

/**
 * Adds what a check found (H-062, 72.4k), asking once more what the list lacks **at the moment of adding**, with the list
 * held. Between the finding and the adding a Reset can have rebuilt the list, another check can have added the same
 * items or the reader can have deleted one; without this the rows would be doubled or brought back. `add` gets what is
 * still new and is not called when nothing is.
 */
export function addArrivals<T extends { title: string; externalRef?: string | undefined }, R>(
  db: PortableDatabase,
  userId: string,
  listId: string,
  listRef: string,
  found: readonly T[],
  add: (stillNew: T[]) => Promise<R[]>,
): Promise<R[]> {
  return withListLock(listId, async () => {
    const existing = (await findListItems(db, userId, listId)) ?? []
    const stillNew = newFromSource(found, existing, await findDismissals(db, userId, listId), listRef)

    return stillNew.length > 0 ? add(stillNew) : []
  })
}
