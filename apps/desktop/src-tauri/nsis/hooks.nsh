; Hooks for the Windows installer (tauri.conf.json, bundle.windows.nsis.installerHooks; docs/DECISIONS.md, "Windows update: installer hooks").
; Tauri's installer template calls NSIS_HOOK_PREINSTALL at the start of its install section. Keep this file ASCII: the installer is
; compiled from it on the release runner and nowhere else.

!macro NSIS_HOOK_PREINSTALL
  ; BL-092: the updater hides the old app's window before this installer's window opens, so Windows gives the installer no
  ; foreground. Passive mode only (the GUI installer is already in front). Raising the window above the others and dropping it back
  ; to the normal level needs no foreground right, unlike SetForegroundWindow, which is asked for last in case it is granted.
  ${If} $PassiveMode = 1
    BringToFront
    System::Call 'user32::SetWindowPos(p $HWNDPARENT, i -1, i 0, i 0, i 0, i 0, i 0x43)'
    System::Call 'user32::SetWindowPos(p $HWNDPARENT, i -2, i 0, i 0, i 0, i 0, i 0x43)'
    System::Call 'user32::SetForegroundWindow(p $HWNDPARENT)'
  ${EndIf}
!macroend
