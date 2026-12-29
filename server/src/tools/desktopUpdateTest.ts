import { win32 } from 'node:path'
import { compareVersions, keyIdOfPublicKey } from './updateManifest.js'

/**
 * The rules of the Windows update test (Phase 31, task 31.7; docs/DECISIONS.md "Phase 31"), apart from the driver that installs the
 * app and clicks in it. Nothing here touches the machine: the driver hands in file names, environment and listings, so the rules can
 * be tested on any system and applied on a Windows one.
 */

/** The test product of `tauri.updater-test.conf.json`: its own name and identifier, so it never meets a real Listulator install. */
const PRODUCT_NAME = 'ListulatorUpdaterTest'
const IDENTIFIER = 'com.listulator.desktop.updatertest'

const INSTALLER = new RegExp(`^${PRODUCT_NAME}_(\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?)_x64-setup\\.exe$`)

export interface Installer {
  file: string
  version: string
}

/** The two test installers in a folder's file names: the older one to install and the newer one it is offered. Anything else is left out. */
export function pickInstallers(files: string[]): { from: Installer; to: Installer } {
  const found = files.flatMap((file) => {
    const version = INSTALLER.exec(file)?.[1]

    return version === undefined ? [] : [{ file, version }]
  })
  const [older, newer] = found.sort((a, b) => compareVersions(a.version, b.version))
  if (found.length !== 2 || older === undefined || newer === undefined || compareVersions(older.version, newer.version) === 0) {
    throw new Error(`The folder must hold exactly two test installers of different versions (${PRODUCT_NAME}_<version>_x64-setup.exe), not ${found.length}`)
  }

  return { from: older, to: newer }
}

/** Where the test app, its data and its WebView2 profile live. All come from the test product, never the real one; without the folders they are built from, it stops. */
export function testAppPaths(env: Record<string, string | undefined>): { installDir: string; dataDir: string; webviewDir: string } {
  const local = env['LOCALAPPDATA']
  const roaming = env['APPDATA']
  if (!local) throw new Error('LOCALAPPDATA is not set: this test runs on Windows')
  if (!roaming) throw new Error('APPDATA is not set: this test runs on Windows')

  return { installDir: win32.join(local, PRODUCT_NAME), dataDir: win32.join(roaming, IDENTIFIER), webviewDir: win32.join(local, IDENTIFIER) }
}

/** The app's program among the files of its install folder: the one `.exe` that is not the uninstaller. */
export function findAppExe(files: string[]): string {
  const programs = files.filter((file) => /\.exe$/i.test(file) && !/^uninstall/i.test(file))
  if (programs.length !== 1) throw new Error(`The install folder must hold exactly one program besides the uninstaller, not ${programs.length}`)

  return programs[0]!
}

export interface RunArguments {
  dir: string
  /** Skip the negative cases: only the real update runs (set for many updates in a row, BL-116). */
  updateOnly: boolean
  /** How many updates to try, when the command line says so; the folder's `repeats.txt` says otherwise (`parseRepeats`). */
  repeats?: number
}

/** The most updates one run may try in a row (the workflow validates the same range before anything else). */
export const MAX_REPEATS = 20
const REPEATS = /^(?:[1-9]|1[0-9]|20)$/
const REPEATS_SENTENCE = `repeats must be a whole number from 1 to ${MAX_REPEATS}`

/** The command line as a value, or a sentence saying what is wrong with it. */
export function parseRunArguments(args: readonly string[]): RunArguments | string {
  let dir: string | undefined
  let updateOnly = false
  let repeats: number | undefined
  for (let at = 0; at < args.length; at += 1) {
    const arg = args[at]!
    if (arg === '--update-only') {
      updateOnly = true
    } else if (arg === '--repeats') {
      const value = args[at + 1]
      if (value === undefined || !REPEATS.test(value)) return `--repeats needs a value: ${REPEATS_SENTENCE}`
      repeats = Number(value)
      at += 1
    } else if (arg.startsWith('-')) {
      return `unknown option ${JSON.stringify(arg).slice(0, 30)}`
    } else {
      if (dir !== undefined) return 'only one folder can be given'
      dir = arg
    }
  }

  return dir === undefined ? 'name the folder that holds the two test installers, latest.json and the update\'s .sig' : { dir, updateOnly, ...(repeats === undefined ? {} : { repeats }) }
}

/** The number in the folder's `repeats.txt` (the workflow leaves its checked input there): one when there is no file; a sentence when it is not 1 to 20. */
export function parseRepeats(text: string | undefined): number | string {
  if (text === undefined) return 1
  const trimmed = text.trim()

  return REPEATS.test(trimmed) ? Number(trimmed) : `repeats.txt must hold a whole number from 1 to ${MAX_REPEATS}`
}

export type UpdateOutcome = 'passed' | 'hung' | 'failed'

/** How long a run keeps starting updates: a hang costs about 7 minutes, and the workflow's job ends after 90 with the build's 10 inside. */
const REPEAT_BUDGET_MS = 60 * 60_000

/**
 * Many updates in a row for one build (BL-116): each one is `once(n)`, in order, whatever happened to the one before. Prints
 * `UPDATE n of N: ...` for each and a total; returns 0 only when every update passed. No new update starts after the budget is used.
 */
export async function runRepeated(
  count: number,
  once: (n: number) => Promise<UpdateOutcome>,
  log: (line: string) => void,
  now: () => number = Date.now,
  budgetMs: number = REPEAT_BUDGET_MS,
): Promise<number> {
  const started = now()
  const tally = { passed: 0, hung: 0, failed: 0, skipped: 0 }
  const word = { passed: 'passed', hung: 'HUNG', failed: 'FAILED' } as const
  for (let n = 1; n <= count; n += 1) {
    if (now() - started >= budgetMs) {
      tally.skipped += 1
      log(`UPDATE ${n} of ${count}: not started (the time budget is used)`)
      continue
    }
    let outcome: UpdateOutcome
    try {
      outcome = await once(n)
    } catch (error) {
      log(`UPDATE ${n} of ${count} stopped with: ${(error instanceof Error ? error.message : String(error)).slice(0, 200)}`)
      outcome = 'failed'
    }
    tally[outcome] += 1
    log(`UPDATE ${n} of ${count}: ${word[outcome]}`)
  }
  log(`UPDATES: ${tally.passed} passed, ${tally.hung} hung, ${tally.failed} failed, ${tally.skipped} not started, of ${count}`)

  return tally.passed === count ? 0 : 1
}

/** The files the update server needs, by name: the manifest, the newer installer and its signature. The older installer is only run, and nothing else in the folder is served. */
export function servedFiles(installers: { to: Installer }): string[] {
  return ['latest.json', installers.to.file, `${installers.to.file}.sig`]
}

/** What is left of the workflow's throw-away key in a temp folder (the key and its public half). The test runs after the key is deleted; if it is not, the test does not run. */
export function leftoverKeyFiles(names: string[]): string[] {
  return names.filter((file) => /^updater-test-run\.key(\.pub)?$/.test(file))
}

export interface NegativeCase {
  name: string
  /** The folder of the kit to serve (`buildWindowsKitScenarios`); none for a case this machine cannot run. */
  scenario?: string
  /** The server drops the download after this many bytes (`updater:serve --cut-after`). */
  cutAfter?: number
  /** Why the case is not run here. */
  notApplicable?: string
}

/** The negative cases of the manual test (docs/updater-test.md, Part 3), in its order. Each is run against the installed older app and must leave it as it was. */
export const NEGATIVE_CASES: readonly NegativeCase[] = [
  { name: 'same-version', scenario: 'same-version' },
  { name: 'lower-version', scenario: 'lower-version' },
  { name: 'other-os-windows', scenario: 'other-os-windows' },
  { name: 'wrong-version', scenario: 'wrong-version' },
  { name: 'tampered', scenario: 'tampered' },
  { name: 'wrong-key', scenario: 'wrong-key' },
  { name: 'cut-download', scenario: 'ok', cutAfter: 100000 },
  { name: 'other-os-mac', notApplicable: 'the manifest with a macOS entry only is a macOS case: this is Windows (the owner runs it on the Mac)' },
]

export interface FileState {
  size: number
  mtimeMs: number
}

/** What differs between two listings of the install folder (path to size and time); empty when the app is as it was. */
export function compareInstall(before: Record<string, FileState>, after: Record<string, FileState>): string[] {
  const differences: string[] = []
  for (const [path, state] of Object.entries(before)) {
    const now = after[path]
    if (now === undefined) differences.push(`${path} removed`)
    else if (now.size !== state.size || now.mtimeMs !== state.mtimeMs) differences.push(`${path} changed`)
  }
  for (const path of Object.keys(after)) if (before[path] === undefined) differences.push(`${path} added`)

  return differences
}

/** The minisign public keys a program carries as text (the updater plugin's key sits in the app's embedded config), each once. A caller that finds several does not guess. */
export function embeddedPubkeys(program: Buffer): string[] {
  const found = new Set<string>()
  for (const match of program.toString('latin1').matchAll(/dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6[A-Za-z0-9+/]+={0,2}/g)) {
    if (keyIdOfPublicKey(match[0]) !== undefined) found.add(match[0])
  }

  return [...found]
}
