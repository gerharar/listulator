import { dismissalTitleKey } from '../db/schema.js'

/** A TV episode's code at the head of its title key: `s01e05`. */
const EPISODE_CODE = /^(s\d{2,}e\d{2,})(?:\s|$)/
const codeOf = (titleKey: string): string | undefined => EPISODE_CODE.exec(titleKey)?.[1]

/**
 * What a source has that a list does not: the one rule, for the server and the desktop. Matched on the source's id where
 * there is one, and on the title otherwise (curated files, Open Library works, Wikipedia events and TV episodes carry no
 * id), against what is there and what was deleted or renamed away (`dismissed`; pass none to ignore it).
 *
 * A TV list's episodes are also matched by their code (H-062, 72.4i): the source retitles them ("Episode 5" gets its
 * name), and since a check adds by itself a retitle would double the row. `listRef` is the list's `externalRef`.
 */
export function newFromSource<T extends { title: string; externalRef?: string | undefined }>(
  upstream: readonly T[],
  existing: readonly { title: string; externalRef?: string | null }[],
  dismissed: readonly { titleKey: string; externalRef: string | null }[],
  listRef: string,
): T[] {
  const titles = [...existing.map((item) => dismissalTitleKey(item.title)), ...dismissed.map((item) => item.titleKey)]
  const knownTitles = new Set(titles)
  const knownRefs = new Set([...existing, ...dismissed].map((item) => item.externalRef).filter(Boolean))
  const knownCodes = new Set(listRef.startsWith('show:') ? titles.map(codeOf).filter(Boolean) : [])

  return upstream.filter((candidate) => {
    const key = dismissalTitleKey(candidate.title)
    if (candidate.externalRef && knownRefs.has(candidate.externalRef)) return false
    const code = codeOf(key)

    return !knownTitles.has(key) && !(code && knownCodes.has(code))
  })
}
