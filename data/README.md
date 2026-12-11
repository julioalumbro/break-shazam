# Data

Source: [FMA](https://github.com/mdeff/fma). Metadata is CC BY 4.0; each song has its own license.

`raw/` holds the downloads and is ignored by git. Planned outputs, which are committed:

- `catalog.json`: 200 songs, 25 from each of FMA small's 8 genres, made by `scripts/build_catalog.py`.
  Fields: `id`, `title`, `artist`, `album`, `genre`, `license`, `url`, `license_url`, `seconds`, `playable`
- `fingerprints.bin`: 429,123 fingerprints for all 200 songs (2.6 MB), made by `npm run build:fingerprints`.
  Format: see `js/engine/database.js`. `npm run inspect` prints sample entries.

Audio for the 12 playable songs goes in `../audio/`.

Song rules: skip NoDerivatives licenses, because the project edits the audio; at most one song per artist
in each genre; every clip must decode as a full 30 seconds (one short clip was replaced).
