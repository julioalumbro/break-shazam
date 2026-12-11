/**
 * Ranks every catalog song by how reliably it's recognized, to choose the playable ones.
 * For 4 five-second clips per song (at 10%, 35%, 60% and 80% of the way in), it checks
 * whether the song still ranks first with white noise as loud as the music (0 dB SNR) and
 * louder than it (-5 dB SNR). It also records the clean lead over the runner-up.
 * Usage: npm run rank   -> writes data/song-ranking.csv
 */
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { analyze, CONFIG, decodeDatabase, match } from "../js/engine/index.js";
import { clipPath, decodeMono } from "./lib/audio.mjs";

const ROOT = new URL("..", import.meta.url);
const catalog = JSON.parse(await readFile(new URL("data/catalog.json", ROOT), "utf8"));
const db = decodeDatabase(await readFile(new URL("data/fingerprints.bin", ROOT)));

let seed = 7; // seeded, so every run gives the same noise
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const gaussian = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
const rms = (x) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
const withNoise = (x, snrDb) => {
  const level = rms(x) / 10 ** (snrDb / 20);
  return x.map((v) => v + level * gaussian());
};
const isFirst = (clip, index) => match(db, analyze(clip).prints, { top: 1 })[0]?.song === index;

const rows = [];
const clipLength = 5 * CONFIG.sampleRate;
for (const [index, song] of catalog.entries()) {
  const samples = await decodeMono(fileURLToPath(clipPath(ROOT, song.id)), CONFIG.sampleRate);
  let at0 = 0, atMinus5 = 0, lead = Infinity;
  for (const p of [0.1, 0.35, 0.6, 0.8]) {
    const start = Math.floor(p * (samples.length - clipLength));
    const clip = samples.slice(start, start + clipLength);
    const [best, second] = match(db, analyze(clip).prints, { top: 2 });
    lead = Math.min(lead, best?.song === index ? best.score / Math.max(1, second?.score ?? 1) : 0);
    if (isFirst(withNoise(clip, 0), index)) at0++;
    if (isFirst(withNoise(clip, -5), index)) atMinus5++;
  }
  rows.push({ id: song.id, genre: song.genre, title: song.title, artist: song.artist,
    passed_0db: at0, passed_minus5db: atMinus5, clean_lead: lead.toFixed(1),
    loudness_db: (20 * Math.log10(rms(samples))).toFixed(1) });
}

rows.sort((a, b) => a.genre.localeCompare(b.genre)
  || b.passed_0db + b.passed_minus5db - (a.passed_0db + a.passed_minus5db) || b.clean_lead - a.clean_lead);
const csvCell = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : v);
const csv = [Object.keys(rows[0]).join(","), ...rows.map((r) => Object.values(r).map(csvCell).join(","))].join("\n");
await writeFile(new URL("data/song-ranking.csv", ROOT), csv + "\n");
const perfect = rows.filter((r) => r.passed_0db + r.passed_minus5db === 8).length;
console.log(`wrote data/song-ranking.csv; ${perfect} of ${rows.length} songs passed all 8 noise tests`);
