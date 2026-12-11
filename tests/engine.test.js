import test from "node:test";
import assert from "node:assert/strict";
import { CONFIG, configId } from "../js/engine/config.js";
import { fft } from "../js/engine/fft.js";
import { spectrogram } from "../js/engine/spectrogram.js";
import { findStars } from "../js/engine/stars.js";
import { makeFingerprints, packHash, unpackHash } from "../js/engine/fingerprints.js";
import { decodeDatabase, encodeDatabase, lookup } from "../js/engine/database.js";
import { match, matchPairs } from "../js/engine/matcher.js";
import { analyze } from "../js/engine/index.js";

const SR = CONFIG.sampleRate;

const tone = (hz, seconds) =>
  Float32Array.from({ length: Math.round(seconds * SR) }, (_, i) => Math.sin((2 * Math.PI * hz * i) / SR));

/** A fake "song": two random tones that change every quarter second. */
function fakeSong(seed, seconds = 12) {
  let s = seed;
  const rand = () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const out = new Float32Array(seconds * SR);
  const step = SR / 4;
  for (let start = 0; start < out.length; start += step) {
    const [a, b] = [200 + rand() * 3800, 200 + rand() * 3800];
    for (let i = start; i < Math.min(start + step, out.length); i++) {
      out[i] = 0.5 * Math.sin((2 * Math.PI * a * i) / SR) + 0.3 * Math.sin((2 * Math.PI * b * i) / SR);
    }
  }
  return out;
}

test("fft finds a sine wave's frequency", () => {
  const n = 256;
  const re = Float64Array.from({ length: n }, (_, i) => Math.cos((2 * Math.PI * 37 * i) / n));
  const im = new Float64Array(n);
  fft(re, im);
  const mags = Array.from({ length: n / 2 }, (_, k) => Math.hypot(re[k], im[k]));
  assert.equal(mags.indexOf(Math.max(...mags)), 37);
  assert.ok(Math.abs(mags[37] - n / 2) < 1e-6);
});

test("fft rejects sizes that aren't powers of two", () => {
  assert.throws(() => fft(new Float64Array(100), new Float64Array(100)));
});

test("spectrogram has the expected shape and puts a tone in the right bin", () => {
  const spec = spectrogram(tone(1000, 2));
  assert.equal(spec.bins, CONFIG.fftSize / 2);
  assert.equal(spec.frames, Math.floor((2 * SR - CONFIG.fftSize) / CONFIG.hopSize) + 1);
  const row = Array.from(spec.db.subarray(10 * spec.bins, 11 * spec.bins));
  assert.equal(row.indexOf(Math.max(...row)), Math.round(1000 / spec.hzPerBin));
  assert.ok(Math.abs(Math.max(...row)) < 1.5, "a full-volume tone reads about 0 dB");
  assert.equal(spectrogram(new Float32Array(10)).frames, 0);
});

test("stars land on a tone and respect the per-second cap", () => {
  const spec = spectrogram(tone(2000, 3));
  const stars = findStars(spec);
  assert.ok(stars.length > 0);
  for (const s of stars) assert.ok(Math.abs(s.f - Math.round(2000 / spec.hzPerBin)) <= 1);

  const busy = findStars(spectrogram(fakeSong(1)));
  const perChunk = new Map();
  for (const s of busy) {
    const c = Math.floor(s.t / CONFIG.chunkFrames);
    perChunk.set(c, (perChunk.get(c) ?? 0) + 1);
  }
  assert.ok(Math.max(...perChunk.values()) <= CONFIG.starsPerChunk);
  assert.deepEqual(busy, [...busy].sort((a, b) => a.t - b.t || a.f - b.f));
});

test("silence and near-silence have no stars", () => {
  assert.deepEqual(findStars(spectrogram(new Float32Array(SR))), []);
  const hiss = Float32Array.from({ length: SR }, () => (Math.random() - 0.5) * 1e-6);
  assert.deepEqual(findStars(spectrogram(hiss)), []);
});

test("hashes pack and unpack", () => {
  assert.deepEqual(unpackHash(packHash(511, 3, 63)), { f1: 511, f2: 3, dt: 63 });
  assert.ok(packHash(511, 511, 63) < 2 ** 24);
});

test("fingerprints pair stars within the time limit", () => {
  const stars = [{ t: 0, f: 10 }, { t: 0, f: 20 }, { t: 5, f: 30 }, { t: 80, f: 40 }];
  const prints = makeFingerprints(stars);
  assert.deepEqual(prints.map((p) => [p.anchor, p.target]), [[0, 2], [1, 2]]);
  assert.deepEqual(unpackHash(prints[0].hash), { f1: 10, f2: 30, dt: 5 });
});

test("database round-trips and finds every song with a hash", () => {
  const songs = [[{ hash: 7, t: 1 }, { hash: 9, t: 4 }], [{ hash: 7, t: 2 }], []];
  const db = decodeDatabase(encodeDatabase(songs));
  assert.equal(db.songCount, 3);
  assert.equal(db.count, 3);
  const [start, end] = lookup(db, 7);
  assert.deepEqual(Array.from(db.times.subarray(start, end)), [1, 2]);
  assert.deepEqual(lookup(db, 8), [lookup(db, 8)[0], lookup(db, 8)[0]]);
});

test("database refuses files built with other settings", () => {
  const other = { ...CONFIG, fanOut: CONFIG.fanOut + 1 };
  assert.notEqual(configId(other), configId());
  assert.throws(() => decodeDatabase(encodeDatabase([[]], other)), /different settings/);
  assert.throws(() => decodeDatabase(new ArrayBuffer(32)), /not a fingerprint database/);
});

test("matcher finds the right song and where the clip starts", () => {
  const songs = [1, 2, 3, 4].map((seed) => fakeSong(seed));
  const db = decodeDatabase(encodeDatabase(songs.map((s) => analyze(s).prints)));
  const start = 3 * SR + 137; // not on a frame boundary
  const clip = songs[2].slice(start, start + 4 * SR);
  const [best, second] = match(db, analyze(clip).prints);
  assert.equal(best.song, 2);
  assert.ok(Math.abs(best.offset - start / CONFIG.hopSize) <= 1);
  assert.ok(!second || best.score > 3 * second.score);
});

test("matched pairs for the right song line up on one offset", () => {
  const songs = [5, 6].map((seed) => fakeSong(seed));
  const db = decodeDatabase(encodeDatabase(songs.map((s) => analyze(s).prints)));
  const start = 2 * SR;
  const query = analyze(songs[1].slice(start, start + 4 * SR)).prints;
  const [best] = match(db, query);
  const pairs = matchPairs(db, query, best.song);
  const onDiagonal = pairs.filter((p) => Math.abs(p.song - p.clip - best.offset) <= 1).length;
  assert.equal(best.song, 1);
  assert.ok(onDiagonal >= best.score && onDiagonal / pairs.length > 0.8);
  assert.deepEqual(matchPairs(db, [], 1), []);
});
