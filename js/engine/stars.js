/** Spectrogram -> "stars": points louder than every other point near them. */
import { CONFIG } from "./config.js";

/**
 * @param {ReturnType<import("./spectrogram.js").spectrogram>} spec
 * @returns {{t: number, f: number, db: number}[]} stars sorted by time (frame), then frequency (bin)
 */
export function findStars(spec, cfg = CONFIG) {
  const { frames, bins, db } = spec;
  if (frames === 0) return [];

  let loudest = -Infinity;
  for (const v of db) if (v > loudest) loudest = v;
  const floor = Math.max(loudest - cfg.floorDb, cfg.silenceDb);

  // Loudest value in each point's neighborhood, found in two passes:
  // across frequency within each frame, then across time within each bin.
  const R = cfg.freqRadius;
  const T = cfg.timeRadius;
  const acrossFreq = new Float32Array(db.length);
  for (let f = 0; f < frames; f++) {
    const row = f * bins;
    for (let b = 0; b < bins; b++) {
      let m = -Infinity;
      for (let k = Math.max(0, b - R); k <= Math.min(bins - 1, b + R); k++) m = Math.max(m, db[row + k]);
      acrossFreq[row + b] = m;
    }
  }
  const candidates = [];
  for (let f = 0; f < frames; f++) {
    for (let b = cfg.minBin; b < bins; b++) {
      const v = db[f * bins + b];
      if (v <= floor) continue;
      let m = -Infinity;
      for (let k = Math.max(0, f - T); k <= Math.min(frames - 1, f + T); k++) m = Math.max(m, acrossFreq[k * bins + b]);
      if (v === m) candidates.push({ t: f, f: b, db: v });
    }
  }

  // Keep only the loudest stars in each chunk of time, so dense passages don't flood the database.
  const chunks = new Map();
  for (const s of candidates) {
    const c = Math.floor(s.t / cfg.chunkFrames);
    if (!chunks.has(c)) chunks.set(c, []);
    chunks.get(c).push(s);
  }
  const stars = [];
  for (const group of chunks.values()) {
    group.sort((a, b) => b.db - a.db);
    stars.push(...group.slice(0, cfg.starsPerChunk));
  }
  return stars.sort((a, b) => a.t - b.t || a.f - b.f);
}
