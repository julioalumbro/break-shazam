# Data

Source: [FMA](https://github.com/mdeff/fma). Metadata is CC BY 4.0; each song has its own license.

`raw/` holds the downloads and is ignored by git. Planned outputs, which are committed:

- `catalog.json`: 200 songs, 25 from each of FMA small's 8 genres, made by `scripts/build_catalog.py`.
  Fields: `id`, `title`, `artist`, `album`, `genre`, `license`, `url`, `license_url`, `seconds`, `playable`
- `fingerprints.bin`: 429,123 fingerprints for all 200 songs (2.6 MB), made by `npm run build:fingerprints`.
  Format: see `js/engine/database.js`. `npm run inspect` prints sample entries.

- `song-ranking.csv`: how reliably each song is recognized under heavy noise, made by `npm run rank`.

The 12 playable songs (`playable: true`) were picked by hand from the top of the ranking, one or two per
genre, after listening to them. All 12 passed all 8 noise tests. `npm run build:playable` marks them
and writes their audio to `../audio/` as 128 kbps MP3s (5.6 MB in all).

Song rules: skip NoDerivatives licenses, because the project edits the audio; at most one song per artist
in each genre; every clip must decode as a full 30 seconds (one short clip was replaced).

- `robustness.json`: share of 5-second clips recognized under white noise (+30 to -15 dB SNR) and speed changes
  (0.90x to 1.10x), 400 clips per condition, made by `npm run robustness`. Feeds the weak-spot charts.
