import { parseCustomList, requireItems, type ParsedCustomList } from '../ingestion/customLists.js'
import type { MediaTypeRegistry } from '../ingestion/mediaTypes.js'
import { LEGACY_PLATFORM_TAGS, PLATFORM_ORDER } from '../catalog/platforms.js'

/**
 * Everything wrong with one file of the curated library (`lists/**\/*.yaml`), in one place: the pre-commit validator
 * (`validateLists.ts`) and the index generator (`generateListsIndex.ts`) both call it, so the commit, `npm run lists:index` and the
 * library test in the server suite (which CI runs) refuse the same files (BL-035, BL-036).
 *
 * It is the app's own parser plus the two refusals that belong to the library:
 * - a list with no items is refused as the app's file import refuses it (`requireItems`); the parser itself lets it through
 *   because the community library also reads it (BL-035);
 * - a Games list's platform codes must be those in `config/platforms.csv`, in any case; the app's own import stays lenient (10.24c, BL-036).
 */

/** The categories whose tags are platform codes (Games), from the registry's facets. */
export function platformCategoriesOf(registry: MediaTypeRegistry): ReadonlySet<string> {
  return new Set(registry.list().filter((type) => type.facets?.some((facet) => facet.key === 'platform')).map((type) => type.key))
}

function platformProblems(items: readonly { title: string; tags?: string[] }[]): string[] {
  const problems: string[] = []
  for (const item of items) {
    const bad = (item.tags ?? []).filter((tag) => !PLATFORM_ORDER.includes(tag.trim().toLowerCase()))
    if (bad.length === 0) continue
    const named = bad.map((tag) => {
      const today = LEGACY_PLATFORM_TAGS[tag.trim().toLowerCase()]
      return today ? `${tag} (now ${today})` : tag
    })
    problems.push(`item "${item.title}" has platform codes not in config/platforms.csv: ${named.join(', ')}`)
  }
  return problems
}

/** The list the file holds, when it parses, and every problem with it, as plain sentences with no file name in them. */
export function curatedListProblems(
  text: string,
  validCategories: ReadonlySet<string>,
  platformCategories: ReadonlySet<string> = new Set(),
): { list: ParsedCustomList | undefined; problems: string[] } {
  let list: ParsedCustomList
  try {
    list = parseCustomList(text, validCategories)
    requireItems(list)
  } catch (error) {
    return { list: undefined, problems: [`failed to parse: ${error instanceof Error ? error.message : String(error)}`] }
  }

  return { list, problems: platformCategories.has(list.category) ? platformProblems(list.items) : [] }
}
