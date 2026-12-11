/**
 * Attacks on a song, as pure functions (no DOM, no Web Audio), so they run in tests too:
 * noise mixed in at a chosen loudness, and erasing painted time-frequency regions.
 */
import { fft } from "./engine/fft.js";

/** Small seeded random generator (mulberry32): the same seed gives the same noise. */
export function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Gaussian white noise ("hiss"). */
export function whiteNoise(length, seed = 1) {
  const rand = random(seed);
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) out[i] = Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  return out;
}

export function rms(x) {
  let sum = 0;
  for (let i = 0; i < x.length; i++) sum += x[i] * x[i];
  return Math.sqrt(sum / x.length);
}

/**
 * Mixes noise into a signal at a signal-to-noise ratio in dB: positive means the music is
 * louder, 0 means equally loud, negative means the noise is louder. Noise loops if shorter.
 * The music's loudness is measured on `reference` (by default the signal itself).
 */
export function mixAtSnr(signal, noise, snrDb, reference = signal) {
  const noiseRms = rms(noise);
  const gain = noiseRms > 0 ? rms(reference) / (noiseRms * 10 ** (snrDb / 20)) : 0;
  const out = new Float32Array(signal.length);
  for (let i = 0; i < signal.length; i++) out[i] = signal[i] + gain * noise[i % noise.length];
  return out;
}

/**
 * Plays audio faster by `rate` (1.03 = 3% faster), like a record spun faster: tempo and
 * pitch rise together and the result is shorter. Linear interpolation between samples.
 */
export function changeSpeed(samples, rate) {
  if (rate === 1) return Float32Array.from(samples);
  const out = new Float32Array(Math.floor(samples.length / rate));
  for (let i = 0; i < out.length; i++) {
    const p = i * rate;
    const j = Math.floor(p);
    const next = samples[Math.min(j + 1, samples.length - 1)];
    out[i] = samples[j] + (next - samples[j]) * (p - j);
  }
  return out;
}

/** An empty erase mask on the same grid as a spectrogram: one cell per frame and bin. */
export function createMask(spec) {
  return {
    frames: spec.frames,
    bins: spec.bins,
    startSeconds: spec.startSeconds,
    secondsPerFrame: spec.secondsPerFrame,
    hzPerBin: spec.hzPerBin,
    cells: new Uint8Array(spec.frames * spec.bins),
    count: 0,
  };
}

/** Marks an ellipse of cells as erased. Returns true if any cell changed. */
export function paintEllipse(mask, frame, bin, frameRadius, binRadius) {
  let changed = false;
  const f0 = Math.max(0, Math.floor(frame - frameRadius));
  const f1 = Math.min(mask.frames - 1, Math.ceil(frame + frameRadius));
  const b0 = Math.max(0, Math.floor(bin - binRadius));
  const b1 = Math.min(mask.bins - 1, Math.ceil(bin + binRadius));
  for (let f = f0; f <= f1; f++) {
    for (let b = b0; b <= b1; b++) {
      const df = (f - frame) / Math.max(frameRadius, 0.5);
      const db = (b - bin) / Math.max(binRadius, 0.5);
      const i = f * mask.bins + b;
      if (df * df + db * db <= 1 && !mask.cells[i]) {
        mask.cells[i] = 1;
        mask.count++;
        changed = true;
      }
    }
  }
  return changed;
}

/**
 * Removes the masked regions from audio at any sample rate, by short-time Fourier transform.
 * Unmasked frames would reconstruct exactly, so only the difference is computed:
 * output = input - (overlap-add of the masked parts). Erasing a cell in the top row also
 * erases every frequency above the spectrogram's range (it only shows up to 5.5 kHz).
 */
export function eraseMasked(samples, sampleRate, mask) {
  const out = Float32Array.from(samples);
  if (!mask || mask.count === 0) return out;

  const n = 2 ** Math.round(Math.log2(sampleRate * (2 * mask.secondsPerFrame))); // ~93 ms, like the engine
  const hop = n / 4;
  const window = Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
  const overlapGain = 1.5; // sum of squared periodic-Hann windows at 75% overlap

  const rowHasMask = new Uint8Array(mask.frames);
  for (let f = 0; f < mask.frames; f++) {
    for (let b = 0; b < mask.bins; b++) if (mask.cells[f * mask.bins + b]) { rowHasMask[f] = 1; break; }
  }
  // Which mask bin each STFT bin falls in.
  const binOf = Int32Array.from({ length: n / 2 + 1 }, (_, k) =>
    Math.min(mask.bins - 1, Math.round((k * sampleRate) / n / mask.hzPerBin)));

  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let start = -n / 2; start < samples.length; start += hop) {
    const center = (start + n / 2) / sampleRate;
    const f = Math.round((center - mask.startSeconds) / mask.secondsPerFrame);
    if (f < 0 || f >= mask.frames || !rowHasMask[f]) continue;

    for (let i = 0; i < n; i++) {
      const j = start + i;
      re[i] = j >= 0 && j < samples.length ? samples[j] * window[i] : 0;
    }
    im.fill(0);
    fft(re, im);
    // Keep only the masked bins (the part to subtract), mirrored so the result stays real.
    const row = f * mask.bins;
    for (let k = 0; k <= n / 2; k++) {
      if (!mask.cells[row + binOf[k]]) {
        re[k] = im[k] = 0;
        if (k > 0 && k < n / 2) re[n - k] = im[n - k] = 0;
      }
    }
    // Inverse FFT via the conjugate trick.
    for (let k = 0; k < n; k++) im[k] = -im[k];
    fft(re, im);
    for (let i = 0; i < n; i++) {
      const j = start + i;
      if (j >= 0 && j < out.length) out[j] -= (re[i] / n) * window[i] / overlapGain;
    }
  }
  return out;
}

/**
 * Compares a song's stars before and after an attack. A star survived if the attacked
 * version has a star within ±1 frame and ±1 bin of it. Both lists must use the same
 * timeline (see toSongFrames for sped-up audio).
 * @returns {{survived: object[], lost: object[], fake: object[]}}
 */
export function compareStars(clean, attacked) {
  const byFrame = new Map();
  attacked.forEach((star, i) => {
    if (!byFrame.has(star.t)) byFrame.set(star.t, []);
    byFrame.get(star.t).push(i);
  });
  const used = new Uint8Array(attacked.length);
  const survived = [];
  const lost = [];
  for (const star of clean) {
    let found = -1;
    for (let t = star.t - 1; t <= star.t + 1 && found < 0; t++) {
      for (const i of byFrame.get(t) ?? []) {
        if (!used[i] && Math.abs(attacked[i].f - star.f) <= 1) {
          found = i;
          break;
        }
      }
    }
    if (found >= 0) {
      used[found] = 1;
      survived.push(star);
    } else {
      lost.push(star);
    }
  }
  const fake = attacked.filter((_, i) => !used[i]);
  return { survived, lost, fake };
}

/**
 * Moves stars found in audio sped up by `rate` back onto the original song's timeline,
 * so they can be drawn and compared against the original's stars. Pitch is left as found.
 */
export function toSongFrames(stars, spec, rate) {
  if (rate === 1) return stars;
  return stars.map((s) => {
    const seconds = (spec.startSeconds + s.t * spec.secondsPerFrame) * rate;
    return { ...s, t: Math.round((seconds - spec.startSeconds) / spec.secondsPerFrame) };
  });
}
