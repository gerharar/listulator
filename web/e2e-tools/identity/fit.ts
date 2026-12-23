import type { Page } from '@playwright/test'

/**
 * What does not fit a window (H-049). Read at the size in question and again at 1440 x 900: a finding that the wide window has too is how the screen is drawn, not the narrow one's
 * doing (`IDENTITY_MODE=fit`, then the two are subtracted by `kind`, `where` and `text`).
 */
export interface FitFinding {
  kind: 'page-sideways' | 'scrolls-sideways' | 'gone' | 'off-window' | 'cut' | 'text-cut' | 'placeholder-cut' | 'overlap' | 'lines' | 'rows'
  where: string
  text: string
  /** Pixels over (or short); for `lines` and `rows` how many there are; 0 for `gone`, words squeezed to no width at all. */
  by: number
}

export async function findFit(page: Page): Promise<FitFinding[]> {
  return page.evaluate(() => {
    type Finding = { kind: string; where: string; text: string; by: number }
    const found: Finding[] = []
    const layers = [...document.querySelectorAll('.q-layer')]
    const covered = (el: Element) => {
      const layer = el.closest('.q-layer')

      return layer !== null && layer !== layers[layers.length - 1]
    }
    const shown = (el: Element) => {
      if (el.closest('[inert]') !== null || covered(el)) return false
      for (let node: Element | null = el; node !== null; node = node.parentElement) {
        const style = getComputedStyle(node)
        if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false
      }
      const box = el.getBoundingClientRect()

      return box.width > 1 && box.height > 1
    }
    const step = (el: Element) => {
      const names = [...el.classList].filter((name) => name.startsWith('q-')).slice(0, 2)

      return names.length > 0 ? `.${names.join('.')}` : el.tagName.toLowerCase() + [...el.classList].slice(0, 1).map((name) => `.${name}`).join('')
    }
    /** The element and up to two named ancestors: enough to find it in the source. */
    const where = (el: Element) => {
      const steps = [step(el)]
      for (let node = el.parentElement; node !== null && node !== document.body && steps.length < 3; node = node.parentElement) {
        if ([...node.classList].some((name) => name.startsWith('q-'))) steps.unshift(step(node))
      }

      return steps.join(' > ')
    }
    const words = (el: Element) => (el.textContent || el.getAttribute('aria-label') || el.getAttribute('placeholder') || '').replace(/\s+/g, ' ').trim().slice(0, 60)
    const add = (kind: string, el: Element, by: number) => found.push({ kind, where: where(el), text: words(el), by: Math.round(by) })

    /** The part of an element that can be seen: its box less what the boxes around it clip or scroll out of sight. */
    const seen = (el: Element) => {
      let { left, top, right, bottom } = el.getBoundingClientRect()
      for (let node = el.parentElement; node !== null && node !== document.body && node !== document.documentElement; node = node.parentElement) {
        const style = getComputedStyle(node)
        const box = node.getBoundingClientRect()
        if (style.overflowX !== 'visible') [left, right] = [Math.max(left, box.left), Math.min(right, box.right)]
        if (style.overflowY !== 'visible') [top, bottom] = [Math.max(top, box.top), Math.min(bottom, box.bottom)]
        if (style.position === 'fixed') break
      }

      return { left, top, right, bottom }
    }

    const root = document.documentElement
    if (root.scrollWidth > root.clientWidth + 1) found.push({ kind: 'page-sideways', where: 'the page', text: '', by: root.scrollWidth - root.clientWidth })

    const all = [...document.body.querySelectorAll('*')].filter((el) => !(el instanceof SVGElement && el.tagName !== 'svg') && shown(el))
    const offending = new Set<Element>()
    const inside = (el: Element) => {
      for (let node = el.parentElement; node !== null; node = node.parentElement) if (offending.has(node)) return true

      return false
    }
    for (const el of all) {
      const style = getComputedStyle(el)
      const box = el.getBoundingClientRect()
      const sideways = el.scrollWidth - el.clientWidth
      if (sideways > 1 && (style.overflowX === 'auto' || style.overflowX === 'scroll') && !(el instanceof HTMLInputElement)) add('scrolls-sideways', el, sideways)
      const ownText = [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim() !== '')
      // Text ended by its own box: an ellipsis, a clamp, or a plain cut.
      if (ownText && (style.overflowX === 'hidden' || style.overflowX === 'clip') && sideways > 1) add('text-cut', el, sideways)
      else if (ownText && (style.overflowY === 'hidden' || style.overflowY === 'clip') && el.scrollHeight - el.clientHeight > 3) add('text-cut', el, el.scrollHeight - el.clientHeight)
      // A thing a person reads or presses, past the window's edge or past the edge of a box that hides what leaves it.
      const matters = ownText || el.matches('button, input, select, textarea, a[href], img, [role="tab"]')
      if (matters && !inside(el)) {
        let clip: Element | null = null
        let scrolled = false
        for (let node = el.parentElement; node !== null && node !== document.body && node !== root; node = node.parentElement) {
          const x = getComputedStyle(node).overflowX
          if (x === 'auto' || x === 'scroll') scrolled = true
          if (x === 'hidden' || x === 'clip') clip = node
          if (x !== 'visible') break
        }
        const bounds = clip?.getBoundingClientRect()
        if (bounds !== undefined && !scrolled && (box.right > bounds.right + 1 || box.left < bounds.left - 1)) {
          add('cut', el, Math.max(box.right - bounds.right, bounds.left - box.left))
          offending.add(el)
        } else if (!scrolled && clip === null && (box.right > root.clientWidth + 1 || box.left < -1)) {
          add('off-window', el, Math.max(box.right - root.clientWidth, -box.left))
          offending.add(el)
        }
      }
      // What floats over the page must be in the window: top and bottom too, which the page itself scrolls for.
      if (el.matches('.q-pop, .q-toast, .q-sheet, .q-tooltip')) {
        if (box.bottom > window.innerHeight + 1) add('off-window', el, box.bottom - window.innerHeight)
        if (box.top < -1) add('off-window', el, -box.top)
      }
      if (el instanceof HTMLInputElement && el.placeholder !== '' && el.value === '') {
        const context = document.createElement('canvas').getContext('2d')!
        context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
        context.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing
        const written = style.textTransform === 'uppercase' ? el.placeholder.toUpperCase() : el.placeholder
        const room = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
        const needed = context.measureText(written).width
        if (needed > room + 1) found.push({ kind: 'placeholder-cut', where: where(el), text: el.placeholder.slice(0, 60), by: Math.round(needed - room) })
      }
      // How many lines this element's own words take.
      if (ownText) {
        const tops: number[] = []
        for (const node of el.childNodes) {
          if (node.nodeType !== Node.TEXT_NODE || node.textContent!.trim() === '') continue
          const range = document.createRange()
          range.selectNodeContents(node)
          for (const rect of range.getClientRects()) if (rect.width > 0 && !tops.some((top) => Math.abs(top - rect.top) < parseFloat(style.fontSize) / 2)) tops.push(rect.top)
        }
        if (tops.length > 0) add('lines', el, tops.length)
      }
      // How many rows a row of things has folded into.
      if ((style.display === 'flex' || style.display === 'inline-flex') && style.flexDirection.startsWith('row') && style.flexWrap !== 'nowrap') {
        // A child with no box of its own (`display: contents`) stands for its children.
        const items = (parent: Element): Element[] => [...parent.children].flatMap((child) => (getComputedStyle(child).display === 'contents' ? items(child) : [child]))
        const boxes = items(el).filter(shown).map((child) => child.getBoundingClientRect()).sort((a, b) => a.top - b.top)
        let rows = 0
        let bottom = -Infinity
        for (const child of boxes) {
          if (child.top >= bottom - 1) rows += 1
          bottom = Math.max(bottom, child.bottom)
        }
        if (rows > 0) add('rows', el, rows)
      }
    }
    // Two controls on top of each other, in the same card, popover or header.
    const controls = all.filter((el) => el.matches('button, input, select, textarea, a[href], [role="tab"]'))
    const home = (el: Element) => el.closest('.q-pop, .q-sheet, .q-toast, .q-layer, header')
    for (let i = 0; i < controls.length; i++) {
      for (let j = i + 1; j < controls.length; j++) {
        const [a, b] = [controls[i]!, controls[j]!]
        if (home(a) !== home(b) || a.contains(b) || b.contains(a)) continue
        const [p, q] = [seen(a), seen(b)]
        const across = Math.min(p.right, q.right) - Math.max(p.left, q.left)
        const down = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top)
        if (across > 2 && down > 2) found.push({ kind: 'overlap', where: `${where(a)} + ${where(b)}`, text: `${words(a)} / ${words(b)}`.slice(0, 80), by: Math.round(across) })
      }
    }

    // Words that are meant to be read and have no width left (a hidden label for screen readers is taken out of the flow, so it is not one).
    for (const el of document.body.querySelectorAll('*')) {
      if (el.closest('[inert], svg, [aria-hidden="true"]') !== null || covered(el)) continue
      if (![...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim() !== '')) continue
      const style = getComputedStyle(el)
      if (style.display === 'inline' || style.position === 'absolute' || style.position === 'fixed' || el.getClientRects().length === 0) continue
      let hidden = false
      for (let node: Element | null = el; node !== null; node = node.parentElement) {
        const own = getComputedStyle(node)
        if (own.display === 'none' || own.visibility === 'hidden' || Number(own.opacity) === 0) hidden = true
      }
      const box = el.getBoundingClientRect()
      if (!hidden && box.width <= 1 && box.height > 1) add('gone', el, 0)
    }

    return found
  }) as Promise<FitFinding[]>
}
