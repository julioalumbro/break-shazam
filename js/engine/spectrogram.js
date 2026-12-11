/** Audio samples -> loudness (dB) at each time frame and frequency bin. */
import { CONFIG } from "./config.js";
import { fft } from "./fft.js";

const windows = new Map();

/** Hann window: fades each frame in and out so its edges don't add fake frequencies. */
function hann(n) {
  let w = windows.get(n);
  if (!w) {
    w = new Float64Array(n);
    for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
    windows.set(n, w);
  }
  return w;
}

/**
 * @param {Float32Array} samples mono audio at cfg.sampleRate
 * @returns {{frames: number, bins: number, db: Float32Array, secondsPerFrame: number, hzPerBin: number, startSeconds: number}}
 *   frame f is centered at startSeconds + f * secondsPerFrame; bin b is centered at b * hzPerBin
 *   db[frame * bins + bin] is the loudness of that bin in that frame, in dB where 0 dB is
 *   a full-volume sine wave (so real audio is mostly negative)
 */
export function spectrogram(samples, cfg = CONFIG) {
  const { fftSize: n, hopSize: hop } = cfg;
  const bins = n / 2;
  const frames = samples.length < n ? 0 : Math.floor((samples.length - n) / hop) + 1;
  const db = new Float32Array(frames * bins);
  const win = hann(n);
  // A full-volume sine's peak magnitude is half the window's sum; dividing by it gives 0 dB.
  const fullScale = 20 * Math.log10(win.reduce((s, w) => s + w, 0) / 2);
  const re = new Float64Array(n);
  const im = new Float64Array(n);

  for (let f = 0; f < frames; f++) {
    const start = f * hop;
    for (let i = 0; i < n; i++) re[i] = samples[start + i] * win[i];
    im.fill(0);
    fft(re, im);
    const row = f * bins;
    for (let b = 0; b < bins; b++) {
      db[row + b] = 10 * Math.log10(re[b] * re[b] + im[b] * im[b] + 1e-20) - fullScale;
    }
  }
  return { frames, bins, db, secondsPerFrame: hop / cfg.sampleRate, hzPerBin: cfg.sampleRate / n, startSeconds: n / 2 / cfg.sampleRate };
}
