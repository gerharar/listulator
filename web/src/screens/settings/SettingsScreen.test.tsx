// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useEffect } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { PreferencesStore } from '../../lib/preferences/store.js'
import { SKINS } from '../../lib/preferences/skin.js'
import { EXZED_SKINS, type ExzedSkin } from '../../lib/preferences/exzedSkins.js'
import type { Theme } from '../../lib/preferences/theme.js'
import { setActiveLanguage } from '../../locale/index.js'
import { hoverTooltip } from '../../components/quantum/Tooltip/hoverTooltip.js'
import { LanguageProvider } from '../../locale/LanguageProvider.js'
import { LayerStackProvider, useLayerStack } from '../../components/quantum/layerStack/LayerStackContext.js'
import { LiveRegionProvider } from '../../components/quantum/LiveRegion/LiveRegion.js'
import { OverlayManagerProvider } from '../../components/quantum/overlay/OverlayManagerContext.js'
import { MotionProvider } from '../../components/quantum/Motion/MotionContext.js'
import { GroupLineProvider, GroupTriangle } from '../../components/quantum/GroupTriangle/GroupTriangle.js'
import { SpectrumBorderProvider } from '../../components/quantum/DocumentTheme/SpectrumBorderSetting.js'
import { PeekProvider } from '../../components/quantum/Home/PeekSetting.js'
import { TimeLeftProvider } from '../../components/quantum/Home/TimeLeftSetting.js'
import { AutoCheckProvider } from '../../components/quantum/Home/AutoCheckSetting.js'
import { de } from '../../locale/de.js'
import { en } from '../../locale/en.js'
import { ru } from '../../locale/ru.js'
import { DEFAULT_MOEBIUS_OPTIONS } from '../../lib/preferences/moebiusOptions.js'
import { MoebiusOptionsProvider } from '../../components/quantum/DocumentTheme/MoebiusOptions.js'
import type { MoebiusSkin } from '../../lib/preferences/moebiusSkins.js'
import { SettingsScreen } from './SettingsScreen.js'

const tauriWindow = vi.hoisted(() => ({
  fullscreen: false,
  setFullscreen: vi.fn(async (on: boolean) => {
    tauriWindow.fullscreen = on
  }),
}))

vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    isFullscreen: async () => tauriWindow.fullscreen,
    setFullscreen: tauriWindow.setFullscreen,
    onResized: async () => () => {},
  }),
}))

vi.mock('../../lib/config/localConfig.js', () => ({
  getLocalSettings: vi.fn(async () => ({})),
  updateLocalSettings: vi.fn(async () => {}),
}))

function fakeStore(): PreferencesStore & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    get: vi.fn(async (key: string) => data.get(key)),
    set: vi.fn(async (key: string, value: string) => {
      data.set(key, value)
    }),
  }
}

let store = fakeStore()

beforeEach(() => {
  store = fakeStore()
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})

afterEach(() => {
  cleanup()
  setActiveLanguage('en')
  vi.unstubAllGlobals()
})

function StackReader() {
  const { stack } = useLayerStack()
  return <span data-testid="stack">{stack.map((layer) => layer.kind).join(',')}</span>
}

/** The (?) that follows a setting's checkbox: its next focusable sibling in the same line (H-031). */
function helpAfter(checkbox: HTMLElement): HTMLElement {
  const line = checkbox.closest('label')!.parentElement!
  return line.querySelector('button')!
}

/** The labels of the page's checkboxes except the one in the Updates section (58.8): the Screen group's own order is what these tests are about. */
function screenBoxes(): (string | null | undefined)[] {
  return screen
    .getAllByRole('checkbox')
    .filter((entry) => entry.closest('section')?.querySelector('.q-kicker')?.textContent !== en.quantum.settings.updates)
    .map((entry) => entry.closest('label')?.textContent)
}

function renderSettings(
  options: { skin?: 'dark-blue' | 'light-bone'; theme?: Theme; canChooseExzed?: boolean; exzedSkin?: ExzedSkin; moebiusSkin?: MoebiusSkin; reducedSetting?: boolean; markOpenGroups?: boolean; showTimeLeft?: boolean; autoCheck?: boolean; spectrumBorder?: boolean; peekBackground?: boolean } = {},
) {
  const onSkinChange = vi.fn()
  const onThemeChange = vi.fn()
  const onExzedSkinChange = vi.fn()
  const onMoebiusSkinChange = vi.fn()
  const view = render(
    <LiveRegionProvider>
      <OverlayManagerProvider>
        <MotionProvider initialReducedSetting={options.reducedSetting} store={store}>
          <GroupLineProvider on={options.markOpenGroups ?? false} store={store}>
            <TimeLeftProvider on={options.showTimeLeft ?? false} store={store}>
              <AutoCheckProvider on={options.autoCheck ?? true} store={store}>
              <SpectrumBorderProvider on={options.spectrumBorder ?? true} store={store}>
              <PeekProvider on={options.peekBackground ?? true} store={store}>
              <MoebiusOptionsProvider initial={DEFAULT_MOEBIUS_OPTIONS} store={store}>
              <LanguageProvider>
                <LayerStackProvider home={{ id: 'home', kind: 'home', tabLabel: 'Home', content: '/' }}>
                  <StackReader />
                  {/* A group head's triangle, as a list's would be: it must follow the checkbox at once. */}
                  <div data-testid="a-group-head">
                    <GroupTriangle />
                  </div>
                  <SettingsScreen
                    skin={options.skin ?? 'dark-blue'}
                    onSkinChange={onSkinChange}
                    theme={options.theme ?? 'quantum'}
                    canChooseExzed={options.canChooseExzed ?? true}
                    onThemeChange={onThemeChange}
                    exzedSkin={options.exzedSkin ?? 'exzed-1d'}
                    onExzedSkinChange={onExzedSkinChange}
                    moebiusSkin={options.moebiusSkin ?? 'moebius-01'}
                    onMoebiusSkinChange={onMoebiusSkinChange}
                    store={store}
                  />
                </LayerStackProvider>
              </LanguageProvider>
              </MoebiusOptionsProvider>
              </PeekProvider>
              </SpectrumBorderProvider>
              </AutoCheckProvider>
            </TimeLeftProvider>
          </GroupLineProvider>
        </MotionProvider>
      </OverlayManagerProvider>
    </LiveRegionProvider>,
  )
  return { ...view, onSkinChange, onThemeChange, onExzedSkinChange, onMoebiusSkinChange }
}

const pressed = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed')

describe('SettingsScreen', () => {
  it('lights Quantum while it is the theme and the others not', () => {
    renderSettings()

    expect(pressed('Quantum')).toBe('true')
    expect(pressed('eX-Zed')).toBe('false')
    expect(screen.queryByRole('button', { name: 'Modernist' })).toBeNull()
  })

  it('lights Moebius instead when it is the theme', () => {
    renderSettings({ theme: 'moebius' })

    expect([pressed('Quantum'), pressed('eX-Zed'), pressed('Moebius')]).toEqual(['false', 'false', 'true'])
  })

  it('lights eX-Zed instead when it is the theme', () => {
    renderSettings({ theme: 'exzed' })

    expect(pressed('eX-Zed')).toBe('true')
    expect(pressed('Quantum')).toBe('false')
  })

  it('picking eX-Zed switches the theme and announces it; picking the theme that is already lit does nothing', async () => {
    const { onThemeChange, container } = renderSettings()

    act(() => screen.getByRole('button', { name: 'Quantum' }).click())
    expect(onThemeChange).not.toHaveBeenCalled()

    act(() => screen.getByRole('button', { name: 'eX-Zed' }).click())

    expect(onThemeChange).toHaveBeenCalledExactlyOnceWith('exzed')
    await waitFor(() => {
      expect(container.querySelector('.q-live')?.textContent).toBe('Switched to the eX-Zed theme')
    })
  })

  it('picking Quantum from eX-Zed switches back and announces it', async () => {
    const { onThemeChange, container } = renderSettings({ theme: 'exzed' })

    act(() => screen.getByRole('button', { name: 'Quantum' }).click())

    expect(onThemeChange).toHaveBeenCalledExactlyOnceWith('quantum')
    await waitFor(() => {
      expect(container.querySelector('.q-live')?.textContent).toBe('Switched to the Quantum theme')
    })
  })

  it('lists the six skins and lights the current one', () => {
    renderSettings({ skin: 'light-bone' })

    for (const label of ['Destiny', 'Jupiter', 'Deluge', 'Romans', 'Jouhou', 'Breach']) {
      expect(screen.getByRole('button', { name: label })).not.toBeNull()
    }
    expect(pressed('Jouhou')).toBe('true')
    expect(pressed('Deluge')).toBe('false')
  })

  it('marks each skin with its own hexagon, the same mark as the header skin menu', () => {
    const { container } = renderSettings()

    const hexes = [...container.querySelectorAll('.q-chip.skin .q-hex')]
    expect(hexes.map((hex) => hex.getAttribute('data-theme'))).toEqual([...SKINS])
    expect(hexes.every((hex) => hex.classList.contains('sm'))).toBe(true)
    expect(container.querySelector('.q-swatch-sq')).toBeNull()
  })

  it('picking a skin applies it and announces it in the live region', async () => {
    const { onSkinChange, container } = renderSettings()

    act(() => screen.getByRole('button', { name: 'Romans' }).click())

    expect(onSkinChange).toHaveBeenCalledExactlyOnceWith('dark-violet')
    await waitFor(() => {
      expect(container.querySelector('.q-live')?.textContent).toBe('Switched to the Romans skin')
    })
  })

  it('on a touch-only device offers Quantum and Moebius but not eX-Zed, which needs a mouse', () => {
    renderSettings({ canChooseExzed: false })

    expect(screen.getByRole('button', { name: 'Quantum' })).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Moebius' })).not.toBeNull()
    expect(screen.queryByRole('button', { name: 'eX-Zed' })).toBeNull()
    for (const name of ['Destiny', 'Jupiter', 'Deluge', 'Romans', 'Jouhou', 'Breach']) expect(screen.getByRole('button', { name })).not.toBeNull()
  })

  it('where a fine pointer is there, offers all three themes under the kicker', () => {
    renderSettings()

    expect(screen.getByText('Theme')).not.toBeNull()
    for (const name of ['Quantum', 'eX-Zed', 'Moebius']) expect(screen.getByRole('button', { name })).not.toBeNull()
  })

  it('under Quantum shows no eX-Zed skin: the SKIN row is the six Quantum skins only', () => {
    renderSettings()

    for (const name of ['Lode', 'Focal', 'Glemt', 'Xen', 'Ikigai', 'Lotus']) expect(screen.queryByRole('button', { name })).toBeNull()
  })

  it('under eX-Zed lists its six skins by name, without the number, and none of Quantum’s', () => {
    renderSettings({ theme: 'exzed', exzedSkin: 'exzed-1c' })

    for (const name of ['Lode', 'Focal', 'Glemt', 'Xen', 'Ikigai', 'Lotus']) expect(screen.getByRole('button', { name })).not.toBeNull()
    expect(pressed('Xen')).toBe('true')
    expect(pressed('Lode')).toBe('false')
    for (const name of ['Destiny', 'Jupiter', 'Deluge', 'Romans', 'Jouhou', 'Breach']) expect(screen.queryByRole('button', { name })).toBeNull()
    expect(document.querySelectorAll('.q-chip.skin')).toHaveLength(6)
  })

  it('marks each eX-Zed skin with its own half-bucket swatch (the skin’s key, so the page draws that skin, not the active one), and no hexagon', () => {
    const { container } = renderSettings({ theme: 'exzed' })

    const swatches = [...container.querySelectorAll('.q-chip.skin .q-zx-swatch')]
    expect(swatches.map((swatch) => swatch.getAttribute('data-theme'))).toEqual([...EXZED_SKINS])
    expect(container.querySelector('.q-chip.skin .q-hex')).toBeNull()
  })

  it('picking an eX-Zed skin applies it to eX-Zed’s own key and announces it; Quantum’s skin handler is not called', async () => {
    const { onExzedSkinChange, onSkinChange, container } = renderSettings({ theme: 'exzed' })

    act(() => screen.getByRole('button', { name: 'Lotus' }).click())

    expect(onExzedSkinChange).toHaveBeenCalledExactlyOnceWith('exzed-1l')
    expect(onSkinChange).not.toHaveBeenCalled()
    await waitFor(() => {
      expect(container.querySelector('.q-live')?.textContent).toBe('Switched to the Lotus skin')
    })
  })

  it('announces a theme switch in Russian and German, with the theme’s name as it is, and no « »', async () => {
    const russian = renderSettings()
    act(() => screen.getByRole('button', { name: 'Русский' }).click())
    act(() => screen.getByRole('button', { name: 'eX-Zed' }).click())
    await waitFor(() => expect(russian.container.querySelector('.q-live')?.textContent).toBe('Тему заменили: eX-Zed'))
    cleanup()

    const german = renderSettings()
    act(() => screen.getByRole('button', { name: 'Deutsch' }).click())
    act(() => screen.getByRole('button', { name: 'eX-Zed' }).click())
    await waitFor(() => expect(german.container.querySelector('.q-live')?.textContent).toBe('Thema gewechselt: eX-Zed.'))
    expect(ru.quantum.settings.themeChanged('x')).not.toMatch(/[«»]/)
  })

  it('offers no choice of motion style, only Reduce motion (Fast push removed, F14)', () => {
    renderSettings()

    expect(screen.queryByRole('button', { name: /Drum carousel|Fast push/ })).toBeNull()
    expect(screen.getByRole('checkbox', { name: /Reduce animation motion/ })).toBeTruthy()
  })

  it('the reduce-motion box starts ticked when the system asks for less, and unticking persists a no', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }))
    renderSettings()
    const box = screen.getByRole('checkbox', { name: /Reduce animation motion/ }) as HTMLInputElement
    expect(box.checked).toBe(true)

    act(() => box.click())

    expect(box.checked).toBe(false)
    expect(store.data.get('reducedMotion')).toBe('false')
  })

  it('ticking the reduce-motion box persists a yes', () => {
    renderSettings()
    const box = screen.getByRole('checkbox', { name: /Reduce animation motion/ }) as HTMLInputElement
    expect(box.checked).toBe(false)

    act(() => box.click())

    expect(box.checked).toBe(true)
    expect(store.data.get('reducedMotion')).toBe('true')
  })

  it('offers the three languages by their own names, lit on English by default', () => {
    renderSettings()

    expect(pressed('English')).toBe('true')
    expect(screen.getByRole('button', { name: 'Русский' })).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Deutsch' })).not.toBeNull()
  })

  it('switching to Русский changes Settings’ own copy at once, and persists the language', () => {
    renderSettings()
    expect(screen.getByRole('heading', { name: 'Settings' })).not.toBeNull()

    act(() => screen.getByRole('button', { name: 'Русский' }).click())

    expect(screen.getByRole('heading', { name: 'Настройки' })).not.toBeNull()
    expect(screen.queryByRole('heading', { name: 'Settings' })).toBeNull()
    expect(pressed('Русский')).toBe('true')
    expect(store.data.get('language')).toBe('ru')
  })

  it('switching to Deutsch changes Settings’ own copy too', () => {
    renderSettings()

    act(() => screen.getByRole('button', { name: 'Deutsch' }).click())

    expect(screen.getByRole('heading', { name: 'Einstellungen' })).not.toBeNull()
    expect(store.data.get('language')).toBe('de')
  })

  it('has no API keys section in the browser build', () => {
    renderSettings()

    expect(screen.queryByText('API keys')).toBeNull()
  })

  it('names the group Screen, with no Fullscreen box outside the desktop app (17.7)', () => {
    renderSettings()

    expect(screen.getByText('Screen')).not.toBeNull()
    expect(screen.queryByText('Motion')).toBeNull()
    expect(screen.queryByRole('checkbox', { name: 'Fullscreen' })).toBeNull()
    expect(screen.getByRole('checkbox', { name: 'Reduce animation motion' })).not.toBeNull()
  })

  it('in the desktop app, has Fullscreen above Reduce animation motion, showing and setting the window (17.7)', async () => {
    Object.assign(window, { __TAURI_INTERNALS__: {} })
    tauriWindow.fullscreen = true
    tauriWindow.setFullscreen.mockClear()
    try {
      renderSettings()

      const box = screen.getByRole('checkbox', { name: 'Fullscreen' }) as HTMLInputElement
      const boxes = screen.getAllByRole('checkbox').map((entry) => entry.closest('label')?.textContent)
      expect(boxes.indexOf('Fullscreen')).toBe(boxes.indexOf('Reduce animation motion') - 1)
      // A launch restored into full screen shows ticked.
      await waitFor(() => expect(box.checked).toBe(true))

      act(() => box.click())

      expect(tauriWindow.setFullscreen).toHaveBeenCalledWith(false)
      await waitFor(() => expect(box.checked).toBe(false))
    } finally {
      delete (window as unknown as Record<string, unknown>)['__TAURI_INTERNALS__']
      tauriWindow.fullscreen = false
    }
  })

  it('has the API keys section in the desktop app', async () => {
    Object.assign(window, { __TAURI_INTERNALS__: {} })
    try {
      renderSettings()

      expect(await screen.findByText('API keys')).not.toBeNull()
    } finally {
      delete (window as unknown as Record<string, unknown>)['__TAURI_INTERNALS__']
    }
  })

  it('Close pops the Settings layer', () => {
    function PushSettings() {
      const { push } = useLayerStack()
      useEffect(() => {
        push({ id: 'settings', kind: 'settings', tabLabel: 'Settings', content: '' })
      }, [push])
      return null
    }
    render(
      <LiveRegionProvider>
        <MotionProvider initialReducedSetting={undefined} store={store}>
          <LanguageProvider>
            <LayerStackProvider home={{ id: 'home', kind: 'home', tabLabel: 'Home', content: '/' }}>
              <PushSettings />
              <StackReader />
              <SettingsScreen skin="dark-blue" onSkinChange={vi.fn()} theme="quantum" canChooseExzed onThemeChange={vi.fn()} exzedSkin="exzed-1d" onExzedSkinChange={vi.fn()} moebiusSkin="moebius-01" onMoebiusSkinChange={vi.fn()} store={store} />
            </LayerStackProvider>
          </LanguageProvider>
        </MotionProvider>
      </LiveRegionProvider>,
    )
    expect(screen.getByTestId('stack').textContent).toBe('home,settings')

    act(() => screen.getByRole('button', { name: 'Close' }).click())

    expect(screen.getByTestId('stack').textContent).toBe('home')
  })
})

/** H-022 as a setting (canvas, owner 2026-10-28): Settings → Screen, after Fullscreen and Reduce animation motion, on every platform. */
describe('SettingsScreen: Mark open and closed groups (H-022)', () => {
  const label = en.quantum.settings.markOpenGroups
  const box = () => screen.getByRole('checkbox', { name: label }) as HTMLInputElement
  const head = () => screen.getByTestId('a-group-head')

  it('is the box after Reduce animation motion, in a browser too, and unticked by default', () => {
    renderSettings()

    const boxes = screenBoxes()
    expect(boxes).toEqual([en.quantum.settings.reduceMotion, label, en.quantum.settings.showTimeLeft, en.quantum.settings.peekBackground])
    expect(box().checked).toBe(false)
    expect(head().querySelector('.q-chev svg.q-chev-tri')).not.toBeNull()
    expect(head().querySelector('.q-chev-rule')).toBeNull()
  })

  it('starts ticked when the setting is on, and the group heads draw the line', () => {
    renderSettings({ markOpenGroups: true })

    expect(box().checked).toBe(true)
    expect(head().querySelector('.q-chev-rule')).not.toBeNull()
  })

  it('ticking turns the lines on at once and persists a yes; unticking turns them off and persists a no', async () => {
    renderSettings()

    act(() => box().click())

    expect(box().checked).toBe(true)
    expect(head().querySelector('.q-chev-rule')).not.toBeNull()
    await waitFor(() => expect(store.data.get('markOpenGroups')).toBe('true'))

    act(() => box().click())

    expect(box().checked).toBe(false)
    expect(head().querySelector('.q-chev svg.q-chev-tri')).not.toBeNull()
    expect(head().querySelector('.q-chev-rule')).toBeNull()
    await waitFor(() => expect(store.data.get('markOpenGroups')).toBe('false'))
  })

  it.each([
    ['Русский', ru.quantum.settings.markOpenGroups],
    ['Deutsch', de.quantum.settings.markOpenGroups],
  ])('is named in %s in its own words', (language, translated) => {
    renderSettings()

    act(() => screen.getByRole('button', { name: language }).click())

    expect(translated).not.toBe(label)
    expect(screen.getByRole('checkbox', { name: translated })).toBeTruthy()
  })

  it('has no hover tooltip on its label any more: the explanation is behind its (?) (H-031)', async () => {
    renderSettings()

    expect(await hoverTooltip(box().closest('label')!)).toBeNull()
  })

  it('has a (?) right after its box in Tab order, named About <label>, which opens the label and the canvas wording on a click (H-031)', () => {
    renderSettings()

    expect(helpAfter(box()).getAttribute('aria-label')).toBe(`About ${label}`)
    expect(screen.queryByRole('dialog')).toBeNull()

    act(() => helpAfter(box()).click())

    const dialog = screen.getByRole('dialog')
    expect(dialog.querySelector('strong')?.textContent).toBe(label)
    expect(dialog.textContent).toContain(en.quantum.settings.markOpenGroupsTip)
  })

  it('gives a screen reader the same words as the box’s description, and the name stays the label', () => {
    renderSettings()

    expect(box().getAttribute('aria-description')).toBe(en.quantum.settings.markOpenGroupsTip)
    expect(screen.getByRole('checkbox', { name: label })).toBeTruthy()
  })

  it.each([
    ['Русский', ru.quantum.settings.markOpenGroups, ru.quantum.settings.markOpenGroupsTip, ru.quantum.settings.aboutLabel],
    ['Deutsch', de.quantum.settings.markOpenGroups, de.quantum.settings.markOpenGroupsTip, de.quantum.settings.aboutLabel],
  ])('has its (?) in %s too, named and explained in its own words', (language, translatedLabel, translatedTip, about) => {
    renderSettings()
    act(() => screen.getByRole('button', { name: language }).click())

    expect(translatedTip).not.toBe(en.quantum.settings.markOpenGroupsTip)
    const checkbox = screen.getByRole('checkbox', { name: translatedLabel })
    expect(helpAfter(checkbox).getAttribute('aria-label')).toBe(about(translatedLabel))
    expect(about(translatedLabel)).not.toBe(`About ${translatedLabel}`)

    act(() => helpAfter(checkbox).click())

    expect(screen.getByRole('dialog').textContent).toContain(translatedTip)
  })
})

/** H-054, item 6 (task 67.4): Settings → Screen, last, on by default. */
describe('SettingsScreen: Peek at the background (H-054)', () => {
  const label = en.quantum.settings.peekBackground
  const box = () => screen.getByRole('checkbox', { name: label }) as HTMLInputElement

  it('is worded as the design has it', () => {
    expect(label).toBe('Peek at the background')
    expect(en.quantum.settings.peekBackgroundTip).toBe('Hold the right mouse button on the background to hide everything in front of it')
  })

  it('is the last box of Screen, ticked by default', () => {
    renderSettings()

    expect(screenBoxes().at(-1)).toBe(label)
    expect(box().checked).toBe(true)
  })

  it('unticking persists a no and ticking a yes, under the key peekBackground', async () => {
    renderSettings()

    act(() => box().click())
    expect(box().checked).toBe(false)
    await waitFor(() => expect(store.data.get('peekBackground')).toBe('false'))

    act(() => box().click())
    await waitFor(() => expect(store.data.get('peekBackground')).toBe('true'))
  })

  it('has its words behind its (?), and as the box’s description', () => {
    renderSettings()

    expect(box().getAttribute('aria-description')).toBe(en.quantum.settings.peekBackgroundTip)
    act(() => helpAfter(box()).click())
    expect(screen.getByRole('dialog').textContent).toContain(en.quantum.settings.peekBackgroundTip)
  })

  it.each([
    ['Русский', ru.quantum.settings],
    ['Deutsch', de.quantum.settings],
  ])('is named and explained in %s in its own words', (language, words) => {
    renderSettings()
    act(() => screen.getByRole('button', { name: language }).click())

    expect(words.peekBackground).not.toBe(label)
    expect(words.peekBackgroundTip).not.toBe(en.quantum.settings.peekBackgroundTip)
    expect(words.peekBackgroundTip).not.toMatch(/[.«»]$|«|»/)
    expect(screen.getByRole('checkbox', { name: words.peekBackground })).toBeTruthy()
  })
})

/** H-024 (canvas, owner 2026-10-31): Settings → Screen, after "Enhance group arrows". Its effect on My Lists is task 44.4's. */
describe('SettingsScreen: Show time left in My Lists (H-024)', () => {
  const label = en.quantum.settings.showTimeLeft
  const box = () => screen.getByRole('checkbox', { name: label }) as HTMLInputElement

  it('is worded as the canvas has it', () => {
    expect(label).toBe('Show time left in My Lists')
    expect(en.quantum.settings.showTimeLeftTip).toBe(
      "Time left is often estimated or still being looked up; off, it shows when you point at a list's progress",
    )
  })

  it('comes after Enhance group arrows, in a browser too, and unticked by default', () => {
    renderSettings()

    const boxes = screenBoxes()
    expect(boxes.indexOf(label)).toBe(boxes.indexOf(en.quantum.settings.markOpenGroups) + 1)
    expect(box().checked).toBe(false)
  })

  it('starts ticked when the setting is on', () => {
    renderSettings({ showTimeLeft: true })

    expect(box().checked).toBe(true)
  })

  it('ticking persists a yes and unticking a no, under the key showTimeLeft', async () => {
    renderSettings()

    act(() => box().click())
    expect(box().checked).toBe(true)
    await waitFor(() => expect(store.data.get('showTimeLeft')).toBe('true'))

    act(() => box().click())
    expect(box().checked).toBe(false)
    await waitFor(() => expect(store.data.get('showTimeLeft')).toBe('false'))
  })

  it('has no hover tooltip on its label; its (?) comes right after the box and opens the label and the canvas wording, and the box keeps the words as its description (H-031)', async () => {
    renderSettings()

    expect(await hoverTooltip(box().closest('label')!)).toBeNull()
    expect(box().getAttribute('aria-description')).toBe(en.quantum.settings.showTimeLeftTip)
    expect(helpAfter(box()).getAttribute('aria-label')).toBe(`About ${label}`)

    act(() => helpAfter(box()).click())

    const dialog = screen.getByRole('dialog')
    expect(dialog.querySelector('strong')?.textContent).toBe(label)
    expect(dialog.textContent).toContain(en.quantum.settings.showTimeLeftTip)
  })

  it.each([
    ['Русский', ru.quantum.settings.showTimeLeft, ru.quantum.settings.showTimeLeftTip, ru.quantum.settings.aboutLabel],
    ['Deutsch', de.quantum.settings.showTimeLeft, de.quantum.settings.showTimeLeftTip, de.quantum.settings.aboutLabel],
  ])('is named and explained in %s in its own words, behind its (?)', (language, translatedLabel, translatedTip, about) => {
    renderSettings()
    act(() => screen.getByRole('button', { name: language }).click())

    expect(translatedLabel).not.toBe(label)
    expect(translatedTip).not.toBe(en.quantum.settings.showTimeLeftTip)
    const checkbox = screen.getByRole('checkbox', { name: translatedLabel })
    expect(helpAfter(checkbox).getAttribute('aria-label')).toBe(about(translatedLabel))

    act(() => helpAfter(checkbox).click())

    expect(screen.getByRole('dialog').textContent).toContain(translatedTip)
  })
})

/** H-031: the other Screen boxes have nothing to explain, so no (?); the one on Spectrum border (eX-Zed, THEME) has its own (?) since 57.10 and is under its own describe below. */
describe('SettingsScreen: which options have a (?) (H-031)', () => {
  it('only Enhance group arrows, Show time left in My Lists, Peek at the background and Check my lists at start do, and Tab reaches each right after its box', () => {
    renderSettings()

    const names = screen.getAllByRole('button', { name: /^About / }).map((button) => button.getAttribute('aria-label'))
    expect(names).toEqual([`About ${en.quantum.settings.markOpenGroups}`, `About ${en.quantum.settings.showTimeLeft}`, `About ${en.quantum.settings.peekBackground}`, `About ${en.quantum.settings.autoCheck}`])

    const order = Array.from(document.querySelectorAll<HTMLElement>('input[type="checkbox"], button')).filter((el) => el.closest('.q-settings-sections'))
    for (const name of [en.quantum.settings.markOpenGroups, en.quantum.settings.showTimeLeft, en.quantum.settings.peekBackground, en.quantum.settings.autoCheck]) {
      const at = order.findIndex((el) => el.matches('input') && el.closest('label')?.textContent === name)
      expect(order[at + 1]?.getAttribute('aria-label'), name).toBe(`About ${name}`)
    }
  })
})

describe('SettingsScreen: Show Spectrum border (X-006, eX-Zed only)', () => {
  const label = en.quantum.settings.spectrumBorder
  const box = () => screen.getByRole('checkbox', { name: label }) as HTMLInputElement

  afterEach(() => document.documentElement.removeAttribute('data-border'))

  it('is the first checkbox of the page under eX-Zed, in Theme under the chips (design’s answer 15 of 2026-11-13), and Screen ends with Peek at the background', () => {
    renderSettings({ theme: 'exzed' })

    const boxes = screenBoxes()
    expect(boxes[0]).toBe(label)
    expect(boxes.at(-1)).toBe(en.quantum.settings.peekBackground)
    expect(box().closest('section')?.querySelector('.q-kicker')?.textContent).toBe(en.quantum.settings.theme)
    expect(box().closest('.q-settings-line')?.previousElementSibling?.classList.contains('q-settings-row'), 'directly after the chips: its line, with its (?)').toBe(true)
    expect(label).toBe('Show Spectrum border')
  })

  it('is not there under Quantum, nor on a touch-only device (which draws Quantum): the Screen group is as it was', () => {
    renderSettings({ theme: 'quantum' })

    expect(screen.queryByRole('checkbox', { name: label })).toBeNull()
    expect(screenBoxes().at(-1)).toBe(en.quantum.settings.peekBackground)
  })

  it('is checked by default, and the page has no data-border while it is', () => {
    renderSettings({ theme: 'exzed' })

    expect(box().checked).toBe(true)
    expect(document.documentElement.hasAttribute('data-border')).toBe(false)
  })

  it('turns the border off and on at once: data-border on <html> follows, and the choice is stored', async () => {
    renderSettings({ theme: 'exzed' })

    act(() => box().click())
    expect(box().checked).toBe(false)
    expect(document.documentElement.getAttribute('data-border')).toBe('off')
    await waitFor(() => expect(store.data.get('spectrumBorder')).toBe('false'))

    act(() => box().click())
    expect(box().checked).toBe(true)
    expect(document.documentElement.hasAttribute('data-border')).toBe(false)
    await waitFor(() => expect(store.data.get('spectrumBorder')).toBe('true'))
  })

  it('starts unchecked, with the page already plain, when the stored choice is off', () => {
    renderSettings({ theme: 'exzed', spectrumBorder: false })

    expect(box().checked).toBe(false)
    expect(document.documentElement.getAttribute('data-border')).toBe('off')
  })

  it('says what it does in a (?) after its label (57.10, rule 6, the owner 2026-11-20: the label’s hover tooltip is gone), and as the box’s description for a screen reader', async () => {
    renderSettings({ theme: 'exzed' })

    const help = screen.getByRole('button', { name: `About ${label}` })
    expect(box().closest('label')!.nextElementSibling, 'the (?) follows the label in its line').toBe(help)
    expect(box().closest('.q-settings-line')!.querySelectorAll('label')).toHaveLength(1)
    expect(help.getAttribute('aria-haspopup')).toBe('dialog')
    act(() => help.click())
    const dialog = screen.getByRole('dialog')
    expect(dialog.querySelector('strong')?.textContent).toBe(label)
    expect(dialog.textContent).toContain(en.quantum.settings.spectrumBorderTip)
    expect(box().getAttribute('aria-description')).toBe(en.quantum.settings.spectrumBorderTip)
    expect(en.quantum.settings.spectrumBorderTip).toBe('Above 2560px the app stops growing. You can fill the space around it with classic tape-loading stripes. Off: plain black.')
  })

  it('on Lotus the switch is disabled (the stored choice kept, shown as it is) and says why; on the other five skins it is enabled with the usual tooltip (50.13, design answer 12)', async () => {
    const { unmount } = renderSettings({ theme: 'exzed', exzedSkin: 'exzed-1l', spectrumBorder: false })
    expect(box().disabled).toBe(true)
    expect(box().checked, 'the stored value is kept').toBe(false)
    expect(box().getAttribute('aria-description')).toBe(en.quantum.settings.spectrumBorderLotusTip)
    // Its (?) is not disabled (design's answer 13: "its (?) still works") and says the Lotus words.
    const help = screen.getByRole('button', { name: `About ${label}` }) as HTMLButtonElement
    expect(help.disabled).toBe(false)
    act(() => help.click())
    expect(screen.getByRole('dialog').textContent).toContain(en.quantum.settings.spectrumBorderLotusTip)
    act(() => help.click())
    expect(en.quantum.settings.spectrumBorderLotusTip).toBe("Lotus has no border: its paper runs to the screen's edges.")
    unmount()

    for (const skin of EXZED_SKINS.filter((id) => id !== 'exzed-1l')) {
      const view = renderSettings({ theme: 'exzed', exzedSkin: skin })
      expect(box().disabled, skin).toBe(false)
      expect(box().getAttribute('aria-description'), skin).toBe(en.quantum.settings.spectrumBorderTip)
      view.unmount()
    }
  })

  it('the Lotus tooltip is translated in its own words (drafts for the owner to read; no « » in Russian)', () => {
    expect(ru.quantum.settings.spectrumBorderLotusTip).not.toBe(en.quantum.settings.spectrumBorderLotusTip)
    expect(de.quantum.settings.spectrumBorderLotusTip).not.toBe(en.quantum.settings.spectrumBorderLotusTip)
    expect(ru.quantum.settings.spectrumBorderLotusTip).not.toMatch(/[«»]/)
  })

  it.each([
    ['Русский', ru.quantum.settings.spectrumBorder, ru.quantum.settings.spectrumBorderTip, ru.quantum.settings.aboutLabel],
    ['Deutsch', de.quantum.settings.spectrumBorder, de.quantum.settings.spectrumBorderTip, de.quantum.settings.aboutLabel],
  ])('is named and explained in %s in its own words, behind its (?) (a draft for the owner to read; no « » in Russian)', (language, translatedLabel, translatedTip, about) => {
    renderSettings({ theme: 'exzed' })
    act(() => screen.getByRole('button', { name: language }).click())

    expect(translatedLabel).not.toBe(label)
    expect(translatedTip).not.toBe(en.quantum.settings.spectrumBorderTip)
    expect(`${translatedLabel}${translatedTip}`).not.toMatch(/[«»]/)
    act(() => screen.getByRole('button', { name: about(translatedLabel) }).click())
    expect(screen.getByRole('dialog').textContent).toContain(translatedTip)
  })
})

describe('SettingsScreen: Check my lists for new items at start (58.8)', () => {
  const label = en.quantum.settings.autoCheck
  const box = () => screen.getByRole('checkbox', { name: label }) as HTMLInputElement

  it('is worded in en, ru and de, with no « » in the Russian', () => {
    expect(label).toBe('Check my lists for new items at start')
    expect(ru.quantum.settings.autoCheck).toBe('Проверять мои списки на новые элементы при запуске')
    expect(de.quantum.settings.autoCheck).toBe('Meine Listen beim Start auf neue Einträge prüfen')
    for (const text of [ru.quantum.settings.autoCheck, ru.quantum.settings.autoCheckTip, ru.quantum.settings.updates]) expect(text).not.toMatch(/[«»]/)
  })

  it('is the one box of its own section, Updates, after Screen and before Language, ticked by default', () => {
    renderSettings()

    const section = box().closest('section')!
    expect(section.querySelector('.q-kicker')?.textContent).toBe(en.quantum.settings.updates)
    expect(section.querySelectorAll('input[type="checkbox"]')).toHaveLength(1)
    const kickers = Array.from(document.querySelectorAll('section > .q-kicker')).map((entry) => entry.textContent)
    expect(kickers.indexOf(en.quantum.settings.updates)).toBe(kickers.indexOf(en.quantum.settings.screen) + 1)
    expect(kickers.indexOf(en.quantum.settings.language)).toBe(kickers.indexOf(en.quantum.settings.updates) + 1)
    expect(box().checked).toBe(true)
  })

  it('starts unticked when the setting is off', () => {
    renderSettings({ autoCheck: false })

    expect(box().checked).toBe(false)
  })

  it('unticking persists a no and ticking a yes, under the key updates:auto, and applies at once', async () => {
    renderSettings()

    act(() => box().click())
    expect(box().checked).toBe(false)
    await waitFor(() => expect(store.data.get('updates:auto')).toBe('false'))

    act(() => box().click())
    expect(box().checked).toBe(true)
    await waitFor(() => expect(store.data.get('updates:auto')).toBe('true'))
  })

  it('has its (?) right after the box, opening the label and the explanation, and the box keeps the words as its description (H-031)', async () => {
    renderSettings()

    expect(await hoverTooltip(box().closest('label')!)).toBeNull()
    expect(box().getAttribute('aria-description')).toBe(en.quantum.settings.autoCheckTip)
    expect(helpAfter(box()).getAttribute('aria-label')).toBe(`About ${label}`)

    act(() => helpAfter(box()).click())

    const dialog = screen.getByRole('dialog')
    expect(dialog.querySelector('strong')?.textContent).toBe(label)
    expect(dialog.textContent).toContain(en.quantum.settings.autoCheckTip)
  })
})

describe('Settings in Moebius (72.1, M-002)', () => {
  const NAMES = ['Deus', 'Stasis', 'Hurlant', 'Blade', 'Cell', 'Derelict', 'Trench', 'Venus', 'Slumber', 'Ochros', 'Nox', 'Altair', 'Barren']
  const text = en.quantum.settings

  it('lists the thirteen skins as cards, the chosen one pressed, and no other theme’s', () => {
    const { container } = renderSettings({ theme: 'moebius', moebiusSkin: 'moebius-03' })

    const cards = [...container.querySelectorAll('.q-mb-card')]
    expect(cards.map((card) => card.textContent)).toEqual(NAMES)
    expect(cards.map((card) => card.getAttribute('aria-pressed'))).toEqual(NAMES.map((name) => String(name === 'Hurlant')))
    expect(cards[2]!.querySelector('[data-theme="moebius-03"]')).not.toBeNull()
    expect(screen.queryByRole('button', { name: 'Destiny' })).toBeNull()
  })

  it('a card picks its skin and says so', async () => {
    const { container, onMoebiusSkinChange, onSkinChange } = renderSettings({ theme: 'moebius' })

    fireEvent.click(screen.getByRole('button', { name: 'Barren' }))

    expect(onMoebiusSkinChange).toHaveBeenCalledExactlyOnceWith('moebius-13')
    expect(onSkinChange).not.toHaveBeenCalled()
    await waitFor(() => expect(container.querySelector('.q-live')?.textContent).toBe('Switched to the Barren skin'))
  })

  it('has the tape and dashed checkboxes and the three header backgrounds under the theme', () => {
    renderSettings({ theme: 'moebius' })

    const tape = screen.getByRole('checkbox', { name: text.tape }) as HTMLInputElement
    const dashed = screen.getByRole('checkbox', { name: text.dashed }) as HTMLInputElement
    expect([tape.checked, dashed.checked]).toEqual([true, false])
    expect(screen.getByText(text.headerFill)).not.toBeNull()
    expect([text.fills.straight, text.fills.slant, text.fills.sun].map((name) => pressed(name))).toEqual(['true', 'false', 'false'])

    fireEvent.click(tape)
    fireEvent.click(dashed)
    fireEvent.click(screen.getByRole('button', { name: text.fills.sun }))
    expect([tape.checked, dashed.checked, pressed(text.fills.sun)]).toEqual([false, true, 'true'])
  })

  it.each(['quantum', 'exzed'] as const)('shows none of the three under %s', (theme) => {
    renderSettings({ theme })

    expect(screen.queryByRole('checkbox', { name: text.tape })).toBeNull()
    expect(screen.queryByRole('checkbox', { name: text.dashed })).toBeNull()
    expect(screen.queryByText(text.headerFill)).toBeNull()
  })
})
