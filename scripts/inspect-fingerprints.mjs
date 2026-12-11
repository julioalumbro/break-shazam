/**
 * Prints a readable summary of data/fingerprints.bin, with sample entries (for the write-up).
 * Usage: npm run inspect   or   node scripts/inspect-fingerprints.mjs 5   (songs' samples to show)
 */
import { readFile } from "node:fs/promises";
import { CONFIG, decodeDatabase, unpackHash } from "../js/engine/index.js";

const ROOT = new URL("..", import.meta.url);
const catalog = JSON.parse(await readFile(new URL("data/catalog.json", ROOT), "utf8"));
const db = decodeDatabase(await readFile(new URL("data/fingerprints.bin", ROOT)));
const perSong = Number(process.argv[2] ?? 3);

const seconds = (frames) => ((frames * CONFIG.hopSize) / CONFIG.sampleRate).toFixed(2);
const hz = (bin) => Math.round((bin * CONFIG.sampleRate) / CONFIG.fftSize);

console.log(`${db.songCount} songs, ${db.count} fingerprints, ${(32 + db.count * 6).toLocaleString()} bytes`);
console.log("\nsample entries (hash -> song, time):");
const rows = [];
for (let i = 0; i < db.count && rows.length < perSong * 4; i += Math.floor(db.count / (perSong * 4))) {
  const hash = Math.floor(db.keys[i] / 256);
  const { f1, f2, dt } = unpackHash(hash);
  const song = catalog[db.keys[i] % 256];
  rows.push({
    hash: `0x${hash.toString(16).padStart(6, "0")}`,
    "anchor Hz": hz(f1),
    "target Hz": hz(f2),
    "gap (s)": seconds(dt),
    "at (s)": seconds(db.times[i]),
    song: `${song.title} - ${song.artist}`.slice(0, 40),
  });
}
console.table(rows);
