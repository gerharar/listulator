import { createElement, type ReactElement } from 'react'
import './CategoryArt.css'
import vault from './vault.svg?raw'

/**
 * Quantum's category drawings and List Vault's door (H-059): schematics, one file a registry key in `category/` (design's, byte for byte). Inline, so the
 * lines take the skin's colours (an `<img>` cannot). Each file is read into elements, never put in as markup (`markupSinks.guard.test.ts`).
 */

/** What design's drawings are made of. Anything else in a file is left out, and `CategoryArt.test.tsx` fails on it. */
const TAGS = new Set(['svg', 'g', 'path', 'circle'])
const ATTRIBUTES = new Map(['viewBox', 'class', 'd', 'cx', 'cy', 'r', 'transform'].map((name) => [name, name === 'class' ? 'className' : name]))

function read(source: string): ReactElement {
  const root: ReactElement[] = []
  const open = [{ tag: '', attributes: {} as Record<string, string>, children: root }]
  for (const [, closing, tag, attributes, empty] of source.matchAll(/<(\/?)([a-z]+)((?:\s+[\w-]+="[^"]*")*)\s*(\/?)>/g)) {
    if (!TAGS.has(tag!)) continue
    if (!closing) {
      const kept = [...attributes!.matchAll(/([\w-]+)="([^"]*)"/g)].flatMap(([, name, value]) => (ATTRIBUTES.has(name!) ? [[ATTRIBUTES.get(name!)!, value!]] : []))
      open.push({ tag: tag!, attributes: Object.fromEntries(kept), children: [] })
    }
    if (closing || empty) {
      const done = open.pop()!
      const parent = open.at(-1)!.children
      parent.push(createElement(done.tag, { ...done.attributes, key: parent.length }, ...done.children))
    }
  }

  return root[0]!
}

const BY_KEY = new Map(
  Object.entries(import.meta.glob<string>('./category/*.svg', { query: '?raw', import: 'default', eager: true })).map(([path, svg]) => [
    path.slice('./category/'.length, -'.svg'.length),
    read(svg),
  ]),
)

export interface CategoryArtProps {
  /** The category's registry key (`movie`, `tv`, …) — never a display label. */
  registryKey: string
}

/** A tile's drawing: against its right edge and as tall as it, under its words. A key with no file has the box and draws nothing in it. */
export function CategoryArt({ registryKey }: CategoryArtProps) {
  return (
    <span className="q-tile-art" aria-hidden="true">
      {BY_KEY.get(registryKey)}
    </span>
  )
}

const VAULT = read(vault)

/** The door in List Vault's empty state. */
export function VaultDoorArt() {
  return (
    <span className="q-vb-art" aria-hidden="true">
      {VAULT}
    </span>
  )
}
