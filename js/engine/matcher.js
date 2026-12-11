/**
 * Query fingerprints -> ranked songs.
 *
 * Every database entry with a matching hash votes for (song, offset), where
 * offset = frame in the song - frame in the clip. For the right song, the matches
 * agree on one offset (where the clip starts in the song) and pile up in one
 * spike. Wrong songs share hashes only by chance, so their votes scatter.
 */
import { lookup, songOf } from "./database.js";

/**
 * The most votes a wrong song got by chance, measured on one 5-second clip from each of
 * the 200 songs, clean and with -20 to 0 dB of noise (1,000 clips).
 */
export const CHANCE_MAX = 5;

/** A result counts as recognized if it beats chance and has at least twice the runner-up's votes. */
export const isConfident = (best, second) =>
  Boolean(best) && best.score > CHANCE_MAX && best.score >= 2 * (second?.score ?? 0);

/**
 * @param {{hash: number, t: number}[]} query the clip's fingerprints
 * @returns {{song: number, score: number, offset: number, total: number, histogram: Map<number, number>}[]}
 *   best first. score: votes at the best offset (±1 frame, to allow for rounding);
 *   offset: frames into the song where the clip starts; total: all votes for the song;
 *   histogram: votes at each offset, for drawing the spike
 */
export function match(db, query, { top = 5 } = {}) {
  const bySong = new Map();
  for (const { hash, t } of query) {
    const [start, end] = lookup(db, hash);
    for (let i = start; i < end; i++) {
      const song = songOf(db, i);
      const offset = db.times[i] - t;
      let s = bySong.get(song);
      if (!s) bySong.set(song, (s = { song, score: 0, offset: 0, total: 0, histogram: new Map() }));
      s.histogram.set(offset, (s.histogram.get(offset) ?? 0) + 1);
      s.total++;
    }
  }

  for (const s of bySong.values()) {
    for (const offset of s.histogram.keys()) {
      const h = (o) => s.histogram.get(o) ?? 0;
      const score = h(offset - 1) + h(offset) + h(offset + 1);
      if (score > s.score || (score === s.score && h(offset) > h(s.offset))) {
        s.score = score;
        s.offset = offset;
      }
    }
  }
  return [...bySong.values()].sort((a, b) => b.score - a.score).slice(0, top);
}

/**
 * Every matching (clip frame, song frame) pair for one song, for drawing the diagonal:
 * pairs from the right spot in the right song share one offset, so they line up.
 * @returns {{clip: number, song: number}[]}
 */
export function matchPairs(db, query, song) {
  const pairs = [];
  for (const { hash, t } of query) {
    const [start, end] = lookup(db, hash);
    for (let i = start; i < end; i++) if (songOf(db, i) === song) pairs.push({ clip: t, song: db.times[i] });
  }
  return pairs;
}
