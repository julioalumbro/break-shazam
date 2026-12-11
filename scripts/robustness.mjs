/**
 * Measures how often songs are recognized under noise and under speed changes, for the
 * "weak spot" charts. Two 5-second clips per song (starting 25% and 65% of the way in),
 * 200 songs, so 400 clips per condition. "Recognized" uses the page's own rule: the right
 * song ranks first and isConfident (beats chance and doubles the runner-up).
 * Usage: npm run robustness   -> writes data/robustness.json
 */
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { analyze, CONFIG, decodeDatabase, isConfident, match } from "../js/engine/index.js";
import { changeSpeed, mixAtSnr, whiteNoise } from "../js/attacks.js";
import { clipPath, decodeMono } from "./lib/audio.mjs";

const ROOT = new URL("..", import.meta.url);
const CLIP = 5 * CONFIG.sampleRate;
const POSITIONS = [0.25, 0.65];
const NOISE_SNR_DB = [30, 20, 10, 5, 0, -5, -10, -15];
// 1% steps from 0.90x to 1.10x, plus half-percent steps near 1.00x where recognition falls off.
const SPEEDS = [...new Set([
  ...Array.from({ length: 21 }, (_, i) => +(0.9 + i * 0.01).toFixed(3)),
  0.975, 0.985, 0.995, 1.005, 1.015, 1.025,
])].sort((a, b) => a - b);

const catalog = JSON.parse(await readFile(new URL("data/catalog.json", ROOT), "utf8"));
const db = decodeDatabase(await readFile(new URL("data/fingerprints.bin", ROOT)));
const noiseHits = new Map(NOISE_SNR_DB.map((s) => [s, 0]));
const speedHits = new Map(SPEEDS.map((s) => [s, 0]));

const recognized = (clip, index) => {
  const [best, second] = match(db, analyze(clip).prints, { top: 2 });
  return best?.song === index && isConfident(best, second);
};

const started = performance.now();
for (const [index, song] of catalog.entries()) {
  const samples = await decodeMono(fileURLToPath(clipPath(ROOT, song.id)), CONFIG.sampleRate);
  for (const [k, position] of POSITIONS.entries()) {
    const start = Math.floor(position * (samples.length - CLIP));
    const clip = samples.slice(start, start + CLIP);
    for (const snr of NOISE_SNR_DB) {
      if (recognized(mixAtSnr(clip, whiteNoise(CLIP, index * 10 + k + 1), snr), index)) noiseHits.set(snr, noiseHits.get(snr) + 1);
    }
    for (const rate of SPEEDS) {
      // Speed up the whole song, then take the same moment of it.
      const fast = rate === 1 ? samples : changeSpeed(samples, rate);
      const s = Math.floor(start / rate);
      if (recognized(fast.slice(s, s + CLIP), index)) speedHits.set(rate, speedHits.get(rate) + 1);
    }
  }
  if ((index + 1) % 50 === 0) console.log(`${index + 1}/${catalog.length} songs`);
}

const clips = catalog.length * POSITIONS.length;
const pct = (hits) => +((100 * hits) / clips).toFixed(1);
const result = {
  method: "Two 5-second clips per song (25% and 65% in), 200 songs. White noise at each signal-to-noise ratio; speed changes resample the whole song (pitch and tempo together). Recognized = right song first and isConfident.",
  clips,
  noise: NOISE_SNR_DB.map((snrDb) => ({ snrDb, recognized: pct(noiseHits.get(snrDb)) })),
  speed: SPEEDS.map((rate) => ({ rate, recognized: pct(speedHits.get(rate)) })),
};
await writeFile(new URL("data/robustness.json", ROOT), JSON.stringify(result, null, 2) + "\n");
console.log(`done in ${((performance.now() - started) / 1000).toFixed(0)} s`);
console.log("noise:", result.noise.map((d) => `${d.snrDb}dB ${d.recognized}%`).join(", "));
console.log("speed:", result.speed.map((d) => `${d.rate} ${d.recognized}%`).join(", "));
