/**
 * Marks the playable songs in data/catalog.json and writes their audio to audio/<id>.mp3
 * (stereo MP3 at 128 kbps, about 0.5 MB each).
 * Chosen by hand from the top of data/song-ranking.csv, after listening to them.
 * Usage: npm run build:playable   (needs ffmpeg and the clips from build_catalog.py)
 */
import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { clipPath } from "./lib/audio.mjs";

const PLAYABLE = [
  56798, // Breezin - Podington Bear (Electronic)
  11019, // Mirror Friends - Lucky Dragons (Experimental)
  145004, // Hitchcock - Finn Anderson (Folk)
  16880, // Lampion - Pre (Hip-Hop)
  75372, // 2012 - Kellee Maize (Hip-Hop)
  126585, // Autumnal Time - Maxim Kornyshev (Instrumental)
  27975, // Ladrang WILUJENG - Gamelan Nyai Saraswati (International)
  51006, // Quasi Motion - Kevin MacLeod (International)
  145702, // Saturday - Maxwell Powers (Pop)
  22477, // Monkeystage - Ergo Phizmiz (Pop)
  114411, // Levels Of Greatness - Scott Holmes (Rock)
  127559, // High Hopes - Droopies (Rock)
];

const ROOT = new URL("..", import.meta.url);
const catalogUrl = new URL("data/catalog.json", ROOT);
const catalog = JSON.parse(await readFile(catalogUrl, "utf8"));

const missing = PLAYABLE.filter((id) => !catalog.some((s) => s.id === id));
if (missing.length) throw new Error(`not in the catalog: ${missing.join(", ")}`);

for (const song of catalog) {
  song.playable = PLAYABLE.includes(song.id);
  if (!song.playable) continue;
  const out = fileURLToPath(new URL(`audio/${String(song.id).padStart(6, "0")}.mp3`, ROOT));
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", fileURLToPath(clipPath(ROOT, song.id)),
    "-map_metadata", "-1", "-codec:a", "libmp3lame", "-b:a", "128k", out]);
  console.log(`${song.title} - ${song.artist}`);
}
await writeFile(catalogUrl, JSON.stringify(catalog, null, 2) + "\n");
console.log(`marked ${PLAYABLE.length} playable songs`);
