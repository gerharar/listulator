import './SettingsScreen.css'
import { X } from 'lucide-react'
import { isDesktop } from '../../lib/platform.js'
import { ApiKeysSection } from './ApiKeysSection.js'
import { useLanguage } from '../../locale/LanguageProvider.js'
import { copy } from '../../locale/index.js'
import { getPreferencesStore, type PreferencesStore } from '../../lib/preferences/store.js'
import { LANGUAGES, setLanguage as persistLanguage, type Language } from '../../lib/preferences/language.js'
import { SKINS, type Skin } from '../../lib/preferences/skin.js'
import { offeredThemes, type Theme } from '../../lib/preferences/theme.js'
import { MOEBIUS_SKINS, MOEBIUS_SKIN_NAMES, type MoebiusSkin } from '../../lib/preferences/moebiusSkins.js'
import { MOEBIUS_FILLS } from '../../lib/preferences/moebiusOptions.js'
import { useMoebiusOptions } from '../../components/quantum/DocumentTheme/MoebiusOptions.js'
import { EXZED_SKINS, EXZED_SKIN_NAMES, type ExzedSkin } from '../../lib/preferences/exzedSkins.js'
import { IconButton } from '../../components/quantum/Button/Button.js'
import { HeaderPlate } from '../../components/quantum/HeaderPlate/HeaderPlate.js'
import { useLayerStack } from '../../components/quantum/layerStack/LayerStackContext.js'
import { useLiveRegion } from '../../components/quantum/LiveRegion/LiveRegion.js'
import { useMotion } from '../../components/quantum/Motion/MotionContext.js'
import { useGroupLineSetting } from '../../components/quantum/GroupTriangle/GroupTriangle.js'
import { usePeekSetting } from '../../components/quantum/Home/PeekSetting.js'
import { useTimeLeftSetting } from '../../components/quantum/Home/TimeLeftSetting.js'
import { useAutoCheckSetting } from '../../components/quantum/Home/AutoCheckSetting.js'
import { useSpectrumBorder } from '../../components/quantum/DocumentTheme/SpectrumBorderSetting.js'
import { HelpButton } from '../../components/quantum/HelpButton/HelpButton.js'
import { useWindowFullscreen } from '../../lib/windowFullscreen.js'
import { ExzedSkinSwatch, SkinSwatch } from '../../components/quantum/SkinSwatch/SkinSwatch.js'
import { ToggleChip } from '../../components/quantum/ToggleChip/ToggleChip.js'
import { ThemedIcon } from '../../components/quantum/PixelIcon/PixelIcon.js'

export interface SettingsScreenProps {
  /** Quantum's skin, and eX-Zed's own (they are two preferences: switching theme restores each theme's last skin). */
  skin: Skin
  onSkinChange: (skin: Skin) => void
  exzedSkin: ExzedSkin
  onExzedSkinChange: (skin: ExzedSkin) => void
  moebiusSkin: MoebiusSkin
  onMoebiusSkinChange: (skin: MoebiusSkin) => void
  /** The theme in force, and the shell's switch (49.7): applied at once and stored there; this announces it. */
  theme: Theme
  onThemeChange: (theme: Theme) => void
  /** False on a touch-only device (49.10): eX-Zed, which needs a mouse, is not offered there. */
  canChooseExzed: boolean
  /** Where the language is remembered; the skin and reduced motion are persisted by their owners. */
  store?: PreferencesStore
}

/**
 * The Settings layer (task 10.30; prototype `isSettings`, plate left seed 5).
 * THEME has Quantum, eX-Zed (49.8) and Moebius (72.1); SKIN shows the skins of the theme in force: Quantum's six with the hexagon, eX-Zed's six with the
 * half-bucket swatch (design X-003), Moebius's thirteen as cards (M-002). There is no atmosphere control (Q4). The API keys section is desktop only (task 10.31).
 */
export function SettingsScreen({ skin, onSkinChange, exzedSkin, onExzedSkinChange, moebiusSkin, onMoebiusSkinChange, theme, onThemeChange, canChooseExzed, store }: SettingsScreenProps) {
  const layerStack = useLayerStack()
  const { announce } = useLiveRegion()
  const { language, setLanguage } = useLanguage()
  const { reduced, setReducedMotion } = useMotion()
  const groupLine = useGroupLineSetting()
  const timeLeft = useTimeLeftSetting()
  const peek = usePeekSetting()
  const autoCheck = useAutoCheckSetting()
  const spectrumBorder = useSpectrumBorder()
  const moebius = useMoebiusOptions()
  const fullscreen = useWindowFullscreen()
  const text = copy.quantum.settings

  function pickSkin(next: Skin): void {
    onSkinChange(next)
    announce(copy.quantum.skin.changed(copy.quantum.skin.labels[next]))
  }

  function pickExzedSkin(next: ExzedSkin): void {
    onExzedSkinChange(next)
    announce(copy.quantum.skin.changed(EXZED_SKIN_NAMES[next]))
  }

  function pickMoebiusSkin(next: MoebiusSkin): void {
    onMoebiusSkinChange(next)
    announce(copy.quantum.skin.changed(MOEBIUS_SKIN_NAMES[next]))
  }

  // The names of the themes are names: not translated.
  const themeNames: Record<Theme, string> = { quantum: text.themeQuantum, exzed: text.themeExzed, moebius: text.themeMoebius }

  function pickTheme(next: Theme): void {
    // The lit one is not a switch: nothing to apply, and nothing to announce.
    if (next === theme) return
    onThemeChange(next)
    announce(text.themeChanged(themeNames[next]))
  }

  function pickLanguage(next: Language): void {
    setLanguage(next)
    void persistLanguage(store ?? getPreferencesStore(), next)
  }

  return (
    <div className="q-settings">
      <div className="q-settings-head">
        <HeaderPlate side="left" seed={5} />
        <h1 className="q-settings-title">{text.title}</h1>
        <IconButton label={text.closeLabel} onClick={() => layerStack.pop()}>
          <ThemedIcon name="close" fallback={<X width={17} height={17} strokeWidth={1.9} aria-hidden="true" />} />
        </IconButton>
      </div>

      <div className="q-settings-body">
        <div className="q-settings-sections">
          <section>
              <span className="q-kicker">{text.theme}</span>
              <div className="q-settings-row">
                {offeredThemes(canChooseExzed).map((id) => (
                  <ToggleChip key={id} variant="choice" pressed={id === theme} onClick={() => pickTheme(id)}>
                    {themeNames[id]}
                  </ToggleChip>
                ))}
              </div>
              {/* X-006, eX-Zed only: the stripes around the app on a screen wider than 2560px, on unless turned off; applied at once. Under the theme chips (design's answer 15 of 2026-11-13: a theme's own options live under Theme; it was last in Screen). On Lotus (50.13, design
                  answer 12) there is no border at all, so the switch is disabled, keeps the stored choice for the other skins and says why. */}
              {theme === 'exzed' && (
                <div className="q-settings-line">
                  <label className="q-settings-check" data-disabled={exzedSkin === 'exzed-1l' ? '' : undefined}>
                    <input
                      type="checkbox"
                      aria-description={exzedSkin === 'exzed-1l' ? text.spectrumBorderLotusTip : text.spectrumBorderTip}
                      checked={spectrumBorder.on}
                      disabled={exzedSkin === 'exzed-1l'}
                      onChange={(event) => spectrumBorder.setOn(event.target.checked)}
                    />
                    {text.spectrumBorder}
                  </label>
                  {/* 57.10, rule 6 (the owner, 2026-11-20): an option with an explanation has a (?) after its label and no hover tooltip on it. On Lotus the box is disabled, the (?) is not (design's answer 13) and says the Lotus words. */}
                  <HelpButton label={text.spectrumBorder} text={exzedSkin === 'exzed-1l' ? text.spectrumBorderLotusTip : text.spectrumBorderTip} />
                </div>
              )}
              {/* M-002, Moebius only: its three options, applied at once. None has an explanation, so none has a (?). */}
              {theme === 'moebius' && (
                <>
                  <label className="q-settings-check">
                    <input type="checkbox" checked={moebius.options.tape} onChange={(event) => moebius.set('tape', event.target.checked)} />
                    {text.tape}
                  </label>
                  <label className="q-settings-check">
                    <input type="checkbox" checked={moebius.options.dashed} onChange={(event) => moebius.set('dashed', event.target.checked)} />
                    {text.dashed}
                  </label>
                  <div className="q-mb-fill" role="group" aria-label={text.headerFill}>
                    <span className="q-mb-fill-label">{text.headerFill}</span>
                    <div className="q-settings-row tight">
                      {MOEBIUS_FILLS.map((id) => (
                        <ToggleChip key={id} pressed={id === moebius.options.fill} onClick={() => moebius.set('fill', id)}>
                          {text.fills[id]}
                        </ToggleChip>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </section>

          <section>
            <span className="q-kicker">{text.skin}</span>
            <div className={theme === 'moebius' ? 'q-mb-cards' : 'q-settings-row'}>
              {theme === 'moebius' &&
                MOEBIUS_SKINS.map((id) => (
                  <ToggleChip key={id} variant="choice" className="q-mb-card" pressed={id === moebiusSkin} onClick={() => pickMoebiusSkin(id)}>
                    {/* The card (M-002): a small copy of the skin's art with a window drawn in its colours; decoration, the name says which. */}
                    <span className="q-mb-art" data-theme={id} aria-hidden="true">
                      <span className="q-mb-win">
                        <i />
                        <i />
                        <i />
                        <i />
                      </span>
                    </span>
                    <span className="q-mb-name">{MOEBIUS_SKIN_NAMES[id]}</span>
                  </ToggleChip>
                ))}
              {theme === 'exzed'
                ? EXZED_SKINS.map((id) => (
                    <ToggleChip key={id} variant="choice" className="skin" pressed={id === exzedSkin} onClick={() => pickExzedSkin(id)}>
                      <ExzedSkinSwatch skin={id} />
                      {EXZED_SKIN_NAMES[id]}
                    </ToggleChip>
                  ))
                : theme === 'quantum' &&
                  SKINS.map((id) => (
                    <ToggleChip key={id} variant="choice" className="skin" pressed={id === skin} onClick={() => pickSkin(id)}>
                      <SkinSwatch skin={id} small />
                      {copy.quantum.skin.labels[id]}
                    </ToggleChip>
                  ))}
            </div>
          </section>

          <section>
            <span className="q-kicker">{text.screen}</span>
            {/* Desktop only (17.7): Windows has no full-screen control of its own; F11 does the same. */}
            {fullscreen.available && (
              <label className="q-settings-check">
                <input
                  type="checkbox"
                  checked={fullscreen.fullscreen}
                  onChange={(event) => fullscreen.setFullscreen(event.target.checked)}
                />
                {text.fullscreen}
              </label>
            )}
            <label className="q-settings-check">
              <input type="checkbox" checked={reduced} onChange={(event) => setReducedMotion(event.target.checked)} />
              {text.reduceMotion}
            </label>
            {/* H-022, on every platform (owner, 2026-10-28): the line beside each group's arrow, applied at once. The explanation is behind its (?) (H-031), not a tooltip on the label. */}
            <div className="q-settings-line">
              <label className="q-settings-check">
                <input
                  type="checkbox"
                  aria-description={text.markOpenGroupsTip}
                  checked={groupLine.on}
                  onChange={(event) => groupLine.setOn(event.target.checked)}
                />
                {text.markOpenGroups}
              </label>
              <HelpButton label={text.markOpenGroups} text={text.markOpenGroupsTip} />
            </div>
            {/* H-024 (canvas, owner 2026-10-31): the time left on My Lists, off unless asked for; applied at once. */}
            <div className="q-settings-line">
              <label className="q-settings-check">
                <input
                  type="checkbox"
                  aria-description={text.showTimeLeftTip}
                  checked={timeLeft.on}
                  onChange={(event) => timeLeft.setOn(event.target.checked)}
                />
                {text.showTimeLeft}
              </label>
              <HelpButton label={text.showTimeLeft} text={text.showTimeLeftTip} />
            </div>
            {/* H-054, item 6: the right button held on the background, on unless turned off; applied at once. No hint anywhere else. */}
            <div className="q-settings-line">
              <label className="q-settings-check">
                <input
                  type="checkbox"
                  aria-description={text.peekBackgroundTip}
                  checked={peek.on}
                  onChange={(event) => peek.setOn(event.target.checked)}
                />
                {text.peekBackground}
              </label>
              <HelpButton label={text.peekBackground} text={text.peekBackgroundTip} />
            </div>
          </section>

          {/* 58.8 (the owner's request of 2026-12-10): the check of the lists at start, on unless turned off; applied at once. The explanation is behind its (?) (H-031). */}
          <section>
            <span className="q-kicker">{text.updates}</span>
            <div className="q-settings-line">
              <label className="q-settings-check">
                <input
                  type="checkbox"
                  aria-description={text.autoCheckTip}
                  checked={autoCheck.on}
                  onChange={(event) => autoCheck.setOn(event.target.checked)}
                />
                {text.autoCheck}
              </label>
              <HelpButton label={text.autoCheck} text={text.autoCheckTip} />
            </div>
          </section>

          <section>
            <span className="q-kicker">{text.language}</span>
            <div className="q-settings-row tight">
              {LANGUAGES.map((id) => (
                <ToggleChip key={id} pressed={id === language} onClick={() => pickLanguage(id)}>
                  {text.languages[id]}
                </ToggleChip>
              ))}
            </div>
          </section>

          {/* Keys live in the server's environment on the web, so the section is not there at all (C7). */}
          {isDesktop() && <ApiKeysSection />}
        </div>
      </div>
    </div>
  )
}
