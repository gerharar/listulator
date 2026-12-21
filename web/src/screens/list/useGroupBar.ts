import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { useTheme } from '../../components/quantum/DocumentTheme/ThemeContext.js'
import type { SpectrumBar } from '../../components/quantum/MeterBar/GroupMeter.js'
import { useActiveLanguage } from '../../locale/LanguageProvider.js'
import { EXZED_BAR_CUTOFF, fitExzedBar, type HeadRoom } from './groupListFit.js'
import { HEAD_GAP, measureHead, NAME_FLOOR } from './groupHeadFit.js'

/** What the list needs of a group to decide the bar: its name, and its years as they read (null: none). Every group, shown, folded or filtered away. */
export interface GroupText {
  name: string
  years: string | null
}

/**
 * The widths of names in the real face, by one hidden probe: the names not seen yet go in together and are read in one layout, then the probe is empty again. The face is copied from a drawn head's name, so a
 * change of face is a new measure; a list of thousands of groups costs one pass, and the same list again costs none.
 */
function createProbe() {
  const host = document.createElement('div')
  host.setAttribute('aria-hidden', 'true')
  // Out of the page's flow and out of sight (the style guard allows no opacity here); zero-sized and clipped, so that a long name cannot widen what scrolls.
  host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none;contain:strict'
  document.body.appendChild(host)
  const cache = new Map<string, number>()
  let face = ''

  return {
    widths(names: readonly string[], source: HTMLElement): number[] {
      const style = getComputedStyle(source)
      const next = `${style.font}|${style.letterSpacing}`
      if (next !== face) {
        face = next
        cache.clear()
      }
      const missing = [...new Set(names)].filter((name) => !cache.has(name))
      if (missing.length > 0) {
        host.style.font = style.font
        host.style.letterSpacing = style.letterSpacing
        const nodes = missing.map((name) => {
          const node = document.createElement('span')
          node.style.cssText = 'position:absolute;white-space:pre'
          node.textContent = name
          host.appendChild(node)

          return node
        })
        // Written all, then read all: one layout for the lot.
        missing.forEach((name, index) => cache.set(name, nodes[index]!.getBoundingClientRect().width))
        host.replaceChildren()
      }

      return names.map((name) => cache.get(name)!)
    },
    forget: () => cache.clear(),
    remove: () => host.remove(),
  }
}

/**
 * eX-Zed's one bar width for the whole list (X-044 as restated by X-048): 160, 80 or none, decided from every group's data and never from the heads drawn, so that a long list picks the same bar with its hardest
 * head out of view. The room is the least any drawn head has; the widths are the probe's and the years' character count. Worked out again when the width, the groups, their names or years, or the language change,
 * never on a tick: the time column's reservation (BL-160) does not move with one. Undefined outside eX-Zed, where each bar finds its own width (H-050).
 *
 * `cols` is the element `useNarrowList` measures, the list as the cutoffs count it; `body` holds the drawn heads.
 */
export function useGroupBar(cols: RefObject<HTMLElement | null>, body: RefObject<HTMLElement | null>, groups: readonly GroupText[]): SpectrumBar | undefined {
  const exzed = useTheme() === 'exzed'
  const language = useActiveLanguage()
  const [bar, setBar] = useState<SpectrumBar>('full')
  const current = useRef<SpectrumBar>('full')
  const probe = useRef<ReturnType<typeof createProbe> | null>(null)

  const decide = useRef(() => {})
  decide.current = () => {
    const width = cols.current?.clientWidth ?? 0
    const drawn = [...(body.current?.querySelectorAll<HTMLElement>('.q-group') ?? [])].flatMap((head) => measureHead(head) ?? [])
    // Nothing laid out, or no head drawn to read the room from: the decision stays what it was.
    if (width === 0 || drawn.length === 0) return

    let next: SpectrumBar = 'full'
    if (width < EXZED_BAR_CUTOFF[language]) {
      const source = body.current!.querySelector<HTMLElement>('.q-group .name > b')
      if (!source) return
      probe.current ??= createProbe()
      const { cell } = drawn[0]!
      // The gap before the bar is not the head's to spend on text.
      const room = Math.min(...drawn.map((entry) => entry.room)) - HEAD_GAP
      const names = probe.current.widths(
        groups.map((group) => group.name),
        source,
      )
      const heads: HeadRoom[] = groups.map((group, index) => ({
        room,
        name: names[index]!,
        floor: NAME_FLOOR * cell,
        years: group.years ? HEAD_GAP + group.years.length * cell : 0,
      }))
      next = fitExzedBar(heads, { listWidth: width, language })
    }
    if (next === current.current) return
    current.current = next
    setBar(next)
  }

  // After every render: the groups, their names and years, and the language are in it, and so are the heads it reads the room from.
  useLayoutEffect(() => {
    if (exzed) decide.current()
  })

  // And whatever changes without one: the list's width, the face arriving.
  useLayoutEffect(() => {
    const node = cols.current
    if (!exzed || !node) return undefined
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
  }, [exzed, cols])

  useLayoutEffect(
    () => () => {
      probe.current?.remove()
      probe.current = null
    },
    [],
  )

  return exzed ? bar : undefined
}
