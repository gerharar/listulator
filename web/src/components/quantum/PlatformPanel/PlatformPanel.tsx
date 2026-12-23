import { Tip } from '../Tooltip/Tip.js'
import './PlatformPanel.css'
import { useEffect, useState } from 'react'
import { useTheme } from '../DocumentTheme/ThemeContext.js'
import { FloatingPortal, autoUpdate, flip, offset, shift, size, useFloating, type Middleware } from '@floating-ui/react'
import { pairShift } from './pairShift.js'
import { platformName } from '../../../../../server/src/catalog/platforms.js'
import type { ItemSourceTags } from '../../../lib/api.js'
import { copy } from '../../../locale/index.js'
import { Button } from '../Button/Button.js'
import { ThemedIcon } from '../PixelIcon/PixelIcon.js'
import {
  MATCH_CAP,
  PLATFORM_COUNT,
  panelContent,
  platformDraft,
  togglePlatform,
  type PanelSection,
} from './platformPicks.js'

export interface PlatformPickerProps {
  /** Whose platforms: the item's title, or "Next item you add". */
  subject: string
  /** A line under the subject (the add row says the pick carries over). */
  note?: string
  selected: readonly string[]
  onChange: (next: string[]) => void
  /** Every tag the list's items carry, for "In this list". */
  inList: readonly string[]
  /** What the source says for the item; null while not known, or when it has none. */
  source?: ItemSourceTags | null
}

export interface PlatformPanelProps extends PlatformPickerProps {
  /** The element the panel sits beside: the open Edit window. */
  reference: HTMLElement | null
}

const joined = (codes: readonly string[]) => codes.join(' · ')

/** Moves the Edit window sideways from where its popover put it; `data-slid` is how far, and takes its tail off (Popover.css). */
function slide(card: HTMLElement, by: number) {
  card.style.translate = by === 0 ? '' : `${by}px 0`
  if (by === 0) delete card.dataset['slid']
  else card.dataset['slid'] = String(by)
}

/** The Edit window and its panel slide together where they do not fit side by side (H-048, X-039): the panel is placed against the moved window. */
function slideTogether(gap: number): Middleware {
  return {
    name: 'slideTogether',
    fn({ elements, rects }) {
      const card = elements.reference as HTMLElement
      const applied = Number(card.dataset['slid'] ?? 0)
      const box = card.getBoundingClientRect()
      const by = pairShift({ left: box.left - applied, card: box.width, panel: rects.floating.width, gap, view: document.documentElement.clientWidth })
      if (by === applied) return {}
      slide(card, by)

      return { reset: { rects: true } }
    },
  }
}

/**
 * The window goes back when its panel closes, but not while a press is held: a press inside the Edit window is what closes the panel, and a window that moved
 * under the pointer would take the pressed button away before its click.
 */
function useSlidBack(card: HTMLElement) {
  useEffect(() => {
    let down = false
    const press = () => (down = true)
    const lift = () => (down = false)
    window.addEventListener('pointerdown', press, true)
    window.addEventListener('pointerup', lift, true)
    window.addEventListener('pointercancel', lift, true)

    return () => {
      window.removeEventListener('pointerdown', press, true)
      window.removeEventListener('pointerup', lift, true)
      window.removeEventListener('pointercancel', lift, true)
      const back = () => slide(card, 0)
      // After the click, which follows the lift in the same task.
      if (down) window.addEventListener('pointerup', () => setTimeout(back), { once: true })
      else back()
    }
  }, [card])
}

/**
 * The Platform panel beside the Edit window (U5, design: docs/chips §3), the way
 * the design places its side panels, flipping to the other side when there is no
 * room. Every change goes to the Edit window's draft; its Save or click-away
 * commits it. The add row hosts the same picker in a plain Popover instead.
 */
export function PlatformPanel({ reference, ...picker }: PlatformPanelProps) {
  // Nothing to sit beside yet: drawing now would put it at the left edge until it jumped (11.3).
  return reference ? <PositionedPanel reference={reference} {...picker} /> : null
}

function PositionedPanel({ reference, ...picker }: PlatformPanelProps & { reference: HTMLElement }) {
  // Under eX-Zed the panel is joined to the Edit window (the Popover card: one shared frame, one 2px divider): it overlaps the popover's 2px border instead of standing 8px off.
  const joined = useTheme() === 'exzed'
  const gap = joined ? -2 : 8
  useSlidBack(reference)
  const { refs, floatingStyles, isPositioned, placement } = useFloating({
    open: true,
    placement: 'right-start',
    elements: { reference },
    middleware: [
      slideTogether(gap),
      offset(gap),
      flip({ fallbackPlacements: ['left-start', 'right-end', 'left-end'] }),
      shift({ padding: 8 }),
      size({
        padding: 12,
        apply({ availableHeight, elements, rects }) {
          // Joined, the two are one window (X-038 9, BL-220): the panel is as tall as the Edit window, whatever it holds, and its list scrolls.
          if (joined) {
            elements.floating.style.height = `${rects.reference.height}px`
            return
          }
          elements.floating.style.maxHeight = `${Math.min(460, Math.max(availableHeight, 200))}px`
        },
      }),
    ],
    whileElementsMounted: autoUpdate,
  })

  return (
    <FloatingPortal>
      <div
        ref={refs.setFloating}
        style={{ ...floatingStyles, opacity: isPositioned ? 1 : 0 }}
        className="q-platpanel"
        // The side of the Edit window it landed on: a theme that joins the two needs to know which edge is shared.
        data-side={placement.split('-')[0]}
        role="dialog"
        aria-label={copy.quantum.list.tags.panelLabel}
      >
        <PlatformPicker {...picker} />
      </div>
    </FloatingPortal>
  )
}

/**
 * The Platform picker's body: header with Clear, whose picks (removable tokens),
 * a search over the whole table, the list (In this list, then Most common — or
 * the matches), and, when the picks differ from the source, what the source says
 * with Reset to source.
 */
export function PlatformPicker({ subject, note, selected, onChange, inList, source = null }: PlatformPickerProps) {
  const text = copy.quantum.list.tags
  const [query, setQuery] = useState('')

  const content = panelContent(query, inList)
  const pick = (code: string) => onChange(togglePlatform(selected, code))
  const sourceCodes = source?.sourced ? platformDraft(source.tags) : null
  const showSource = sourceCodes !== null && joined(sourceCodes) !== joined(selected)

  const sectionName = (section: PanelSection) =>
    section.key === 'inList'
      ? text.inList
      : section.key === 'common'
        ? text.common
        : text.matches(section.total ?? section.codes.length)

  return (
    <>
        <div className="q-platpanel-head">
          <span className="q-platpanel-kicker">{text.head(selected.length)}</span>
          {/* Always laid out, hidden while nothing is picked: its arrival must not push the panel down (owner). */}
          <Button
            size="sm"
            variant="quiet"
            className={selected.length > 0 ? undefined : 'q-platpanel-clear-idle'}
            title={text.clearTip}
            disabled={selected.length === 0}
            aria-hidden={selected.length === 0}
            tabIndex={selected.length > 0 ? undefined : -1}
            onClick={() => onChange([])}
          >
            {text.clear}
          </Button>
        </div>

        <div className="q-platpanel-subject">
          <span className="q-platpanel-title">{subject}</span>
          {note && <span className="q-platpanel-note">{note}</span>}
          {/* One line of the same height for the note and the picks, so the first pick moves nothing. */}
          <div className="q-platpanel-tokens">
            {selected.length === 0 && <span className="q-platpanel-note">{text.notSetNote}</span>}
            {selected.map((code) => (
              <Tip
                key={code}
                as="button"
                type="button"
                className="q-platpanel-token"
                text={text.removeTip(platformName(code) ?? code)}
                describe
                onClick={() => onChange(selected.filter((entry) => entry !== code))}
              >
                {code}
                <ThemedIcon name="close" fallback={<span aria-hidden="true">×</span>} />
              </Tip>
            ))}
          </div>
        </div>

        <input
          className="q-platpanel-search"
          type="text"
          value={query}
          placeholder={text.search(PLATFORM_COUNT)}
          aria-label={text.search(PLATFORM_COUNT)}
          onChange={(event) => setQuery(event.target.value)}
          spellCheck={false}
          autoComplete="off"
          autoFocus
        />

        <div className="q-platpanel-list">
          {content.sections.map((section) => (
            <div key={section.key} role="group" aria-label={sectionName(section)}>
              <div className="q-platpanel-section">{sectionName(section)}</div>
              {section.codes.map((code) => {
                const on = selected.includes(code)
                return (
                  <button key={code} type="button" className="q-platpanel-row" aria-pressed={on} onClick={() => pick(code)}>
                    <span className="q-platpanel-box" aria-hidden="true">
                      {on ? '✓' : ''}
                    </span>
                    <span className="q-platpanel-code">{code}</span>
                    <span className="q-platpanel-name">{platformName(code)}</span>
                  </button>
                )
              })}
            </div>
          ))}
          {content.noMatch && <p className="q-platpanel-foot">{text.noMatch(query.trim())}</p>}
          {content.hidden > 0 && <p className="q-platpanel-foot">{text.moreFoot(MATCH_CAP, content.hidden + MATCH_CAP)}</p>}
        </div>

        {showSource && (
          <div className="q-platpanel-source">
            <span>{text.sourceSays(joined(sourceCodes))}</span>
            <button type="button" onClick={() => onChange(sourceCodes)}>
              {text.resetToSource}
            </button>
          </div>
        )}
    </>
  )
}
