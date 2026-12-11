/**
 * Measures how well matching survives damage: takes a 5-second clip from a random
 * spot in every song, damages it, and checks whether the right song ranks first.
 * Usage: npm run evaluate
 */
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { analyze, CONFIG, decodeDatabase, match } from "../js/engine/index.js";
import { clipPath, decodeMono } from "./lib/audio.mjs";

const ROOT = new URL("..", import.meta.url);
const CLIP_SECONDS = 5;
const catalog = JSON.parse(await readFile(new URL("data/catalog.json", ROOT), "utf8"));
const db = decodeDatabase(await readFile(new URL("data/fingerprints.bin", ROOT)));

/** Small seeded random generator (mulberry32), so every run tests the same clips. */
function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = random(42);
const gaussian = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());

const rms = (x) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);

/** White noise at a signal-to-noise ratio in dB (0 dB: noise as loud as the music). */
const addNoise = (snrDb) => (x) => {
  const level = rms(x) / 10 ** (snrDb / 20);
  return x.map((v) => v + level * gaussian());
};

/** Plays the clip faster by `rate`, which also raises its pitch, like a sped-up record. */
const speed = (rate) => (x) => {
  const out = new Float32Array(Math.floor(x.length / rate));
  for (let i = 0; i < out.length; i++) {
    const p = i * rate;
    const j = Math.floor(p);
    out[i] = x[j] + (x[Math.min(j + 1, x.length - 1)] - x[j]) * (p - j);
  }
  return out;
};

const CONDITIONS = [
  ["clean", (x) => x],
  ["noise, 10 dB SNR", addNoise(10)],
  ["noise, 0 dB SNR (as loud as the music)", addNoise(0)],
  ["noise, -5 dB SNR (louder than the music)", addNoise(-5)],
  ["1% faster", speed(1.01)],
  ["3% faster", speed(1.03)],
];

const results = CONDITIONS.map(([name]) => ({ condition: name, correct: 0, offsetRight: 0 }));
const clipLength = CLIP_SECONDS * CONFIG.sampleRate;

for (const [index, song] of catalog.entries()) {
  const samples = await decodeMono(fileURLToPath(clipPath(ROOT, song.id)), CONFIG.sampleRate);
  // Any sample, not a frame boundary, as a real recording would start.
  const start = Math.floor(rand() * (samples.length - clipLength));
  const clip = samples.slice(start, start + clipLength);
  const expectedOffset = start / CONFIG.hopSize;

  CONDITIONS.forEach(([, damage], c) => {
    const [best] = match(db, analyze(damage(clip)).prints, { top: 1 });
    if (best?.song === index) {
      results[c].correct++;
      if (Math.abs(best.offset - expectedOffset) <= 1) results[c].offsetRight++;
    }
  });
}

console.log(`${catalog.length} songs, one ${CLIP_SECONDS}-second clip each\n`);
console.table(results.map((r) => ({
  condition: r.condition,
  "right song": `${((100 * r.correct) / catalog.length).toFixed(1)}%`,
  "right song and position": `${((100 * r.offsetRight) / catalog.length).toFixed(1)}%`,
})));
