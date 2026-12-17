# Wrapped, extended

Turns a Spotify data download into an animated digital receipt of your year in music. It shows the stats Wrapped doesn't: listening by hour, your most-skipped songs, the song you ghosted, your longest session, saved songs you never played, and the listening Wrapped didn't count (after Nov 15).

Everything runs in your browser. Your files are never uploaded anywhere.

## Run it

It's a static page with no build step. Serve the folder and open it:

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

ES modules don't load from `file://`, so open it through a server, not by double-clicking.

It starts with made-up sample data. To use your own data, click **Use my data** and pick the `.zip` from Spotify, or the `.json` files inside it.

## Getting your data

Go to Spotify → Account → Privacy settings → Download your data, and request **Account data**. It takes up to about 5 days. Extended streaming history takes longer, and is supported too.

## What it reads

Only these files are opened. Every other file in the download is skipped unread.

| File | Fields used |
|---|---|
| `StreamingHistory_music_*.json` | `endTime`, `artistName`, `trackName`, `msPlayed` |
| `Streaming_History_Audio_*.json` (extended) | `ts`, `ms_played`, track, artist and album names, `skipped` |
| `SearchQueries.json` | `searchTime`, `searchQuery` |
| `YourLibrary.json` | track and artist names |
| `Playlist*.json` | playlist name, last modified date, track and artist names |
| `Inferences.json` | the inference labels |

The extended history also has IP address, country and device fields. The code never reads them.

## Layout

```
index.html        page and styles
src/stats.js      all the stat calculations (pure functions)
src/load.js       reads the zip / json files, allowlisted files and fields only
src/sample.js     made-up listening year for testing and demos
src/receipt.js    turns stats into receipt lines and HTML
src/main.js       wires it together
tests/            node tests for the stats
docs/progress.md  build log
```

## Tests

```sh
node --test
```

## Definitions

- **Play**: at least 30 seconds listened.
- **Skip**: under 30 seconds, or marked skipped in extended history.
- **Session**: plays with less than 10 minutes between one ending and the next starting.
- **Times**: Spotify stores them in UTC. The page converts them to the time zone you pick.
