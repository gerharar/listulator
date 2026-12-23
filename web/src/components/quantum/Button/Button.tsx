import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'
import './Button.css'
import { useTooltip } from '../Tooltip/useTooltip.js'

/** design-system/components/Button — one shape in four variants, plus a secondary/default fifth. */
export type ButtonVariant = 'secondary' | 'primary' | 'quiet' | 'ghost' | 'danger'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  /** `.sm`: 9px 14px / 13px. Meaningful on `primary`; harmless elsewhere. */
  size?: 'sm'
  /** Swaps the label to a present participle and locks the control (e.g. "Importing…"). */
  busy?: boolean
  busyLabel?: ReactNode
}

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  secondary: '',
  primary: 'primary',
  quiet: 'quiet',
  ghost: 'ghost',
  danger: 'danger',
}

export function Button({
  variant = 'secondary',
  size,
  busy = false,
  busyLabel,
  disabled,
  className,
  title,
  children,
  ...rest
}: ButtonProps) {
  const classes = ['q-btn', VARIANT_CLASS[variant], size === 'sm' ? 'sm' : '', className]
    .filter(Boolean)
    .join(' ')
  // The title is the app's own tooltip (11.19), not the native one; it still describes the button to assistive tech.
  const tip = useTooltip(title)

  return (
    <>
      {/* `type="button"` unless asked otherwise: inside a form, a bare button is a
          submit, which made ErrorStrip's Retry send the form a second time. */}
      <button
        type="button"
        className={classes}
        disabled={disabled || busy}
        // A busy control says so (the Button card); the attribute is only there while it is busy, and theme.css reads it to keep the primary's fill.
        {...(busy ? { 'aria-busy': true } : {})}
        {...(title ? { 'aria-description': title } : {})}
        {...tip.props(rest)}
      >
        {busy ? busyLabel : children}
      </button>
      {tip.node}
    </>
  )
}

/** design-system/components/Button's `.q-icon-btn` — glyph-only, always with `aria-label` and a `title`. */
export type IconButtonSize = 'header' | 'lg' | 'list' | 'rail' | 'row'

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  size?: IconButtonSize
  /** Required — an icon button always carries an accessible name (README). */
  label: string
  /** The button element, for a caller that has to anchor something to it without a click (the Quit question, H-015). */
  ref?: Ref<HTMLButtonElement>
}

const ICON_SIZE_CLASS: Record<IconButtonSize, string> = {
  header: '',
  // In a group with a 40px control (Home's refresh beside New List, Preview's ✕ beside its primary): the control's own square (H-047).
  lg: 'lg',
  list: 'list',
  rail: 'rail',
  row: 'row',
}

export function IconButton({ size = 'header', label, title, className, children, ...rest }: IconButtonProps) {
  const classes = ['q-icon-btn', ICON_SIZE_CLASS[size], className].filter(Boolean).join(' ')
  // The label is the name and, unless a title says more, the tooltip (11.19). A title that only repeats it adds nothing to read out.
  const tip = useTooltip(title ?? label)

  return (
    <>
      <button
        className={classes}
        aria-label={label}
        {...(title && title !== label ? { 'aria-description': title } : {})}
        {...tip.props(rest)}
      >
        {children}
      </button>
      {tip.node}
    </>
  )
}
