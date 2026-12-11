# Break Shazam

An interactive explainer of how audio fingerprinting recognizes a song. Readers sabotage a clip and watch
what the algorithm can and can't survive.

**Team:** Benjamin Li, Matthew Chin, Julio Gabriel Alumbro (Group 31)
**Live demo:** https://julioalumbro.github.io/break-shazam/

## Run it

Needs [Node.js](https://nodejs.org). Nothing to install.

    npm start    # then open http://localhost:8000
    npm test

Rebuilding the data (needs Python and [ffmpeg](https://ffmpeg.org); not needed to run the site):

    npm run build:catalog -- PATH/TO/fma_metadata.zip   # choose songs, download clips
    npm run build:fingerprints                          # make data/fingerprints.bin
    npm run evaluate                                    # test matching against noise and speed changes
    npm run rank                                        # rank songs by how reliably they're recognized
    npm run build:playable                              # mark the 12 playable songs, write audio/
    npm run robustness                                  # measure noise vs. speed recognition (data/robustness.json)

## Layout

| Path | What's there |
|---|---|
| `js/sections.js` | The story's sections, in order |
| `js/views/` | Interactive visualizations (D3) |
| `js/engine/` | Fingerprinting code shared by the site and the data scripts |
| `scripts/` | Preview server; `build_catalog.py` builds the song catalog |
| `data/`, `audio/` | Song catalog, fingerprints, and playable clips |

## Roadmap

- [x] Skeleton
- [x] Dataset: choose 200 songs, extract the clips
- [x] Choose the 12 playable songs
- [x] Engine: spectrogram, stars, fingerprints, matcher
- [x] Views: spectrogram, star map (shared player, synced playhead, fade to stars, star neighborhoods)
- [x] Views: attack it (hiss or crowded-bar noise, paint to erase; survived / lost / fake stars)
- [x] Views: watch the match (live leaderboard, diagonal, and spike)
- [x] Views: the weak spot (speed slider and challenge, star shift, one fingerprint before/after, noise vs. speed measured on 200 songs) and closing takeaway
- [ ] Publish on GitHub Pages
- [ ] PDF write-up

## Inspiration

One of our teammates (Julio) was trying to Shazam a song in a restaurant and was wondering how his phone was able
to recognize the audio from a 10s frame.

## Acknowledgements

- Defferrard et al., [FMA: A Dataset for Music Analysis](https://github.com/mdeff/fma), ISMIR 2017
- Avery Wang, "An Industrial-Strength Audio Search Algorithm", ISMIR 2003
- [D3.js](https://d3js.org)

Not affiliated with Shazam or Apple.
