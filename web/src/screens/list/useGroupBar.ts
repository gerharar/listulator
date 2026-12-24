import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { useTheme } from '../../components/quantum/DocumentTheme/ThemeContext.js'
import { groupBarFit, groupBarLimits, type GroupBar } from '../../components/quantum/MeterBar/GroupMeter.js'
import { useActiveLanguage } from '../../locale/LanguageProvider.js'
import { EXZED_BAR_CUTOFF, fitExzedBar, fitQuantumBar, type HeadRoom } from './groupListFit.js'
import { HEAD_GAP, measureHead, NAME_FLOOR } from './groupHeadFit.js'

/** What the list needs of a group to decide the bar: its name, and its years as they read (null: none). Every group, shown, folded or filtered away. */
export interface GroupText {
  name: string
  years: string | null
}

/**
 * The widths of names and years in the real face, by one hidden probe. It holds a group head with the head's own classes, so the theme's face, size and tracking apply as they do on screen, and nothing is copied from
 * a drawn head (there may be none with years). The texts not seen yet go in together and are read in one layout, then the probe is empty again: a list of thousands of groups costs one pass, the same list again none.
 * The head exists only between the writing and the reading, in one task, so nothing that looks for `.q-group` can meet it.
 */
function createProbe() {
  const host = document.createElement('div')
  host.setAttribute('aria-hidden', 'true')
  // Out of the page's flow and out of sight (the style guard allows no opacity here); zero-sized and clipped, so that a long text cannot widen what scrolls.
  host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none;contain:strict'
  document.body.appendChild(host)
  const cache = new Map<string, number>()

  return {
    widths(texts: readonly string[], kind: 'name' | 'years', theme: string): number[] {
      const key = (text: string) => `${theme}|${kind}|${text}`
      const missing = [...new Set(texts)].filter((text) => !cache.has(key(text)))
      if (missing.length > 0) {
        const head = document.createElement('div')
        head.className = 'q-group'
        head.style.cssText = 'position:static;display:flex;width:100000px;height:auto;padding:0;border:0'
        const name = document.createElement('span')
        name.className = 'name'
        head.appendChild(name)
        host.appendChild(head)
        const nodes = missing.map((text) => {
          const node = document.createElement(kind === 'name' ? 'b' : 'span')
          if (kind === 'years') node.className = 'q-year'
          // Never shrunk: a few hundred names side by side are wider than the row they share, and a flex item would give way to fit, so every name read narrower the longer the list (BL-253).
          node.style.flex = 'none'
          node.textContent = text
          name.appendChild(node)

          return node
        })
        // Written all, then read all: one layout for the lot.
        missing.forEach((text, index) => cache.set(key(text), nodes[index]!.getBoundingClientRect().width))
        host.replaceChildren()
      }

      return texts.map((text) => cache.get(key(text))!)
    },
    forget: () => cache.clear(),
    remove: () => host.remove(),
  }
}

/**
 * The one bar width the list gives every group head (X-044 as restated by X-048; Quantum's H-050 as restated), decided from every group's data and never from the heads drawn, so that a long list picks the same bar
 * with its hardest head out of view. eX-Zed: 160, 80 or none, in a list narrower than its language's cutoff. Quantum: at any list width one width in whole pixels, from the whole bar (178) down to the smallest (59), the one the head with the least room needs, so the whole bar while every head fits (H-050 as changed 2026-12-24, BL-253: no cutoff, every width is measured). The room is the least any drawn head has; the widths are the probe's (and, in eX-Zed, the years' character count). Worked out again
 * when the width, the groups, their names or years, or the language change, never on a tick: the time column's reservation (BL-160) does not move with one.
 *
 * `cols` is the element `useNarrowList` measures, the list as the cutoffs count it; `body` holds the drawn heads.
 */
export function useGroupBar(cols: RefObject<HTMLElement | null>, body: RefObject<HTMLElement | null>, groups: readonly GroupText[]): GroupBar | undefined {
  const theme = useTheme()
  const exzed = theme === 'exzed'
  const language = useActiveLanguage()
  const [bar, setBar] = useState<GroupBar>(exzed ? 'full' : groupBarLimits().full)
  const current = useRef<GroupBar>(bar)
  const probe = useRef<ReturnType<typeof createProbe> | null>(null)

  const decide = useRef(() => {})
  decide.current = () => {
    const width = cols.current?.clientWidth ?? 0
    const drawn = [...(body.current?.querySelectorAll<HTMLElement>('.q-group') ?? [])].flatMap((head) => measureHead(head) ?? [])
    // Nothing laid out, or no head drawn to read the room from: the decision stays what it was.
    if (width === 0 || drawn.length === 0) return

    const { full, least } = groupBarLimits()
    let next: GroupBar = exzed ? 'full' : full
    // eX-Zed takes nothing at its cutoff and above, so nothing is measured there (X-052 and BL-254 take that away too); Quantum has no cutoff: every width is measured.
    if (!exzed || width < EXZED_BAR_CUTOFF[language]) {
      probe.current ??= createProbe()
      const { cell } = drawn[0]!
      // The gap before the bar is not the head's to spend on text.
      const room = Math.min(...drawn.map((entry) => entry.room)) - HEAD_GAP
      const names = probe.current.widths(
        groups.map((group) => group.name),
        'name',
        theme,
      )
      const spanned = groups.flatMap((group) => (group.years ? [group.years] : []))
      const spans = probe.current.widths(spanned, 'years', theme)
      const gap = exzed ? HEAD_GAP : parseFloat(getComputedStyle(body.current!.querySelector('.q-group > .name')!).columnGap)
      let at = 0
      const heads: HeadRoom[] = groups.map((group, index) => ({
        room,
        name: names[index]!,
        floor: NAME_FLOOR * cell,
        // eX-Zed's face is a fixed pitch, so the years are their characters' count; Quantum's are read.
        years: group.years ? gap + (exzed ? group.years.length * cell : spans[at++]!) : 0,
      }))
      next = exzed ? fitExzedBar(heads, { listWidth: width, language }) : groupBarFit(fitQuantumBar(heads, { full, least }))
    }
    if (next === current.current) return
    current.current = next
    setBar(next)
  }

  // After every render: the groups, their names and years, and the language are in it, and so are the heads it reads the room from.
  useLayoutEffect(() => {
    decide.current()
  })

  // And whatever changes without one: the list's width, the face arriving.
  useLayoutEffect(() => {
    const node = cols.current
    if (!node) return undefined
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => decide.current())
    observer?.observe(node)
    const fonts = document.fonts as FontFaceSet | undefined
    const onFace = () => {
      probe.current?.forget()
      decide.current()
    }
    fonts?.addEventListener('loadingdone', onFace)

    return () => {
      observer?.disconnect()
      fonts?.removeEventListener('loadingdone', onFace)
    }
  }, [cols])

  useLayoutEffect(
    () => () => {
      probe.current?.remove()
      probe.current = null
    },
    [],
  )

  return bar
}
