/**
 * Stars -> fingerprints. Each star (the "anchor") is paired with the next few stars after it.
 * A fingerprint's hash packs both frequencies and the time gap into 24 bits:
 *   anchor bin (9 bits) | target bin (9 bits) | frames apart (6 bits)
 * The hash doesn't depend on where the pair is in the song, so it matches a clip taken from anywhere.
 */
import { CONFIG } from "./config.js";

export const packHash = (f1, f2, dt) => (f1 << 15) | (f2 << 6) | dt;
export const unpackHash = (hash) => ({ f1: hash >>> 15, f2: (hash >>> 6) & 511, dt: hash & 63 });

/**
 * @param {{t: number, f: number}[]} stars sorted by time, as findStars returns them
 * @returns {{hash: number, t: number, anchor: number, target: number}[]}
 *   t is the anchor's frame; anchor and target are indexes into stars (for drawing the pairs)
 */
export function makeFingerprints(stars, cfg = CONFIG) {
  const prints = [];
  for (let i = 0; i < stars.length; i++) {
    const a = stars[i];
    let paired = 0;
    for (let j = i + 1; j < stars.length && paired < cfg.fanOut; j++) {
      const dt = stars[j].t - a.t;
      if (dt > cfg.maxDt) break;
      if (dt < 1) continue; // same frame: no time gap to encode
      prints.push({ hash: packHash(a.f, stars[j].f, dt), t: a.t, anchor: i, target: j });
      paired++;
    }
  }
  return prints;
}
