import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { canaryVerdict, ciVerdict, listCanaryRuns, listCiRuns, type CiRun } from './ciCheck.js'
import { nodeRunner, type Runner } from './releaseSign.js'
import { runChecked } from './runChecked.js'
import { reason, short } from './toolText.js'
import { isRunDirectly } from './runDirectly.js'
import { compareVersions } from './updateManifest.js'
import { RELEASE_VERSION, VERSION_SOURCES } from './versionSources.js'

/**
 * `npm run release:prepare -- X.Y.Z (--bump | --tag) [--dry-run]` (Phase 31, task 31.3; split in two by BL-243 step C, so a release waits for
 * ONE CI run, the one on the commit that is tagged). Everything before the Release run of a release that a command can check or do, so the
 * owner's part is the CHANGELOG entry and the word "go". Exactly one of the two steps is named; there is no way to commit without pushing,
 * and none to tag a commit CI has not passed.
 *
 * Both refuse, all at once and before they write anything, unless:
 *
 *  - the branch is `main`, the working tree is clean (untracked files count) and HEAD is the commit `origin/main` is at;
 *  - the newest `canary.yml` run is green and under about 36 hours old (BL-127; a silent GitHub switch-off of the schedule shows as an old run);
 *  - `CHANGELOG.md` has a `## [X.Y.Z]` entry with something under it (that file is the owner's: this tool only reads it);
 *  - the tag `vX.Y.Z` exists neither here nor on origin.
 *
 * `--bump` (HEAD is the changelog commit, which may have a running, red or cancelled run: the push below cancels it, so CI is NOT looked at):
 * X.Y.Z must be newer than the version the app has now. It runs `version:set`, then `npm run notices`, and commits the version files as
 * "Version X.Y.Z". The commit differs from HEAD in version lines only, which is enforced: only the files `version:set` owns may change, and if
 * the notices change, everything is put back and the diff is shown (the committed notices are out of date: that is a commit of its own
 * first). Then it pushes `main` (only `main`: no tag) and CI starts once, on that commit.
 *
 * `--tag` (HEAD is that "Version X.Y.Z" commit, pushed): it writes no commit. HEAD's subject must be exactly "Version X.Y.Z", `package.json`
 * must say X.Y.Z, and the latest `ci.yml` run on HEAD must be green (the same check `release:ship` makes at the tagged commit). Then it makes
 * the annotated tag and pushes the tag alone, so the Release run starts from a tag whose commit is on `main`.
 *
 * `--dry-run` does the checks of the step it is given and writes nothing: it reads the remote with `git ls-remote`, which fetches nothing.
 */

const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url))
const NOTICES = 'THIRD-PARTY-NOTICES.txt'
const VERSION_FILES: ReadonlySet<string> = new Set(VERSION_SOURCES.map((source) => source.file))
const MAX_LISTED = 5
const MAX_DIFF_LINES = 200

/** What the tool needs from git, GitHub, npm and the disk, as intentions; `createPrepareHost` is the real one, the tests use a fake. */
export interface PrepareHost {
  /** The current branch's name; `HEAD` when detached. */
  branch(): Promise<string>
  /** `git status --porcelain` with every untracked file named. */
  status(): Promise<string>
  headCommit(): Promise<string>
  /** The subject (first line) of the commit HEAD points at. */
  headSubject(): Promise<string>
  /** The commit `main` is at ON ORIGIN, read from the remote itself. */
  remoteMain(): Promise<string>
  /** The `ci.yml` runs of one commit. */
  ciRuns(commit: string): Promise<CiRun[]>
  /** The runs of `canary.yml`, whatever commit. */
  canaryRuns(): Promise<CiRun[]>
  /** The time now, for how old the newest canary run is. */
  now(): Date
  /** `CHANGELOG.md`. There is no way to write it: it is the owner's file. */
  changelog(): Promise<string>
  /** The version the root `package.json` has now. */
  currentVersion(): Promise<string>
  tagExists(tag: string): Promise<{ local: boolean; remote: boolean }>
  setVersion(version: string): Promise<void>
  generateNotices(): Promise<void>
  diff(path: string): Promise<string>
  /** Puts tracked files back as they are in HEAD. */
  restore(paths: readonly string[]): Promise<void>
  /** Commits exactly `paths`; returns the new commit. */
  commit(paths: readonly string[], subject: string, body: string): Promise<string>
  tag(tag: string, message: string): Promise<void>
  deleteLocalTag(tag: string): Promise<void>
  /** Pushes `main` alone (never a tag). */
  pushMain(): Promise<void>
  /** Pushes the one tag alone (never `main`). */
  pushTag(tag: string): Promise<void>
}

/** `bump`: the version commit and the push of `main`. `tag`: the tag of that commit, once CI on it is green. */
export type PrepareMode = 'bump' | 'tag'

export interface ReleasePrepareOptions {
  /** `X.Y.Z`, no `v`. */
  version: string
  mode: PrepareMode
  dryRun: boolean
}

export interface ReleasePrepareResult {
  /** One sentence per thing that stopped it; empty when it did everything it was asked to. */
  failures: string[]
  /** The version commit, if one was made (`--bump`). */
  commit?: string
  /** `--tag`: the tag was made and is on origin or may be (see the failure text). */
  tagged: boolean
  /** `--bump`: `main` is on origin (or may be); `--tag`: the tag is. */
  pushed: boolean
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

interface StatusEntry {
  path: string
  untracked: boolean
}

/** The files a `git status --porcelain` text names (a rename by its new name). */
function statusEntries(porcelain: string): StatusEntry[] {
  return porcelain
    .split('\n')
    .filter((line) => line.length > 3)
    .map((line) => {
      const path = line.slice(3)
      const renamed = path.includes(' -> ') ? path.slice(path.indexOf(' -> ') + 4) : path

      return { path: renamed.replace(/^"|"$/g, ''), untracked: line.startsWith('??') }
    })
}

/** Why `CHANGELOG.md` is not ready for `version`, or undefined when it is. Only a `## [version]` heading at the start of a line counts. */
function changelogProblem(text: string, version: string): string | undefined {
  const lines = text.split('\n')
  const heading = new RegExp(`^##[ \\t]+\\[${escapeRegExp(version)}\\](?:[ \\t].*)?$`)
  const start = lines.findIndex((line) => heading.test(line.replace(/\r$/, '')))
  if (start === -1) return `CHANGELOG.md has no entry for ${version} (a "## [${version}]" heading): write it first; this tool never edits that file`
  const next = lines.findIndex((line, index) => index > start && /^##[ \t]/.test(line))
  const body = lines.slice(start + 1, next === -1 ? undefined : next)
  if (body.every((line) => line.trim() === '')) return `The CHANGELOG.md entry for ${version} is empty`

  return undefined
}

export async function releasePrepare(options: ReleasePrepareOptions, host: PrepareHost, log: (line: string) => void, note: (line: string) => void = log): Promise<ReleasePrepareResult> {
  const { version, mode } = options
  if (!RELEASE_VERSION.test(version)) throw new Error(`${JSON.stringify(version).slice(0, 40)} is not a version (like 1.1.1)`)
  const tag = `v${version}`
  const failures: string[] = []
  const fail = (line: string) => failures.push(line.replace(/\s+/g, ' ').trim().slice(0, 500))
  const check = async (what: string, step: () => Promise<void>) => {
    try {
      await step()
    } catch (error) {
      fail(`The check of ${what} failed: ${reason(error)}`)
    }
  }

  // 1. The checks. All of them run, so one run says everything that is wrong; none of them writes.
  await check('the branch', async () => {
    const branch = await host.branch()
    if (branch === 'main') log('You are on main')
    else fail(`Not on main: ${branch === 'HEAD' ? 'HEAD is detached' : `the branch is ${JSON.stringify(branch)}`}`)
  })

  await check('the working tree', async () => {
    const entries = statusEntries(await host.status())
    if (entries.length === 0) log('The working tree is clean')
    else fail(`The working tree has changes: ${entries.slice(0, MAX_LISTED).map((entry) => entry.path).join(', ')}${entries.length > MAX_LISTED ? ` and ${entries.length - MAX_LISTED} more` : ''}`)
  })

  let head: string | undefined
  await check('HEAD', async () => {
    head = await host.headCommit()
    let remote: string
    try {
      remote = await host.remoteMain()
    } catch (error) {
      fail(`origin/main could not be read: ${reason(error)}`)

      return
    }
    if (head === remote) log(`HEAD ${short(head)} is the commit origin/main is at`)
    else fail(`HEAD (${short(head)}) is not the commit origin/main is at (${short(remote)}): push or pull until they are the same`)
  })

  if (mode === 'tag') {
    await check('the version commit', async () => {
      const subject = await host.headSubject()
      if (subject === `Version ${version}`) log(`HEAD's subject is "Version ${version}"`)
      else fail(`HEAD's subject is ${JSON.stringify(subject.slice(0, 80))}, not "Version ${version}": --tag tags the version commit that --bump made and pushed (run --bump first, wait for its CI run, then --tag)`)
    })
  }

  // --bump does not look at CI: HEAD is the changelog commit, whose run the bump's push cancels. --tag is the one that needs it.
  if (mode === 'tag' && head !== undefined) {
    const commit = head
    await check('CI', async () => {
      let runs: CiRun[]
      try {
        runs = await host.ciRuns(commit)
      } catch (error) {
        fail(`The ci.yml runs of ${short(commit)} could not be read: ${reason(error)}`)

        return
      }
      const verdict = ciVerdict(runs, commit)
      if ('run' in verdict) log(`The latest ci.yml run on ${short(commit)} (run ${verdict.run.id}) is green`)
      else fail(verdict.problem)
    })
  }

  await check('the canary', async () => {
    let runs: CiRun[]
    try {
      runs = await host.canaryRuns()
    } catch (error) {
      fail(`The canary's runs could not be read: ${reason(error)}`)

      return
    }
    const verdict = canaryVerdict(runs, host.now())
    if ('run' in verdict) log(`The newest canary run (run ${verdict.run.id}) is green and from ${verdict.run.createdAt}`)
    else fail(verdict.problem)
  })

  await check('CHANGELOG.md', async () => {
    const problem = changelogProblem(await host.changelog(), version)
    if (problem === undefined) log(`CHANGELOG.md has an entry for ${version}`)
    else fail(problem)
  })

  await check('the version', async () => {
    const current = await host.currentVersion()
    if (mode === 'tag') {
      if (current === version) log(`package.json says ${version}`)
      else fail(`package.json says ${current}, not ${version}: --tag tags the commit that --bump made`)
    } else if (compareVersions(version, current) <= 0) fail(`${version} is not newer than ${current}, the version the app has now`)
    else log(`${version} is newer than ${current}, the version the app has now`)
    const exists = await host.tagExists(tag)
    if (exists.local) fail(`The tag ${tag} already exists locally`)
    if (exists.remote) fail(`The tag ${tag} already exists on origin`)
    if (!exists.local && !exists.remote) log(`${tag} does not exist yet, here or on origin`)
  })

  if (failures.length > 0) return { failures, tagged: false, pushed: false }

  const plans: Record<PrepareMode, string> = {
    bump: `run version:set ${version} (the version files only), run npm run notices (and stop if it changes anything), commit the version files as "Version ${version}" and push main (no tag). CI then runs once on that commit; when it is green, --tag tags it`,
    tag: `make the annotated tag ${tag} ("Listulator ${version}") on HEAD and push the tag alone (no commit, nothing else is pushed)`,
  }
  if (options.dryRun) {
    note(`Dry run: every check passes and nothing was written. A real run would ${plans[mode]}.`)

    return { failures, tagged: false, pushed: false }
  }

  /** `--tag`: the annotated tag on the commit that was checked, pushed alone. Nothing in the tree is written. */
  const makeTag = async (): Promise<ReleasePrepareResult> => {
    const checked = head
    let now: string | undefined
    try {
      now = await host.headCommit()
    } catch (error) {
      fail(`HEAD could not be read again before the tag: ${reason(error)}`)

      return { failures, tagged: false, pushed: false }
    }
    if (checked === undefined || now !== checked) {
      fail(`HEAD moved while the checks ran (${short(checked ?? '')} became ${short(now)}): nothing was tagged; run it again`)

      return { failures, tagged: false, pushed: false }
    }
    try {
      await host.tag(tag, `Listulator ${version}`)
    } catch (error) {
      fail(`The tag ${tag} could not be made: ${reason(error)}. Nothing was pushed`)

      return { failures, tagged: false, pushed: false }
    }
    try {
      await host.pushTag(tag)
    } catch (error) {
      // An error does not say the server refused: look at origin before saying that anything is undone.
      const landed = await host.tagExists(tag).then((exists) => exists.remote, () => undefined)
      if (landed === true) {
        fail(`The push reported an error (${reason(error)}), but ${tag} IS on origin: look at GitHub (the Release run) before doing anything else. The local tag was kept`)

        return { failures, tagged: true, pushed: true }
      }
      if (landed === undefined) {
        fail(`The push failed (${reason(error)}) and origin could not be asked whether it arrived: look at GitHub before trying again. The tag ${tag} is local`)

        return { failures, tagged: true, pushed: false }
      }
      const removal = await host.deleteLocalTag(tag).then(() => undefined, (problem: unknown) => reason(problem))
      fail(`The push failed: ${reason(error)}. The tag was not pushed, and ${removal === undefined ? 'the local tag was removed again' : `the local tag could not be removed (${removal}): run git tag -d ${tag}`}`)

      return { failures, tagged: false, pushed: false }
    }
    note(`Pushed ${tag}. The Release run on GitHub now builds the draft; when it is green: npm run release:audit -- ${tag}, then release:ship.`)

    return { failures, tagged: true, pushed: true }
  }

  // 2. The writes. The tree was clean when the checks ran, but that was a while ago: look again right before the first write.
  const changedFiles = async () => statusEntries(await host.status()).filter((entry) => !entry.untracked).map((entry) => entry.path)
  const late = statusEntries(await host.status())
  if (late.length > 0) {
    fail(`The working tree changed while the checks ran: ${late.slice(0, MAX_LISTED).map((entry) => entry.path).join(', ')}${late.length > MAX_LISTED ? ` and ${late.length - MAX_LISTED} more` : ''}`)

    return { failures, tagged: false, pushed: false }
  }

  if (mode === 'tag') return makeTag()

  // After each write only the files it owns may have changed. A failure puts back what THIS tool may have changed and nothing else:
  // a change in any other file can be the owner's own edit (the notices take a while), and `git checkout` would throw it away.
  const ours = [...VERSION_FILES, NOTICES]
  const putBack = async () => {
    let changed: string[]
    try {
      changed = await changedFiles()
    } catch {
      changed = ours // it cannot ask which files changed: put back every file it could have changed
    }
    const paths = changed.filter((path) => ours.includes(path))
    if (paths.length > 0) await host.restore(paths)
  }
  const stop = async (line: string): Promise<ReleasePrepareResult> => {
    fail(line)
    try {
      await putBack()
    } catch (error) {
      fail(`The changed files could not be put back (${reason(error)}): look at git status and run git checkout -- on the files it lists`)
    }

    return { failures, tagged: false, pushed: false }
  }
  const foreignNote = 'The version files were put back; any other changed file was left as it is (it may be your own edit)'

  /** The version commit, or the sentence for what stopped it (the caller then puts the files back). */
  const bump = async (): Promise<{ commit: string; files: number } | string> => {
    note(`Running version:set ${version} ...`)
    try {
      await host.setVersion(version)
    } catch (error) {
      return `version:set failed: ${reason(error)}`
    }
    const afterVersion = await changedFiles()
    if (afterVersion.length === 0) return 'version:set changed nothing: the version is already set, or it did not run'
    const foreign = afterVersion.filter((path) => !VERSION_FILES.has(path))
    if (foreign.length > 0) return `version:set changed a file that is not a version file: ${foreign.join(', ')}. ${foreignNote}`

    note('Running npm run notices (this takes a while) ...')
    try {
      await host.generateNotices()
    } catch (error) {
      return `npm run notices failed: ${reason(error)}`
    }
    const afterNotices = await changedFiles()
    if (afterNotices.includes(NOTICES)) {
      for (const line of (await host.diff(NOTICES)).split('\n').slice(0, MAX_DIFF_LINES)) note(line)

      return `${NOTICES} changed when it was regenerated, so the committed one is out of date (the diff is above): commit the regenerated file on its own, wait for CI, then run this again. What this tool changed was put back`
    }
    const unexpected = afterNotices.filter((path) => !VERSION_FILES.has(path))
    if (unexpected.length > 0) return `npm run notices changed a file that is not a version file: ${unexpected.join(', ')}. ${foreignNote}`

    try {
      return { commit: await host.commit(afterNotices, `Version ${version}`, `npm run version:set -w @listulator/server -- ${version} (${afterNotices.length} files, version lines only).`), files: afterNotices.length }
    } catch (error) {
      return `The commit failed: ${reason(error)}`
    }
  }

  let outcome: { commit: string; files: number } | string
  try {
    outcome = await bump()
  } catch (error) {
    outcome = `Unexpected error while writing: ${reason(error)}`
  }
  if (typeof outcome === 'string') return stop(outcome)
  const { commit } = outcome
  log(`Committed ${short(commit)}: "Version ${version}", ${outcome.files} files, version lines only`)

  // 3. The push of main. CI then runs once, on this commit; --tag waits for it.
  try {
    await host.pushMain()
  } catch (error) {
    // An error does not say the server refused: look at origin before saying that the commit is not there.
    const landed = await host.remoteMain().then((remote) => remote === commit, () => undefined)
    if (landed === true) {
      fail(`The push reported an error (${reason(error)}), but ${short(commit)} IS the commit origin/main is at: look at GitHub (the CI run on it) before doing anything else`)

      return { failures, commit, tagged: false, pushed: true }
    }
    if (landed === undefined) {
      fail(`The push failed (${reason(error)}) and origin could not be asked whether it arrived: look at GitHub before trying again. The commit ${short(commit)} is local`)

      return { failures, commit, tagged: false, pushed: false }
    }
    fail(`The push failed: ${reason(error)}. The commit ${short(commit)} is local and not pushed: push it with git push origin main, or leave it`)

    return { failures, commit, tagged: false, pushed: false }
  }
  note(`Pushed main (${short(commit)}). CI now runs once on it: when ci.yml is green on that commit, run npm run release:prepare -- ${version} --tag.`)

  return { failures, commit, tagged: false, pushed: true }
}

// ---------------------------------------------------------------------------------------------------------------------------------
// The real git, gh and npm

/** The real calls, without a shell. `read` reads a text file; the tool has no way to write `CHANGELOG.md`. */
export function createPrepareHost(run: Runner, repoRoot: string, read: (path: string) => string = (path) => readFileSync(path, 'utf8')): PrepareHost {
  const git = (args: string[]) => run('git', args, { cwd: repoRoot })
  const must = (what: string, command: string, args: string[]) => runChecked(run, what, command, args, { cwd: repoRoot })

  return {
    async branch() {
      return (await must('git rev-parse', 'git', ['rev-parse', '--abbrev-ref', 'HEAD'])).stdout.trim()
    },

    async status() {
      return (await must('git status', 'git', ['status', '--porcelain', '--untracked-files=all'])).stdout
    },

    async headCommit() {
      return (await must('git rev-parse', 'git', ['rev-parse', 'HEAD'])).stdout.trim()
    },

    async headSubject() {
      return (await must('git log', 'git', ['log', '-1', '--format=%s', 'HEAD'])).stdout.trim()
    },

    async remoteMain() {
      const result = await must('git ls-remote', 'git', ['ls-remote', 'origin', 'refs/heads/main'])
      const [commit, ref] = result.stdout.split('\n')[0]?.split('\t') ?? []
      if (commit === undefined || !/^[0-9a-f]{40}$/.test(commit) || ref !== 'refs/heads/main') throw new Error('origin has no refs/heads/main')

      return commit
    },

    async ciRuns(commit) {
      return listCiRuns(run, commit, repoRoot)
    },

    async canaryRuns() {
      return listCanaryRuns(run, repoRoot)
    },

    now() {
      return new Date()
    },

    async changelog() {
      return read(join(repoRoot, 'CHANGELOG.md'))
    },

    async currentVersion() {
      return (JSON.parse(read(join(repoRoot, 'package.json'))) as { version: string }).version
    },

    async tagExists(tag) {
      const local = await git(['rev-parse', '--verify', '--quiet', `refs/tags/${tag}`])
      const remote = await must('git ls-remote', 'git', ['ls-remote', '--tags', 'origin', `refs/tags/${tag}`])

      return { local: local.code === 0, remote: remote.stdout.trim() !== '' }
    },

    async setVersion(version) {
      await must('version:set', 'npm', ['run', 'version:set', '-w', '@listulator/server', '--', version])
    },

    async generateNotices() {
      await must('npm run notices', 'npm', ['run', 'notices'])
    },

    async diff(path) {
      return (await must('git diff', 'git', ['diff', '--', path])).stdout
    },

    async restore(paths) {
      if (paths.length > 0) await must('git checkout', 'git', ['checkout', '--', ...paths])
    },

    async commit(paths, subject, body) {
      await must('git add', 'git', ['add', '--', ...paths])
      try {
        // The pathspec makes it commit those files and nothing else, whatever else happens to be staged.
        await must('git commit', 'git', ['commit', '-m', subject, '-m', body, '--', ...paths])
      } catch (error) {
        // A hook may have refused: take the files out of the index again, so putting them back is one checkout.
        await git(['reset', '-q', 'HEAD', '--', ...paths])
        throw error
      }

      return (await must('git rev-parse', 'git', ['rev-parse', 'HEAD'])).stdout.trim()
    },

    async tag(tag, message) {
      await must('git tag', 'git', ['tag', '-a', tag, '-m', message])
    },

    async deleteLocalTag(tag) {
      await must('git tag -d', 'git', ['tag', '-d', tag])
    },

    async pushMain() {
      await must('git push', 'git', ['push', 'origin', 'main'])
    },

    async pushTag(tag) {
      await must('git push', 'git', ['push', 'origin', `refs/tags/${tag}`])
    },
  }
}

/** The command line as a value, or a sentence saying what is wrong with it. */
export function parseReleasePrepareArguments(args: readonly string[]): ReleasePrepareOptions | string {
  let version: string | undefined
  let bump = false
  let tag = false
  let dryRun = false
  for (const arg of args) {
    if (arg === '--bump') bump = true
    else if (arg === '--tag') tag = true
    else if (arg === '--dry-run') dryRun = true
    else if (arg.startsWith('-')) return `unknown option ${JSON.stringify(arg).slice(0, 30)} (this tool takes a version, --bump or --tag, and --dry-run)`
    else if (version !== undefined) return 'only one version can be prepared at a time'
    else version = arg
  }
  if (version === undefined) return 'name the version to prepare (like 1.1.1)'
  if (version.startsWith('v') && RELEASE_VERSION.test(version.slice(1))) return `give the version without the v (${version.slice(1)}): the tag is made from it`
  if (!RELEASE_VERSION.test(version)) return `${JSON.stringify(version).slice(0, 40)} is not a version (like 1.1.1)`
  if (bump && tag) return 'give --bump or --tag, one at a time: --bump commits the version and pushes main, then CI runs on that commit, and only then does --tag tag it'
  if (!bump && !tag) return `name the step: --bump (commit the version and push main; CI then runs once on that commit) or --tag (tag that commit when its CI run is green). There is no way to commit without pushing and none to skip the CI run on the release commit; add --dry-run to check a step first`

  return { version, mode: bump ? 'bump' : 'tag', dryRun }
}

if (isRunDirectly(import.meta.url)) {
  const parsed = parseReleasePrepareArguments(process.argv.slice(2))
  if (typeof parsed === 'string') {
    console.error(`${parsed}\nUsage: npm run release:prepare -- <version> (--bump | --tag) [--dry-run]`)
    process.exit(1)
  }

  try {
    const result = await releasePrepare(parsed, createPrepareHost(nodeRunner, REPO_ROOT), (line) => console.log(`ok    ${line}`), (line) => console.log(line))
    for (const failure of result.failures) console.error(`FAIL  ${failure}`)
    if (result.failures.length > 0) {
      console.error(`Not prepared: ${result.failures.length} problem${result.failures.length === 1 ? '' : 's'}`)
      process.exit(1)
    }
  } catch (error) {
    console.error(reason(error))
    process.exit(1)
  }
}
