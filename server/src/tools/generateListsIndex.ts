import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { CanonicalListEntry } from '../ingestion/customLists.js'
import { validMinutes } from '../catalog/limits.js'
import { createMediaTypeRegistry, type MediaTypeRegistry } from '../ingestion/mediaTypes.js'
import { curatedListProblems, platformCategoriesOf } from './curatedListProblems.js'
import { isRunDirectly } from './runDirectly.js'

/**
 * Regenerates `lists/index.json` by scanning every `lists/**\/*.yaml` file,
 * rather than the hand-maintained-by-whoever-merges-a-PR process
 * `CONTRIBUTING.md` currently documents. Written for a library expected to
 * grow continuously (see the franchise-library thread) — hand-editing a
 * manifest does not scale the way a generated one does.
 *
 * Runs the same checks as the pre-commit validator (`curatedListProblems`: the app's parser, a list needs items, a Games list uses
 * the codes in `config/platforms.csv`), so a file the app would reject, or the commit would refuse, never reaches `lists/index.json`.
 * It reports every bad file in one message, not only the first.
 */

const LISTS_DIR = fileURLToPath(new URL('../../../lists', import.meta.url))
const INDEX_PATH = `${LISTS_DIR}/index.json`

function findYamlFiles(dir: string, base = dir): string[] {
  const found: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = `${dir}/${entry.name}`
    if (entry.isDirectory()) {
      found.push(...findYamlFiles(full, base))
    } else if (entry.name.endsWith('.yaml') || entry.name.endsWith('.yml')) {
      found.push(full.slice(base.length + 1))
    }
  }
  return found
}

/** Each category's default item length in minutes: what the app counts for an item with no runtime of its own. */
export function defaultMinutesByCategory(registry: MediaTypeRegistry): ReadonlyMap<string, number> {
  return new Map(registry.list().map((type) => [type.key, type.defaultDurationMinutes]))
}

/**
 * A list's length: each item's `minutes` where `validMinutes` accepts it, otherwise the category's default, and the list is
 * flagged as estimated if any item took the default. The same rule `itemFromFile` applies when the list is added, so the
 * index promises the time the person will see after adding it.
 */
export function listTime(
  items: readonly { minutes?: number | undefined }[],
  defaultMinutes: number,
): { totalMinutes: number; minutesEstimated: boolean } {
  let totalMinutes = 0
  let minutesEstimated = false
  for (const item of items) {
    const known = validMinutes(item.minutes)
    totalMinutes += known ?? defaultMinutes
    if (known === undefined) minutesEstimated = true
  }

  return { totalMinutes, minutesEstimated }
}

export function generateListsIndex(
  listsDir: string,
  defaultMinutes: ReadonlyMap<string, number>,
  /** Categories whose tags are platform codes, from the registry's facets. */
  platformCategories: ReadonlySet<string> = new Set(),
): CanonicalListEntry[] {
  const validCategories: ReadonlySet<string> = new Set(defaultMinutes.keys())
  const problems: string[] = []
  const entries: CanonicalListEntry[] = []

  for (const relativePath of findYamlFiles(listsDir).sort()) {
    const checked = curatedListProblems(readFileSync(`${listsDir}/${relativePath}`, 'utf8'), validCategories, platformCategories)
    for (const problem of checked.problems) problems.push(`lists/${relativePath}: ${problem}`)
    const parsed = checked.list
    if (parsed === undefined || checked.problems.length > 0) continue
    entries.push({
      path: `lists/${relativePath}`,
      title: parsed.title,
      category: parsed.category,
      itemCount: parsed.items.length,
      // The parser accepted the category, so the map has it.
      ...listTime(parsed.items, defaultMinutes.get(parsed.category) as number),
      ...(parsed.description !== undefined ? { description: parsed.description } : {}),
      ...(parsed.status !== undefined ? { status: parsed.status } : {}),
    })
  }

  if (problems.length > 0) throw new Error(problems.join('\n'))
  return entries
}

function main(): void {
  const registry = createMediaTypeRegistry()
  const entries = generateListsIndex(LISTS_DIR, defaultMinutesByCategory(registry), platformCategoriesOf(registry))
  writeFileSync(INDEX_PATH, `${JSON.stringify(entries, null, 2)}\n`)
  console.log(`Wrote ${entries.length} entries to lists/index.json`)
}

if (isRunDirectly(import.meta.url)) {
  try {
    main()
  } catch (error) {
    // The message names the file and what is wrong with it; a stack trace would only bury it.
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}
