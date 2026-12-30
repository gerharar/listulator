import './ItemInfoCard.css'
import { Pencil } from 'lucide-react'
import { useEffect, useRef, type KeyboardEvent } from 'react'
import type { ListItem } from '../../lib/api.js'
import { copy } from '../../locale/index.js'
import { IconButton } from '../../components/quantum/Button/Button.js'
import { itemNotes } from './itemNotes.js'

export interface ItemInfoCardProps {
  item: ListItem
  /** The ✎ on "Your note": the Edit window with the cursor in Note. */
  onEditNote: () => void
  /** A Tab past either end of the card: the caller closes it and hands focus back to the ⓘ. */
  onLeave: () => void
}

/**
 * The ⓘ popover's body (design: item notes, 320px). The ⓘ is only on an item with a note, so there is always one to show:
 * the curator's (read-only, from the source), the user's own (with a ✎ to edit it), or both, curator first, split by a
 * hairline. The title is always first, with a hairline under it that keeps the notes together as one block (the prototype, updated 2026-10-15), and a kicker says whose each note is. Line
 * breaks are kept, and a note is only ever drawn as text.
 *
 * The card sits at the end of the page, away from its row, so the keyboard is taken into it (BL-203): it is focused when it opens (the
 * card itself, not the ✎, whose tooltip would cover it), and a Tab past its ✎, or back past its start, leaves it.
 */
export function ItemInfoCard({ item, onEditNote, onLeave }: ItemInfoCardProps) {
  const card = useRef<HTMLDivElement>(null)
  // No scrolling: the popover is not yet where it will be placed.
  useEffect(() => card.current?.focus({ preventScroll: true }), [])

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Tab') return
    const controls = [...card.current!.querySelectorAll('button')]
    const at = controls.indexOf(event.target as HTMLButtonElement)
    if (event.shiftKey ? at <= 0 : at === controls.length - 1) {
      event.preventDefault()
      onLeave()
    }
  }

  const text = copy.quantum.list.itemActions
  const { curator, mine } = itemNotes(item)
  const title = <div className="q-info-title">{item.title}</div>
  const yours = (
    <div className="q-info-head">
      <span className="q-kicker">{text.yourNote}</span>
      <IconButton label={text.editYourNote} title={text.editYourNoteTip} onClick={onEditNote}>
        <Pencil width={15} height={15} strokeWidth={1.8} aria-hidden="true" />
      </IconButton>
    </div>
  )

  return (
    <div className="q-info" ref={card} tabIndex={-1} onKeyDown={onKeyDown}>
      {title}
      <hr />
      {curator && (
        <>
          <p className="q-kicker">{text.curatorNote}</p>
          <p className="q-info-text">{curator}</p>
        </>
      )}
      {curator && mine && <hr />}
      {mine && (
        <>
          {yours}
          <p className="q-info-text">{mine}</p>
        </>
      )}
    </div>
  )
}
