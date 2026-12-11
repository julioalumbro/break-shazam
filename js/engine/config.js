/**
 * Fingerprint settings shared by the browser and the Node data scripts.
 * Changing any value here means rebuilding data/fingerprints.bin (the database
 * stores an ID of these settings and refuses to load if they differ).
 */
export const CONFIG = Object.freeze({
  // Spectrogram
  sampleRate: 11025, // Hz, mono. Keeps everything up to ~5.5 kHz, where most melody lives.
  fftSize: 1024, // samples per window (93 ms); gives 512 frequency bins, 10.8 Hz apart
  hopSize: 512, // samples between windows (46 ms), so windows overlap by half

  // Stars: points louder than everything near them
  minBin: 3, // ignore rumble below ~30 Hz
  freqRadius: 12, // a star is the loudest point within ±12 bins (±130 Hz)...
  timeRadius: 8, // ...and ±8 frames (±0.37 s)
  floorDb: 60, // ignore points more than 60 dB quieter than the loudest point...
  silenceDb: -80, // ...or quieter than -80 dB, where 0 dB is a full-volume sine wave
  chunkFrames: 22, // about 1 second...
  starsPerChunk: 15, // ...keeps at most this many stars, the loudest ones

  // Fingerprints: each star is paired with the next few stars after it
  fanOut: 5, // pairs per star
  maxDt: 63, // at most 63 frames (2.9 s) apart; must fit in 6 bits
});

if (CONFIG.fftSize & (CONFIG.fftSize - 1)) throw new Error("fftSize must be a power of two");
if (CONFIG.fftSize / 2 > 512) throw new Error("frequency bins must fit in 9 bits");
if (CONFIG.maxDt > 63) throw new Error("maxDt must fit in 6 bits");

/** A short ID for a set of settings (FNV-1a hash of its JSON), stored in the database. */
export function configId(cfg = CONFIG) {
  let h = 0x811c9dc5;
  for (const ch of JSON.stringify(cfg)) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193);
  return h >>> 0;
}
