import test from "node:test";
import assert from "node:assert/strict";
import { changeSpeed, compareStars, createMask, eraseMasked, mixAtSnr, paintEllipse, rms, toSongFrames, whiteNoise } from "../js/attacks.js";
import { spectrogram } from "../js/engine/spectrogram.js";

const SR = 44100;
const tones = (hzs, seconds = 2) =>
  Float32Array.from({ length: seconds * SR }, (_, i) => hzs.reduce((s, hz) => s + Math.sin((2 * Math.PI * hz * i) / SR), 0));

/** Loudness of one frequency in the middle of a signal, in dB. */
function levelAt(x, hz) {
  const n = 8192;
  const mid = Math.floor(x.length / 2 - n / 2);
  let re = 0, im = 0;
  for (let i = 0; i < n; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
    re += x[mid + i] * w * Math.cos((2 * Math.PI * hz * i) / SR);
    im -= x[mid + i] * w * Math.sin((2 * Math.PI * hz * i) / SR);
  }
  return 20 * Math.log10(Math.hypot(re, im) + 1e-12);
}

/** An engine-shaped grid for masks (11025 Hz, 1024/512), without computing a real spectrogram. */
const grid = (seconds) => ({ frames: Math.floor((seconds * 11025 - 1024) / 512) + 1, bins: 512,
  secondsPerFrame: 512 / 11025, hzPerBin: 11025 / 1024, startSeconds: 512 / 11025 });

test("noise is mixed in at the requested loudness", () => {
  const music = tones([440]);
  const noise = whiteNoise(1000, 3);
  for (const snr of [10, 0, -5]) {
    const mixed = mixAtSnr(music, noise, snr);
    const added = mixed.map((v, i) => v - music[i]);
    assert.ok(Math.abs(20 * Math.log10(rms(music) / rms(added)) - snr) < 0.01);
  }
  assert.deepEqual(whiteNoise(5, 9), whiteNoise(5, 9));
});

test("an empty mask changes nothing", () => {
  const x = tones([300, 900]);
  assert.deepEqual(eraseMasked(x, SR, createMask(grid(2))), x);
});

test("erasing a band removes that tone and keeps the others", () => {
  const x = tones([500, 2000]);
  const mask = createMask(grid(2));
  for (let f = 0; f < mask.frames; f++) paintEllipse(mask, f, Math.round(2000 / mask.hzPerBin), 0.5, 6);
  const y = eraseMasked(x, SR, mask);
  assert.ok(levelAt(x, 2000) - levelAt(y, 2000) > 40, "2 kHz tone is gone");
  assert.ok(Math.abs(levelAt(x, 500) - levelAt(y, 500)) < 0.5, "500 Hz tone is untouched");
});

test("erasing a moment silences only that moment", () => {
  const x = tones([1000], 3);
  const mask = createMask(grid(3));
  const mid = Math.round(1.5 / mask.secondsPerFrame);
  for (let b = 0; b < mask.bins; b++) paintEllipse(mask, mid, b, 4, 0.5);
  const y = eraseMasked(x, SR, mask);
  const window = (a, b) => rms(y.subarray(Math.round(a * SR), Math.round(b * SR))) / rms(x.subarray(Math.round(a * SR), Math.round(b * SR)));
  assert.ok(window(1.47, 1.53) < 0.05, "silent where painted");
  assert.ok(Math.abs(window(0.3, 0.9) - 1) < 0.01, "unchanged elsewhere");
});

test("the spectrogram reports where its frames are centered", () => {
  const spec = spectrogram(new Float32Array(11025));
  assert.equal(spec.startSeconds, 512 / 11025);
});

test("compareStars sorts stars into survived, lost, and fake", () => {
  const clean = [{ t: 10, f: 50 }, { t: 20, f: 80 }, { t: 30, f: 100 }];
  const attacked = [{ t: 11, f: 49 }, { t: 30, f: 103 }, { t: 40, f: 7 }];
  const { survived, lost, fake } = compareStars(clean, attacked);
  assert.deepEqual(survived, [clean[0]]);
  assert.deepEqual(lost, [clean[1], clean[2]]);
  assert.deepEqual(fake, [attacked[1], attacked[2]]);
});

test("speeding up raises pitch and shortens the audio", () => {
  const x = tones([1000]);
  const y = changeSpeed(x, 1.05);
  assert.equal(y.length, Math.floor(x.length / 1.05));
  assert.ok(levelAt(y, 1050) - levelAt(y, 1000) > 20, "the tone moved to 1050 Hz");
  assert.deepEqual(changeSpeed(x, 1), x);
});

test("stars from sped-up audio move back onto the song's timeline", () => {
  const spec = grid(30);
  const [moved] = toSongFrames([{ t: 100, f: 40 }], spec, 1.1);
  const seconds = (frame) => spec.startSeconds + frame * spec.secondsPerFrame;
  assert.ok(Math.abs(seconds(moved.t) - seconds(100) * 1.1) <= spec.secondsPerFrame / 2);
  assert.equal(moved.f, 40);
});

test("noise level can be measured against a reference", () => {
  const music = tones([440]);
  const quiet = music.map((v) => v / 10);
  const noise = whiteNoise(1000, 2);
  const mixed = mixAtSnr(quiet, noise, 0, music);
  const added = mixed.map((v, i) => v - quiet[i]);
  assert.ok(Math.abs(rms(added) - rms(music)) / rms(music) < 0.01);
});
