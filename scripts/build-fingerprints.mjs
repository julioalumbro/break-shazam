/**
 * Builds data/fingerprints.bin from the 200 clips listed in data/catalog.json.
 * Usage: npm run build:fingerprints   (needs ffmpeg and the clips from build_catalog.py)
 */
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { analyze, CONFIG, encodeDatabase } from "../js/engine/index.js";
import { clipPath, decodeMono } from "./lib/audio.mjs";

const ROOT = new URL("..", import.meta.url);
const catalog = JSON.parse(await readFile(new URL("data/catalog.json", ROOT), "utf8"));

const started = performance.now();
const songs = [];
let stars = 0;
for (const [i, song] of catalog.entries()) {
  const samples = await decodeMono(fileURLToPath(clipPath(ROOT, song.id)), CONFIG.sampleRate);
  const result = analyze(samples);
  songs.push(result.prints.map(({ hash, t }) => ({ hash, t })));
  stars += result.stars.length;
  if ((i + 1) % 25 === 0) console.log(`${i + 1}/${catalog.length} songs`);
}

const buffer = encodeDatabase(songs);
await writeFile(new URL("data/fingerprints.bin", ROOT), new Uint8Array(buffer));

const prints = songs.reduce((n, p) => n + p.length, 0);
console.log(`${catalog.length} songs, ${stars} stars, ${prints} fingerprints`);
console.log(`about ${Math.round(stars / catalog.length / 30)} stars and ${Math.round(prints / catalog.length / 30)} fingerprints per second of audio`);
console.log(`wrote data/fingerprints.bin: ${(buffer.byteLength / 1e6).toFixed(2)} MB in ${((performance.now() - started) / 1000).toFixed(1)} s`);
