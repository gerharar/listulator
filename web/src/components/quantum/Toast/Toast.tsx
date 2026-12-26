import './Toast.css'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { Button } from '../Button/Button.js'
import { useTheme } from '../DocumentTheme/ThemeContext.js'
import { usePeeking } from '../../../lib/useBackgroundPeek.js'
import { useLiveRegion } from '../LiveRegion/LiveRegion.js'
import { Spinner } from '../Spinner/Spinner.js'

export interface ToastOptions {
  text: string
  /** Both or neither — an action needs somewhere to go. */
  actionLabel?: string
  onAction?: () => void
  /**
   * Says what is happening while a long run goes on (H-012): no timer, no action. It stays until the next toast replaces it or `hideToast`
   * takes it away, and the live region says its sentence once.
   */
  sticky?: boolean
}

const TOAST_DURATION_MS = 3000
const TOAST_ACTION_DURATION_MS = 5000

/**
 * A plain toast lasts 3s; one with an action (Undo) lasts 5s. The design system said 3.2s and 8s; the owner found 8s
 * far too long (2026-10-05).
 */
export function toastDuration(hasAction: boolean): number {
  return hasAction ? TOAST_ACTION_DURATION_MS : TOAST_DURATION_MS
}

export interface ToastContextValue {
  showToast: (options: ToastOptions) => void
  /** Takes a sticky toast away; a toast that has replaced it, or any other, stays. */
  hideToast: () => void
}

const ToastReactContext = createContext<ToastContextValue | null>(null)

/**
 * One at a time, top-centre. Must be mounted **outside any layer** (task
 * 10.9's job — nothing mounts a layer stack yet) so an Undo toast survives
 * leaving the screen that raised it. Requires a `LiveRegionProvider`
 * further up the tree: every toast also says its text there.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  // `left` is the time it still has to be seen; a new toast is a new entry with its own.
  const [entry, setEntry] = useState<{ toast: ToastOptions; left: number } | null>(null)
  const toast = entry?.toast
  const peeking = usePeeking()
  const { announce } = useLiveRegion()
  const exzed = useTheme() === 'exzed'

  const showToast = useCallback(
    (options: ToastOptions) => {
      setEntry({ toast: options, left: toastDuration(!!options.actionLabel) })
      announce(options.text)
    },
    [announce],
  )

  const hideToast = useCallback(() => {
    setEntry((current) => (current?.toast.sticky ? null : current))
  }, [])

  // The time runs only while the toast can be seen: the hold that hides the app stops it (H-054), and what is left is kept.
  useEffect(() => {
    if (!entry || entry.toast.sticky || peeking) return
    const from = Date.now()
    const timer = setTimeout(() => setEntry(null), entry.left)

    return () => {
      clearTimeout(timer)
      entry.left -= Date.now() - from
    }
  }, [entry, peeking])

  // The same object for as long as the app runs: a hold draws this provider again, and must not draw every screen that raises toasts.
  const context = useMemo(() => ({ showToast, hideToast }), [showToast, hideToast])

  return (
    <ToastReactContext.Provider value={context}>
      {children}
      {toast && (
        <div className="q-toast fixed">
          {/* eX-Zed draws the waiting message with its spinner (X-002, answer 6). */}
          {exzed && toast.sticky && <Spinner label={toast.text} decorative />}
          <span>{toast.text}</span>
          {!toast.sticky && toast.actionLabel && toast.onAction && (
            <Button
              onClick={() => {
                setEntry(null)
                toast.onAction?.()
              }}
            >
              {toast.actionLabel}
            </Button>
          )}
        </div>
      )}
    </ToastReactContext.Provider>
  )
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastReactContext)
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider')
  }
  return context
}
