/**
 * What the matcher hears right now: the 5 seconds of the playing version (original or
 * attacked) that end at the playhead, analyzed and matched against the database.
 */
import { analyze, CONFIG, match } from "./engine/index.js";

export const CLIP_SECONDS = 5;
const MIN_SECONDS = 1; // don't guess from less than this

/**
 * @param {object} state the player's state
 * @param {object} db the decoded database
 * @param {{minEnd?: number, top?: number}} options minEnd: listen to at least this many
 *   seconds from the start, even if the playhead is earlier
 * @returns {null | {results, prints, start, end, version, rate}} start/end in song seconds;
 *   null if there isn't enough audio yet
 */
export function listen(state, db, { minEnd = 0, top = 5 } = {}) {
  const version = state.listen === "attacked" && state.attacked ? "attacked" : "original";
  const samples = version === "attacked" ? state.attacked.samples : state.samples;
  const rate = version === "attacked" ? state.attacked.rate ?? 1 : 1;
  if (!db || !samples) return null;

  // The playhead is in song time; sped-up audio reaches that point sooner.
  const songEnd = Math.max(state.time, minEnd);
  const end = Math.min(samples.length, Math.round((songEnd / rate) * CONFIG.sampleRate));
  const start = Math.max(0, end - CLIP_SECONDS * CONFIG.sampleRate);
  if (end - start < MIN_SECONDS * CONFIG.sampleRate) return null;

  const prints = analyze(samples.subarray(start, end)).prints;
  return {
    results: match(db, prints, { top }),
    prints,
    start: (start / CONFIG.sampleRate) * rate,
    end: (end / CONFIG.sampleRate) * rate,
    clipFrames: (end - start) / CONFIG.hopSize,
    version,
    rate,
  };
}
