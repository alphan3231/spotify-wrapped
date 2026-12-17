# Progress log

Implementation notes, newest at the bottom.

## 2026-12-17: data format, stats, sample data

**Checked the real file format.** Compared the loader against a fully anonymized example download from an open-source Spotify data viewer. (It's used only for local testing and not copied into this repo, because its license differs.) What we learned:

- `StreamingHistory_music_*.json`: `endTime` is `"YYYY-MM-DD HH:MM"` in UTC, with no seconds and no zone marker. Podcasts are in a separate `StreamingHistory_podcast_*.json`, which we skip.
- `SearchQueries.json`: `searchTime` looks like `2025-11-10T15:35:35.129Z[UTC]`. The `[UTC]` suffix has to be stripped before `Date.parse`.
- `Inferences.json` starts with a UTF-8 byte-order mark, which plain `JSON.parse` rejects. The loader strips a BOM from every file.
- Inference labels look like `3P_Neustar_Eggo Buyers_30Jan2023_US`. Some are bare UUIDs or end in `_DEPRECATED`. `cleanLabels()` turns them into readable text, e.g. "Eggo Buyers".
- `YourLibrary.json` also has `bannedTracks` and `bannedArtists`, which became a new stat: songs you hid.
- `Marquee.json` tags artists with a listener segment (e.g. "Previously Active Listeners"). It's used for the top artist.
- Downloads can also include `Wrapped20XX.json` and `YourSoundCapsule.json`. We don't use these yet. Wrapped's file could power a "what Wrapped said vs. reality" line.
- Extended history records include `ip_addr`, `conn_country`, `username` and `user_agent`. The reader copies out only track, artist, album, time, ms and `skipped`, and a test checks that.

**Built:**

- `src/load.js`: allowlist of file names. Each file gets a reader that copies only the fields it needs. It reads a `.zip` (JSZip, loaded only when needed) or loose `.json` files. If both the basic and extended histories are present, it keeps the extended one so plays aren't counted twice.
- `src/stats.js`: totals, top artists and tracks, listening clock, obsession day, most-skipped, longest session plus the song that ended it, comfort song, ghosted song, after-Wrapped (Nov 16 on), cost per hour, searched-but-never-played, saved-but-never-played, abandoned playlist, ad labels, banned songs, and listener segment.
- `src/sample.js`: a made-up year with invented artists, written in the exact file format so it goes through the real loader. It has planted stories so the tests can check each stat.
- `tests/stats.test.mjs`: 6 tests. Run `node --test`. Set `DEMO_DIR=/path/to/unzipped/download` to smoke-test a real-shaped download.

**Decisions:**

- Play = 30 s or more. Skip = under 30 s, or `skipped: true` in extended history.
- Session gap = 10 min.
- Comfort song excludes your top 3 songs by time. Otherwise it's always just your #1.
- Ghosted = 10+ plays and none in the last 60 days of the data.
- Abandoned playlist = 5+ tracks, with the highest share of tracks never played in the history window. The basic history only covers about a year, so big old playlists score high. That's fine for the joke, but worth knowing.

## 2026-12-17: receipt page

**Built:**

- `index.html`: the page. Drop the zip (or the json files), or click to pick it. Then it prints. Options are time zone (defaults to your device's), what you pay a month (for cost per hour), and print speed (with a slow mode for filming). Buttons: Print again, Copy as text, Back to sample.
- `src/receipt.js`: stats become receipt lines, then HTML (thermal paper look, dashed rules, hour-by-hour bars, barcode, torn edge) or 40-column plain text. All data values are escaped.
- `src/main.js`: wires up the drop zone, the options, and the printer animation. The paper is revealed one line-height at a time, the light blinks, and the page scrolls to follow the paper. Reduced-motion users get the whole receipt at once.

**Fixed along the way:**

- Obsession day showed the song's yearly plays instead of that day's (an object spread overwrote `plays`). A test now checks it.
- Top songs are now ranked by plays, matching the number shown.
- Long values (song names, dates) go on their own line instead of squashing the right column.

**Checked:** screenshots at 1280 px (light) and 390 px (dark) showed no script errors.

**Next:**

- Real data when the download arrives: check which stats are boring for a real year and tune the thresholds.
- Maybe use `Wrapped20XX.json` for a "Wrapped said / actually" line.
- A soundtrack for each build, matching plays to project dates.
- Add a "make yours" link on the receipt once the page is shareable.
