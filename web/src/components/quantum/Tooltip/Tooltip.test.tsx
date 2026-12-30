// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Button, IconButton } from '../Button/Button.js'
import { Tip } from './Tip.js'
import { TOOLTIP_DELAY_MS, useTooltip } from './useTooltip.js'
import { useRef, type FocusEventHandler, type PointerEventHandler } from 'react'

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const tooltip = () => screen.queryByRole('tooltip')
const wait = async (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))

describe('Tooltip (11.19): the Button family’s own hover text', () => {
  it('replaces the native title: the attribute is gone, the text is the tooltip’s', () => {
    render(<Button title="Explains itself">Go</Button>)

    expect(screen.getByRole('button').hasAttribute('title')).toBe(false)
  })

  it('opens after about half a native delay on hover, and closes as the pointer leaves', async () => {
    render(<Button title="Explains itself">Go</Button>)
    const button = screen.getByRole('button')

    fireEvent.pointerEnter(button, { pointerType: 'mouse' })
    await wait(TOOLTIP_DELAY_MS - 50)
    expect(tooltip()).toBeNull()
    await wait(100)
    expect(tooltip()?.textContent).toBe('Explains itself')

    fireEvent.pointerLeave(button)
    await wait(20)
    expect(tooltip()).toBeNull()
  })

  it('opens for keyboard focus too, and Esc closes it', async () => {
    render(<Button title="Explains itself">Go</Button>)

    act(() => screen.getByRole('button').focus())
    await wait(TOOLTIP_DELAY_MS + 50)
    expect(tooltip()?.textContent).toBe('Explains itself')

    fireEvent.keyDown(document, { key: 'Escape' })
    await wait(20)
    expect(tooltip()).toBeNull()
  })

  it('opens on a disabled button, whose title says why it is disabled', async () => {
    render(
      <Button disabled title="Nothing to add">
        Add
      </Button>,
    )

    fireEvent.pointerEnter(screen.getByRole('button'), { pointerType: 'mouse' })
    await wait(TOOLTIP_DELAY_MS + 50)

    expect(tooltip()?.textContent).toBe('Nothing to add')
  })

  it('shows nothing for a button with no title', async () => {
    render(<Button>Go</Button>)

    fireEvent.pointerEnter(screen.getByRole('button'), { pointerType: 'mouse' })
    await wait(TOOLTIP_DELAY_MS + 50)

    expect(tooltip()).toBeNull()
  })

  it('does not open while a mouse button is held: a drag passing over is no hover (BL-266)', async () => {
    render(<Button title="Explains itself">Go</Button>)
    const button = screen.getByRole('button')

    fireEvent.pointerEnter(button, { pointerType: 'mouse', buttons: 1 })
    await wait(TOOLTIP_DELAY_MS + 50)
    expect(tooltip()).toBeNull()

    // Let go and come back: an ordinary hover again.
    fireEvent.pointerLeave(button)
    fireEvent.pointerEnter(button, { pointerType: 'mouse', buttons: 0 })
    await wait(TOOLTIP_DELAY_MS + 50)
    expect(tooltip()?.textContent).toBe('Explains itself')
  })

  it('does not open for a touch', async () => {
    render(<Button title="Explains itself">Go</Button>)

    fireEvent.pointerEnter(screen.getByRole('button'), { pointerType: 'touch' })
    await wait(TOOLTIP_DELAY_MS + 50)

    expect(tooltip()).toBeNull()
  })

  it('still describes the button to a screen reader while the tooltip is closed', () => {
    render(<Button title="Explains itself">Go</Button>)

    expect(screen.getByRole('button').getAttribute('aria-description')).toBe('Explains itself')
  })

  it('IconButton: its label is the accessible name and the tooltip, with no native title and no double reading', async () => {
    render(
      <IconButton label="Close">
        <span aria-hidden="true">✕</span>
      </IconButton>,
    )
    const button = screen.getByRole('button', { name: 'Close' })

    expect(button.hasAttribute('title')).toBe(false)
    expect(button.hasAttribute('aria-description')).toBe(false)
    fireEvent.pointerEnter(button, { pointerType: 'mouse' })
    await wait(TOOLTIP_DELAY_MS + 50)
    expect(tooltip()?.textContent).toBe('Close')
  })

  it('IconButton: an explicit title is the tooltip, the label stays the name', async () => {
    render(
      <IconButton label="Info" title="What this key is used for">
        i
      </IconButton>,
    )
    const button = screen.getByRole('button', { name: 'Info' })

    fireEvent.pointerEnter(button, { pointerType: 'mouse' })
    await wait(TOOLTIP_DELAY_MS + 50)
    expect(tooltip()?.textContent).toBe('What this key is used for')
  })
})

describe('Tip (11.20): the same tooltip on any element', () => {
  it('draws the element it is asked for, with its own props, and no native title', async () => {
    const onClick = vi.fn()
    render(
      <Tip as="button" type="button" text="Says more" className="chip" aria-label="Chip" onClick={onClick}>
        ●
      </Tip>,
    )
    const chip = screen.getByRole('button', { name: 'Chip' })

    expect(chip.className).toBe('chip')
    expect(chip.hasAttribute('title')).toBe(false)
    fireEvent.click(chip)
    expect(onClick).toHaveBeenCalledTimes(1)
    fireEvent.pointerEnter(chip, { pointerType: 'mouse' })
    await wait(TOOLTIP_DELAY_MS + 50)
    expect(tooltip()?.textContent).toBe('Says more')
  })

  it('works on a span, and shows nothing without a text', async () => {
    render(
      <>
        <Tip text="On a span" data-testid="a">
          a
        </Tip>
        <Tip text={undefined} data-testid="b">
          b
        </Tip>
      </>,
    )

    fireEvent.pointerEnter(screen.getByTestId('b'), { pointerType: 'mouse' })
    await wait(TOOLTIP_DELAY_MS + 50)
    expect(tooltip()).toBeNull()

    fireEvent.pointerEnter(screen.getByTestId('a'), { pointerType: 'mouse' })
    await wait(TOOLTIP_DELAY_MS + 50)
    expect(tooltip()?.textContent).toBe('On a span')
  })

  it('gives a control its tooltip as a description when asked', () => {
    render(
      <Tip as="button" text="Delete this empty group: it holds no items" aria-label="Delete this empty group" describe>
        x
      </Tip>,
    )

    expect(screen.getByRole('button').getAttribute('aria-description')).toBe('Delete this empty group: it holds no items')
  })

  it('whenClipped: opens only for text that is cut off, not for a name that fits', async () => {
    const size = (element: HTMLElement, scroll: number, client: number) => {
      Object.defineProperty(element, 'scrollWidth', { configurable: true, value: scroll })
      Object.defineProperty(element, 'clientWidth', { configurable: true, value: client })
    }
    render(
      <>
        <Tip text="A very long name indeed" whenClipped data-testid="long">
          A very lo…
        </Tip>
        <Tip text="Short" whenClipped data-testid="short">
          Short
        </Tip>
      </>,
    )
    size(screen.getByTestId('long'), 300, 100)
    size(screen.getByTestId('short'), 100, 100)

    fireEvent.pointerEnter(screen.getByTestId('short'), { pointerType: 'mouse' })
    await wait(TOOLTIP_DELAY_MS + 50)
    expect(tooltip()).toBeNull()

    fireEvent.pointerEnter(screen.getByTestId('long'), { pointerType: 'mouse' })
    await wait(TOOLTIP_DELAY_MS + 50)
    expect(tooltip()?.textContent).toBe('A very long name indeed')
  })

  it('one at a time: over a Tip inside a Tip, the inner one’s text shows and the outer’s does not', async () => {
    render(
      <Tip text="Outer" data-testid="outer">
        <Tip text="Inner" data-testid="inner">
          x
        </Tip>
      </Tip>,
    )

    fireEvent.pointerEnter(screen.getByTestId('inner'), { pointerType: 'mouse' })
    await wait(TOOLTIP_DELAY_MS + 50)

    expect(screen.getAllByRole('tooltip').map((node) => node.textContent)).toEqual(['Inner'])
  })
})

describe('Tip on a label (38.8b, H-022): a checkbox row with a tooltip', () => {
  it('draws a label, shows its text on hover, and leaves the box inside as the control', async () => {
    render(
      <Tip as="label" text="About the box">
        <input type="checkbox" />
        The box
      </Tip>,
    )
    const label = screen.getByText('The box')
    expect(label.tagName).toBe('LABEL')
    expect(screen.getByRole('checkbox', { name: 'The box' })).toBeTruthy()

    fireEvent.pointerEnter(label, { pointerType: 'mouse' })
    await wait(TOOLTIP_DELAY_MS + 50)

    expect(tooltip()?.textContent).toBe('About the box')
  })

  it('shows it when the box inside takes keyboard focus: the label asks its control, which is the focused element', async () => {
    render(
      <Tip as="label" text="About the box">
        <input type="checkbox" />
        The box
      </Tip>,
    )
    const box = screen.getByRole('checkbox') as HTMLInputElement
    // jsdom cannot tell keyboard focus from a mouse press's; a real browser says :focus-visible of the box, never of its label.
    const matches = box.matches.bind(box)
    box.matches = (selector: string) => selector === ':focus-visible' || matches(selector)

    act(() => box.focus())
    await wait(TOOLTIP_DELAY_MS + 50)

    expect(tooltip()?.textContent).toBe('About the box')
  })

  it('stays quiet when the box took focus from a mouse press, as the other Tips do', async () => {
    render(
      <Tip as="label" text="About the box">
        <input type="checkbox" />
        The box
      </Tip>,
    )

    act(() => screen.getByRole('checkbox').focus())
    await wait(TOOLTIP_DELAY_MS + 50)

    expect(tooltip()).toBeNull()
  })
})

describe('a tooltip drawn against another element than the one the pointer or focus is on (H-024: My Lists’ time)', () => {
  function Cluster() {
    const anchor = useRef<HTMLSpanElement>(null)
    const tip = useTooltip('35h left', { mono: true, placement: 'top-end', anchorTo: () => anchor.current })
    const { onFocus, onPointerEnter } = tip.props<{ onFocus?: FocusEventHandler<HTMLElement>; onPointerEnter?: PointerEventHandler<HTMLElement> }>({})

    return (
      <button type="button" onFocus={onFocus}>
        <span data-testid="title">Title</span>
        <span data-testid="anchor" ref={anchor} onPointerEnter={onPointerEnter}>
          41%
        </span>
        {tip.node}
      </button>
    )
  }

  it('is set in mono type, and describes the anchor, not the element hovered', async () => {
    render(<Cluster />)
    const anchor = screen.getByTestId('anchor')

    fireEvent.pointerEnter(anchor, { pointerType: 'mouse' })
    await wait(TOOLTIP_DELAY_MS + 50)

    expect(tooltip()?.classList.contains('mono')).toBe(true)
    expect(anchor.getAttribute('aria-describedby')).toBe(tooltip()!.id)
    expect(screen.getByRole('button').hasAttribute('aria-describedby')).toBe(false)
  })

  it('ends when the pointer leaves the element it started on', async () => {
    render(<Cluster />)
    const anchor = screen.getByTestId('anchor')

    fireEvent.pointerEnter(anchor, { pointerType: 'mouse' })
    await wait(TOOLTIP_DELAY_MS + 50)
    fireEvent.pointerLeave(anchor)
    await wait(20)

    expect(tooltip()).toBeNull()
  })

  it('on keyboard focus of the button, draws against the anchor at once and ends on blur of the button', async () => {
    render(<Cluster />)
    const button = screen.getByRole('button')
    // jsdom cannot tell keyboard focus from a mouse press's (what it says depends on the tests that ran before); say it is the keyboard's.
    const matches = button.matches.bind(button)
    button.matches = (selector: string) => selector === ':focus-visible' || matches(selector)

    act(() => button.focus())
    await wait(TOOLTIP_DELAY_MS + 50)
    expect(tooltip()?.textContent).toBe('35h left')
    expect(screen.getByTestId('anchor').getAttribute('aria-describedby')).toBe(tooltip()!.id)

    act(() => button.blur())
    await wait(20)
    expect(tooltip()).toBeNull()
  })
})
