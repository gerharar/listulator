import type { CSSProperties } from 'react'
import { Tip } from '../Tooltip/Tip.js'
import './ProgressSentence.css'
import { formatDuration } from '../../../formatDuration.js'
import { copy } from '../../../locale/index.js'
import { MeterBar, PercentLabel } from '../MeterBar/MeterBar.js'
import type { PickedStatus } from '../StatusPicker/StatusPicker.js'
import { LeftText } from './LeftText.js'
import { useTheme } from '../DocumentTheme/ThemeContext.js'
import { GroupMeter, useGroupBarWidths, type GroupBar } from '../MeterBar/GroupMeter.js'
import type { Theme } from '../../../lib/preferences/theme.js'

const SENTENCE_SIZES = {
  header: { count: 14, time: 14, percent: 14 },
  group: { count: 12, time: 12, percent: 12 },
} as const

/** Moebius's figures are its type roles (71.4): `t-figure` in a list's head, `t-meta` on a group head. */
const MOEBIUS_SIZES = {
  header: { count: 15, time: 15, percent: 15 },
  group: { count: 13, time: 13, percent: 13 },
} as const

export type ProgressSentenceSize = keyof typeof SENTENCE_SIZES

/** The Spectrum font has one body size (design, X-004), so under eX-Zed every part of the sentence is it, whatever the place (51.7). */
const SPECTRUM_SIZES = { count: 16, time: 16, percent: 16 } as const

export interface ProgressSummary {
  count: string
  allDone: boolean
  /** Null on an empty list — there is nothing to say about time. */
  left: string | null
}

/**
 * One progress sentence everywhere: bar, `42%`, `16/38`, `14h 43m left` (H-024: the percentage sits beside the bar and the
 * count is the count alone, a dot between each; My Lists draws its own cluster, `HomeRow`). Finished,
 * the time field becomes `✓ All done`, or `✓ Done for now` on a list
 * flagged Ongoing — "All done" would be a lie on a series still running:
 * every item you have is watched, but the list itself is not finished
 * (design-system/components/ProgressSentence). While some lengths are still
 * being looked up (`runtimesPending`) the time left is part estimate, and
 * reads `≈14h 43m left` (task 15.7).
 */
export function formatProgress(
  done: number,
  total: number,
  minutesLeft: number,
  status: PickedStatus,
  runtimesPending = 0,
): ProgressSummary {
  const allDone = total > 0 && done === total
  const count = copy.quantum.progress.count(done, total)

  const left = !total
    ? null
    : allDone
      ? status === 'ongoing'
        ? copy.quantum.progress.doneForNow
        : copy.quantum.progress.allDone
      : runtimesPending > 0
        ? copy.quantum.progress.leftApprox(formatDuration(minutesLeft))
        : copy.quantum.progress.left(formatDuration(minutesLeft))

  return { count, allDone, left }
}

/** What the list screen knows of a group, to size the columns its heads share: each of its items' minutes, done or not. */
export interface GroupFigures {
  minutes: readonly number[]
}

/**
 * Quantum sets the finished state at 11px with 0.1em of spacing against the time's 12px, so a character is about 1.07 as wide;
 * a tenth more, so it never outgrows a column sized in 12px characters.
 */
const FINISHED_WIDTH_PER_CHAR = 11 / 10

/** eX-Zed draws the finished state's tick and space as the 16px `done` icon and its 8px gap (`exzed-tags.css`): 1.5 of its 16px characters. */
const EXZED_DONE_ICON_CHARS = 24 / 16

const TICK = /^✓\s*/

/** The finished label's width in characters of the time's font, as the theme draws it. */
function finishedChars(theme: Theme): number {
  const label = copy.quantum.progress.allDone
  if (theme === 'exzed' && TICK.test(label)) return label.replace(TICK, '').length + EXZED_DONE_ICON_CHARS

  return Math.ceil(label.length * FINISHED_WIDTH_PER_CHAR)
}

/** Past this many minutes in one group the exact sums cost more than they are worth, and the old bound is used. */
const EXACT_SUMS_LIMIT = 2_000_000

/**
 * The longest the time left can read for a group: the time left is the sum of the items not yet ticked, so it can only ever be the sum of
 * some of them (the owner, 2026-12-02: sized by every minute on the way down, two items of 54h and 18h kept room for `71h 59m left`, which
 * they can never show, and the dot before the time hung in the gap). The sums are found with a bitset, one bit a minute.
 */
function longestTimeLeft(minutes: readonly number[]): number {
  // A tick changes no item's minutes, so the answer is kept; the locale's wording is part of the key, as the length depends on it.
  const key = `${copy.quantum.progress.left('')}|${minutes.join(',')}`
  const kept = longestCache.get(key)
  if (kept !== undefined) return kept

  const longest = longestSum(minutes)
  if (longestCache.size >= LONGEST_CACHE_SIZE) longestCache.clear()
  longestCache.set(key, longest)

  return longest
}

/** Enough for every group of a few open lists; the list screen asks again only when a group's items change. */
const LONGEST_CACHE_SIZE = 256
const longestCache = new Map<string, number>()

function longestSum(minutes: readonly number[]): number {
  const total = minutes.reduce((sum, value) => sum + value, 0)
  const length = (value: number) => copy.quantum.progress.left(formatDuration(value)).length

  if (total > EXACT_SUMS_LIMIT) {
    // Every minute on the way down: a figure of 10h passes through 9h 59m, which is longer.
    const hours = Math.floor((total - 59) / 60)

    return Math.max(length(total), hours >= 1 ? length(hours * 60 + 59) : 0)
  }

  const words = new Uint32Array((total >> 5) + 1)
  words[0] = 1
  let reach = 0
  for (const value of minutes) {
    if (value <= 0) continue
    const shiftWords = value >> 5
    const shiftBits = value & 31
    reach += value
    // Shift-or from the top down, so each item is added once.
    for (let to = reach >> 5; to >= shiftWords; to--) {
      const from = to - shiftWords
      let carried = words[from]! << shiftBits
      if (shiftBits && from > 0) carried |= words[from - 1]! >>> (32 - shiftBits)
      words[to]! |= carried
    }
  }

  let longest = 0
  for (let word = 0; word < words.length; word++) {
    let bits = words[word]!
    while (bits) {
      const bit = 31 - Math.clz32(bits)
      bits &= ~(1 << bit)
      const value = word * 32 + bit
      if (value > 0 && value <= total) longest = Math.max(longest, length(value))
    }
  }

  return longest
}

/**
 * How many characters the count and the time left each take, at their widest, over every group of a list (BL-160). The
 * heads are right-aligned, so their bars start in one column only when these two fields are the same width on every head.
 * Sized by what each group can read at its longest, not by what it reads now, so ticking an item never moves a bar; and only by
 * what it can read, so a short time does not sit far from its dot.
 */
export function groupColumnChars(groups: readonly GroupFigures[], theme: Theme): { count: number; left: number } {
  let count = 0
  let left = 0

  for (const { minutes } of groups) {
    const total = minutes.length
    count = Math.max(count, copy.quantum.progress.count(total, total).length)
    if (total > 0) left = Math.max(left, longestTimeLeft(minutes), finishedChars(theme))
  }

  return { count, left }
}

export interface ProgressSentenceProps {
  done: number
  total: number
  minutesLeft: number
  status: PickedStatus
  size?: ProgressSentenceSize
  /** How many items' lengths are still being looked up (15.7): the time left is then approximate, with a tooltip saying so. */
  runtimesPending?: number
  /** For a group head, whose name is made of its name and this sentence (an `aria-labelledby`). */
  id?: string
  /** A group head's bar, as the list chose it for every head (X-048, H-050): eX-Zed's one of three, Quantum's width in pixels. Absent (a head drawn alone): Quantum's finds its own width. */
  bar?: GroupBar
}

export function ProgressSentence({
  done,
  total,
  minutesLeft,
  status,
  size = 'group',
  runtimesPending = 0,
  id,
  bar,
}: ProgressSentenceProps) {
  const { count, allDone, left } = formatProgress(done, total, minutesLeft, status, runtimesPending)
  const theme = useTheme()
  const exzed = theme === 'exzed'
  const sizes = exzed ? SPECTRUM_SIZES : (theme === 'moebius' ? MOEBIUS_SIZES : SENTENCE_SIZES)[size]

  // A group head's count and time sit in slots the list screen sizes for every head at once (BL-160); the header's do not.
  const slotted = size === 'group'
  const countText = (
    <span className="q-count" style={{ fontSize: sizes.count }}>
      {count}
    </span>
  )
  const barWidths = useGroupBarWidths(bar)
  const leftText = left !== null && (
    <Tip
      className={allDone ? 'q-left all-done' : 'q-left'}
      style={{ fontSize: allDone && !exzed ? undefined : sizes.time }}
      text={!allDone && runtimesPending > 0 ? copy.quantum.progress.runtimesPendingTip(runtimesPending) : undefined}
    >
      <LeftText text={left} />
    </Tip>
  )

  return (
    <div
      id={id}
      className={size === 'header' ? 'q-progress header' : slotted ? (bar === 'none' ? 'q-progress group no-bar' : 'q-progress group') : 'q-progress'}
      style={slotted ? ({ '--bar-full': `${barWidths.full}px`, '--bar-least': `${barWidths.least}px` } as CSSProperties) : undefined}
    >
      {!slotted ? (
        <MeterBar done={done} total={total} big={size === 'header'} />
      ) : (
        bar !== 'none' && <GroupMeter done={done} total={total} short={bar === 'short'} />
      )}
      <PercentLabel done={done} total={total} px={sizes.percent} />
      <span className="q-sep">·</span>
      {slotted ? (
        <span className="q-slot count" style={{ fontSize: sizes.count }}>
          {countText}
        </span>
      ) : (
        countText
      )}
      {slotted ? (
        <>
          {/* A group with no items has no time, but keeps the dot's room and the slot's width: its bar must start where the others do. */}
          <span className="q-sep" style={left === null ? { visibility: 'hidden' } : undefined}>
            ·
          </span>
          <span className="q-slot time" style={{ fontSize: sizes.time }}>
            {leftText}
          </span>
        </>
      ) : (
        left !== null && (
          <>
            <span className="q-sep">·</span>
            {leftText}
          </>
        )
      )}
    </div>
  )
}
