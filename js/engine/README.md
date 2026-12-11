# Fingerprint engine

Pure JavaScript: no DOM, no Node-only APIs. The browser and the data scripts run this same code.

    audio -> spectrogram -> stars -> fingerprints -> database -> matcher

| Module | Job |
|---|---|
| `config.js` | Settings shared by everything; changing one means rebuilding the database |
| `fft.js` | Fast Fourier transform |
| `spectrogram.js` | Audio samples -> loudness by time and frequency |
| `stars.js` | Spectrogram -> loudest points ("stars") |
| `fingerprints.js` | Pairs of stars -> 24-bit hashes |
| `database.js` | Binary file format and hash lookup |
| `matcher.js` | Clip fingerprints -> ranked songs, by voting on time offsets |
| `index.js` | `analyze(samples)` runs the whole pipeline |

Based on Avery Wang, "An Industrial-Strength Audio Search Algorithm" (ISMIR 2003).
