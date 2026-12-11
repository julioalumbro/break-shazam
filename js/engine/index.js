/** The whole pipeline: audio -> spectrogram -> stars -> fingerprints. */
import { CONFIG } from "./config.js";
import { spectrogram } from "./spectrogram.js";
import { findStars } from "./stars.js";
import { makeFingerprints } from "./fingerprints.js";

export { CONFIG } from "./config.js";
export { decodeDatabase, encodeDatabase } from "./database.js";
export { CHANCE_MAX, isConfident, match, matchPairs } from "./matcher.js";
export { unpackHash } from "./fingerprints.js";

/** @param {Float32Array} samples mono audio at CONFIG.sampleRate */
export function analyze(samples, cfg = CONFIG) {
  const spec = spectrogram(samples, cfg);
  const stars = findStars(spec, cfg);
  const prints = makeFingerprints(stars, cfg);
  return { spec, stars, prints };
}
