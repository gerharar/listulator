import { selectPlural } from './plural.js'
import type { RichText, Widen } from './types.js'

/**
 * Every word the interface says, in English.
 *
 * One file so messaging can be adjusted without hunting through components,
 * and so a second language is a second file rather than a refactor.
 *
 * **Anything that varies is a function, not a string with a placeholder.**
 * English alone needs "1 entry" against "2 entries", "a month ago" against
 * "3 months ago"; other languages need more branches, not fewer. Keeping the
 * rule beside the words is what stops each surface reinventing it, and the
 * argument types mean a missed parameter fails to compile.
 *
 * Count-varying entries go through `selectPlural` (task 10.8b) so a
 * language needing more than English's one/other split — Russian's
 * one/few/many — has somewhere to put the extra forms, not just the ones
 * named here (`listCount`, `itemCount`, `marks.newCount`, and `duration` in
 * `ru.ts`). The rest of the file's count-based strings (`foundCount`,
 * `heldBack`, `updatedCount`) still hand-roll their own `n === 1` — not
 * every such string needed moving for this task, only these.
 *
 * Category labels live in the server's registry (`media_type` is an open
 * registry — SPEC.md §5), so `categories` here holds *optional overrides only*.
 * A new category must never require an entry in this file.
 */

export const en = {
  app: {
    loading: 'Loading…',
    unknownError: 'Whoops... something went wrong',
  },

  newList: {
    title: 'New List',
  },

  /** Book-search language names, by Open Library's three-letter code. */
  bookLanguages: {
    eng: 'English',
    spa: 'Spanish',
    fre: 'French',
    ger: 'German',
    ita: 'Italian',
    por: 'Portuguese',
    dut: 'Dutch',
    rus: 'Russian',
    pol: 'Polish',
    swe: 'Swedish',
    nor: 'Norwegian',
    dan: 'Danish',
    fin: 'Finnish',
    jpn: 'Japanese',
    chi: 'Chinese',
    kor: 'Korean',
  } as Record<string, string | undefined>,

  sourceSearch: {
    searchFailed: 'Search has failed to do its duty',
    defaultPlaceholder: 'Search…',
    /**
     * Nudges toward searching for a *source*, which is not the obvious thing to
     * type. Keyed by media type, and optional — a category with no entry falls
     * back to `defaultPlaceholder`, so adding a category needs nothing here.
     */
    placeholders: {
      movie: 'Find an actor, a director, or a film series',
      music: 'Find a band or an artist',
      book: 'Find an author',
    } as Record<string, string | undefined>,
    /** Book-category-only language filter. */
    languageLabel: 'Language',
    allLanguages: 'All',
    includeUnknown: 'Unknown',
    /** Music-category-only discography-type toggles. */
    discographyTypesLabel: 'Include',
    includeEp: 'EPs',
    includeSingle: 'Singles',
    includeLive: 'Live',
    includeCompilation: 'Compilations',
  },

  /**
   * Optional per-category overrides. The server's registry supplies every
   * label and description, and `media_type` is open, so a new category must
   * work without being named here. These two exist only because the design
   * handoff words them differently from the registry ("TV Series", "Pro
   * Wrestling") — the registry's own `label` is deliberately not renamed
   * (task 10.11, C1).
   */
  categories: {
    movie: {
      handTitlePlaceholder: 'Vin Diesel movies',
      handItemsPlaceholder:
        'Fast And Furious franchise:\nThe Fast and the Furious (2001)\nFast Five (2011)\n\n# The Chronicles of Riddick franchise\nPitch Black (2000)\nThe Chronicles of Riddick (2004)\nRiddick (2013)',
    },
    tv: {
      label: 'TV Series',
      handTitlePlaceholder: 'The Big Bang Theory',
      handItemsPlaceholder:
        'Season 1:\nS01E01: Pilot\nS01E02: The Big Bran Hypothesis\nS1E3: The Fuzzy Boots Corollary\n\n# Season 2\nS02E01: The Bad Fish Paradigm\nS02E02: The Codpiece Topology',
      handItemsHint:
        'One episode per line. A line ending in a colon, or starting with #, opens a season that lasts until the next one',
    },
    animation: {
      handTitlePlaceholder: 'Arcane animated series',
      handItemsPlaceholder:
        'Season 1:\nWelcome to the Playground\nSome Mysteries Are Better Left Unsolved\n\n# Season 2\nHeavy Is the Crown\nWatch It All Burn',
    },
    documentary: {
      handTitlePlaceholder: 'David Attenborough documentaries',
      handItemsPlaceholder:
        'The Blue Planet:\nOcean World\nThe Deep\n\n# Planet Earth\nFrom Pole To Pole\nMountains\nFresh Water',
    },
    wrestling: {
      label: 'Pro Wrestling',
      handTitlePlaceholder: 'The Undertaker PPV matches',
      handItemsPlaceholder:
        'The Streak:\nWrestleMania VII (Jimmy Snuka)\nWrestleMania VIII (Jake Roberts)\n\n# Survivor Series\nSurvivor Series 1990 (Survivor Series match)\nSurvivor Series 1991 (singles match)',
    },
    mma: {
      handTitlePlaceholder: 'UFC title fights',
      handItemsPlaceholder:
        'Heavyweight Title:\nUFC 12 (Coleman vs Severn)\nUFC 14 (Smith vs Coleman)\n\n# Lightweight Title\nUFC 30 (Pulver vs Uno)\nUFC 33 (Pulver vs Hallman)',
    },
    game: {
      handTitlePlaceholder: 'Pokémon franchise games',
      handItemsPlaceholder:
        'First Generation:\nPokémon Red\nPokémon Blue\n\n# Second Generation\nPokémon Gold\nPokémon Silver',
    },
    comic: {
      handTitlePlaceholder: 'Spider-Man Clone Saga',
      handItemsPlaceholder:
        'Phase 1 (Prelude):\nSpider-Man: The Lost Years #1\nSpider-Man: The Lost Years #2\n\n# Phase 2 (The Scarlet Spider)\nThe Amazing Spider-Man #400\nSpider-Man (1990) #57',
      handItemsHint:
        'One issue or volume per line. A line ending in a colon, or starting with #, opens a group that lasts until the next one',
    },
    book: {
      handTitlePlaceholder: 'Discworld novels',
      handItemsPlaceholder:
        'Rincewind:\nThe Colour of Magic\nThe Light Fantastic\n\n# Death\nMort\nReaper Man',
      handItemsHint:
        'One book per line. A line ending in a colon, or starting with #, opens a group that lasts until the next one',
    },
    music: {
      handTitlePlaceholder: 'Cannibal Corpse discography',
      handItemsPlaceholder:
        'Studio albums:\nEaten Back to Life\nButchered At Birth\nTomb Of The Mutilated\n\n# EPs and singles\nHammer Smashed Face\nWorm Infested',
      handItemsHint:
        'One release per line. A line ending in a colon, or starting with #, opens a group that lasts until the next one',
    },
    youtube: {
      handTitlePlaceholder: 'Dungeon Soup',
      handItemsPlaceholder:
        'Chaotic Good Barbarian, Season 1:\nImmortality Killed The Lich\nHearse of Strahd\n\n# Chaotic Good Barbarian, Season 2\nI HAVE NO LUCK AND I MUST SCREAM\nONI-GIRI',
    },
    mega: {
      handTitlePlaceholder: 'The Witcher - everything',
      handItemsPlaceholder:
        'Books:\nThe Last Wish\nSword of Destiny\n\n# Games\nThe Witcher 1\nThe Witcher 2',
    },
  } as Record<
    string,
    | {
        label?: string
        /** A shorter name for the List Vault's category column alone, where the full one is cut there (X-055); everywhere else reads `label`. */
        columnLabel?: string
        description?: string
        /** Add by hand's examples for this category (11.16); absent: the neutral ones in `quantum.addByHand`. */
        handTitlePlaceholder?: string
        handItemsPlaceholder?: string
        handItemsHint?: string
      }
    | undefined
  >,

  /**
   * Errors the server raises, keyed by the code it sends. The server names the
   * situation (`server/src/apiErrors.ts`); the sentence is written here, so a
   * message is never worded in two places.
   *
   * A code with no entry here falls through to whatever the response carried,
   * and then to `request.failed` — so the two sides drifting degrades the
   * wording rather than breaking the page.
   */
  errors: {
    'search.queryRequired': (): string => 'Hey, give me something to search for first',
    'search.unavailable': (p: { category: string }): string => `Search is not available for ${p.category}. You can import a list or create one manually`,
    'search.unavailableOffline': (p: { category: string }): string => `Search is not available for ${p.category}, and List Vault could not be reached. Try later or create a list by hand`,
    'list.unknownCategory': (p: { key: string }): string => `All thumbs alert: cannot import list, unknown category ‘${p.key}’. Check your category spelling against CONTRIBUTING.md, that's usually the problem`,
    'list.sourceEmpty': (p: { title: string }): string => `Premature listulation detected: found nothing to import for "${p.title}"`,
    'list.sourceTooLarge': (p: { title?: string; count: number; max: number }): string =>
      `${p.title ? `"${p.title}"` : 'This source'} is too big for one list: ${p.count.toLocaleString('en')} items, and a list holds at most ${p.max.toLocaleString('en')}`,
    'list.fileInvalid': (p: { detail?: string }): string =>
      `Wrong hole, buddy: your file is a square peg trying to penetrate a round hole, so it cannot be imported. Make sure it's in a properly formatted YAML format and has all required fields${p.detail ? `. Parser says: ${p.detail}` : ''}`,
    'list.fileSyntax': (p: { line?: number }): string =>
      p.line
        ? `All thumbs alert: cannot import list, syntax error on line ${p.line}`
        : `All thumbs alert: cannot import list, syntax error`,
    'list.fileNoItems': (): string => 'Premature listulation detected: cannot import list, no items found',
    'list.fileMissingTitle': (): string => 'Premature listulation detected: cannot import list, no title found',
    'list.fileItemMissingTitle': (p: { index: number }): string => `Alzheimer's relapse detected: cannot import list, item ${p.index} has no title`,
    'list.fileItemNotesTooLong': (p: { index: number; max: number }): string => `Marcel Proust reincarnation detected: cannot import list, item ${p.index}'s notes are over ${p.max} characters`,
    'list.alreadyExists': (): string => `Fastest hand in the West detected: this list already exists, so nothing was restored`,
    'item.invalidYear': (): string => "Years require all four digits or '?' if unsure (199? / 19??)",
    'item.invalidMinutes': (): string => 'A duration is a whole number of minutes from 1 to 99999',
    'item.noteTooLong': (): string => 'Take it easy, Marcel Proust: a note can only have up to 2048 characters',
    'group.nameEmpty': (): string => 'A man needs a group name',
    'group.nameTaken': (): string => `Alzheimer's relapse detected: this list already has a group with such name`,
    'group.notEmpty': (): string => 'You can delete a group only when you embrace its emptiness',
    'group.orderMismatch': (): string => 'The groups changed since you loaded this list, so reload it and try again',
    'reset.unavailable': (): string => 'This list has no source to reset it to, and you should not be seeing this message',
    'name.tooLong': (p: { max: number }): string => `This name is tooo looong: use ${p.max} characters at most`,
    'refresh.handMadeList': (): string => 'This list was a hand job, so there is nothing to check against',
    'refresh.searchUnavailable': (p: { category: string }): string => `Search is not available for ${p.category}`,
  },

  /** Failures with no code: the network, or a server that said something new. */
  request: {
    /** Told apart from "the server said no" — in development it is the common one. */
    unreachable: 'Cannot reach the server. Is anybody there?',
    failed: (status: number): string => `Request failed (${status})`,
    unknown: 'Whoops... something went wrong',
  },

  /** `time_to_consume_minutes` for display. Minutes are the storage unit. */
  duration: {
    minutes: (m: number): string => `${m}m`,
    hours: (h: number): string => `${h}h`,
    hoursMinutes: (h: number, m: number): string => `${h}h ${m}m`,
  },

  /**
   * "When did I last touch this", used to explain why a suggestion was picked.
   * Deliberately vague at the long end — "8 months ago" says everything
   * "on 3 January" does, and reads faster.
   */
  timeAgo: {
    never: 'never touched',
    today: 'today',
    yesterday: 'yesterday',
    days: (n: number): string => `${n} days ago`,
    aMonth: 'a month ago',
    months: (n: number): string => `${n} months ago`,
    aYear: 'a year ago',
    years: (n: number): string => `${n} years ago`,
  },

  /** Quantum progress and marks primitives (task 10.6). */
  quantum: {
    /** The whole-app error screen (AppErrorBoundary): shown instead of a blank window. */
    crash: {
      headline: 'Whoops... ',
      explanation: 'Listulator hit an unexpected error and shat its pants in profound existential terror. Do not worry, your lists are not affected. Hit Reload to (hopefully) bring the app back',
      reload: 'Reload',
    },
    meter: {
      /** MeterBar's `role="img"` label: the real numbers. */
      label: (done: number, total: number): string => `${done} of ${total} done`,
    },
    progress: {
      /** The count alone; the percentage sits beside the bar (H-024). */
      count: (done: number, total: number): string => `${done}/${total}`,
      /** A My Lists row's count, in parentheses after the percentage: `41% (25/60)` (H-024). */
      homeCount: (done: number, total: number): string => `(${done}/${total})`,
      /** What the time-left tooltip says on a list with no items (H-024). */
      emptyList: 'Empty list',
      left: (duration: string): string => `${duration} left`,
      /** Part of the time is the category's estimate: lengths are still being looked up (15.7). */
      leftApprox: (duration: string): string => `≈${duration} left`,
      runtimesPendingTip: (count: number): string => `Looking up runtimes: ${count} still to go`,
      allDone: '✓ All Done',
      doneForNow: '✓ Done (for now)',
    },
    status: {
      complete: 'Complete',
      ongoing: 'Ongoing',
    },
    marks: {
      curated: 'Canonical list from List Vault (meatbag-maintained)',
      byHand: 'Hand-made list (meatbag-generated)',
      manual: 'Item added manually',
      /** "NEW" itself is invariant in English (a badge, not a countable noun) — the `other`-only form is still ready for a language that does decline it. */
      newCount: (n: number): string => `${n} ${selectPlural(n, 'en', { other: 'NEW' })}`,
      newItem: 'NEW',
      allDone: '✓ All Done',
    },
    /** Words several components share, and hover hints that used to be written inside them (task 10.32b). */
    common: {
      close: 'Close',
      keep: 'Keep',
      toggleDone: 'Toggle done',
      backToLayer: 'Back to this window',
      showKey: 'Show key',
      hideKey: 'Hide key',
    },
    /** The three-way status picker and the sentence under it (the same words the status chip's hover uses). */
    statusPicker: {
      notKnown: 'Schrödinger',
      notKnownNote: 'When you have no idea if new stuff is coming out or not',
      ongoingNote: 'New stuff is coming out',
      completeNote: 'Nothing new will come out',
    },
    /** AppHeader (task 10.9). */
    appHeader: {
      settings: 'Settings',
      about: 'About',
      /** The desktop-only header button and its confirmation (task 16.2b): the system's own word, Quit on a Mac, Exit elsewhere. */
      quit: {
        mac: { action: 'Quit', question: 'Quit Listulator?' },
        other: { action: 'Exit', question: 'Exit Listulator?' },
        note: "Everything you've saved stays",
        cancel: 'Cancel',
        /** While a whole-list run (Reset, Restore order, an Undo) goes on: leaving now cancels it and the list stays as it was (since 53.5 every rewrite is all-or-nothing; it used to leave the list half-done). Design's words (H-015), the note changed by the owner 2026-11-16. */
        running: {
          question: { mac: (name: string) => `Quit while “${name}” is being rewritten?`, other: (name: string) => `Exit while “${name}” is being rewritten?` },
          note: 'Quitting now cancels it, and the list stays as it was. It needs juuuust a few more seconds.',
          keep: 'Keep waiting',
          confirm: { mac: 'Quit anyway', other: 'Exit anyway' },
        },
      },
    },
    /** While a whole-list run (Reset, Restore order, an Undo) goes on and the app waits (H-015): what the disabled controls say, and the first Esc of the run. */
    hold: {
      wait: { reset: 'Wait until the reset finishes', order: 'Wait until the order is restored', undo: 'Wait until the undo finishes' },
      escape: { reset: 'The list is being reset. Please wait until it finishes.', order: 'The order is being restored. Please wait until it finishes.', undo: 'The undo is running. Please wait until it finishes.' },
    },
    /** The About layer (task 11.21). Source names, hosts, links and the TMDB notice are not copy: `screens/about/sources.ts`. */
    about: {
      title: 'About',
      closeLabel: 'Close',
      version: 'Version',
      checkForUpdates: 'Check For Updates',
      /** The update block's status lines and button labels (docs/design/about-updates); "Title Case" buttons as the owner's "Check For Updates". */
      upToDate: 'Listulator is up to date',
      checking: 'Checking…',
      available: 'An update is available',
      failed: 'Couldn\'t check for updates',
      download: 'Download Update',
      retry: 'Try Again',
      /** The update in progress (task 20.11; owner: text only, wording is a placeholder): status lines, then the disabled button's labels. */
      downloadingUpdate: 'Downloading update…',
      installingUpdate: 'Installing update…',
      restarting: 'Restarting…',
      downloading: 'Downloading…',
      installing: 'Installing…',
      /** The notice row of the update block (canvas H-017): said before the window goes, from Download Update on. Windows closes the window for the installer's gap (BL-092); macOS restarts quickly. */
      updateNoticeWindows: 'Listulator will close for up to 15 seconds, then reopen by itself.',
      updateNoticeRestart: 'Listulator will restart by itself.',
      /** The toast on the first screen of a newer version (canvas H-017). */
      updatedTo: (version: string): string => `Updated to ${version}`,
      /** A download, signature check or install that failed after a check had succeeded. */
      installFailed: 'Couldn\'t install the update',
      /** The install never started and never failed (BL-116): the window stayed on "Installing". As short as the other status lines, so the block keeps its width. */
      installStuck: 'Close Listulator and try again',
      /** The link beside the version line, to the repository's CHANGELOG.md. */
      changelog: 'Changelog',
      legal: 'Licensing and notices',
      dataSources: 'Data sources',
      showAttribution: 'Show attribution',
      hideAttribution: 'Hide attribution',
      powers: {
        igdb: 'Games',
        musicbrainz: 'Artists and bands',
        openLibrary: 'Books',
        comicVine: 'Comics',
        youtube: 'Playlists and channels',
        wikipedia: 'Pro Wrestling and MMA events',
        tmdb: 'Movies, TV series, animation and documentaries',
      },
    },
    /** The Settings layer (task 10.30). Copy is the prototype's; language names stay in their own language. */
    settings: {
      title: 'Settings',
      closeLabel: 'Close',
      theme: 'Theme',
      themeQuantum: 'Quantum',
      themeExzed: 'eX-Zed',
      themeMoebius: 'Moebius',
      tape: 'Tape up the corners',
      dashed: 'Use stylish disabled controls',
      headerFill: 'Header background',
      fills: { straight: 'Straight', slant: 'Slant', sun: 'Sun' },
      themeChanged: (label: string): string => `Switched to the ${label} theme`,
      skin: 'Skin',
      /** The group with full screen and reduced motion (owner, 2026-10-05: was "Motion"). */
      screen: 'Screen',
      /** Desktop only (17.7): the window's own state, so it shows full screen however it was entered. */
      fullscreen: 'Fullscreen',
      reduceMotion: 'Reduce animation motion',
      /** The group triangle's line (H-022): the canvas's wording (owner, 2026-10-28). The tooltip's words are the canvas's too. */
      markOpenGroups: 'Enhance group arrows',
      markOpenGroupsTip: "Adds a visual aid beside each group's arrow indicator to help you understand faster if a group is expanded or collapsed",
      /** H-031: the name of a setting's (?) for a screen reader and on hover (owner, 2026-11-16): "About <label>", the pattern for any later setting. */
      aboutLabel: (label: string): string => `About ${label}`,
      /** The canvas's words (H-024, owner 2026-10-31). */
      showTimeLeft: 'Show time left in My Lists',
      showTimeLeftTip: "Time left is often estimated or still being looked up; off, it shows when you point at a list's progress",
      /** H-054, item 6: the design's words (owner, 2026-12-25). */
      peekBackground: 'Peek at the background',
      peekBackgroundTip: 'Hold the right mouse button on the background to hide everything in front of it',
      /** 58.8, the start-up check (the owner's request of 2026-12-10). The label is a working title; the owner words it. */
      updates: 'Updates',
      autoCheck: 'Check my lists for new items at start',
      autoCheckTip: 'When Listulator starts, it checks once a day if the lists that come from a source have an update',
      /** eX-Zed only (X-006). The label is the owner's (2026-11-11); the tooltip is design's proposal (the owner may change it). */
      spectrumBorder: 'Show Spectrum border',
      spectrumBorderTip: 'Above 2560px the app stops growing. You can fill the space around it with classic tape-loading stripes. Off: plain black.',
      /** Design answer 12 (2026-11-12): on Lotus the switch is disabled, and this is its tooltip. */
      spectrumBorderLotusTip: "Lotus has no border: its paper runs to the screen's edges.",
      language: 'Interface Language',
      languages: {
        en: 'English',
        ru: 'Русский',
        de: 'Deutsch',
      },
      /** API keys (task 10.31, desktop only). Sources, blurbs and steps are the prototype's, IGDB's amended for its secret. */
      keys: {
        title: 'API keys',
        placeholder: 'Your API key',
        pasteKey: 'Paste the key first',
        pasteClientId: 'Paste the Client ID first',
        pasteClientSecret: 'Paste the Client Secret first',
        pasteBoth: 'Paste the Client ID and Client Secret first',
        clientIdPlaceholder: 'Your Client ID',
        clientSecretPlaceholder: 'Your Client Secret',
        infoLabel: 'What this key is used for',
        how: 'How?',
        howTitle: 'How to get this key',
        howHeading: 'Getting Your Key',
        test: 'Test',
        status: {
          untested: 'Untested',
          testing: 'Testing',
          working: 'Working',
          rejected: 'Rejected',
          unreachable: 'Offline',
          failed: 'Failed',
        },
        usedNote: (used: string): string => `Used when you search for ${used}`,
        missNote:
          'Lists can be built without these keys, but only manually or from meatbag-curated List Vault',
        storedNote:
          'Your keys are stored as plain text in the app\'s data folder on this computer. They\'re sent only to the service they belong to. To delete these keys, delete the app data',
        sources: {
          tmdb: {
            name: 'TMDB',
            fullName: 'TMDB (The Movie Database)',
            used: 'movies, TV, animation, documentaries',
            host: 'themoviedb.org',
            steps: [
              'Create a free account, then open Settings → API',
              'Request a Developer key (personal use is insta-approved):',
			  'App name: any. App URL: http://example.com. Summary: Personal key for Serialized media checklister',
              'Copy the API Key and paste it here',
            ],
          },
          igdb: {
            name: 'IGDB',
            fullName: 'IGDB (Internet Game Database)',
            used: 'video games',
            host: 'dev.twitch.tv',
            steps: [
              'IGDB runs on Twitch auth. Create a Twitch account and make sure you have Two Factor Authentication enabled',
              'Go to Twitch Developer Portal → Applications and register a new app:',
			  'Name: any. OAuth Redirect URLs: http://localhost. Category: Application Integration. Client type: Confidential',
              'Click Manage next to your app and generate a New Secret',
			  'Copy both Client ID and Client Secret, then paste both here',
            ],
          },
          comicVine: {
            name: 'Comic Vine',
            fullName: 'Comic Vine',
            used: 'comics',
            host: 'comicvine.gamespot.com/api',
            steps: [
              'Create a GameSpot account and sign in',
              'Open the API page above, your key will be printed at the top',
              'Copy it and paste it here',
            ],
          },
          youtube: {
            name: 'YouTube',
            fullName: 'YouTube',
            used: 'YouTube playlists and channels',
            host: 'console.cloud.google.com',
            steps: [
              'Log in to your Google account, then create a project in the Google Cloud console (Select a project → New project):',
			  'Project name: any. Parent resource: any',
              'Go to API & Services → Enabled APIs & services → click Enable APIs and services',
			  'Find and enable YouTube Data API v3, then click Credentials → Create credentials → API key:',
              'Name: any. API restrictions: YouTube Data API v3. Application restrictions: none',
			  'Copy your API key and paste it here',
            ],
          },
        },
      },
    },
    /** The warning that eX-Zed needs a wider window (Phase 49.12): one banner, whatever made the window narrow (D49). "Embiggen" is the owner's own label. */
    narrow: {
      embiggen: 'Embiggen',
      keep: 'Keep Quantum',
      dismiss: 'Dismiss',
      embiggenLine: (min: number): string => `eX-Zed needs a window at least ${min}px wide.`,
      screenLine: "Your screen isn't big enough to show eX-Zed in all its glory. Stick to Quantum, it fits better.",
      browserLine: (min: number): string => `Make the browser window at least ${min}px wide, or switch back to Quantum.`,
    },
    skin: {
      button: 'Skin',
      kicker: 'Skin',
      changed: (label: string): string => `Switched to the ${label} skin`,
      labels: {
        'dark-orange': 'Destiny',
        'dark-green': 'Jupiter',
        'dark-blue': 'Deluge',
        'dark-violet': 'Romans',
        'light-bone': 'Jouhou',
        'light-grey': 'Breach',
      },
    },
    /**
     * The temporary layer stack hosting old screens (task 10.9). A list
     * layer's tab has no real title to show without fetching one — a
     * title-aware tab is task 10.20's job, once List detail is a real
     * Quantum screen instead of a hosted old one.
     */
    layerStack: {
      untitledListTab: 'List',
    },
    /** Home / My Lists (task 10.10), replacing the old hosted `Overview`. */
    /** The key card (H-018): the same card on the first-run screen and in Create. Its title and body come from where it stands. */
    /** The first-run shelf of library lists (H-018). */
    vaultShelf: {
      label: 'List Vault',
      line: 'Canonical hand-made lists available without API keys. By meatbags, for meatbags (c)',
      offline: 'List Vault needs an internet connection to show its lists.',
      /** The tooltip of the disabled Try A Sample List while the library cannot be reached (design, H-018). */
      needsConnectionTip: 'Needs an internet connection',
      items: (n: number): string => `${n} ${selectPlural(n, 'en', { one: 'item', other: 'items' })}`,
      browse: 'Browse List Vault',
      browseTip: 'Browse all List Vault lists, sorted by category',
      trySample: 'Try A Sample List',
      sampleFailed: 'The sample list could not be added. Try again',
      /** Over the cards, only when they show (H-033; the owner's own copy). */
      samplesCaption: 'Random bullshit go! Check out these random lists from List Vault',
    },
    /** The List Vault browser (H-020): a category column beside the lists of the one picked. */
    vaultBrowser: {
      tab: 'List Vault',
      title: 'List Vault',
      subline: 'Browse canonical hand-made lists available without API keys. Made by meatbags, for meatbags (c)',
      closeLabel: 'Close List Vault',
      categoriesLabel: 'Categories',
      noListsTip: 'No List Vault lists in this category yet',
      changelog: 'Changelog',
      changelogTip: 'What changed in List Vault, on GitHub',
      chooseTitle: 'Categories are to your left, bro',
      chooseLine: (lists: number, categories: number): string =>
        `${lists} ${selectPlural(lists, 'en', { one: 'list', other: 'lists' })} in ${categories} ${selectPlural(categories, 'en', { one: 'category', other: 'categories' })}`,
      loading: 'Loading List Vault…',
      outTitle: 'List Vault is out of reach',
      tryAgain: 'Try Again',
      columns: { name: 'Name', status: 'Status', items: 'Items', time: 'Time' },
      statusUnknown: 'Only Schrödinger knows',
      inMyLists: 'In My Lists',
      inMyListsTip: 'You already track this list',
      timeEstimatedTip: "Some items have no runtime yet; their media type's usual length is counted",
      caption: (category: string, lists: number): string =>
        `${category} · ${lists} ${selectPlural(lists, 'en', { one: 'list', other: 'lists' })}`,
    },
    keyCard: {
      saveKey: 'Save',
      how: 'How to get your free key',
      saved: (source: string): string => `${source} key saved. You can change it in Settings`,
      saveFailed: 'The key could not be saved. Try again',
    },
    categoryPicker: {
      title: 'Choose Your Fighter',
      subline: 'Choose a media category or browse List Vault',
      /** First run only — nothing exists yet, so the picker is the base layer. */
      firstRunTitle: 'No Progress Tracked. Let\'s Start!',
      firstRunSubline: "Pick a category to start a list. Some categories use external services that require a free API key to search. You can create lists by hand or look for lists from the List Vault, a collection of hand-crafted canonical lists available without API keys. Mega is for cross-media franchises",
      /** First run only, desktop app, while TMDB has no key: the key card above the tiles (H-018). */
      tmdbCallout: {
        title: 'One free TMDB key unlocks four categories',
        body: 'Movies, TV Series, Animation and Documentaries all search TMDB. Getting a key takes about two minutes. Music, Books, Pro Wrestling, MMA and Mega work right away.',
      },
      /** A category whose registry entry has no search source. */
      byHand: 'by hand',
      /** The chip on a tile whose source has no key yet (desktop app only), and what it says when pointed at. */
      keyNeeded: 'Key needed',
      keyNeededTip: (source: string): string => `Add a free ${source} key to search in ${source} database`,
      countTitle: 'Lists already tracked in this category',
      closeLabel: 'Close',
    },
    search: {
      queryLabel: (source: string): string => `Search ${source} or List Vault`,
      /** A library-only category (Mega): the library is the source, so it is named once. */
      libraryQueryLabel: (source: string): string => `Search ${source}`,
      searchButton: 'Search',
      resultsCount: (n: number): string => `${n} ${selectPlural(n, 'en', { one: 'result', other: 'results' })}`,
      /** When a search has more matches than the rows shown (Comic Vine): the design `docs/design/search-show-more`, option 5A. */
      more: {
        /** The results header while the list is cut off: "20 of 140+ results". The plus means the total is what has been found so far. */
        count: (shown: number, total: number, lowerBound: boolean): string =>
          `${shown} of ${total}${lowerBound ? '+' : ''} ${selectPlural(total, 'en', { one: 'result', other: 'results' })}`,
        /** The mono caption over the note, after the last row. */
        caption: (shown: number): string => `End of first ${shown}`,
        note: 'More matches found. Refine your search to improve results',
        showMore: 'Show More',
        /** On the Show more button while the next rows load. */
        loading: 'Loading…',
        refine: 'Refine Search',
      },
      itemsKicker: 'items',
      countLoading: 'Counting…',
      expandRow: (title: string): string => `Show details for ${title}`,
      previewButton: 'Preview',
      /** The covered layer's tab label while a Preview is open. */
      previewTab: (title: string): string => `Preview: ${title}`,
      addButton: 'Add List',
      nothingToAdd: 'Curiously, this list has no items to add',
      /** A source that cannot list its items before import (design: "Preview degrades honestly"). */
      /** The best-bet row above the results when a fuller list lives in the library-scope category (Mega); the category's own label goes in. */
      megaHint: {
        title: (p: { count: number; category: string }): string => `Your ${p.count === 1 ? 'Princess Is' : 'Princesses Are'} In The ${p.category} Castle`,
        unit: (n: number): string => selectPlural(n, 'en', { one: 'list', other: 'lists' }),
        items: (n: number): string => `${n} ${selectPlural(n, 'en', { one: 'item', other: 'items' })}`,
        /** Under the row's title; one fixed line, whatever the lists are (the owner rewrites it). */
        subline: 'Canonical lists in the Mega category have what you\'re looking for and more',
        open: 'Open',
        openList: (title: string): string => `Open ${title}`,
        seeAll: (p: { n: number; category: string }): string => `See all ${p.n} in ${p.category}`,
      },
      previewUnavailable:
        "This source is too shy to list its items. Just add the list and delete it later if it's a wrong one",
      curatedTitle: 'Canonical List',
      curatedProvenance: 'From: List Vault · Created and maintained by meatbags exclusively for Listulator',
      sourceProvenance: (source: string): string => `From: ${source}`,
      /** Where a curated-only category (Mega) searches: the tile footer and the Search tab. */
      librarySource: 'List Vault',
      importing: 'Building the list…',
      searching: 'Searching…',
      /** Search needs a key the user has not supplied — hard error (design: ErrorBlock, "no key"). */
      /** The key card above the field (desktop, a source without a key; H-018). */
      keyCard: {
        title: (source: string): string => `Search in ${source} database needs a free API key`,
        body: 'Getting one is useful, it allows you to find most things from this category. Without a key, this search looks in List Vault only',
      },
      /** The no-key error while the key card is on the screen: it points at the card, not at Settings. */
      noKeyWithCard: (source: string): string =>
        `Add your free API key above to search in ${source} database, which is the main data source for this category. Until then, add items by hand or rely on canonical lists from List Vault`,
      noKeyHeadline: (source: string): string => `Nothing found in List Vault, and search in ${source} needs an API key to work`,
      noKeyDesktop: (category: string): string =>
        `Add your API key in Settings to search the main data source for ${category}. Until then, add items by hand or rely on canonical lists from List Vault`,
      /** There is no keys section on the web (C7) — keys are the server's, in its `.env`. */
      noKeyWeb: (category: string): string =>
        `Searching the main data source for ${category} needs an API key in the server's .env file. Until then you can add items by hand or rely on canonical lists from List Vault`,
      /** No key *and* the curated library unreachable — naming only the key would send the user hunting for half the answer. */
      offlineHeadline: (category: string): string => `Can't search ${category} right now`,
      offlineDesktop: (category: string): string =>
        `Searching ${category} needs an API key (add yours in Settings), and List Vault could not be reached. Check your internet connection, add your API key if you want to search the main data source for ${category}, or add items by hand`,
      offlineWeb: (category: string): string =>
        `Searching ${category} needs an API key in the server's .env file, and List Vault could not be reached. Check your internet connection, add your API key if you want to search the main data source for ${category}, or add items by hand`,
      /** A library-only category (Mega) has no key: only the connection can be at fault. */
      libraryOnlyOffline: (category: string): string =>
        `List Vault is the only place for searching in ${category}, and it could not be reached. Check your internet connection and try again, or add items by hand`,
      /** Results came back, but the curated half of them could not be searched. */
      libraryUnreachable:
        "Couldn't reach the List Vault, so canonical lists are missing from these results",
      nothingFoundLibraryDown:
        'List Vault could not be reached, so canonical lists were not searched',
      openSettings: 'Open Settings',
      nothingFoundHeadline: 'Nothing Found',
      nothingFoundBody: 'You sure it\'s a thing? Anyway, try to spell stuff differently, or create a list manually',
      nothingToImportHeadline: 'Nothing To Import',
      retry: 'Retry',
      dismiss: 'Dismiss',
    },
    addByHand: {
      titleLabel: 'Title',
      titleRequired: 'A list needs a title',
      titlePlaceholder: 'My list',
      descriptionLabel: 'Description',
      descriptionPlaceholder: 'Optional',
      itemsLabel: 'Items',
      itemsPlaceholder: 'First item\nSecond item\n\nA group:\nThird item\nFourth item',
      itemsHint: 'Lines ending in a colon or starting with # open a group that lasts until the next one',
      /** Added after the hint in every category (H-004): a year in brackets at the end of a line is the item's year. */
      yearHint: "A year in brackets at the end of a line is the item's year: (2011), or (199?) when you only know the decade",
      statusLabel: 'Status',
      create: 'Create List',
      creating: 'Creating…',
      /** The live count beside Create; groups are only mentioned when there are some. */
      count: (items: number, groups: number): string => {
        const itemText = `${items} ${selectPlural(items, 'en', { one: 'item', other: 'items' })}`
        if (groups === 0) return itemText

        return `${itemText} in ${groups} ${selectPlural(groups, 'en', { one: 'group', other: 'groups' })}`
      },
      assumedDuration: (duration: string): string =>
        `Each will get a default duration of ${duration}`,
      createFailed: 'Could not create the list for whatever reason',
    },
    /** The helper sheets under Home's "Need help?" row (tasks 10.26–10.29); copy is the prototype's. */
    helper: {
      topPick: 'Top pick',
      openList: 'Open List',
      notThat: 'Not That',
      /** Announced when every pick has been turned down and the strongest is offered again. */
      backToStrongest: '…Time is a flat circle…',
      nothingUnfinished: 'You have finished everything -- time to add a new list!',
      loading: 'Rummaging…',
      failed: 'Couldn\'t find anything to suggest',
      retry: 'Try Again',
      surprise: {
        title: 'Hold My Beer',
        explain: "Random canonical list you're not tracking yet. Millions of flies can't be wrong, eh?",
        any: 'Any',
        category: 'CATEGORY',
        spin: 'Spin To Win!',
        spinAgain: 'Spin Again',
        spinning: 'Spinning…',
        thisOne: 'This One',
        note: 'Choose your categories and try your luck!',
        nothingHere: 'Nothing left here: you are tracking everything',
        anyTitle: (n: number): string => `${n} ${selectPlural(n, 'en', { one: 'candidate', other: 'candidates' })} across all categories`,
        shelfTitle: (n: number): string => `${n} ${selectPlural(n, 'en', { one: 'candidate', other: 'candidates' })} in this category`,
        pool: (n: number, shelves: number): string =>
          `${n} ${selectPlural(n, 'en', { one: 'candidate', other: 'candidates' })}${
            shelves === 0 ? ' across all categories' : shelves === 1 ? ' in this category' : ` in ${shelves} categories`
          }`,
        meta: (category: string, count: number | undefined): string =>
          [category, count === undefined ? null : `${count} ${selectPlural(count, 'en', { one: 'item', other: 'items' })}`, 'canonical list']
            .filter(Boolean)
            .join(' · '),
        landed: (title: string): string => `Landed on ${title}`,
        /** Toast when the chosen shelves hold nothing left to spin. */
        nothingLeft: (shelves: number): string =>
          `Nothing left${shelves === 0 ? ' across every category' : shelves === 1 ? ' in this category' : ` in ${shelves} categories`}: you already track every canonical list there`,
        unreachable: 'Could not reach the List Vault',
        curatedTip: 'Canonical list created and maintained by meatbags',
      },
      justOneFix: {
        title: 'Just One Fix',
        explain: 'A quick dopamine hit from the shortest unfinished thing you track',
        why: (time: string): string => `Shortest unfinished item you have -- ${time} and it's done`,
      },
      finalizer: {
        title: 'Finish Him!',
        explain: 'Tie up loose ends from lists that are closest to being finished',
        why: (percent: number, left: string): string => `Closest to the finish line: ${percent}% done, ${left} left`,
        whyComplete: 'This list is Complete, so there will be no Round 2',
        whyOngoing: 'This list is still Ongoing, but nothing finishable is closer',
      },
      tired: {
        title: 'And Now For Something Completely Different',
        explain: 'Tired of grinding a list and want something else from a different category?',
        tiredOf: "I'm tired of going through",
        pickList: 'Pick a list',
        pickTitle: 'Pick the list you are tired of',
        pickerKicker: 'OR?',
        pickerCount: (shown: number, total: number): string => `${shown} of ${total}`,
        pickerFilter: 'Find the culprit…',
        pickerNone: (query: string): string => `No list matches “${query}”`,
        /** Nothing from another medium has anything left to offer. */
        nothingElse: 'Nothing else to offer: everything unfinished is in the same category',
        /** The one-line why, built from what made the pick (neglect, progress). */
        whyBase: 'Different category',
        whyNeglected: 'and you haven\'t touched it in a while',
        whyProgress: (percent: number, left: string): string => `${percent}% done, ${left} left`,
        whyFallback: 'Different category: the best match among what\'s left',
      },
    },
    /** The platform chip's popover (design: PlatformChip). */
    platformCard: {
      one: 'Platform',
      many: (n: number): string => `Platforms · ${n}`,
      /** The chip's accessible name: what it opens. */
      chipLabel: (title: string): string => `Platforms for ${title}`,
      edit: 'Edit',
      editLabel: (title: string): string => `Edit platforms for ${title}`,
    },
    list: {
      loading: 'Loading the list…',
      /** A tick, or another edit, the server would not take — shown as the list's error strip. */
      saveFailed: 'Couldn\'t save this change',
      loadFailedHeadline: "Can't open this list",
      retry: 'Retry',
      empty: 'No items... yet',
      /** Header actions that arrive with later tasks: shown, disabled, and honest about it. */
      comingSoon: 'Coming soon',
      noGroup: 'No group',
      /** The Group field's hint while it has focus: a name typed there makes a group (owner). */
      /** The empty field's hints (X-058): at most nine characters, which is what eX-Zed's field holds. `noGroup` is the list's option. */
      groupHint: 'None',
      newGroupHint: 'New name',
      /** U5: an item's tags by hand — the Platform field and panel, and the short fixed-set dropdown. */
      tags: {
        platform: 'Platform',
        notSet: 'Not set',
        fieldLabel: (label: string, value: string): string => `${label}: ${value}`,
        fieldTip: 'Choose platforms',
        panelLabel: 'Choose platforms',
        head: (named: number): string => (named > 1 ? `Platforms · ${named}` : 'Platform'),
        clear: 'Clear',
        clearTip: 'Remove every platform',
        notSetNote: 'Not set yet. Pick a platform:',
        removeTip: (name: string): string => `Remove ${name}`,
        search: (n: number): string => `Search ${n} platforms`,
        inList: 'From this list',
        common: 'Most common',
        matches: (n: number): string => `Matches · ${n}`,
        moreFoot: (shown: number, total: number): string => `Showing ${shown} of ${total} -- keep typing`,
        noMatch: (query: string): string => `No platform matches for “${query}”. Try a platform code or another name`,
        sourceSays: (codes: string): string => (codes ? `Source: ${codes}` : 'Source is silent'),
        /** U5: the add row's picker for the next item. */
        nextItem: 'Default Platforms',
        nextItemNote: 'Define default platforms for manually added items in this list',
        nextField: (value: string): string => `Default platforms for manually added items: ${value}`,
        nextTip: 'Default platforms for manually added items',
        resetToSource: 'Reset',
        none: 'None',
        /** The row's [+] for an untagged item, once the list has tags. */
        addPlatforms: (title: string): string => `Set platforms for ${title}`,
        addPlatformsTip: 'No platform, click to pick',
        addChoice: (label: string, title: string): string => `Set ${label.toLowerCase()} for ${title}`,
        addChoiceTip: (label: string): string => `No ${label.toLowerCase()} -- click to set one`,
      },
      itemActions: {
        /** The ⓘ and its card (H-003): the row's ⓘ is there only for an item with a note, named for whose it is. */
        curatorNote: 'Curator note',
        yourNote: 'Your note',
        notes: 'Notes',
        noteFor: (label: string, title: string): string => `${label} for ${title}`,
        editYourNote: 'Edit your note',
        editYourNoteTip: 'Edit',
        yourNoteMatches: 'Your note matches the filter',
        curatorNoteMatches: 'Curator note matches the filter',
        noteForMatch: (label: string, title: string): string => `${label} for ${title}, matches the filter`,
        /** The year beside a title (H-004, H-005): an exact one, or `199?` / `19??` when only the decade or century is known. */
        releaseYear: 'Release year',
        sometimeIn: (decade: string): string => `Sometime in the ${decade}`,
        /** The span after a group's name, e.g. (1999–2008). */
        groupYears: 'Release years in this group',
        /** The drag handle's hover text (10.23), in the prototype's words. */
        dragOnList: 'Drag to move across the list',
        dragWithin: (group: string): string => `Drag to reorder within ${group}`,
        dragGroup: 'Drag to move the whole group across the list',
        /** An empty group's own delete button (prototype: "🗑 empty"). */
        deleteGroupAria: 'Delete this empty group',
        deleteGroupTip: 'Delete this empty group: it holds no items',
        groupRemoved: (name: string): string => `Deleted group ${name}`,
        groupRestored: (name: string): string => `Restored group ${name}`,
        renameGroupAria: (name: string): string => `Rename group ${name}`,
        groupNameLabel: 'Group name',
        groupRenamed: (from: string, to: string): string => `Renamed group ${from} to ${to}`,
        groupRenameFailed: (name: string): string => `Could not rename group ${name}`,
        groupCreated: (name: string): string => `Created group ${name}`,
        groupRemoveFailed: (name: string): string => `Could not delete group ${name}`,
        /** Deleting a group that has items: a trash button and a confirmation stating the cost (owner, 2026-09-27). */
        deleteGroupWithItems: (name: string): string => `Delete group ${name}`,
        groupDeleteKicker: 'Delete Group',
        groupDeleteQuestion: (name: string): string => `Delete “${name}”?`,
        groupDeleteNote: (n: number, done: number): string => `${n} ${selectPlural(n, 'en', { one: 'item', other: 'items' })}${done > 0 ? `, ${done} done,` : ''} in this group will be deleted as well`,
        groupDeleteConfirm: 'Delete',
        groupRemovedWithItems: (name: string, n: number): string => `Deleted group ${name} with ${n} ${selectPlural(n, 'en', { one: 'item', other: 'items' })}`,
        /** The box on a group head that marks the shown items done or not done (H-026): the toast, its Undo, and the box's name and tooltip. `shown`: a filter is on. */
        groupMarkedDone: (n: number, shown: boolean): string => `Marked ${n} ${shown ? 'shown ' : ''}${selectPlural(n, 'en', { one: 'item', other: 'items' })} done`,
        groupMarkedNotDone: (n: number, shown: boolean): string => `Marked ${n} ${shown ? 'shown ' : ''}${selectPlural(n, 'en', { one: 'item', other: 'items' })} not done`,
        groupMarkUndone: (n: number): string => `Put back ${n} ${selectPlural(n, 'en', { one: 'item', other: 'items' })}`,
        groupBoxMark: (name: string, n: number, shown: boolean): string =>
          n === 1 ? `Mark the ${shown ? 'shown ' : ''}item in ${name} done` : `Mark all ${n} ${shown ? 'shown ' : ''}items in ${name} done`,
        groupBoxUnmark: (name: string, n: number, shown: boolean): string =>
          n === 1 ? `Unmark the ${shown ? 'shown ' : ''}item in ${name}` : `Unmark all ${n} ${shown ? 'shown ' : ''}items in ${name}`,
        edit: (title: string): string => `Edit ${title}`,
        /** The ↗ on a row (H-002): its page at the source; `source` is a name (TMDB), the same in every language. */
        openOnSource: (title: string, source: string): string => `Open ${title} on ${source}`,
        openOnSourceTip: (source: string): string => `Open on ${source}`,
        remove: (title: string): string => `Delete ${title}`,
        estimated: 'This runtime is a rough estimate',
        /** What a row shows in place of a length that is still being looked up (15.7). */
        runtimePending: '-',
        editTitle: 'Title',
        editMinutes: 'Duration (Minutes)',
        editYear: 'Year',
        editNote: 'Note',
        /** The shortcut is said in the field itself, so nothing appears or goes while it has the cursor (H-003). */
        notePlaceholderCtrl: 'A short note about this item for yourself. Ctrl+Enter saves.',
        notePlaceholderCmd: 'A short note about this item for yourself. ⌘+Enter saves.',
        /** From 1,800 characters on (H-003); the number is written the way the language writes it. */
        noteCounter: (used: number, max: number): string => `${used.toLocaleString('en-US')} / ${max.toLocaleString('en-US')}`,
        yearPlaceholder: '1994, 19??',
        /** Under a field of the Edit window that is wrong (H-004, H-006, H-007). The owner rewords the year's range sentences. */
        titleRequired: 'An item needs a title',
        minutesForm: 'Use minutes (95), hours and minutes (1h 35m), or simply 1:35',
        minutesZero: (standard: number): string => `0 won't do. Put at least 1 here or leave the field empty to use the default (${standard})`,
        minutesRange: "That's over 99999 minutes! No.",
        /** The Duration field's placeholder: the category's default, which an empty field means. */
        minutesPlaceholder: (standard: number): string => `${standard} (default)`,
        yearForm: "Years require all four digits or '?' if unsure (199? / 19??)",
        yearTooEarly: "Don't tell me something was released before the year 1000...",
        yearTooLate: (typed: string): string => `${typed}? You from the future or something? Don't give me anything beyond 2100, deal?`,
        editGroup: 'Group',
        discard: 'Don\'t Save',
        save: 'Save',
        saved: (title: string): string => `Saved changes to ${title}`,
        undo: 'Undo',
        removed: (title: string): string => `Deleted ${title}`,
        restored: (title: string): string => `Restored ${title}`,
        added: (title: string, group: string | null): string => group ? `Added ${title} to ${group}` : `Added ${title}`,
        removeFailed: (title: string): string => `Couldn't delete ${title}`,
        // 10.33: the click-away Undo pulses the row; this is what a screen reader hears for it.
        editUndone: (title: string): string => `Reverted last edit to ${title}`,
        editFailed: 'Couldn\'t save those changes',
        undoFailed: 'Couldn\'t undo that',
      },
      addItem: {
        titleLabel: 'Title',
        titlePlaceholder: 'Add an item…',
        yearLabel: 'Year',
        yearPlaceholder: 'Year',
        titleOrGroupRequired: 'Type an item title or a new group name',
        minutesLabel: 'Minutes',
        groupLabel: 'Group',
        add: 'Add',
        addGroup: 'Add Group',
        adding: 'Adding…',
        failed: 'Couldn\'t add this item',
      },
      createGroup: (name: string): string => `+ Create “${name}”`,
      editList: 'Edit List',
      /** The ✎ popover beside the name (10.22). */
      /** The Order popover: Sort, and Reset to the source (10.22). */
      orderMenu: {
        kicker: 'Reset',
        resetQuestion: 'Reset this list to its virgin state?',
        /** Where the list goes back to, by where it came from. */
        resetLead: {
          canonical: 'Takes the list back to the canonical list from the List Vault',
          file: 'Takes the list back to the imported file',
          api: 'Takes the list back to the list you got from search',
        },
        computing: 'Working out what would change…',
        /** The toast while the Reset itself runs (seconds on a long list), kept until the list is back (H-012, BL-103). */
        resetting: 'Resetting the list…',
        previewFailed: (message: string): string => `Could not work out what would change (${message}). Resetting will still put the list back to the source`,
        /** Each part of the cost, said only when it applies. */
        removed: (n: number): string => `${n} ${selectPlural(n, 'en', { one: 'item', other: 'items' })} you added will be deleted`,
        restored: (n: number): string => `${n} ${selectPlural(n, 'en', { one: 'item', other: 'items' })} you removed will be resurrected`,
        cleared: (n: number): string => `${n} done ${selectPlural(n, 'en', { one: 'mark', other: 'marks' })} will be cleared`,
        notesCleared: (n: number): string => `${n} ${selectPlural(n, 'en', { one: 'note', other: 'notes' })} you wrote will be deleted`,
        joinCost: (parts: readonly string[]): string =>
          parts.length <= 1
            ? `${parts[0]}`
            : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`,
        noCost: 'There is no stuff you added, deleted, or marked done in this list',
        resetEverything: 'Reset',
        sorted: 'Sorted by date — groups moved as blocks',
        orderRestored: 'Source order restored',
        resetDone: 'List was reset to the source (order, name, description and completion flags)',
        undone: 'Reset undone',
        /** The busy toasts of a whole-list rewrite (H-012): said once, kept until the run ends. */
        restoringOrder: 'Restoring the source order…',
        undoingReset: 'Undoing the reset…',
        undoingOrder: 'Undoing the order change…',
        orderUndone: 'Order Restored',
        sortFailed: 'Couldn\'t sort this list',
        resetFailed: 'Couldn\'t reset this list',
        undoFailed: 'Couldn\'t undo that',
      },
      /** Moving rows (10.23), in the prototype's words. */
      moves: {
        movedTo: (title: string, position: number, total: number, group?: string): string => `${title} moved to ${position} of ${total}${group ? ` in ${group}` : ''}`,
        atEdge: (side: 'top' | 'bottom', group?: string): string => `Already at the ${side} of ${group ?? 'the list'}`,
        movedOnList: 'Item moved',
        movedInside: (group: string): string => `Item moved inside ${group}`,
        /** Defensive: only spoken if the list changes mid-drag (the drag already refuses cross-group targets). */
        onlyInsideGroup: 'Reordering only works inside one group',
        /** The drop line of a group taller than the list, pinned to the list's edge (H-014). */
        dropBefore: (group: string): string => `↑ Before ${group}`,
        dropAfter: (group: string): string => `↓ After ${group}`,
        undone: 'Move undone',
        saveFailed: 'Couldn\'t save that move',
        undoFailed: 'Couldn\'t undo that move',
      },
      /** The :: menu (10.22). */
      moreMenu: {
        kicker: 'List Actions',
        edit: 'Edit List',
        export: 'Export List',
        reorder: 'Reorder List',
        reset: 'Reset List',
        delete: 'Delete List',
        exportKicker: 'Export List',
        /** H-032 (the owner's copy, 2026-11-20): the title line every mode of this menu but Edit List has. */
        exportTitle: 'Export this list?',
        exportNote:
          'Save this list in YAML format (progress not included). Useful for canonical list submissions and list sharing',
        download: 'Download File',
        copy: 'Copy To Clipboard',
        reorderKicker: 'Reorder',
        reorderQuestion: 'Reorder this list?',
        reorderHint:
          '- Groups are moved by their earliest item. Each group is reordered inside too',
        cancel: 'Cancel',
        sortNow: 'Sort By Release Date',
        restoreSourceOrder: 'Restore Source Order',
        restoreHint: '- "Restore Source Order" puts the items back the way the source lists them',
        deleteKicker: 'Delete',
        deleteQuestion: (title: string): string => `Delete “${title}”?`,
        deleteNote: (items: number, done: number): string =>
          items === 0
            ? 'The list is empty'
            : `${items} ${selectPlural(items, 'en', { one: 'item', other: 'items' })} (${done} done) will be gone like a turd in the wind`,
        keep: 'Keep List',
        confirmDelete: 'Delete List',
        itemCount: (n: number): string => `${n} ${selectPlural(n, 'en', { one: 'item', other: 'items' })}`,
        saved: (fileName: string, items: number): string => `Saved ${fileName} — ${items} ${selectPlural(items, 'en', { one: 'item', other: 'items' })}`,
        copied: 'YAML list copied to your clipboard',
        copyFailed: 'Couldn\'t copy to clipboard. Try Download File instead?',
        exportFailed: 'Angry customs control detected: couldn\'t export this list',
        deleted: (title: string): string => `Deleted “${title}”`,
        restored: (title: string): string => `Restored ${title}`,
        deleteFailed: 'Sudden iddqd detected: couldn\'t delete this list',
        restoreFailed: 'Necromancy failure detected: couldn\'t restore the list',
      },
      editPopover: {
        kicker: 'Edit',
        title: 'Title',
        titleRequired: 'A list needs a title',
        description: 'Description (optional)',
        descriptionPlaceholder: 'Info like what\'s included in the list and what\'s not',
        status: 'Status (optional)',
        renamed: (title: string): string => `Renamed to “${title}”`,
        descriptionUpdated: 'Description updated',
        statusMarked: (status: 'complete' | 'ongoing'): string => `List status changed to ${status === 'complete' ? 'Complete' : 'Ongoing'}`,
        statusCleared: 'List status got schrödingered',
        listSaved: 'List updated',
        reverted: (title: string): string => `Reverted to ${title}`,
        saveFailed: 'Couldn\'t save your changes to this list',
        undoFailed: 'Couldn\'t undo that',
      },
      /** The jump rail beside the spine: groups only, when there is more than one. */
      rail: {
        title: 'Jump to',
        hide: 'Collapse group jumper',
        show: 'Enlarge group jumper',
        resize: 'Resize group jumper',
      },
      /** Said by the live region when Home or End (or the split button) takes the reader to an end of the list (H-019). */
      /** The band on a sample list (H-018): the first-run screen's Try A Sample List made this list. */
      sample: {
        text: 'This is a sample of a real list. Check it out and keep it as your own or delete it.',
        remove: 'Delete',
        keep: 'Keep It',
        kept: (title: string): string => `Kept “${title}” as your own list`,
        keepFailed: 'The list could not be kept. Try again',
      },
      ends: {
        top: 'Top of the list',
        bottom: 'Bottom of the list',
        /** The split button in the toolbar: its group, its two halves, and their tooltips (the key is in the tooltip). */
        group: 'Jump to an end of the list',
        toTop: 'Scroll to the top of the list',
        toBottom: 'Scroll to the bottom of the list',
        topTip: 'Go to the top (also: Home key)',
        bottomTip: 'Go to the bottom (also: End key)',
        /** On the whole button while every row fits in the view and both halves are disabled (H-019, revision 2026-10-27). */
        inView: 'The whole list is in view',
      },
      /**
       * A list drawn as a window (200 rows or more) names each row's place for a screen reader, as hidden text inside the row, and says before the
       * rows how it is drawn (Phase 25.6). Counted among the rows there are: items, and groups, not the items of a folded group.
       */
      place: {
        item: (n: number, total: number): string => `${n} of ${total}`,
        group: (n: number, total: number): string => `Group ${n} of ${total}`,
        note: (total: number): string =>
          `${total} items. Only the rows near the screen are drawn. Use the up and down arrow keys, or the filter, to reach the others.`,
      },
      /** The filter bar under the header: a text field, the category's facets, fold-all and a note. */
      filter: {
        label: 'Filter items',
        placeholder: 'Filter items…',
        /** The ✕ inside the field (H-008): its name and tooltip, and what is announced once the text is cleared. */
        clearText: 'Clear filter',
        cleared: 'Filter cleared',
        total: (n: number): string => `${n} ${selectPlural(n, 'en', { one: 'item', other: 'items' })}`,
        shown: (shown: number, total: number): string => `${shown} of ${total} shown`,
        /** Hide Completed (task 18.1): the button, its hint while on, and the line when nothing is left. */
        hideDone: 'Hide Done',
        hideDoneTip: 'Show done items again',
        allDone: 'Everything in this list is done',
        nothing: (text: string): string => (text.trim() ? `Nothing matches “${text.trim()}”` : 'Nothing matches this filter'),
        all: 'All',
        clearTip: 'Show items of all types',
        hideOption: (name: string): string => `Hide ${name}`,
        alsoShowOption: (name: string): string => `Filter by ${name}`,
        /** A facet's kicker, by the label the registry gives it. */
        /** U4: a facet too wide for the bar becomes a dropdown naming its picks. */
        facetPicks: (named: readonly string[]): string => named.join(', '),
        /** A dropdown with three or more picks says how many of its options (H-023): "3 of 4". */
        facetSome: (n: number, total: number): string => `${n} of ${total}`,
        facetDropdownLabel: (facet: string, summary: string): string => `${facet}: ${summary}`,
        facetPickTip: 'Choose what to show',
        facetCount: (facet: string, n: number): string => `${facet} · ${n}`,
        facetLabels: {
          Type: 'Type',
          Medium: 'Medium',
          Language: 'Language',
          Platform: 'Platform',
          Recording: 'Recording',
        } as Record<string, string | undefined>,
        /** An option's button text, by the label the facet derives; anything not named shows as it is (a platform code, a language). */
        optionLabels: {
          Untagged: '(unknown)',
          MULTI: 'MULTI',
          Movie: 'Movie',
          TV: 'TV',
          Animation: 'Animation',
          Documentary: 'Documentary',
          Wrestling: 'Wrestling',
          MMA: 'MMA',
          Game: 'Game',
          Comic: 'Comic',
          Book: 'Book',
          Music: 'Music',
          YouTube: 'YouTube',
          Album: 'Album',
          EP: 'EP',
          Single: 'Single',
          Mini: 'Mini',
          Live: 'Live',
          Studio: 'Studio',
          Compilation: 'Compilation',
        } as Record<string, string | undefined>,
        collapseAll: 'Collapse',
        expandAll: 'Expand',
        collapseAllTip: 'Fold every group below',
        expandAllTip: 'Open every group below',
      },
      /** Under the add band of a list fetched from a source: where it arrived from, linked (owner, 2026-09-30). The source's name sits between the two. */
      linkBack: { before: 'This list arrived from ', after: ', it\'s yours now' },
      /** Beside the link-back, where the source caps how long its data may be stored (YouTube 30 days, TMDB 180): how often the stored copy is refreshed (12.5). */
      sourceCopyNotice: (p: { days: number; source: string }): string => `Source copy is refreshed every ${p.days} days, as ${p.source} requires`,
      checkForUpdates: 'Check for updates',
      order: 'Order',
      /** The fold of a long list description (H-037): opens the rest, closes it again. */
      descMore: 'More',
      descLess: 'Less',
      close: 'Close',
      /** Check for updates, the found band and the NEW marks (10.25, 10.22c). */
      updates: {
        checkFailed: 'Couldn\'t check for updates',
        checking: 'Checking for updates…',
        nothingNew: 'No updates found',
        addFailed: 'Couldn\'t add updates',
        /** The band an explicit check raises; nothing is added until Update List. */
        foundBand: (n: number): string => `${n} new ${selectPlural(n, 'en', { one: 'item', other: 'items' })} found`,
        updateList: 'Update List',
        dismissFound: 'Dismiss',
        appliedToast: (n: number): string => `Added ${n} new ${selectPlural(n, 'en', { one: 'item', other: 'items' })}`,
        /** The list's own banner (design prototype): the sentence, then Mark all seen. */
        newBand: (n: number): string => `${n} new ${selectPlural(n, 'en', { one: 'item was', other: 'items were' })} added`,
        markAllSeen: 'Mark All As Seen',
        markedSeen: 'All new items marked as seen',
        markSeenFailed: 'Couldn\'t mark all new items as seen',
      },
    },
    preview: {
      title: 'List Preview',
      closeLabel: 'Close',
      loading: 'Listing the items…',
      /** What a row shows where the source gave no length: the lengths are looked up after the list is built (15.8). */
      noRuntime: '-',
      /** Count and total runtime; `≈` when some runtimes are the category's default. */
      summary: (count: number, duration: string, estimated: boolean): string => `${count} ${selectPlural(count, 'en', { one: 'item', other: 'items' })} · ${estimated ? '≈' : ''}${duration}`,
      addButton: 'Add This List',
      /** The primary button in place of Add This List when the person already has the list (H-020). */
      openMyList: 'Open My List',
      adding: 'Building the list…',
      nothingToAdd: 'Nothing to add: this list is empty like a billionaire\'s conscience',
      loadFailedHeadline: "Can't preview this list",
      retry: 'Retry',
      footer: (provenance: string): string => `${provenance}`,
      expandGroup: (label: string): string => `Expand ${label}`,
      collapseGroup: (label: string): string => `Collapse ${label}`,
      /** The number on a group's head in the preview: what it counts (owner, 1.0.1). */
      groupItems: (n: number): string => `${n} ${selectPlural(n, 'en', { one: 'item', other: 'items' })}`,
      /** A long Preview is drawn as a window (Phase 26.3): hidden text for a screen reader, as on the list screen. Only then. */
      place: {
        item: (n: number, total: number): string => `${n} of ${total}`,
        group: (n: number, total: number): string => `Group ${n} of ${total}`,
        note: (total: number): string => `${total} items. Only the rows near the screen are drawn. Scroll to reach the others.`,
      },
    },
    importFile: {
      chooseFile: 'Choose File…',
      boxLabel: 'Or Paste YAML Here',
      emptyRequired: 'Hellooo, give me something to import first',
      boxPlaceholder:
        'title: All Jackie Chan Movies\ncategory: movie\nitems:\n  - { title: Drunken Master, year: 1978 }',
      import: 'Import',
      importing: 'Importing…',
      /** Facts about the text as it arrived; never a verdict. */
      readOutFile: (name: string, size: string, lines: string): string => `${name} · ${size} · ${lines}`,
      readOutPasted: (lines: string): string => `Pasted · ${lines}`,
      lines: (n: number): string => `${n} ${selectPlural(n, 'en', { one: 'line', other: 'lines' })}`,
      footer: 'Use Export feature in a list to create a YAML list file',
      /** U3: the file names another category than the screen's. */
      otherCategoryKicker: 'Wrong Hole',
      otherCategoryQuestion: (fileCategory: string): string => `Import to ${fileCategory}?`,
      otherCategoryNote: (current: string, fileCategory: string): RichText => [
        'We are in ',
        { strong: current },
        ", and the list you're importing is from ",
        { strong: fileCategory },
        '.',
      ],
      back: 'Back',
      importFailed: 'Couldn\'t import this file, so list cannot be created',
    },
    createList: {
      title: (category: string): string => `New ${category} List`,
      // The source name is dropped in every language; the signature stays because callers still pass it.
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      searchTab: (_source: string): string => 'Search',
      handTab: 'Use Hands',
      importTab: 'Import',
      closeLabel: 'Close',
    },
    home: {
      title: 'My Lists',
      newList: 'New List',
      checkForUpdates: 'Check for updates',
      checkingUpdates: 'Checking for updates…',
      loadFailed: 'Couldn\'t load your lists',
      /** Under the failed-start message, only when the desktop app has a copy of the database (task 52.3): the owner's sentence, with the guide's title as the link. */
      backupsNote: (folder: string): { before: string; link: string; after: string } => ({
        before: `Listulator keeps a copy of your lists from before each update, in the backups folder: ${folder}. The guide "`,
        link: 'Restoring a backup',
        after: '" explains how to put one back.',
      }),
      retry: 'Retry',
      listCount: (n: number): string =>
        `${n} ${selectPlural(n, 'en', { one: 'list', other: 'lists' })}`,
      /** The mono summary line under the title — `null` time says nothing about time: My Lists shows none unless Settings → Screen asks for it (H-024). */
      summary: (listCount: string, done: number, total: number, timeLeft: string | null): string =>
        timeLeft
          ? `${listCount} · ${done} of ${total} items done · ${timeLeft} left`
          : `${listCount} · ${done} of ${total} items done`,
      needHelp: 'Need help?',
      helpButtons: {
        tiredBoss: "I'm Tired, Boss",
        finalizer: 'Finalizer',
        justOneFix: 'Just One Fix',
        surpriseMe: 'Surprise Me',
      },
      orphanedTitle: 'Uncategorised',
      orphanedNote: 'category no longer exists',
      /** The name is bold in the sentence; this is what follows it. */
      pendingBand: (n: number): string => ` has ${n} new ${selectPlural(n, 'en', { one: 'item', other: 'items' })}`,
      updateList: 'Update List',
      dismissUpdate: 'Dismiss',
      noNewUpstream: 'Nothing new up there',
      updateApplied: (n: number, title: string): string => `Added ${n} new ${selectPlural(n, 'en', { one: 'item', other: 'items' })} to “${title}”`,
      updateFailed: 'Couldn\'t update this list',
      /** Lists a check could not reach, said once at the end. */
      checkPartial: (titles: readonly string[]): string => `Couldn't check ${titles.length} ${selectPlural(titles.length, 'en', { one: 'list', other: 'lists' })}: ${titles.join(', ')}`,
      /** The whole check failed before it could look at anything. */
      checkUpdatesFailed: 'Couldn\'t check for updates',
    },
  },
} as const

/**
 * Widened from `typeof en` (which, under `as const`, types every string
 * value as its own literal) to a structural shape another language's
 * *different words* can actually satisfy.
 */
export type Locale = Widen<typeof en>
