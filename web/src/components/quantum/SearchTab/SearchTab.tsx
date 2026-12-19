import './SearchTab.css'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { ApiError, api, type ListSourceResult, type MediaType, type SourceOptions } from '../../../lib/api.js'
import {
  ALL_LANGUAGES,
  BOOK_LANGUAGES,
  persistBookLanguage,
  resolveInitialBookLanguage,
} from '../../../lib/bookLanguage.js'
import { isDesktop } from '../../../lib/platform.js'
import { KeyCard } from '../KeyCard/KeyCard.js'
import { keyNeeded, keySourceOf } from '../CategoryPicker/keyNeeded.js'
import {
  createFromSourceInput,
  previewPath,
  type PreviewSource,
} from '../../../lib/preview.js'
import { categoryLabel, copy, sourceLabel } from '../../../locale/index.js'
import { Button } from '../Button/Button.js'
import { CrossHintRow } from '../CrossHintRow/CrossHintRow.js'
import { lookupCrossHint, type CrossHint, type CrossHintList } from '../CrossHintRow/crossHint.js'
import { ErrorBlock, type ErrorBlockAction } from '../ErrorBlock/ErrorBlock.js'
import { ErrorStrip } from '../ErrorStrip/ErrorStrip.js'
import { Field } from '../Field/Field.js'
import { useFieldValidation } from '../Field/useFieldValidation.js'
import { SearchResultRow } from '../SearchResultRow/SearchResultRow.js'
import { SearchResultsStop } from '../SearchResultsStop/SearchResultsStop.js'
import { Spinner } from '../Spinner/Spinner.js'
import { ToggleChip } from '../ToggleChip/ToggleChip.js'
import { useLayerStack } from '../layerStack/LayerStackContext.js'
import { newListPath } from '../layerStack/layerPath.js'
import { useSourceExpansions, type KnownCounts } from './useSourceExpansions.js'

export interface SearchTabProps {
  mediaType: MediaType
  /** Called with the new list's id once Add list succeeds. */
  onBuilt: (listId: string) => void
  /**
   * The registry's library-scope category (Mega), when this tab is for another one: a search here also asks it,
   * and a match shows as the "Fuller lists in Mega" row above the results (task 14.2).
   */
  libraryCategory?: MediaType
  /** A search to run on opening, as if typed and submitted (Open in Mega, task 14.1). */
  initialQuery?: string
  /** The result to expand once that first search answers, if it is among the results. */
  initialOpen?: string
}

/**
 * What sits in the one slot between the form and the results. Errors, an
 * empty search and progress all render here, so the form never jumps.
 */
type Notice =
  | { kind: 'block'; headline: string; explanation: string; action?: ErrorBlockAction }
  | { kind: 'strip'; message: string; retry: () => void }

const CANONICAL_PREFIX = 'canonical:'
/** The hint row's place in the open-rows set: not a result's ref, so it can never collide with one. */
const HINT_KEY = '__cross-hint'

/**
 * The Create layer's Search tab (design: "Search {Source}", task 10.12).
 *
 * Searching finds *sources* — an artist, a filmography, a franchise — not
 * single items. Each result's item count (and status, where the source has
 * one) loads in after the rows render (Q11), never holding the list back; a
 * failed count just shows no number. A spinner is the only progress
 * indication, for searching and for importing alike (Q12).
 */
export function SearchTab({ mediaType, onBuilt, libraryCategory, initialQuery, initialOpen }: SearchTabProps) {
  const text = copy.quantum.search
  const layerStack = useLayerStack()
  const source = sourceLabel(mediaType) ?? categoryLabel(mediaType)
  // Desktop, a source that takes a key and has none: a key card stands above the field and the search looks in List Vault alone (H-018).
  const keySource = keyNeeded(mediaType, isDesktop()) ? keySourceOf(mediaType) : null

  const [query, setQuery] = useState(initialQuery ?? '')
  const [results, setResults] = useState<ListSourceResult[] | null>(null)
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())
  const [hint, setHint] = useState<CrossHint | null>(null)
  const [searching, setSearching] = useState(false)
  const [building, setBuilding] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  // More matches than the rows shown: how many there are (`lowerBound`: found so far), for the header and the stop.
  const [more, setMore] = useState<{ total: number | undefined; lowerBound: boolean } | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const searchId = useRef(0)
  /** What the rows on screen were searched with: "Show more" continues that search, whatever the field says now. */
  const searched = useRef<{ query: string; options: { language: string; includeUnknown: boolean } | undefined } | null>(null)
  const page = useRef(1)
  const loadingMoreNow = useRef(false)
  const queryInput = useRef<HTMLInputElement>(null)
  // An empty query is said when Search is pressed, not by a disabled button (H-006).
  const checks = useFieldValidation({
    query: { value: query, problem: (value) => (value.trim() === '' ? copy.errors['search.queryRequired']() : null) },
  })
  const queryChecks = checks.props('query')
  // The result to open belongs to the opening search only: taken once, whatever that search turns out to do.
  const pendingOpen = useRef(initialQuery ? initialOpen : undefined)
  const seeded = useRef(false)
  const { states, begin, append, resume, cancel } = useSourceExpansions()

  // Book-only: which language a bibliography is built in. Remembered across
  // searches, like the old picker. Strict about untagged works by default
  // (Lucinda Riley has 76 of 133 works with no language tag at all), and that
  // escape hatch is not remembered.
  const isBook = mediaType.key === 'book'
  const [language, setLanguage] = useState(() =>
    resolveInitialBookLanguage(typeof localStorage === 'undefined' ? undefined : localStorage),
  )
  const [includeUnknown, setIncludeUnknown] = useState(false)

  // Music-only: EPs and singles on by default, live and compilations off —
  // confirmed with the user. Not remembered.
  const isMusic = mediaType.key === 'music'
  const [includeEp, setIncludeEp] = useState(true)
  const [includeSingle, setIncludeSingle] = useState(true)
  const [includeLive, setIncludeLive] = useState(false)
  const [includeCompilation, setIncludeCompilation] = useState(false)

  /** What shapes an expansion — the very options Add list imports with, so the count matches. */
  const options: SourceOptions = useMemo(
    () =>
      isBook
        ? { language, includeUnknown }
        : isMusic
          ? { includeEp, includeSingle, includeLive, includeCompilation }
          : {},
    [isBook, isMusic, language, includeUnknown, includeEp, includeSingle, includeLive, includeCompilation],
  )
  const optionsKey = JSON.stringify(options)

  function noKeyNotice(libraryDown = false): Notice {
    const category = categoryLabel(mediaType)
    const desktop = isDesktop()

    // The card above is the way to add the key, so the error points at it and has no Open Settings button of its own.
    if (keySource !== null && !libraryDown) {
      return { kind: 'block', headline: text.noKeyHeadline(source), explanation: text.noKeyWithCard(source) }
    }

    return {
      kind: 'block',
      headline: libraryDown ? text.offlineHeadline(category) : text.noKeyHeadline(source),
      explanation: libraryDown
        ? desktop
          ? text.offlineDesktop(category)
          : text.offlineWeb(category)
        : desktop
          ? text.noKeyDesktop(category)
          : text.noKeyWeb(category),
      // Desktop only: the web build's keys live in the server's environment.
      ...(desktop
        ? {
            action: {
              label: text.openSettings,
              onClick: () =>
                layerStack.push({
                  id: 'settings',
                  kind: 'settings',
                  tabLabel: () => copy.quantum.settings.title,
                  content: '',
                }),
            },
          }
        : {}),
    }
  }

  function noticeFor(cause: unknown, retry: () => void): Notice {
    if (cause instanceof ApiError && cause.code === 'search.unavailable') return noKeyNotice()
    if (cause instanceof ApiError && cause.code === 'search.unavailableOffline') {
      // A library-only category (Mega) has no key to add: it is only the connection.
      if (mediaType.searchScope === 'library') {
        return {
          kind: 'block',
          headline: text.offlineHeadline(categoryLabel(mediaType)),
          explanation: text.libraryOnlyOffline(categoryLabel(mediaType)),
        }
      }
      return noKeyNotice(true)
    }
    if (cause instanceof ApiError && cause.code === 'list.sourceEmpty') {
      return {
        kind: 'block',
        headline: text.nothingToImportHeadline,
        explanation: cause.message,
      }
    }

    return {
      kind: 'strip',
      message: cause instanceof Error ? cause.message : copy.sourceSearch.searchFailed,
      retry,
    }
  }

  const fetchExpansion = (ref: string) => api.expansion(mediaType.key, ref, options)

  // Counts depend on the options, so changing one re-fetches them for the rows
  // already on screen. Not on first mount, and not while an import is running.
  const previousOptions = useRef(optionsKey)
  const shownRefs = useRef<string[]>([])
  useEffect(() => {
    if (previousOptions.current === optionsKey) return
    previousOptions.current = optionsKey
    if (shownRefs.current.length > 0 && !building) begin(shownRefs.current, fetchExpansion)
    // `fetchExpansion` closes over `options`, which `optionsKey` stands for.
  }, [optionsKey])

  // Opened with a search (Open in Mega): run it once, as if the user had typed it and pressed Search. The ref
  // keeps StrictMode's second mount from searching twice.
  useEffect(() => {
    if (!initialQuery || seeded.current) return
    seeded.current = true
    void runSearch(initialQuery)
    // Only the opening: later searches are the user's.
  }, [])

  async function runSearch(rawQuery: string) {
    const trimmed = rawQuery.trim()
    if (!trimmed) return

    searchId.current += 1
    const mine = searchId.current
    const open = pendingOpen.current
    pendingOpen.current = undefined

    cancel()
    shownRefs.current = []
    page.current = 1
    loadingMoreNow.current = false
    setLoadingMore(false)
    setSearching(true)
    setNotice(null)
    setResults(null)
    setHint(null)
    setExpanded(new Set())

    // The other shelf is asked at the same moment, so the row arrives with the results and nothing jumps.
    const hintLookup = libraryCategory ? lookupCrossHint(libraryCategory, trimmed) : Promise.resolve(null)

    try {
      // Book-only options — searchSources ignores the third argument for every other category. An author search
      // does not use them (a row names no count of works); the per-row count below does, and is the number Add list makes.
      const searchOptions = isBook ? { language, includeUnknown } : undefined
      const { sources, libraryUnreachable, hasMore, total, totalIsLowerBound } = await api.searchSources(
        mediaType.key,
        trimmed,
        searchOptions,
      )
      const foundHint = await hintLookup
      if (searchId.current !== mine) return

      searched.current = { query: trimmed, options: searchOptions }
      setResults(sources)
      setMore(hasMore ? { total, lowerBound: Boolean(totalIsLowerBound) || total === undefined } : null)
      setHint(foundHint)
      if (open && sources.some((entry) => entry.externalRef === open)) setExpanded(new Set([open]))
      if (sources.length === 0) {
        if (foundHint) {
          // Nothing here, but Mega has it: the row stands alone, so this is not "Nothing Found".
          if (libraryUnreachable) {
            setNotice({ kind: 'strip', message: text.libraryUnreachable, retry: () => void runSearch(trimmed) })
          }
          return
        }

        setNotice({
          kind: 'block',
          headline: text.nothingFoundHeadline,
          explanation: libraryUnreachable
            ? `${text.nothingFoundBody} ${text.nothingFoundLibraryDown}`
            : text.nothingFoundBody,
        })
        return
      }

      // Results came back, but the curated lists could not be searched: keep
      // the rows, and say what is missing (Retry searches again).
      if (libraryUnreachable) {
        setNotice({ kind: 'strip', message: text.libraryUnreachable, retry: () => void runSearch(trimmed) })
      }

      shownRefs.current = sources.map((entry) => entry.externalRef)
      begin(shownRefs.current, fetchExpansion, knownCounts(sources))
    } catch (cause) {
      if (searchId.current !== mine) return
      setNotice(noticeFor(cause, () => void runSearch(trimmed)))
    } finally {
      if (searchId.current === mine) setSearching(false)
    }
  }

  const sourceFor = (result: ListSourceResult): PreviewSource => ({
    mediaType: mediaType.key,
    externalRef: result.externalRef,
    title: result.title,
    options,
  })

  /** Pushes the Preview layer over this one; Esc or the backdrop comes back here untouched. */
  function preview(result: ListSourceResult) {
    layerStack.push({
      id: `preview-${result.externalRef}`,
      kind: 'preview',
      tabLabel: () => text.previewTab(result.title),
      content: previewPath(sourceFor(result)),
    })
  }

  async function add(result: ListSourceResult) {
    // The server's limiter is first come, first served: speculative counts
    // still queued would make the import wait behind them.
    cancel()
    setBuilding(true)
    setNotice(null)

    try {
      const list = await api.createFromSource(createFromSourceInput(sourceFor(result)))
      onBuilt(list.id)
    } catch (cause) {
      setBuilding(false)
      setNotice(noticeFor(cause, () => void add(result)))
      // The counts were abandoned for the import; pick up the ones not yet
      // known (not the whole batch again — on MusicBrainz that is ~1s each).
      resume(fetchExpansion)
    }
  }

  /**
   * "Show more" (design `search-show-more`, 5A): the next page of the search that was made, appended under the rows
   * above. Rows already open stay open and counts already loading are not dropped; a failure keeps every row and
   * shows the strip, with Retry. A newer search drops the answer.
   */
  async function showMore() {
    const previous = searched.current
    if (!previous || loadingMoreNow.current) return

    const mine = searchId.current
    const wanted = page.current + 1
    loadingMoreNow.current = true
    setLoadingMore(true)
    setNotice(null)

    try {
      const next = await api.searchSources(mediaType.key, previous.query, { ...previous.options, page: wanted })
      if (searchId.current !== mine) return

      const onScreen = new Set(shownRefs.current)
      const fresh = next.sources.filter((entry) => !onScreen.has(entry.externalRef))
      page.current = wanted
      shownRefs.current = [...shownRefs.current, ...fresh.map((entry) => entry.externalRef)]
      setResults((rows) => [...(rows ?? []), ...fresh])
      setMore(next.hasMore ? { total: next.total, lowerBound: Boolean(next.totalIsLowerBound) || next.total === undefined } : null)
      append(fresh.map((entry) => entry.externalRef), fetchExpansion, knownCounts(fresh))
    } catch (cause) {
      if (searchId.current !== mine) return
      setNotice(noticeFor(cause, () => void showMore()))
    } finally {
      if (searchId.current === mine) {
        loadingMoreNow.current = false
        setLoadingMore(false)
      }
    }
  }

  /** "Refine search": the query is focused and selected, and brought into view by the scroller's own `scrollTop`. */
  function refine() {
    const input = queryInput.current
    if (!input) return

    input.focus({ preventScroll: true })
    input.select()
    const scroller = scrollParent(input)
    if (scroller) scroller.scrollTop += input.getBoundingClientRect().top - scroller.getBoundingClientRect().top
  }

  /** Open in Mega: this Create layer becomes Mega's, with the search kept and, if one was chosen, that list open. */
  function openHint(list: CrossHintList | null) {
    if (!hint) return

    layerStack.replaceTop({
      id: `new-list-${hint.category}`,
      kind: 'new-list',
      tabLabel: () => copy.newList.title,
      content: newListPath({
        mediaType: hint.category,
        query: hint.query,
        ...(list ? { openRef: list.externalRef } : {}),
      }),
    })
  }

  function toggle(ref: string) {
    setExpanded((previous) => {
      const next = new Set(previous)
      if (!next.delete(ref)) next.add(ref)
      return next
    })
  }

  function changeLanguage(next: string) {
    setLanguage(next)
    persistBookLanguage(typeof localStorage === 'undefined' ? undefined : localStorage, next)
  }

  return (
    <div className="q-search">
      {keySource !== null && (
        <KeyCard source={keySource} title={text.keyCard.title(source)} yieldsPrimary>
          {text.keyCard.body}
        </KeyCard>
      )}
      <form
        className="q-search-form"
        onSubmit={(event: FormEvent) => {
          event.preventDefault()
          if (building || !checks.validate()) return
          void runSearch(query)
        }}
      >
        <Field
          {...queryChecks}
          ref={(element) => {
            queryInput.current = element as HTMLInputElement | null
            queryChecks.ref(element)
          }}
          label={mediaType.searchScope === 'library' ? text.libraryQueryLabel(source) : keySource !== null ? text.libraryQueryLabel(text.librarySource) : text.queryLabel(source)}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={
            copy.sourceSearch.placeholders[mediaType.key] ?? copy.sourceSearch.defaultPlaceholder
          }
          disabled={building}
          // A name to look up, not prose: macOS would otherwise underline it and offer grammar fixes.
          spellCheck={false}
          autoCorrect="off"
          autoCapitalize="off"
          autoComplete="off"
        />
        <Button type="submit" variant="primary" disabled={building}>
          {text.searchButton}
        </Button>
      </form>
      {checks.message('query')}

      {isBook && (
        <div className="q-search-facet">
          <span className="q-kicker">{copy.sourceSearch.languageLabel}</span>
          <ToggleChip
            pressed={language === ALL_LANGUAGES}
            disabled={building}
            onClick={() => changeLanguage(ALL_LANGUAGES)}
          >
            {copy.sourceSearch.allLanguages}
          </ToggleChip>
          {BOOK_LANGUAGES.map((entry) => (
            <ToggleChip
              key={entry.code}
              pressed={language === entry.code}
              disabled={building}
              onClick={() => changeLanguage(entry.code)}
            >
              {copy.bookLanguages[entry.code] ?? entry.label}
            </ToggleChip>
          ))}
          {language !== ALL_LANGUAGES && (
            <ToggleChip
              pressed={includeUnknown}
              disabled={building}
              onClick={() => setIncludeUnknown((value) => !value)}
            >
              {copy.sourceSearch.includeUnknown}
            </ToggleChip>
          )}
        </div>
      )}

      {isMusic && (
        <div className="q-search-facet">
          <span className="q-kicker">{copy.sourceSearch.discographyTypesLabel}</span>
          {(
            [
              [copy.sourceSearch.includeEp, includeEp, setIncludeEp],
              [copy.sourceSearch.includeSingle, includeSingle, setIncludeSingle],
              [copy.sourceSearch.includeLive, includeLive, setIncludeLive],
              [copy.sourceSearch.includeCompilation, includeCompilation, setIncludeCompilation],
            ] as const
          ).map(([label, value, set]) => (
            <ToggleChip
              key={label}
              pressed={value}
              disabled={building}
              onClick={() => set(!value)}
            >
              {label}
            </ToggleChip>
          ))}
        </div>
      )}

      <div className="q-search-slot">
        {searching && (
          <div className="q-search-progress">
            <Spinner label={text.searching} />
            <span>{text.searching}</span>
          </div>
        )}
        {building && (
          <div className="q-search-progress">
            <Spinner label={text.importing} />
            <span>{text.importing}</span>
          </div>
        )}
        {!searching && !building && notice && (
          <SearchNotice notice={notice} onDismiss={() => setNotice(null)} />
        )}
      </div>

      {results && (results.length > 0 || hint) && (
        <div className="q-search-results">
          <div className="q-search-results-head">
            <span className="q-kicker strong">
              {more
                ? text.more.count(results.length, more.total ?? results.length, more.lowerBound)
                : text.resultsCount(results.length + (hint?.lists.length ?? 0))}
            </span>
          </div>
          {hint && libraryCategory && (
            <CrossHintRow
              lists={hint.lists}
              categoryLabel={categoryLabel(libraryCategory)}
              expanded={expanded.has(HINT_KEY)}
              onToggle={() => toggle(HINT_KEY)}
              onOpen={openHint}
            />
          )}
          {results.map((result) => {
            const curated = result.externalRef.startsWith(CANONICAL_PREFIX)

            return (
              <SearchResultRow
                key={result.externalRef}
                title={result.title}
                meta={result.detail}
                curated={curated}
                status={result.status}
                expansion={states.get(result.externalRef)}
                expanded={expanded.has(result.externalRef)}
                onToggle={() => toggle(result.externalRef)}
                description={result.description}
                provenance={curated ? text.curatedProvenance : text.sourceProvenance(source)}
                // A curated list ships its contents with it, so it can always
                // be previewed; an API source only where its adapter is live.
                previewable={curated || mediaType.previewable}
                busy={building}
                onAdd={() => void add(result)}
                onPreview={() => preview(result)}
              />
            )
          })}
          {more && results.length > 0 && (
            <SearchResultsStop
              shown={results.length}
              loadingMore={loadingMore}
              locked={building}
              onRefine={refine}
              onShowMore={() => void showMore()}
            />
          )}
        </div>
      )}
    </div>
  )
}

function SearchNotice({ notice, onDismiss }: { notice: Notice; onDismiss: () => void }) {
  return notice.kind === 'block' ? (
    <ErrorBlock
      headline={notice.headline}
      explanation={notice.explanation}
      {...(notice.action ? { action: notice.action } : {})}
    />
  ) : (
    <ErrorStrip message={notice.message} onRetry={notice.retry} onDismiss={onDismiss} />
  )
}

/**
 * The counts the search answer already carries, for the rows that are a source's (a curated list's count is the
 * library's index, still checked against its file by `expansion`): shown at once, with no request of their own.
 */
function knownCounts(sources: readonly ListSourceResult[]): KnownCounts {
  return new Map(
    sources
      .filter((entry) => !entry.externalRef.startsWith(CANONICAL_PREFIX) && typeof entry.itemCount === 'number')
      .map((entry): [string, { itemCount: number }] => [entry.externalRef, { itemCount: entry.itemCount! }]),
  )
}

/** The nearest ancestor that scrolls, for putting the query back in view by `scrollTop` and not `scrollIntoView`. */
function scrollParent(node: HTMLElement): HTMLElement | null {
  for (let parent = node.parentElement; parent; parent = parent.parentElement) {
    const overflow = getComputedStyle(parent).overflowY
    if (overflow === 'auto' || overflow === 'scroll') return parent
  }

  return null
}
