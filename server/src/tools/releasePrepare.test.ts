import { describe, expect, it } from 'vitest'
import type { CiRun } from './ciCheck.js'
import { createPrepareHost, parseReleasePrepareArguments, releasePrepare, type PrepareHost } from './releasePrepare.js'
import type { Runner } from './releaseSign.js'
import { VERSION_SOURCES } from './versionSources.js'

/**
 * `npm run release:prepare -- X.Y.Z (--bump | --tag) [--dry-run]` (31.3, split in two by BL-243 step C): everything before the Release run that a command can check or do.
 * `--bump` makes the version commit and pushes `main` (CI then runs once, on that commit); `--tag` tags that commit once CI on it is green.
 * Tested against a fake host that keeps a working tree in memory (what `git status` would say after each step), so the order of the
 * steps and what each one leaves behind is pinned. The property that matters most: a refusal, and a dry run, change NOTHING.
 */

const VERSION = '1.1.1'
const TAG = `v${VERSION}`
const HEAD = 'a'.repeat(40)
const VERSION_FILES = [...new Set(VERSION_SOURCES.map((source) => source.file))]
const NOTICES = 'THIRD-PARTY-NOTICES.txt'

const CHANGELOG = `# Changelog

## [${VERSION}] - 22 October 2026

- Fixed a thing.

## [1.1.0] - 19 October 2026

- Added stuff.
`

const green = (over: Partial<CiRun> = {}): CiRun => ({ id: 100, status: 'completed', conclusion: 'success', createdAt: '2026-10-21T13:59:51Z', headSha: HEAD, ...over })
/** The clock of the fake host, and a canary run from that morning's 05:17 schedule. */
const NOW = new Date('2026-10-22T09:00:00Z')
const canaryGreen = (over: Partial<CiRun> = {}): CiRun => ({ id: 200, status: 'completed', conclusion: 'success', createdAt: '2026-10-22T05:20:00Z', headSha: 'f'.repeat(40), ...over })

interface World {
  branch: string
  /** `git status --porcelain` before anything is done. */
  status: string
  head: string
  /** The subject of the commit HEAD points at: the changelog commit before `--bump`, "Version X" before `--tag`. */
  headSubject: string
  remoteMain: string | Error
  ciRuns: CiRun[] | Error
  canaryRuns: CiRun[] | Error
  now: Date
  changelog: string
  currentVersion: string
  localTags: string[]
  remoteTags: string[]
  /** The files `version:set` rewrites. */
  versionChanges: string[]
  /** Whether `npm run notices` rewrites THIRD-PARTY-NOTICES.txt. */
  noticesChange: boolean
  setVersionFails: boolean
  noticesFails: boolean
  tagFails: boolean
  pushFails: boolean
  commitFails: boolean
  restoreFails: boolean
  deleteTagFails: boolean
  /** The push reports an error although the server took it. */
  pushLanded: boolean
  /** What `git status` says from its second call on (something changed after the checks). */
  statusLate?: string
  /** `git status` fails once the version is set. */
  statusFailsAfterVersion: boolean
  /** Extra files `npm run notices` rewrites besides the notices. */
  untracked: string[]
}

function world(over: Partial<World> = {}): World {
  return {
    branch: 'main',
    status: '',
    head: HEAD,
    headSubject: `Changelog for ${VERSION}`,
    remoteMain: HEAD,
    ciRuns: [green()],
    canaryRuns: [canaryGreen()],
    now: NOW,
    changelog: CHANGELOG,
    currentVersion: '1.1.0',
    localTags: ['v1.0.2', 'v1.1.0'],
    remoteTags: ['v1.0.2', 'v1.1.0'],
    versionChanges: VERSION_FILES,
    noticesChange: false,
    setVersionFails: false,
    noticesFails: false,
    tagFails: false,
    pushFails: false,
    commitFails: false,
    restoreFails: false,
    deleteTagFails: false,
    pushLanded: false,
    statusFailsAfterVersion: false,
    untracked: [],
    ...over,
  }
}

interface Fake {
  host: PrepareHost
  calls: string[]
  /** The porcelain lines the tree has now. */
  tree: () => string
}

function fake(w: World): Fake {
  const changed = new Set<string>()
  const calls: string[] = []
  let statusCalls = 0
  let versionSet = false
  const status = () => {
    statusCalls++
    if (w.statusFailsAfterVersion && versionSet) throw new Error('git status boom')
    const base = w.statusLate !== undefined && statusCalls >= 2 ? w.statusLate : w.status

    return [...base.split('\n').filter((line) => line !== ''), ...[...changed].map((path) => ` M ${path}`), ...w.untracked.map((path) => `?? ${path}`)].join('\n')
  }
  const host: PrepareHost = {
    branch: async () => w.branch,
    status: async () => status(),
    headCommit: async () => w.head,
    headSubject: async () => w.headSubject,
    remoteMain: async () => {
      if (w.remoteMain instanceof Error) throw w.remoteMain

      return w.remoteMain
    },
    ciRuns: async () => {
      if (w.ciRuns instanceof Error) throw w.ciRuns

      return w.ciRuns
    },
    canaryRuns: async () => {
      if (w.canaryRuns instanceof Error) throw w.canaryRuns

      return w.canaryRuns
    },
    now: () => w.now,
    changelog: async () => w.changelog,
    currentVersion: async () => w.currentVersion,
    tagExists: async (tag) => ({ local: w.localTags.includes(tag), remote: w.remoteTags.includes(tag) }),
    setVersion: async (version) => {
      calls.push(`setVersion ${version}`)
      versionSet = true
      if (w.setVersionFails) {
        changed.add(VERSION_FILES[0]!)
        throw new Error('version:set failed halfway')
      }
      for (const path of w.versionChanges) changed.add(path)
    },
    generateNotices: async () => {
      calls.push('notices')
      if (w.noticesFails) throw new Error('licence texts could not be read')
      if (w.noticesChange) changed.add(NOTICES)
    },
    diff: async (path) => `diff --git a/${path} b/${path}\n-old licence\n+new licence`,
    restore: async (paths) => {
      calls.push(`restore ${[...paths].sort().join(',')}`)
      if (w.restoreFails) throw new Error('git checkout failed: index.lock exists')
      for (const path of paths) changed.delete(path)
    },
    commit: async (paths, subject, body) => {
      calls.push(`commit ${[...paths].sort().join(',')} | ${subject} | ${body}`)
      if (w.commitFails) throw new Error('pre-commit hook failed')
      changed.clear()

      return 'c'.repeat(40)
    },
    tag: async (tag, message) => {
      calls.push(`tag ${tag} | ${message}`)
      if (w.tagFails) throw new Error('tag already exists')
    },
    deleteLocalTag: async (tag) => {
      calls.push(`deleteTag ${tag}`)
      if (w.deleteTagFails) throw new Error('tag is locked')
    },
    pushMain: async () => {
      calls.push('pushMain')
      if (w.pushFails) {
        // An error that does not say the server refused: the commit may have arrived (it is the one the fake's commit() returned).
        if (w.pushLanded) w.remoteMain = 'c'.repeat(40)
        throw new Error('remote rejected the push')
      }
    },
    pushTag: async (tag) => {
      calls.push(`pushTag ${tag}`)
      if (w.pushFails) {
        if (w.pushLanded) w.remoteTags = [...w.remoteTags, tag]
        throw new Error('remote rejected the push')
      }
    },
  }

  return { host, calls, tree: () => [...w.status.split('\n').filter((line) => line !== ''), ...[...changed].map((path) => ` M ${path}`)].join('\n') }
}

async function prepare(w: World, options: { version?: string; mode?: 'bump' | 'tag'; dryRun?: boolean } = {}) {
  const f = fake(w)
  const log: string[] = []
  const result = await releasePrepare({ version: options.version ?? VERSION, mode: options.mode ?? 'bump', dryRun: options.dryRun ?? false }, f.host, (line) => log.push(line))

  return { ...f, result, log }
}

/** A main after `--bump` was pushed: HEAD is the "Version X" commit, package.json says X, CI has run on it. */
const tagged = (over: Partial<World> = {}): World => world({ headSubject: `Version ${VERSION}`, currentVersion: VERSION, ...over })
const tagging = (w: World, dryRun = false) => prepare(w, { mode: 'tag', dryRun })

describe('a main that is ready for a release', () => {
  it('passes every check in a dry run, says what a real run would do, and writes nothing', async () => {
    const { result, calls, log } = await prepare(world(), { dryRun: true })

    expect(result.failures).toEqual([])
    expect(calls).toEqual([])
    expect(log.join('\n')).toMatch(/Dry run/)
    expect(log.join('\n')).toMatch(/version:set/)
    expect(log.join('\n')).toMatch(/notices/)
    expect(log.join('\n')).toMatch(/Version 1\.1\.1/)
  })

  it('says what each check of --bump found, and says nothing of CI', async () => {
    const { log } = await prepare(world(), { dryRun: true })
    const text = log.join('\n')

    expect(text).toMatch(/on main/)
    expect(text).toMatch(/working tree is clean/)
    expect(text).toMatch(/aaaaaaaaaaaa.*origin\/main|origin\/main.*aaaaaaaaaaaa/)
    expect(text).toMatch(/canary.*run 200.*green/i)
    expect(text).toMatch(/CHANGELOG\.md has an entry for 1\.1\.1/)
    expect(text).toMatch(/1\.1\.1 is newer than 1\.1\.0/)
    expect(text).toMatch(/v1\.1\.1 does not exist/)
    expect(text).not.toMatch(/ci\.yml/)
  })

  it('says what each check of --tag found', async () => {
    const { log } = await tagging(tagged(), true)
    const text = log.join('\n')

    expect(text).toMatch(/subject is "Version 1\.1\.1"/)
    expect(text).toMatch(/package\.json says 1\.1\.1/)
    expect(text).toMatch(/ci\.yml.*run 100.*green|green.*run 100/i)
    expect(text).toMatch(/canary.*run 200.*green/i)
    expect(text).toMatch(/v1\.1\.1 does not exist/)
  })

  it('says in a --bump dry run that a real run commits and pushes main, and that CI then has to run before --tag', async () => {
    const { log } = await prepare(world(), { dryRun: true })

    expect(log.join('\n')).toMatch(/push main/i)
    expect(log.join('\n')).toMatch(/--tag/)
    expect(log.join('\n')).not.toMatch(/push the tag/i)
  })

  it('passes every check of --tag in a dry run on the pushed version commit, says what a real run would do, and writes nothing', async () => {
    const { result, calls, log } = await tagging(tagged(), true)

    expect(result.failures).toEqual([])
    expect(calls).toEqual([])
    expect(log.join('\n')).toMatch(/Dry run/)
    expect(log.join('\n')).toMatch(/annotated tag v1\.1\.1/)
    expect(log.join('\n')).not.toMatch(/version:set/)
  })
})

describe('what it refuses, and that a refusal changes nothing', () => {
  const refuses = async (w: World, pattern: RegExp, mode: 'bump' | 'tag' = 'bump') => {
    const { result, calls } = await prepare(w, { mode })

    expect(result.failures.some((line) => pattern.test(line))).toBe(true)
    expect(calls).toEqual([])
    expect(result.commit).toBeUndefined()
  }

  it.each([
    ['another branch', 'release-prep'],
    ['a detached HEAD', 'HEAD'],
  ])('refuses %s', async (_name, branch) => {
    await refuses(world({ branch }), /not on main/i)
  })

  it('refuses a modified file, naming it', async () => {
    await refuses(world({ status: ' M web/src/App.tsx' }), /working tree.*web\/src\/App\.tsx/i)
  })

  it('refuses an untracked file (it is part of the tree too)', async () => {
    await refuses(world({ status: '?? notes.txt' }), /working tree.*notes\.txt/i)
  })

  it('refuses a staged change', async () => {
    await refuses(world({ status: 'M  package.json' }), /working tree.*package\.json/i)
  })

  it('names at most five of many changed files and counts the rest', async () => {
    const status = Array.from({ length: 9 }, (_, index) => ` M file${index}.ts`).join('\n')
    const { result } = await prepare(world({ status }))
    const line = result.failures.find((entry) => /working tree/i.test(entry))!

    expect(line).toMatch(/file0\.ts/)
    expect(line).toMatch(/file4\.ts/)
    expect(line).not.toMatch(/file5\.ts/)
    expect(line).toMatch(/and 4 more/)
  })

  it('refuses a HEAD that is not the commit origin/main is at (unpushed or behind), naming both', async () => {
    await refuses(world({ remoteMain: 'b'.repeat(40) }), /aaaaaaaaaaaa.*bbbbbbbbbbbb/)
  })

  it('refuses when origin/main cannot be read', async () => {
    await refuses(world({ remoteMain: new Error('git ls-remote failed') }), /origin\/main.*could not be read.*ls-remote/i)
  })

  it('refuses a commit that no ci.yml run has been made for, and says how to get one (--tag)', async () => {
    await refuses(tagged({ ciRuns: [] }), /no ci\.yml run.*aaaaaaaaaaaa/i, 'tag')
  })

  describe('the canary (BL-127)', () => {
    it('refuses a canary run that ended red, naming it', async () => {
      await refuses(world({ canaryRuns: [canaryGreen({ conclusion: 'failure' })] }), /canary.*run 200.*failure/i)
    })

    it('refuses a canary run that is still going', async () => {
      await refuses(world({ canaryRuns: [canaryGreen({ status: 'in_progress', conclusion: '' })] }), /canary.*run 200.*in_progress/i)
    })

    it('refuses when the canary has never run, and says how to start it', async () => {
      await refuses(world({ canaryRuns: [] }), /no canary run.*gh workflow run canary\.yml/i)
    })

    it('refuses a green canary run over about 36 hours old and says the schedule may be switched off', async () => {
      await refuses(world({ canaryRuns: [canaryGreen({ createdAt: '2026-10-20T05:20:00Z' })] }), /canary.*run 200.*hours old.*switched off.*60 days/i)
    })

    it('refuses when the canary\'s runs cannot be read, naming the cause', async () => {
      await refuses(world({ canaryRuns: new Error('gh run list failed: not logged in') }), /canary.*could not be read.*not logged in/i)
    })

    it('runs every check even when the canary is red: one run says everything that is wrong', async () => {
      const { result } = await tagging(tagged({ canaryRuns: [canaryGreen({ conclusion: 'failure' })], ciRuns: [] }))

      expect(result.failures.some((line) => /canary/i.test(line))).toBe(true)
      expect(result.failures.some((line) => /no ci\.yml run/i.test(line))).toBe(true)
    })

    it('refuses in a dry run too, and writes nothing', async () => {
      const { result, calls } = await prepare(world({ canaryRuns: [canaryGreen({ conclusion: 'failure' })] }), { dryRun: true })

      expect(result.failures.some((line) => /canary/i.test(line))).toBe(true)
      expect(calls).toEqual([])
    })
  })

  it.each([
    ['queued', { status: 'queued', conclusion: '' }, /queued/],
    ['in progress', { status: 'in_progress', conclusion: '' }, /in_progress/],
    ['failed', { conclusion: 'failure' }, /failure/],
    ['cancelled', { conclusion: 'cancelled' }, /cancelled/],
    ['timed out', { conclusion: 'timed_out' }, /timed_out/],
  ])('--tag refuses a latest CI run that is %s', async (_name, run, pattern) => {
    await refuses(tagged({ ciRuns: [green(run)] }), pattern, 'tag')
  })

  it.each([
    ['missing', []],
    ['queued', [green({ status: 'queued', conclusion: '' })]],
    ['in progress', [green({ status: 'in_progress', conclusion: '' })]],
    ['red', [green({ conclusion: 'failure' })]],
    ['cancelled', [green({ conclusion: 'cancelled' })]],
    ['unreadable', new Error('gh: not logged in')],
  ])('--bump does not look at CI: the run on the changelog commit may be %s (the bump push cancels it)', async (_name, ciRuns) => {
    const { result } = await prepare(world({ ciRuns }), { dryRun: true })

    expect(result.failures).toEqual([])
  })

  it('judges by the LATEST run: an older green one does not save a newer red one, and an older red one does not matter', async () => {
    const red = await tagging(tagged({ ciRuns: [green({ id: 1, createdAt: '2026-10-21T10:00:00Z' }), green({ id: 2, createdAt: '2026-10-21T12:00:00Z', conclusion: 'failure' })] }), true)
    const fixed = await tagging(tagged({ ciRuns: [green({ id: 1, createdAt: '2026-10-21T10:00:00Z', conclusion: 'failure' }), green({ id: 2, createdAt: '2026-10-21T12:00:00Z' })] }), true)

    expect(red.result.failures.some((line) => /run 2/.test(line) && /failure/.test(line))).toBe(true)
    expect(fixed.result.failures).toEqual([])
  })

  it('ignores a run of another commit, even if the host hands one over', async () => {
    await refuses(tagged({ ciRuns: [green({ headSha: 'd'.repeat(40) })] }), /no ci\.yml run/i, 'tag')
  })

  it('refuses when the CI runs cannot be listed', async () => {
    await refuses(tagged({ ciRuns: new Error('gh: not logged in') }), /ci\.yml.*could not be read.*not logged in/i, 'tag')
  })

  it('refuses a CHANGELOG with no entry for the version', async () => {
    await refuses(world({ changelog: CHANGELOG.replace(`## [${VERSION}]`, '## [1.1.2]') }), /CHANGELOG\.md has no entry for 1\.1\.1/)
  })

  it('does not take 1.1.10 for 1.1.1', async () => {
    await refuses(world({ changelog: CHANGELOG.replace(`## [${VERSION}]`, '## [1.1.10]') }), /no entry for 1\.1\.1/)
  })

  it('does not take a mention in the text for a heading', async () => {
    await refuses(world({ changelog: `# Changelog\n\nWatch for [1.1.1] soon.\n\n## [1.1.0] - 19 October 2026\n\n- x\n` }), /no entry for 1\.1\.1/)
  })

  it('refuses an entry with nothing under it', async () => {
    await refuses(world({ changelog: `# Changelog\n\n## [${VERSION}] - 22 October 2026\n\n## [1.1.0] - 19 October 2026\n\n- Added stuff.\n` }), /entry for 1\.1\.1 is empty/i)
  })

  it('accepts the heading with or without a date', async () => {
    const bare = await prepare(world({ changelog: `## [${VERSION}]\n\n- x\n` }), { dryRun: true })

    expect(bare.result.failures).toEqual([])
  })

  it.each([
    ['the version the app has now', '1.1.0'],
    ['an older version', '1.0.9'],
  ])('refuses %s', async (_name, version) => {
    const { result, calls } = await prepare(world({ changelog: CHANGELOG.replace(`## [${VERSION}]`, `## [${version}]`) }), { version })

    expect(result.failures.some((line) => /not newer than 1\.1\.0/.test(line))).toBe(true)
    expect(calls).toEqual([])
  })

  it.each([
    ['locally', { localTags: ['v1.1.0', TAG] }, /already exists locally/],
    ['on origin', { remoteTags: ['v1.1.0', TAG] }, /already exists on origin/],
  ])('refuses a tag that exists %s', async (_name, over, pattern) => {
    await refuses(world(over), pattern)
  })

  it('says every refusal at once, not only the first', async () => {
    const { result } = await tagging(tagged({ branch: 'x', status: ' M a.ts', ciRuns: [], changelog: '' }))

    expect(result.failures.length).toBeGreaterThanOrEqual(4)
    expect(result.failures.every((line) => !line.includes('\n'))).toBe(true)
  })

  it('refuses a version that is not a version', async () => {
    await expect(prepare(world(), { version: '1.1' })).rejects.toThrow(/not a version/i)
  })
})

describe('--bump: a real run', () => {
  it('sets the version, regenerates the notices, commits only the version files and pushes main: no tag, no CI check', async () => {
    const { result, calls, log } = await prepare(world({ ciRuns: [] }))

    expect(result.failures).toEqual([])
    expect(calls).toEqual([`setVersion ${VERSION}`, 'notices', `commit ${[...VERSION_FILES].sort().join(',')} | Version ${VERSION} | npm run version:set -w @listulator/server -- ${VERSION} (${VERSION_FILES.length} files, version lines only).`, 'pushMain'])
    expect(result).toMatchObject({ commit: 'c'.repeat(40), tagged: false, pushed: true })
    expect(log.join('\n')).toMatch(/Pushed main/)
    expect(log.join('\n')).toContain(`npm run release:prepare -- ${VERSION} --tag`)
    expect(log.join('\n')).toMatch(/CI|ci\.yml/)
  })

  it('never makes a tag and never pushes a tag', async () => {
    const { calls } = await prepare(world())

    expect(calls.some((call) => call.startsWith('tag') || call.startsWith('pushTag'))).toBe(false)
  })

  it('stops when the notices change, shows the diff, and puts every file back as it was', async () => {
    const { result, calls, log } = await prepare(world({ noticesChange: true }))

    expect(result.failures.some((line) => /THIRD-PARTY-NOTICES\.txt changed/.test(line))).toBe(true)
    expect(log.join('\n')).toMatch(/-old licence/)
    expect(log.join('\n')).toMatch(/\+new licence/)
    expect(calls.at(-1)).toBe(`restore ${[...VERSION_FILES, NOTICES].sort().join(',')}`)
    expect(calls.some((call) => call.startsWith('commit'))).toBe(false)
    expect(result.commit).toBeUndefined()
  })

  it('stops when version:set changes a file that is not a version file, puts back ONLY the version files and leaves the other alone', async () => {
    const { result, calls, tree } = await prepare(world({ versionChanges: [...VERSION_FILES, 'web/src/App.tsx'] }))

    // It stops right after version:set, blaming version:set, before the notices tool runs on a tree that is already wrong.
    expect(result.failures).toEqual([expect.stringMatching(/^version:set changed a file that is not a version file: web\/src\/App\.tsx.*left as it is/)])
    expect(calls).toEqual([`setVersion ${VERSION}`, `restore ${[...VERSION_FILES].sort().join(',')}`])
    // A change this tool cannot attribute may be the owner's own edit: it is named, never discarded.
    expect(tree()).toContain(' M web/src/App.tsx')
  })

  it('never discards a change of the owner’s: only the version files are put back, whatever else is in the tree', async () => {
    const { result, calls, tree } = await prepare(world({ noticesChange: true, versionChanges: [...VERSION_FILES, 'docs/notes.md'] }))

    expect(result.failures).toHaveLength(1)
    expect(calls.filter((call) => call.startsWith('restore'))).toEqual([`restore ${[...VERSION_FILES].sort().join(',')}`])
    expect(tree()).toContain(' M docs/notes.md')
  })

  it('refuses when something changed in the tree between the checks and the first write, and writes nothing', async () => {
    const { result, calls } = await prepare(world({ statusLate: ' M web/src/App.tsx' }))

    expect(result.failures).toEqual([expect.stringMatching(/changed while the checks ran.*web\/src\/App\.tsx/)])
    expect(calls).toEqual([])
  })

  it('reports an unexpected error in the write phase as a failure and puts its own files back', async () => {
    const { result, calls } = await prepare(world({ statusFailsAfterVersion: true }))

    expect(result.failures.some((line) => /git status boom/.test(line))).toBe(true)
    // It cannot ask which files changed, so it puts back every file it could have changed.
    expect(calls.at(-1)).toBe(`restore ${[...VERSION_FILES, NOTICES].sort().join(',')}`)
    expect(calls.some((call) => call.startsWith('commit') || call.startsWith('tag') || call.startsWith('push'))).toBe(false)
  })

  it('stops when version:set changes nothing', async () => {
    const { result, calls } = await prepare(world({ versionChanges: [] }))

    expect(result.failures.some((line) => /version:set changed nothing/.test(line))).toBe(true)
    expect(calls.some((call) => call.startsWith('commit'))).toBe(false)
  })

  it('restores what a failed version:set left behind, and says it failed', async () => {
    const { result, calls } = await prepare(world({ setVersionFails: true }))

    expect(result.failures.some((line) => /version:set.*failed halfway/.test(line))).toBe(true)
    expect(calls.at(-1)).toBe(`restore ${VERSION_FILES[0]}`)
  })

  it('restores when the notices tool fails', async () => {
    const { result, calls } = await prepare(world({ noticesFails: true }))

    expect(result.failures.some((line) => /notices.*licence texts could not be read/.test(line))).toBe(true)
    expect(calls.at(-1)).toBe(`restore ${[...VERSION_FILES].sort().join(',')}`)
    expect(calls.some((call) => call.startsWith('commit'))).toBe(false)
  })

  it('when the commit is refused (a hook), puts the files back and tags and pushes nothing', async () => {
    const { result, calls } = await prepare(world({ commitFails: true }))

    expect(result.failures.some((line) => /commit failed.*pre-commit hook failed/.test(line))).toBe(true)
    expect(calls.at(-1)).toBe(`restore ${[...VERSION_FILES].sort().join(',')}`)
    expect(calls.some((call) => call.startsWith('tag') || call.startsWith('push'))).toBe(false)
    expect(result.commit).toBeUndefined()
  })

  it('when putting the files back fails too, keeps BOTH reasons and says how to do it by hand', async () => {
    const { result } = await prepare(world({ noticesChange: true, restoreFails: true }))

    expect(result.failures.some((line) => /THIRD-PARTY-NOTICES\.txt changed/.test(line))).toBe(true)
    expect(result.failures.some((line) => /could not be put back.*index\.lock/.test(line) && /git checkout --/.test(line))).toBe(true)
  })

  it('when the commit is refused (a hook), puts the files back and pushes nothing', async () => {
    const { result, calls } = await prepare(world({ commitFails: true }))

    expect(result.failures.some((line) => /commit failed.*pre-commit hook failed/.test(line))).toBe(true)
    expect(calls.at(-1)).toBe(`restore ${[...VERSION_FILES].sort().join(',')}`)
    expect(calls.some((call) => call.startsWith('push'))).toBe(false)
    expect(result.commit).toBeUndefined()
  })

  it('when the push is refused: keeps the commit, says it is local and not pushed, and how to push it', async () => {
    const { result, calls } = await prepare(world({ pushFails: true }))

    expect(result.failures).toEqual([expect.stringMatching(/push.*remote rejected the push.*cccccccccccc.*local.*not pushed/i)])
    expect(result.failures[0]).toContain('git push origin main')
    expect(calls.at(-1)).toBe('pushMain')
    expect(result).toMatchObject({ commit: 'c'.repeat(40), tagged: false, pushed: false })
  })

  it('when the push reports an error but origin/main IS at the commit: says to look at GitHub and does not claim it was not pushed', async () => {
    const { result } = await prepare(world({ pushFails: true, pushLanded: true }))

    expect(result.failures).toEqual([expect.stringMatching(/reported an error.*IS the commit origin\/main is at.*GitHub/)])
    expect(result.failures[0]).not.toMatch(/not pushed/)
    expect(result).toMatchObject({ commit: 'c'.repeat(40), pushed: true })
  })

  it('when the push fails and origin cannot be asked, says it does not know and does not claim either', async () => {
    const w = world({ pushFails: true })
    const f = fake(w)
    let asked = 0
    f.host.remoteMain = async () => {
      if (asked++ === 0) return HEAD
      throw new Error('network is down')
    }

    const result = await releasePrepare({ version: VERSION, mode: 'bump', dryRun: false }, f.host, () => undefined)

    expect(result.failures).toEqual([expect.stringMatching(/could not be asked whether it arrived.*look at GitHub/)])
    expect(result.failures[0]).not.toMatch(/was not pushed/)
    expect(result.pushed).toBe(false)
  })

  it('says what it is running before the two slow steps', async () => {
    const { log } = await prepare(world())

    expect(log.join('\n')).toMatch(/Running version:set 1\.1\.1/)
    expect(log.join('\n')).toMatch(/Running npm run notices/)
  })
})

describe('--tag: what it refuses', () => {
  const refusesTag = async (w: World, pattern: RegExp) => {
    const { result, calls } = await tagging(w)

    expect(result.failures.some((line) => pattern.test(line))).toBe(true)
    expect(calls).toEqual([])
    expect(result.tagged).toBe(false)
  }

  it('refuses a HEAD that is not the "Version X" commit, and says to run --bump first', async () => {
    await refusesTag(tagged({ headSubject: 'Changelog for 1.1.1' }), /HEAD.*"Changelog for 1\.1\.1".*not "Version 1\.1\.1".*--bump/s)
  })

  it('does not take "Version 1.1.10" or a longer subject for "Version 1.1.1"', async () => {
    await refusesTag(tagged({ headSubject: 'Version 1.1.10' }), /not "Version 1\.1\.1"/)
    await refusesTag(tagged({ headSubject: 'Version 1.1.1 (again)' }), /not "Version 1\.1\.1"/)
  })

  it('refuses when package.json does not say the version yet', async () => {
    await refusesTag(tagged({ currentVersion: '1.1.0' }), /package\.json says 1\.1\.0, not 1\.1\.1/)
  })

  it('refuses a HEAD origin/main is not at, so a commit that was not pushed is never tagged', async () => {
    await refusesTag(tagged({ remoteMain: 'b'.repeat(40) }), /aaaaaaaaaaaa.*bbbbbbbbbbbb/)
  })

  it.each([
    ['queued', { status: 'queued', conclusion: '' }, /queued/],
    ['in progress', { status: 'in_progress', conclusion: '' }, /in_progress/],
    ['red', { conclusion: 'failure' }, /failure/],
  ])('refuses while CI on the version commit is %s', async (_name, run, pattern) => {
    await refusesTag(tagged({ ciRuns: [green(run)] }), pattern)
  })

  it('refuses a version commit CI has not run on (nothing pushed it, or the run was never made)', async () => {
    await refusesTag(tagged({ ciRuns: [] }), /no ci\.yml run.*aaaaaaaaaaaa/i)
  })

  it('refuses an old canary, a tag that exists and a dirty tree, as --bump does', async () => {
    await refusesTag(tagged({ canaryRuns: [canaryGreen({ createdAt: '2026-10-19T05:20:00Z' })] }), /canary/i)
    await refusesTag(tagged({ remoteTags: ['v1.1.0', TAG] }), /already exists on origin/)
    await refusesTag(tagged({ status: ' M web/src/App.tsx' }), /working tree.*web\/src\/App\.tsx/i)
  })

  it('refuses when the CHANGELOG at HEAD has no entry for the version', async () => {
    await refusesTag(tagged({ changelog: CHANGELOG.replace(`## [${VERSION}]`, '## [1.1.2]') }), /CHANGELOG\.md has no entry for 1\.1\.1/)
  })

  it('reads the subject of the commit it checked, not of the commit it finds later', async () => {
    const w = tagged()
    const f = fake(w)
    let asked = 0
    f.host.headCommit = async () => (asked++ === 0 ? HEAD : 'd'.repeat(40))

    const result = await releasePrepare({ version: VERSION, mode: 'tag', dryRun: false }, f.host, () => undefined)

    expect(result.failures).toEqual([expect.stringMatching(/HEAD moved while the checks ran.*aaaaaaaaaaaa.*dddddddddddd/)])
    expect(f.calls).toEqual([])
  })
})

describe('--tag: a real run', () => {
  it('makes the annotated tag on HEAD and pushes the tag only: no version:set, no notices, no commit, no push of main', async () => {
    const { result, calls, log, tree } = await tagging(tagged())

    expect(result.failures).toEqual([])
    expect(calls).toEqual([`tag ${TAG} | Listulator ${VERSION}`, `pushTag ${TAG}`])
    expect(result).toMatchObject({ tagged: true, pushed: true })
    expect(result.commit).toBeUndefined()
    expect(tree()).toBe('')
    expect(log.join('\n')).toMatch(/Release.*run|release:audit/i)
  })

  it('when the tag cannot be made: does not push', async () => {
    const { result, calls } = await tagging(tagged({ tagFails: true }))

    expect(result.failures.some((line) => /tag already exists/.test(line))).toBe(true)
    expect(calls.some((call) => call.startsWith('pushTag'))).toBe(false)
    expect(result.tagged).toBe(false)
  })

  it('when the push fails: takes the local tag away again and says how things stand', async () => {
    const { result, calls } = await tagging(tagged({ pushFails: true }))

    expect(result.failures.some((line) => /push.*remote rejected the push/.test(line) && /not pushed/.test(line))).toBe(true)
    expect(calls).toEqual([`tag ${TAG} | Listulator ${VERSION}`, `pushTag ${TAG}`, `deleteTag ${TAG}`])
    expect(result).toMatchObject({ tagged: false, pushed: false })
  })

  it('when the push reports an error but the tag IS on origin, keeps the local tag and says to look at GitHub', async () => {
    const { result, calls } = await tagging(tagged({ pushFails: true, pushLanded: true }))

    expect(result.failures.some((line) => /on origin/.test(line) && /GitHub/.test(line))).toBe(true)
    expect(calls.some((call) => call.startsWith('deleteTag'))).toBe(false)
    expect(result).toMatchObject({ tagged: true, pushed: true })
  })

  it('when the push fails and origin cannot be asked whether it arrived, keeps the tag and does not claim it was not pushed', async () => {
    const w = tagged({ pushFails: true })
    const f = fake(w)
    let asked = 0
    f.host.tagExists = async () => {
      if (asked++ === 0) return { local: false, remote: false }
      throw new Error('network is down')
    }

    const result = await releasePrepare({ version: VERSION, mode: 'tag', dryRun: false }, f.host, () => undefined)

    expect(result.failures).toEqual([expect.stringMatching(/could not be asked whether it arrived.*look at GitHub/)])
    expect(result.failures[0]).not.toMatch(/was not pushed/)
    expect(f.calls.some((call) => call.startsWith('deleteTag'))).toBe(false)
  })

  it('does not say the local tag was removed when it could not be', async () => {
    const { result } = await tagging(tagged({ pushFails: true, deleteTagFails: true }))

    expect(result.failures.some((line) => /could not be removed.*tag is locked/.test(line) && /git tag -d v1\.1\.1/.test(line))).toBe(true)
    expect(result.failures.some((line) => /was removed again/.test(line))).toBe(false)
  })
})

describe('the command line', () => {
  it('takes a version and one of --bump and --tag, with --dry-run, in any order', () => {
    expect(parseReleasePrepareArguments(['1.1.1', '--bump'])).toEqual({ version: '1.1.1', mode: 'bump', dryRun: false })
    expect(parseReleasePrepareArguments(['--tag', '1.1.1'])).toEqual({ version: '1.1.1', mode: 'tag', dryRun: false })
    expect(parseReleasePrepareArguments(['1.1.1', '--dry-run', '--tag'])).toEqual({ version: '1.1.1', mode: 'tag', dryRun: true })
    expect(parseReleasePrepareArguments(['--dry-run', '--bump', '1.1.1'])).toEqual({ version: '1.1.1', mode: 'bump', dryRun: true })
  })

  it.each([['1.1.1'], ['1.1.1', '--dry-run']])('refuses %j, which names neither: there is no way to commit without pushing, or to skip the CI run on the release commit', (...args) => {
    const refusal = parseReleasePrepareArguments(args)

    expect(refusal).toMatch(/--bump/)
    expect(refusal).toMatch(/--tag/)
    expect(refusal).toMatch(/CI/)
  })

  it('refuses --bump and --tag together: they are two steps with a CI run between them', () => {
    expect(parseReleasePrepareArguments(['1.1.1', '--bump', '--tag'])).toMatch(/one at a time.*CI/is)
  })

  it('says to leave the v off, since the tag is made from the version', () => {
    expect(parseReleasePrepareArguments(['v1.1.1', '--tag'])).toMatch(/without the v/i)
  })

  it.each([
    ['no version', ['--bump']],
    ['only flags', ['--tag']],
    ['a word', ['latest', '--bump']],
    ['two versions', ['1.1.1', '1.1.2', '--bump']],
    ['an unknown option', ['1.1.1', '--force', '--tag']],
    ['a path-like version', ['1.1.1/../x', '--bump']],
  ])('refuses %s, in words', (_name, args) => {
    expect(typeof parseReleasePrepareArguments(args)).toBe('string')
  })
})

describe('the real git, gh and npm commands, as they are run (no shell)', () => {
  interface Call {
    command: string
    args: string[]
  }

  function recorder(answer: (call: Call) => { code: number; stdout?: string; stderr?: string } = () => ({ code: 0 })) {
    const calls: Call[] = []
    const runner: Runner = async (command, args) => {
      const call = { command, args }
      calls.push(call)
      const { code, stdout = '', stderr = '' } = answer(call)

      return { code, stdout, stderr }
    }

    return { calls, runner }
  }
  const files: Record<string, string> = { '/repo/CHANGELOG.md': CHANGELOG, '/repo/package.json': '{"name":"listulator","version":"1.1.0"}' }
  const host = (runner: Runner) => createPrepareHost(runner, '/repo', (path) => files[path]!)

  it('reads the branch, and says HEAD when detached', async () => {
    const { calls, runner } = recorder(() => ({ code: 0, stdout: 'main\n' }))

    expect(await host(runner).branch()).toBe('main')
    expect(calls[0]).toEqual({ command: 'git', args: ['rev-parse', '--abbrev-ref', 'HEAD'] })
  })

  it('reads the status with untracked files named one by one', async () => {
    const { calls, runner } = recorder(() => ({ code: 0, stdout: ' M a.ts\n?? b/c.ts\n' }))

    expect(await host(runner).status()).toBe(' M a.ts\n?? b/c.ts\n')
    expect(calls[0]!.args).toEqual(['status', '--porcelain', '--untracked-files=all'])
  })

  it('reads origin/main from the remote itself (ls-remote), not from a fetched copy', async () => {
    const { calls, runner } = recorder(() => ({ code: 0, stdout: `${HEAD}\trefs/heads/main\n` }))

    expect(await host(runner).remoteMain()).toBe(HEAD)
    expect(calls[0]!.args).toEqual(['ls-remote', 'origin', 'refs/heads/main'])
    await expect(host(recorder(() => ({ code: 0, stdout: '' })).runner).remoteMain()).rejects.toThrow(/refs\/heads\/main/)
    await expect(host(recorder(() => ({ code: 128, stderr: 'fatal: could not read' })).runner).remoteMain()).rejects.toThrow(/could not read/)
  })

  it('lists the ci.yml runs of one commit, as numbers', async () => {
    const answer = JSON.stringify([{ databaseId: 7, status: 'completed', conclusion: 'success', createdAt: '2026-10-21T13:59:51Z', headSha: HEAD }])
    const { calls, runner } = recorder(() => ({ code: 0, stdout: answer }))

    expect(await host(runner).ciRuns(HEAD)).toEqual([{ id: 7, status: 'completed', conclusion: 'success', createdAt: '2026-10-21T13:59:51Z', headSha: HEAD }])
    expect(calls[0]).toEqual({ command: 'gh', args: ['run', 'list', '--repo', 'gerharar/listulator', '--workflow', 'ci.yml', '--commit', HEAD, '--json', 'databaseId,status,conclusion,createdAt,headSha', '--limit', '20'] })
  })

  it('says so when gh cannot list the runs', async () => {
    await expect(host(recorder(() => ({ code: 1, stderr: 'gh: not logged in' })).runner).ciRuns(HEAD)).rejects.toThrow(/not logged in/)
  })

  it('lists the canary.yml runs with no commit (BL-127), and says so when gh cannot', async () => {
    const answer = JSON.stringify([{ databaseId: 9, status: 'completed', conclusion: 'success', createdAt: '2026-10-22T05:20:00Z', headSha: HEAD }])
    const { calls, runner } = recorder(() => ({ code: 0, stdout: answer }))

    expect(await host(runner).canaryRuns()).toEqual([{ id: 9, status: 'completed', conclusion: 'success', createdAt: '2026-10-22T05:20:00Z', headSha: HEAD }])
    expect(calls[0]).toEqual({ command: 'gh', args: ['run', 'list', '--repo', 'gerharar/listulator', '--workflow', 'canary.yml', '--json', 'databaseId,status,conclusion,createdAt,headSha', '--limit', '20'] })
    await expect(host(recorder(() => ({ code: 1, stderr: 'gh: not logged in' })).runner).canaryRuns()).rejects.toThrow(/not logged in/)
  })

  it('tells the time by the real clock', () => {
    expect(Math.abs(host(recorder().runner).now().getTime() - Date.now())).toBeLessThan(5000)
  })

  it('reads CHANGELOG.md and the current version from the files, and never writes either', async () => {
    const { runner } = recorder()
    const h = host(runner)

    expect(await h.changelog()).toBe(CHANGELOG)
    expect(await h.currentVersion()).toBe('1.1.0')
    expect(Object.keys(h)).not.toContain('writeChangelog')
  })

  it('asks whether a tag exists here (rev-parse) and on origin (ls-remote)', async () => {
    const { calls, runner } = recorder((call) => (call.args[0] === 'ls-remote' ? { code: 0, stdout: `${HEAD}\trefs/tags/${TAG}\n` } : { code: 1 }))

    expect(await host(runner).tagExists(TAG)).toEqual({ local: false, remote: true })
    expect(calls.map((call) => call.args)).toEqual([['rev-parse', '--verify', '--quiet', `refs/tags/${TAG}`], ['ls-remote', '--tags', 'origin', `refs/tags/${TAG}`]])
  })

  it('runs version:set and the notices through npm, naming the workspace', async () => {
    const { calls, runner } = recorder()

    await host(runner).setVersion(VERSION)
    await host(runner).generateNotices()

    expect(calls[0]).toEqual({ command: 'npm', args: ['run', 'version:set', '-w', '@listulator/server', '--', VERSION] })
    expect(calls[1]).toEqual({ command: 'npm', args: ['run', 'notices'] })
  })

  it('says what a failed npm step printed', async () => {
    await expect(host(recorder(() => ({ code: 1, stderr: 'ENOENT: no licence file' })).runner).generateNotices()).rejects.toThrow(/ENOENT/)
  })

  it('shows a file’s diff and puts files back with checkout', async () => {
    const { calls, runner } = recorder(() => ({ code: 0, stdout: 'a diff' }))

    expect(await host(runner).diff(NOTICES)).toBe('a diff')
    await host(runner).restore(['a.json', 'b.toml'])

    expect(calls[0]!.args).toEqual(['diff', '--', NOTICES])
    expect(calls[1]!.args).toEqual(['checkout', '--', 'a.json', 'b.toml'])
  })

  it('commits by adding the named files only, with a subject and a body, and never skips the hooks', async () => {
    const { calls, runner } = recorder((call) => (call.args[0] === 'rev-parse' ? { code: 0, stdout: `${'c'.repeat(40)}\n` } : { code: 0 }))

    const sha = await host(runner).commit(['a.json', 'b.toml'], 'Version 1.1.1', 'the body')

    expect(sha).toBe('c'.repeat(40))
    // The pathspec makes it commit those files and nothing else, whatever else happens to be staged.
    expect(calls.map((call) => call.args)).toEqual([['add', '--', 'a.json', 'b.toml'], ['commit', '-m', 'Version 1.1.1', '-m', 'the body', '--', 'a.json', 'b.toml'], ['rev-parse', 'HEAD']])
    expect(calls.flatMap((call) => call.args)).not.toContain('--no-verify')
    expect(calls.flatMap((call) => call.args)).not.toContain('-a')
  })

  it('takes the files out of the index again when the commit is refused, and says why', async () => {
    const { calls, runner } = recorder((call) => (call.args[0] === 'commit' ? { code: 1, stderr: 'hook: lint failed' } : { code: 0 }))

    await expect(host(runner).commit(['a.json'], 'Version 1.1.1', 'body')).rejects.toThrow(/lint failed/)

    expect(calls.map((call) => call.args)).toEqual([['add', '--', 'a.json'], ['commit', '-m', 'Version 1.1.1', '-m', 'body', '--', 'a.json'], ['reset', '-q', 'HEAD', '--', 'a.json']])
  })

  it('reads the subject of HEAD', async () => {
    const { calls, runner } = recorder(() => ({ code: 0, stdout: 'Version 1.1.1\n' }))

    expect(await host(runner).headSubject()).toBe('Version 1.1.1')
    expect(calls[0]).toEqual({ command: 'git', args: ['log', '-1', '--format=%s', 'HEAD'] })
  })

  it('makes an annotated tag, deletes a local tag, pushes main alone and pushes the tag alone (never both, never forced)', async () => {
    const { calls, runner } = recorder()

    await host(runner).tag(TAG, `Listulator ${VERSION}`)
    await host(runner).deleteLocalTag(TAG)
    await host(runner).pushMain()
    await host(runner).pushTag(TAG)

    expect(calls.map((call) => call.args)).toEqual([['tag', '-a', TAG, '-m', `Listulator ${VERSION}`], ['tag', '-d', TAG], ['push', 'origin', 'main'], ['push', 'origin', `refs/tags/${TAG}`]])
    expect(calls.flatMap((call) => call.args)).not.toContain('--no-verify')
    expect(calls.flatMap((call) => call.args)).not.toContain('--force')
    expect(calls.flatMap((call) => call.args)).not.toContain('--atomic')
  })

  it('says what a failed git command printed', async () => {
    await expect(host(recorder(() => ({ code: 1, stderr: 'remote: rejected' })).runner).pushTag(TAG)).rejects.toThrow(/rejected/)
  })
})
