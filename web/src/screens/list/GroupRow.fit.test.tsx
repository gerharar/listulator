// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ThemeContext } from '../../components/quantum/DocumentTheme/ThemeContext.js'
import { hoverTooltip } from '../../components/quantum/Tooltip/hoverTooltip.js'
import type { SpectrumBar } from '../../components/quantum/MeterBar/GroupMeter.js'
import { GroupRow } from './GroupRow.js'
import type { GroupBlock } from './spine.js'

/** jsdom lays nothing out: whether this head's years fit is given (the decision is `groupHeadFit.test.ts`'s, its measuring the browser spec's). */
let yearsFit: boolean | undefined
vi.mock('./groupHeadFit.js', async (importActual) => {
  const actual = await importActual<typeof import('./groupHeadFit.js')>()

  return { ...actual, useGroupHeadYears: (...args: Parameters<typeof actual.useGroupHeadYears>) => yearsFit ?? actual.useGroupHeadYears(...args) }
})

beforeEach(() => {
  yearsFit = undefined
})
afterEach(cleanup)

const BLOCK: GroupBlock = {
  kind: 'group',
  group: { id: 'g1', listId: 'L', name: 'Season 1', orderIndex: 0 },
  items: [],
  done: 2,
  total: 6,
  minutesLeft: 200,
  yearSpan: { from: { year: 2021, yearUnk: 0 }, to: { year: 2023, yearUnk: 0 } },
  allDone: false,
}

const head = (bar?: SpectrumBar) =>
  render(
    <ThemeContext.Provider value="exzed">
      <GroupRow block={BLOCK} collapsed={false} focusable={false} onToggle={vi.fn()} onFocus={vi.fn()} bar={bar} />
    </ThemeContext.Provider>,
  )

const meter = () => document.querySelector('.q-group .q-meter')

describe('GroupRow under eX-Zed (X-048): the list gives the bar, the head decides its own years', () => {
  it('keeps the years and the 160 bar where nothing is laid out to measure', () => {
    head()

    expect(screen.getByText('(2021–2023)')).toBeTruthy()
    expect(meter()!.classList.contains('short')).toBe(false)
  })

  it('draws the 80px bar the list chose, the years still there', () => {
    head('short')

    expect(meter()!.classList.contains('short')).toBe(true)
    expect(screen.getByText('(2021–2023)')).toBeTruthy()
  })

  it('leaves its own years out whole, and the name’s hover says them, cut or not; their own tooltip goes with them', async () => {
    yearsFit = false
    head('short')

    expect(screen.queryByText('(2021–2023)')).toBeNull()
    expect(document.querySelector('.q-year')).toBeNull()
    expect(await hoverTooltip(screen.getByText('Season 1'))).toBe('Season 1 (2021–2023)')
  })

  it('keeps its years under whatever bar the list chose, because a head decides only its own title', () => {
    yearsFit = true
    head('none')

    expect(screen.getByText('(2021–2023)')).toBeTruthy()
  })

  it('draws no bar when the list chose none: the percentage stays', () => {
    head('none')

    expect(meter()).toBeNull()
    expect(document.querySelector('.q-progress.group')!.classList.contains('no-bar')).toBe(true)
    expect(screen.getByText('33%')).toBeTruthy()
    expect(screen.getByText('2/6')).toBeTruthy()
  })
})

const quantumHead = (bar?: SpectrumBar | number) =>
  render(
    <ThemeContext.Provider value="quantum">
      <GroupRow block={BLOCK} collapsed={false} focusable={false} onToggle={vi.fn()} onFocus={vi.fn()} bar={bar} />
    </ThemeContext.Provider>,
  )

describe('GroupRow under Quantum (H-050 as restated): the list gives the bar’s width, the head decides its own years', () => {
  it('keeps the years where nothing is laid out to measure', () => {
    quantumHead(120)

    expect(document.querySelector('.q-year')!.classList.contains('dropped')).toBe(false)
    expect(screen.getByText('(2021–2023)')).toBeTruthy()
  })

  it('gives its bar the one width the list chose, never a range', () => {
    quantumHead(120)
    const style = (document.querySelector('.q-progress.group') as HTMLElement).style

    expect(style.getPropertyValue('--bar-full')).toBe('120px')
    expect(style.getPropertyValue('--bar-least')).toBe('120px')
  })

  it('drops its own years out of the flow but keeps them in the markup, to be read and measured; the name’s hover says them', async () => {
    yearsFit = false
    quantumHead(120)

    const year = document.querySelector('.q-year')!
    expect(year.classList.contains('dropped')).toBe(true)
    expect(year.textContent).toBe('(2021–2023)')
    expect(await hoverTooltip(screen.getByText('Season 1'))).toBe('Season 1 (2021–2023)')
  })
})
