import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ItemSourceTags, ListItem } from '../../lib/api.js'
import { copy } from '../../locale/index.js'
import { Popover } from '../../components/quantum/Popover/Popover.js'
import { useTheme } from '../../components/quantum/DocumentTheme/ThemeContext.js'
import { PlatformPicker } from '../../components/quantum/PlatformPanel/PlatformPanel.js'
import { platformDraft } from '../../components/quantum/PlatformPanel/platformPicks.js'

export interface RowPlatformPickerProps {
  item: ListItem
  /** Every tag the list's items carry: "In this list", as it stood when the picker opened. */
  listTags: readonly string[]
  /** The control it was opened from: the row's [+], or the chip whose card had the Edit link. */
  anchorEl: HTMLElement
  /** Writes the item's platforms and reads the list again. */
  save: (tags: string[]) => Promise<void>
  onFail: () => void
  onClose: () => void
  loadSource: () => Promise<ItemSourceTags>
}

/**
 * The Platform picker alone, beside an item's row (H-048, X-039): the row's [+] and the platform card's Edit ask for a platform, not for the whole item.
 * Each pick is written as it is made; a click outside or Esc closes it and keeps them, with no Undo.
 */
export function RowPlatformPicker({ item, listTags, anchorEl, save, onFail, onClose, loadSource }: RowPlatformPickerProps) {
  const theme = useTheme()
  const [selected, setSelected] = useState(() => platformDraft(item.tags))
  // Frozen: a saved pick would otherwise move into "From this list" and shift the rows under the pointer.
  const [inList] = useState(listTags)
  const [source, setSource] = useState<ItemSourceTags | null>(null)

  // The first pick turns the [+] into a chip, and the last unpick turns it back: the picker stays on whatever is in that slot of the row.
  const [anchor, setAnchor] = useState(anchorEl)
  useLayoutEffect(() => {
    if (anchor.isConnected) return
    const row = [...document.querySelectorAll<HTMLElement>('[data-row-id]')].find((element) => element.dataset['rowId'] === item.id)
    const next = row?.querySelector<HTMLElement>('.q-plat')
    if (next) setAnchor(next)
  })

  useEffect(() => {
    let live = true
    loadSource()
      .then((found) => live && setSource(found))
      .catch(() => undefined) // No "Source says" line: nothing else depends on it.
    return () => {
      live = false
    }
    // Once per opening.
  }, [])

  // One write at a time, each with everything picked so far, so quick picks cannot land out of order.
  const queue = useRef(Promise.resolve())
  const waiting = useRef(0)
  const saved = useRef(item.tags)
  saved.current = item.tags

  function change(next: string[]) {
    setSelected(next)
    waiting.current += 1
    queue.current = queue.current.then(async () => {
      try {
        await save(next)
      } catch {
        onFail()
        // A later write still to come carries this pick too; only with none left does the list's own value show again.
        if (waiting.current === 1) setSelected(platformDraft(saved.current))
      } finally {
        waiting.current -= 1
      }
    })
  }

  return (
    // eX-Zed's Platform card is 560 (X-039); 320 is Quantum's panel.
    <Popover open anchorEl={anchor} onDismiss={onClose} width={theme === 'exzed' ? 560 : 320} from="row" label={copy.quantum.list.tags.panelLabel}>
      <div className="q-rowpicker">
        <PlatformPicker subject={item.title} selected={selected} onChange={change} inList={inList} source={source} />
      </div>
    </Popover>
  )
}
