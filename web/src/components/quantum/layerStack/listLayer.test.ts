import { describe, expect, it } from 'vitest'
import { copy } from '../../../locale/index.js'
import { previewPath, type PreviewSource } from '../../../lib/preview.js'
import { resolveTabLabel } from './layerStack.js'
import { previewLayer } from './listLayer.js'

const source: PreviewSource = { mediaType: 'movies', externalRef: 'mcu', title: 'MCU', options: { language: 'de' }, trackedListId: 'list-7' }

describe('previewLayer', () => {
  it('is the Preview layer of a source: keyed by its ref, its path carrying everything Add list sends', () => {
    const layer = previewLayer(source)

    expect(layer.id).toBe('preview-mcu')
    expect(layer.kind).toBe('preview')
    expect(layer.content).toBe(previewPath(source))
    expect(resolveTabLabel(layer.tabLabel)).toBe(copy.quantum.search.previewTab('MCU'))
  })
})
