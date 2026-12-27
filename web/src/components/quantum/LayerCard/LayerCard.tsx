import { useTheme } from '../DocumentTheme/ThemeContext.js'
import { Tape } from '../Tape/Tape.js'
import { Tip } from '../Tooltip/Tip.js'
import './LayerCard.css'
import type { CSSProperties, ReactNode } from 'react'
import { copy } from '../../../locale/index.js'

export interface LayerCardProps {
  /** Fixed header block (`.q-layer-head`) — omitted while hosting an old screen, which draws its own. */
  head?: ReactNode
  /** The layer's one scroller. */
  children: ReactNode
  /** Veiled, with a LayerTab, once something else is on top of it. */
  covered?: boolean
  /** Lets what a layer draws beside its card show (the list's jump rail, H-019); its header plate clips itself. */
  reach?: boolean
  /** The LayerTab's label when covered. */
  tabLabel?: string
  /** The tab is a back *target* — jumps straight to this layer, however many are on top of it. */
  onTabClick?: () => void
  /** The veil is a generic dismiss — always pops exactly one layer, regardless of how deep the click was. */
  onVeilClick?: () => void
  /** Where this layer sits in the stage — the stack's job (its depth), not this component's. */
  style?: CSSProperties
  /** Plays the drum-in (`q-drumIn`/`q-drumShadow`) once, right after this layer was pushed or replaced onto the top. */
  entering?: boolean
  /** The seed of this layer's tape (Moebius, M-006): drawn on the front window only. */
  tapeSeed?: number
}

/**
 * The surface a layer draws on (design-system/components/LayerCard): a
 * fixed header, exactly one scrolling body, and — once covered — a veil
 * plus a LayerTab back target.
 */
export function LayerCard({
  head,
  children,
  covered = false,
  reach = false,
  tabLabel,
  onTabClick,
  onVeilClick,
  style,
  entering = false,
  tapeSeed,
}: LayerCardProps) {
  const taped = useTheme() === 'moebius' && !covered && tapeSeed !== undefined
  const className = ['q-layer', covered && 'covered', reach && 'reach', entering && 'enter']
    .filter(Boolean)
    .join(' ')

  return (
    <div className={className} style={style}>
      {head !== undefined && <div className="q-layer-head">{head}</div>}
      <div className="q-layer-body">{children}</div>
      {taped && <Tape seed={tapeSeed} />}
      {covered && (
        <>
          <Tip as="button" className="q-layer-tab" onClick={onTabClick} text={copy.quantum.common.backToLayer}>
            <span>{tabLabel}</span>
          </Tip>
          <div className="q-veil" onClick={onVeilClick} />
        </>
      )}
    </div>
  )
}
