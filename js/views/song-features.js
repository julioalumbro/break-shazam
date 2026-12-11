/**
 * Finds features worth pointing out in a song's spectrogram, for annotations:
 * a sharp hit (a sudden burst across many pitches, like a drum) and a held note
 * (one pitch that stays loud for a while).
 */

/** The frame where loudness above ~1 kHz jumps the most, away from the clip's edges. */
export function findSharpHit(spec) {
  const { frames, bins, db } = spec;
  const low = Math.round(1000 / spec.hzPerBin);
  const level = new Float64Array(frames);
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    for (let b = low; b < bins; b++) sum += 10 ** (db[f * bins + b] / 10);
    level[f] = 10 * Math.log10(sum + 1e-20);
  }
  const margin = Math.round(1 / spec.secondsPerFrame);
  let best = null;
  for (let f = margin; f < frames - margin; f++) {
    const before = Math.max(level[f - 1], level[f - 2], level[f - 3]);
    const jump = level[f] - before;
    if (!best || jump > best.jump) best = { frame: f, jump };
  }
  return best && best.jump > 3 ? best : null;
}

/**
 * The longest run of frames in which one pitch (within ±1 bin, between ~50 Hz and 2.7 kHz)
 * stays a peak and stays loud: within 30 dB of the song's loudest point.
 * @returns {null | {bin, start, end}} frames start..end inclusive
 */
export function findHeldNote(spec) {
  const { frames, bins, db } = spec;
  let loudest = -Infinity;
  for (const v of db) if (v > loudest) loudest = v;
  const floor = loudest - 30;
  const lo = Math.max(3, Math.round(50 / spec.hzPerBin));
  const hi = Math.min(bins - 3, Math.round(2700 / spec.hzPerBin));
  const isPeak = (f, b) => {
    const v = db[f * bins + b];
    return v >= floor && v >= db[f * bins + b - 1] && v >= db[f * bins + b + 1] && v >= db[f * bins + b - 2] && v >= db[f * bins + b + 2];
  };
  let best = null;
  for (let b = lo; b <= hi; b++) {
    let start = -1;
    for (let f = 0; f <= frames; f++) {
      const on = f < frames && (isPeak(f, b) || isPeak(f, b - 1) || isPeak(f, b + 1));
      if (on && start < 0) start = f;
      if (!on && start >= 0) {
        if (!best || f - start > best.end - best.start + 1) best = { bin: b, start, end: f - 1 };
        start = -1;
      }
    }
  }
  const minFrames = Math.round(0.7 / spec.secondsPerFrame);
  return best && best.end - best.start + 1 >= minFrames ? best : null;
}
