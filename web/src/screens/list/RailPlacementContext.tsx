import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTheme } from '../../components/quantum/DocumentTheme/ThemeContext.js'
import { copy } from '../../locale/index.js'
import { QUANTUM_RAIL_LIMITS, railLimitsFor, type RailLimits } from './railLimits.js'
import { appWidth, carryFloorWidth, railGeometry, railPlacement, type RailPlacement } from './railPlacement.js'

export interface RailPlacementState {
  placement: RailPlacement
  windowWidth: number
  /**
   * The rail came inside as the window narrowed, so its width follows the window (`carriedRailWidth`) until the reader resizes it or the window
   * goes wide enough to put it outside again. A window that opened inside, or was narrowed inside, has no carry: the stored width is shown.
   */
  carried?: boolean
  /** Ends the carry: the reader has set a width. */
  release?: () => void
  /** The rail's narrowest and starting widths: Quantum's 160 and 200, eX-Zed's from its title (D76). Quantum's when left out. */
  limits?: RailLimits
}

const INSIDE: RailPlacementState = { placement: 'inside', windowWidth: 0 }

const RailPlacementContext = createContext<RailPlacementState>(INSIDE)

/**
 * The window's rail placement (H-019): re-evaluated on window resize and when the theme changes (Phase 49.7: the card's width, the gap and the cap on the
 * app are the theme's), with the rule's hysteresis kept in state. One per window; the layers read it from the context so every layer agrees.
 */
export function useWindowRailPlacement(): RailPlacementState & { carried: boolean; release: () => void; limits: RailLimits } {
  const [state, setState] = useState<{ placement: RailPlacement; windowWidth: number; carried: boolean }>(() => ({
    placement: railPlacement(appWidth(window.innerWidth), 'inside'),
    windowWidth: appWidth(window.innerWidth),
    carried: false,
  }))
  const theme = useTheme()
  const limits = useRailLimits(theme === 'exzed', copy.quantum.list.rail.title)
  const limitsRef = useRef(limits)
  limitsRef.current = limits

  // The same evaluation for a resize and for a theme change: the window's width is read as the app's (up to the cap the theme sets), the rule is applied
  // to the card and gap the page has now, and the hysteresis and the carry follow from where the rail was.
  const evaluate = useCallback(() => {
    setState((current) => {
      // The app's width: the window's up to the cap a theme sets on the app (appWidth).
      const width = appWidth(window.innerWidth)
      const placement = railPlacement(width, current.placement, railGeometry(), limitsRef.current)
      const floor = carryFloorWidth(railGeometry(), limitsRef.current)
      const carried = placement === 'inside' && (current.carried || current.placement === 'outside')

      // Inside with no carry nothing reads the width: leave the state alone, so dragging a narrow window redraws nothing. The same once a
      // carried rail is at its minimum: a window narrower still (both widths at the floor or below) draws the same rail.
      if (placement === 'inside' && !carried) return current
      if (carried && placement === current.placement && current.windowWidth <= floor && width <= floor) return current

      return placement === current.placement && carried === current.carried && width === current.windowWidth
        ? current
        : { placement, windowWidth: width, carried }
    })
  }, [])

  useEffect(() => {
    window.addEventListener('resize', evaluate)

    return () => window.removeEventListener('resize', evaluate)
  }, [evaluate])

  // Not on the first render (the state was just worked out from the page): only when the theme is another one, or the limits are (a language with a longer
  // title, the fonts in). A layout effect, so the layers are not painted once at the old placement. The shell has put the new class on <html> before the
  // render that carries the new theme.
  const seen = useRef({ theme, limits })
  useLayoutEffect(() => {
    if (seen.current.theme === theme && seen.current.limits === limits) return
    seen.current = { theme, limits }
    evaluate()
  }, [theme, limits, evaluate])

  const release = useCallback(() => setState((current) => (current.carried ? { ...current, carried: false } : current)), [])

  return useMemo(() => ({ ...state, release, limits }), [state, release, limits])
}

/**
 * The rail's limits (D76): Quantum's fixed 160 and 200; under eX-Zed the title as drawn, measured on a hidden copy of the rail's head (the rail itself is not there when it is folded or
 * hidden), again when the title or the theme changes and once the fonts are in, since the Spectrum font decides the width.
 */
function useRailLimits(exzed: boolean, title: string): RailLimits {
  const [limits, setLimits] = useState<RailLimits>(QUANTUM_RAIL_LIMITS)

  useLayoutEffect(() => {
    if (!exzed) {
      setLimits(QUANTUM_RAIL_LIMITS)
      return
    }
    let live = true
    const measure = () => {
      if (!live) return
      const head = document.createElement('div')
      head.className = 'q-rail-head'
      head.setAttribute('aria-hidden', 'true')
      head.style.cssText = 'position:fixed;left:-10000px;top:0;visibility:hidden;white-space:nowrap'
      const kicker = document.createElement('span')
      kicker.className = 'q-kicker'
      kicker.textContent = title
      head.append(kicker)
      document.body.append(head)
      const next = railLimitsFor(kicker.getBoundingClientRect().width)
      head.remove()
      setLimits((current) => (current.min === next.min && current.default === next.default ? current : next))
    }
    measure()
    void document.fonts?.ready.then(measure)

    return () => {
      live = false
    }
  }, [exzed, title])

  return limits
}

export function RailPlacementProvider({ value, children }: { value: RailPlacementState; children: ReactNode }) {
  return <RailPlacementContext.Provider value={value}>{children}</RailPlacementContext.Provider>
}

/** Where the rail sits; without a provider (a screen on its own) it is inside, as before. */
export function useRailPlacement(): RailPlacementState {
  return useContext(RailPlacementContext)
}
