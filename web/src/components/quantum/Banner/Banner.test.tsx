// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { Banner } from './Banner.js'
import { ThemeContext } from '../DocumentTheme/ThemeContext.js'

afterEach(cleanup)

describe('Banner', () => {
  it('renders its sentence content', () => {
    render(
      <Banner onDismiss={vi.fn()} dismissLabel="Dismiss">
        <span>2 lists have updates available</span>
      </Banner>,
    )

    expect(screen.getByText('2 lists have updates available')).not.toBeNull()
  })

  it('dismisses on its own action, and nothing else', () => {
    const onDismiss = vi.fn()
    render(
      <Banner onDismiss={onDismiss} dismissLabel="Dismiss">
        <span>News</span>
      </Banner>,
    )

    screen.getByRole('button', { name: 'Dismiss' }).click()
    expect(onDismiss).toHaveBeenCalledOnce()
  })

  it('can offer its action as a secondary button instead of a ghost one', () => {
    render(
      <Banner onDismiss={vi.fn()} dismissLabel="Mark all seen" actionVariant="secondary">
        <span>2 new items</span>
      </Banner>,
    )

    const button = screen.getByRole('button', { name: 'Mark all seen' })
    expect(button.classList.contains('ghost')).toBe(false)
  })

  it('offers a ghost button unless told otherwise', () => {
    render(
      <Banner onDismiss={vi.fn()} dismissLabel="Dismiss">
        <span>News</span>
      </Banner>,
    )

    expect(screen.getByRole('button', { name: 'Dismiss' }).classList.contains('ghost')).toBe(true)
  })

  it('can carry a second action beside Dismiss, and each does its own thing', () => {
    const onDismiss = vi.fn()
    const onAct = vi.fn()
    render(
      <Banner onDismiss={onDismiss} dismissLabel="Dismiss" action={{ label: 'Update List', onClick: onAct }}>
        <span>2 new items</span>
      </Banner>,
    )

    screen.getByRole('button', { name: 'Update List' }).click()
    expect(onAct).toHaveBeenCalledOnce()
    expect(onDismiss).not.toHaveBeenCalled()

    screen.getByRole('button', { name: 'Dismiss' }).click()
    expect(onDismiss).toHaveBeenCalledOnce()
  })

  it('locks that action while it is busy', () => {
    render(
      <Banner onDismiss={vi.fn()} dismissLabel="Dismiss" action={{ label: 'Update List', onClick: vi.fn(), busy: true }}>
        <span>2 new items</span>
      </Banner>,
    )

    expect((screen.getByRole('button', { name: /Update List|Updating/ }) as HTMLButtonElement).disabled).toBe(true)
  })
})

/** Task 71.7 (M-013, the Band card): every button in a Moebius band is secondary; the other themes keep their ghost Dismiss. */
describe('Banner in Moebius', () => {
  it.each([
    ['moebius', false],
    ['quantum', true],
  ] as const)('%s: Dismiss is ghost: %s', (theme, ghost) => {
    render(
      <ThemeContext.Provider value={theme}>
        <Banner onDismiss={vi.fn()} dismissLabel="Dismiss">
          <span>News</span>
        </Banner>
      </ThemeContext.Provider>,
    )

    expect(screen.getByRole('button', { name: 'Dismiss' }).classList.contains('ghost')).toBe(ghost)
  })
})
