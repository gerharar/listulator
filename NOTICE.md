# Licensing and notices

Listulator is made of three parts, each under its own terms.

## 1. The app

Everything in this repository except `lists/` is under the
[PolyForm Noncommercial License 1.0.0](LICENSE): free for personal and other
noncommercial use, including running, self-hosting, modifying, forking and
sharing it. Commercial use is not permitted under that licence.

## 2. The List Vault (`lists/`)

The list files in `lists/` are under
[Creative Commons Attribution 4.0 International](lists/LICENSE) (CC BY 4.0).
Anyone may use, share and adapt them for any purpose, commercial included,
as long as they give credit, for example:

> Lists from the Listulator List Vault, https://github.com/gerharar/listulator (CC BY 4.0)

Contributors license their lists under the same terms (see
[CONTRIBUTING.md](CONTRIBUTING.md)).

A list is mostly facts (titles, years, release order), which copyright does
not cover in the first place; the licence covers what is original in a file,
such as its selection, arrangement, group names and `notes`.

## 3. Data from third-party services

When you search or import in the app, it fetches data from the services below
with **your own** API keys, where a service needs one. That data belongs to
those services and is not licensed by this project: their own terms apply,
between you and them.

| Service | Used for | Terms |
|---|---|---|
| TMDB | movies, TV series, animation, documentaries | https://www.themoviedb.org/api-terms-of-use (noncommercial use only without a written agreement) |
| IGDB | games | https://api-docs.igdb.com/ (commercial use needs a partnership) |
| MusicBrainz | music | https://musicbrainz.org/doc/MusicBrainz_API |
| Open Library | books | https://openlibrary.org/developers/api |
| Comic Vine | comics | https://comicvine.gamespot.com/api/ (noncommercial use only) |
| YouTube | playlists and channels | https://developers.google.com/youtube/terms/api-services-terms-of-service |
| Wikipedia | wrestling and MMA events | https://foundation.wikimedia.org/wiki/Policy:Terms_of_Use (text is CC BY-SA) |

This application uses TMDB and the TMDB APIs but is not endorsed, certified,
or otherwise approved by TMDB.

## 4. Bundled fonts

The eX-Zed theme sets its text in **ZX Spectrum Unicode** (version 001.000, `web/src/styles/theme/fonts/ZXSpectrum.ttf`) by Jorge Ferrer Garcia
(JFSebastian), released under [The Unlicense](https://unlicense.org) (public domain):
https://github.com/jfsebastian/zx-spectrum-unicode-font. It is based on the Spectrum True Type font by Darko Stanicic. The italic of the same family (`web/src/styles/theme/fonts/ZXSpectrum-Italic.ttf`) was drawn for eX-Zed after the slanted 8x8 face of *Code Name: Viper* (Capcom, 1990), with
the Russian letters drawn in its style and the regular face slanted the same way for the few glyphs it has not (ß, some punctuation).

The Moebius theme sets its text in **Jura**, **Geologica** and **IBM Plex Mono** (`web/src/styles/theme/fonts/moebius/`, the subsets of Fontsource 5.3.0),
each under the SIL Open Font License 1.1; the licence texts stand beside the files and in `THIRD-PARTY-NOTICES.txt`.

The fonts of the default theme, Inter and JetBrains Mono, are listed with their licence texts in `THIRD-PARTY-NOTICES.txt`.
