# Changelog

Version numbers follow [Semantic Versioning](https://semver.org/).


## [3.0.0] - 30 December 2026

### New Stuff

- Listulator now has a third theme: **Moebius**, inspired by European graphic novels. It can be selected in **Settings** under **Theme**
	- **Moebius** has 13 skins: 11 dark and 2 light
	- Several new **Moebius**-specific options were added: **Tape the corners** and **Make disabled controls dashed** (both on by default), plus a header background choice (straight, slant or sun)
- **Quantum** now has a second light skin called **Breach**
- **Quantum** skins now have background pictures
- A new **Enable background peek** setting (on by default) allows you to look at the background art by holding the right mouse button
- List updates are now added to lists automatically once discovered
	- *NEW* label is cleared once you've seen the item
	- A separate button in the list toolbar takes you to the next unseen item
	- Folded groups holding new items now open automatically
- **Quantum**: category drawings and the *List Vault* door were updated for greater visual fidelity

### Improvements

- **eX-Zed**: **Focal** and **Glemt** stripes now run right across the window
- Group heads and their checkboxes are now properly highlighted on mousehover

### Fixes

- **eX-Zed**: art pixels now stay sharp and even at any display scaling
- **eX-Zed**: stars no longer show through the **Xen** and **Ikigai** art, and **Xen**'s ground is no longer cut off
- Keyboard focus outlines in the *List Vault* categories and the *Jump To* list are no longer cut off
- The **(i)** note card can now be reached with the keyboard
- Tooltips no longer suddenly appear while you're dragging an item
- Checking a library list no longer misses a change that was just published
- Deleting, restoring, or adding an item can no longer be left half-done if the app closes mid-way
- Several cosmetic UI fixes
- Several UX fixes, including accessibility fixes
- Multiple localization fixes
- Security updates


## [2.1.0] - 25 December 2026

### Improvements

- Progress bars are now one solid bar in **Quantum** to reduce visual noise
- Group progress bars now shorten only when a group's name and years need the room, at any window width, instead of at fixed widths
- **eX-Zed**: list rows now start closer to the left, and the keyboard pointer sits in the margin
- **eX-Zed**: the *List Vault* categories now line up with the title, and their counts are easier to tell from the category names
- **Quantum**: in a narrow list, the **Add** button stays on the second line
- Shorter German and Russian time texts, so group names keep more room in narrow lists

### Fixes

- A long title no longer leaves the Canonical List star or the status label alone on a line in a list's header
- **Undo** after renaming a folded group now leaves it folded
- **Undo** no longer reverses groups you folded or unfolded in the meantime
- Fixed the alignment of several buttons on the **Settings** screen when using the **eX-Zed** theme
- Fixed a couple of typos and reworded a couple of hints
- Security fixes


## [2.0.1] - 24 December 2026

### Fixes

- Various small icons are now properly visible when switching to **eX-Zed** theme


## [2.0.0] - 24 December 2026

### New Stuff

- Listulator now has a second theme: **eX-Zed**, inspired by the legendary ZX Spectrum. It can be selected in **Settings** under **Theme**
	- **eX-Zed** heavily borrows the look of the ZX Spectrum, but it's not a fully faithful recreation:
		- The palette and the font come from the real machine. The rest is adapted, because a 1982 home computer was never meant to show this much data at once
		- The font was expanded with Cyrillic and Latin letters with diacritics for obvious practical reasons
		- It needs an app window at least 1200px wide (the wider the better)
		- Expect it to be less convenient than **Quantum**: the letters are bigger, so less fits on screen
		- Attribute clash isn't emulated, since the only moving part in the app is the cursor
    - Six **eX-Zed** skins are available: five dark and one light
	- A new **eX-Zed**-specific option, **Show Spectrum border**, toggles the classic ZX Spectrum "loading" border around the window on ultrawide screens
		- Your screen must be wider than 2560px for the border to appear
		- The border isn't shown in the **Lotus** skin
	- **eX-Zed** adds new art elements not present in **Quantum**, such as random custom art at the bottom of the **Choose Your Fighter** screen, skin-specific background art, and category-specific art in the list window headers
- The **Quantum** theme was fully revised and standardized in terms of icon, button, field, font and color uniformity. The little discrepancies that were putting a hidden cognitive strain on your brain should no longer exist
- Listulator now checks your lists for new items when it starts
	- The check runs in the background at most once a day, and only for lists that have a source and aren't *Complete*
	- If you dismiss an update, it is remembered, so the same update doesn't come back during the next automatic check
	- This option is called **Check my lists for new items at start**, and it can be toggled in **Settings** under **Updates**
- The **List Vault** section on **Choose Your Fighter** and on the first-run screen was redesigned to give it a proper place under the proverbial sun
- A **Changelog** link was added to the *List Vault* category column, allowing users to see which canonical lists were added or updated lately
- A long list description is now folded to two lines with a **More** / **Less** button, so it doesn't push the list down
- Helper windows now dim the page behind them when you open them

### Improvements

- Small marks now have consistent meanings everywhere: (i) is information about an item, (?) is an explanation of the app or an option, (!) is a refusal
	- Options in Settings now have a clickable (?) instead of a hover tooltip
- Lists are now saved in one piece: **Reset**, **Update**, **Reorder** and other big changes either complete or don't happen, so closing the app halfway through can't leave a half-rewritten list
- Narrow windows are handled better:
	- Listulator can't be made smaller than 800x600 (a smaller saved size is enlarged to 800x600 at start)
	- When the list is under 960px wide, the jump rail starts folded, the **Add** row takes two lines, and the progress bar of a group shortens before its name is cut
	- On **My Lists**, a list name that was cut is shown in full when you hover over it
- The color red is now used only on the final confirmation of a deletion (the **Delete List** button itself is no longer red, and neither is **Quit Anyway**)
- A group with no items now has its trash button in the same place as the other groups
- Filter helpers now say *All*, the name of your only pick, or *2 of 5*, instead of a long list of names
- The **[+]** button on a game item now opens the platform picker by itself, without opening the *Edit* window
- **Add By Hand** no longer shows the *items per group* line while there are no items
- Group headers now line up better: every group in a list uses the same progress bar width, and years stay inside the title. In item rows, the year is hidden before the title gets cut
- A number of texts were reworded (simplified)

### Fixes

- In **Settings**, pointing at an unselected skin now highlights it properly
- The tab of a window behind another one now lights up properly when you point at it
- Dragging an item no longer makes the controls outside the list light up
- Minor cosmetic fixes
- Security fixes


## [1.4.1] - 16 November 2026

### Improvements

- Listulator now makes a backup of all lists the first time it starts after an update (before the new version touches anything)
	- If the lists ever fail to load, the error now says where the safety copies are, and links to the [restoration guide](guides/restore-a-backup.md)
	- The latest three database backups are stored in the *backups* folder inside the app's data folder
	- Only the lists are backed up, not preferences or API keys

### Fixes

- Security fixes


## [1.4.0] - 04 November 2026

### New Stuff

- Every group now has a box on its header that marks all group items as done (and unmarks them if they're all done already)
	- If you have a filter on, the box only touches the items shown, not the whole group
	- If you clicked the box accidentally, Undo will put everything back exactly as it was

### Fixes

- Progress bars on group headers on List pages now line up nicely
- List descriptions can now creep closer to the right window border on Mac


## [1.3.0] - 01 November 2026

### New Stuff

- New option in **Settings** called **Show time left in My Lists** does what it says on the tin
	- The option is off by default: time left is no longer shown on **My Lists** out of the box
	- When the option is off, a tooltip can show you approximate time left when you hover your mouse over the progress bar or item counter

### Improvements

- Groups can now be collapsed and expanded if there's text in the filter
- Progress bar size was equalized and now reflects a rough approximation of completion percentage regardless of the number of items in a list
- Minor cosmetic improvements related to changes above


## [1.2.2] - 30 October 2026

### Fixes

- Filter now also searches for group names
- Fixed an issue with app update process not responding sometimes
- Minor security fixes, as usual


## [1.2.1] - 28 October 2026

### Improvements

- **Up/Down** button is now always shown to avoid UI jumping around when user hides done items
- Moved additional filters to dropdowns, reducing visual clutter. *Music* category's *Recording* filter was expanded to **Live** / **Studio** and moved to a separate dropdown
- A new option in **Settings** > **Screen** adds visual aid beside each group's arrow indicator to help you understand faster if a group is expanded or collapsed

### Fixes

- Listulator now cleans up after deleted lists at start
- Minor UI/UX fixes
- Minor localization updates
- Minor security issues fixed


## [1.2.0] - 27 October 2026

### New Stuff

- New onboarding & list-adding experience has arrived for the first-run and **New List** screens:
	- First-run screen explanations have been improved for clarity
	- A *List Vault* shelf is now shown below the category tiles, offering three random canonical lists from the *List Vault* in three random categories
	- You can now actually browse the *List Vault*! Use **Browse List Vault** button on the **New List** screen to discover the whole List Vault library. It's self-explanatory, with sortable columns (title, items, time) and a separate *In My Lists* tag for lists you're already tracking
	- FYI: *List Vault* is regularly getting new lists, and accessing them does not require updating Listulator itself
	- **Try A Sample List** button on the first-run screen adds and opens a big canonical list that shows a new user how the lists work. You can **Keep It** or **Delete** it (with Undo available, of course)
	- Category tiles now show a *Free Key Needed* tag if a category needs an API key to access its main data source and it hasn't been provided yet
	- Categories without API keys now show a field for pasting the key when you open them, with a link to a guide that explains how to get the key
- List navigation got some new toys:
	- **Jump To** element now resides outside the card when the app window has enough room. And the **Preview** screen has it too!
	- A split **Up/Down** button was added to the toolbar for long lists so that you can quickly jump to the top or bottom of the list
	- You can use your keyboard's *Up* and *Down* arrow keys for navigating a list, or *Shift+Up* and *Shift+Down* for moving the active item higher or lower in the list
	- *Home* and *End* on your keyboard will take you to the start or the end of a list (note: the focus needs to be on the list items in order for these keys to work)

### Improvements

- Descriptions and hints now occupy more real estate (previously unused) on the right side of various windows and fields. Very long words will break instead of overflowing
- Update check button on **My Lists** page now skips lists with *Complete* status

### Fixes

- In the rare case of deleting a large group going wrong for some reason, the list no longer freezes
- Minor security issues were fixed


## [1.1.1] - 22 October 2026

### Fixes
- Update notice on **About** screen now warns Windows users that Listulator will close automatically during the update, disappearing for up to 15 seconds. This delay is caused by Windows Defender background checks
- After the update, a one-time message will be displayed about Listulator being updated to a particular version
- Installer-run Update window on Windows (heh) now should always come to the front without getting lost behind other windows
- A stuck install or update no longer hangs forever -- the timeout is now 60 seconds. If this happens, just try again, it should work the next time
- Minor UX bugs were fixed
- Minor security issues were fixed


## [1.1.0] - 19 October 2026

### New Stuff

- Items added via Search in most categories (except **Books**, **Wrestling**, **MMA**, and **Mega**) now have links to the corresponding page of the source website. This is particularly useful for YouTube lists
	- BTW, did you know you can paste the playlist URL from YouTube into Listulator's YouTube search to get a list based on this playlist? Well, now you do!
	- Items in **TV Series** will show links only if the individual episode names in the list start with an episode code like *S01E02*
	- Items in **Games** take their time to get their link, please be patient (finding slugs requires moving at a slug's pace, apparently)
- Personal notes (up to 2048 characters) can be added in the **Edit** window for any item. To see a note for a given item while browsing a list, click **(i)** (only shown if there's a note present). Curator notes from Canonical Lists are shown separately in the same card, if they're present
	- List filter now also searches in notes. If it finds something that's only present in a note, the **(i)** will change its color
	- **Reset** clears your notes, **Undo** resurrects them. Other operations like sorting, reordering, or updating your list do not touch your notes
	- List exports do not include your notes
- You can now specify a year when adding or editing an item. Don't know the exact year? No worries, the app also accepts *?* where applicable (example: *199?* or *20??*)
	- Lists added manually via **Use Hands** can now take a year in closing brackets, for example: *Fast Five (2011)*
- Item durations are now accepted in more than just minutes (*95*): you can also use *1h 35m*, *1h35m*, or *1:35*

### Improvements

- Listulator now supports lists up to 50000 items for imported and curated lists. Lists made from a connector search (TMDB, IGDB, and so on) are limited to 10000 items
	- Large lists now open fast(er) and scroll smoothly
	- Previews of large lists are also faster now
- **Filter** field now has an **x** button to clear the typed text. Alternatively, you can hit **Esc** to do the same
- Forms now have proper validation and show what's wrong instead of silently disabling buttons
- Improved UX and overall clarity of dragging items and groups around, especially when you rearrange a group across other large groups that don't fit the screen
	- Removed sudden auto-folding of all groups when stuff was dragged around. Only the group you're dragging is now collapsed automatically during the dragging
- **Reset**, **Restore Source Order**, and **Undo** now prevent users from accidentally messing up their lists when these tasks are running on large lists (we're talking thousands of items). This is done by blocking most operations (except quitting the app) during these tasks
- Listulator will now warn users who try to quit it when a long-running task (like resetting a 30k-item list) is running
	- Known limitation: quitting the app on Mac via **Cmd+Q** or the app menu bypasses this warning. If you accidentally screw up your database by quitting mid-task, launch the app and run the task again (unless it was **Undo** -- my condolences then)
- Estimated item length is now marked with *≈*, so that you know it's not an exact measurement, but merely a shot in the dark
- Group headers now show how many items in them match your filter

### Fixes

- Several elements had their visuals updated to conform to the **Quantum** design system
- First launch on a fresh database no longer creates the local user twice 
- Minor security improvements


## [1.0.2] - 14 October 2026

### Fixes
- If Listulator detects that its screen goes beyond usable monitor area upon launching, it resizes itself to properly fit the usable area


## [1.0.1] - 14 October 2026

### Fixes
- Startup performance on Windows was improved: the app loads noticeably faster
- App update on Windows now remembers window size & position
- Four cosmetic bugs were fixed, increasing the level of design polish


## [1.0.0] - 13 October 2026

### Initial Release

- A desktop app for Windows and macOS that hosts your list library on your own computer
- Create and work on lists:
	- Add lists via search, by hand, or through an imported YAML file
	- Edit lists: change their name, description, and status
	- Lists can have one of the following statuses: *Complete* (no new items will be added to it), *Ongoing* (new stuff is coming out), or *Schrödinger* (no idea whether any new stuff is coming)
	- Track each list's progress at a glance
	- Filter a list by text, use category-specific filters (*Platform*, *Type*, *Language*), or toggle *Hide Completed*. Each list remembers its own *Hide Completed* setting
	- Group items within a list and quickly navigate large lists using the **Jump To** group navigator
	- Export lists to a YAML file or to the clipboard
	- Sort lists, reordering items within by year or by original list order (if applicable)
	- Reset lists added from Search or the *List Vault* to their source versions. Note that these lists may have gained new items since you added them
	- Delete lists
- Work on list items:
	- Add your own list items and assign them to new or existing groups, if needed
	- Tick items as done. You don't have to click the checkbox -- click anywhere on the item's row, just make sure you don't hit another control
	- Edit item's name, duration, group, plus category-specific data like platform for games
	- Reorder items by drag'n'dropping them by their "handle" or by clicking on them and using *Shift+Up* & *Shift+Down*
	- Group and ungroup items. Grouped items can only be reordered within a group (change the group in item properties to move items between groups)
	- When reordering a group, all other expanded groups automatically collapse. Once you finish the reordering, groups that were previously expanded will re-expand automatically
	- Delete items
- Choose from twelve categories with built-in search:
	- Movies, TV Shows, Animation and Documentaries (TMDB)
	- Wrestling and MMA (Wikipedia) 
	- Games (IGDB) 
	- Comics (Comic Vine)
	- Books (Open Library)
	- Music (MusicBrainz) 
	- YouTube (YouTube Data API)
	- Mega: a meatbag-curated library of canonical cross-media franchise lists (*List Vault*)
- Check for updates to lists added from search or the *List Vault*
- Use four helper buttons when you don't know what to pick up next (see [README.md](README.md) for details)
- Other features:
	- Supported platforms: Windows (64-bit) and macOS (Apple silicon, macOS 11 or newer)
	- Built-in app update mechanism
	- 5-second **Undo** on disruptive and destructive operations
	- API keys management interface (including key testing) for sources that require them, with links to guides that explain how to get these keys
	- YouTube playlists and channels carry each video's publish year, so they can be sorted by year if you don't like the playlist sorting
	- **Quantum** theme with five skins (4 dark, 1 light)
	- First app launch chooses a random skin, feel free to change it (your preference is saved)	
	- English, Russian, and German localizations (English & Russian are meatbag-validated, German is clanker-driven)
	- **Fullscreen** option, **Reduce animation motion** option, and a dedicated **Quit** / **Exit** button

### Known issues & limitations

- The installers are not code-signed or notarized: Windows SmartScreen and your browser may warn, and macOS asks you to allow the app in **Privacy & Security** the first time. The README says how.
- Macs with an Intel processor are not supported.