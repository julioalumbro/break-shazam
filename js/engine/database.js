/**
 * The song database: every song's fingerprints in one compact binary file.
 *
 * Layout (little-endian):
 *   bytes 0-31   header: "BSFP", version (u16), song count (u16), settings ID (u32), entry count (u32)
 *   then         keys:  u32 per entry, hash * 256 + song index, sorted ascending
 *   then         times: u16 per entry, the anchor's frame in that song
 * Sorting by key lets lookup find every song with a given hash by binary search.
 * The song index is the song's position in data/catalog.json, so at most 256 songs.
 */
import { CONFIG, configId } from "./config.js";

const MAGIC = "BSFP";
const VERSION = 1;
const HEADER_BYTES = 32;

/**
 * @param {{hash: number, t: number}[][]} songs fingerprints for each song, in catalog order
 * @returns {ArrayBuffer}
 */
export function encodeDatabase(songs, cfg = CONFIG) {
  if (songs.length > 256) throw new Error("the database holds at most 256 songs");
  const count = songs.reduce((n, prints) => n + prints.length, 0);

  // key * 65536 + time stays under 2^48, so a Float64Array sorts it exactly.
  const combined = new Float64Array(count);
  let i = 0;
  songs.forEach((prints, song) => {
    for (const { hash, t } of prints) combined[i++] = (hash * 256 + song) * 65536 + t;
  });
  combined.sort();

  const buffer = new ArrayBuffer(HEADER_BYTES + count * 6);
  const header = new DataView(buffer);
  for (let k = 0; k < 4; k++) header.setUint8(k, MAGIC.charCodeAt(k));
  header.setUint16(4, VERSION, true);
  header.setUint16(6, songs.length, true);
  header.setUint32(8, configId(cfg), true);
  header.setUint32(12, count, true);

  const keys = new Uint32Array(buffer, HEADER_BYTES, count);
  const times = new Uint16Array(buffer, HEADER_BYTES + count * 4, count);
  for (let k = 0; k < count; k++) {
    keys[k] = Math.floor(combined[k] / 65536);
    times[k] = combined[k] % 65536;
  }
  return buffer;
}

/** @param {ArrayBuffer | ArrayBufferView} data the file's bytes */
export function decodeDatabase(data, cfg = CONFIG) {
  const buffer = ArrayBuffer.isView(data)
    ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)
    : data;
  const header = new DataView(buffer);
  const magic = String.fromCharCode(...new Uint8Array(buffer, 0, 4));
  if (magic !== MAGIC) throw new Error("not a fingerprint database");
  if (header.getUint16(4, true) !== VERSION) throw new Error("unsupported database version");
  if (header.getUint32(8, true) !== configId(cfg)) {
    throw new Error("database was built with different settings: run npm run build:fingerprints");
  }
  const songCount = header.getUint16(6, true);
  const count = header.getUint32(12, true);
  return {
    songCount,
    count,
    keys: new Uint32Array(buffer, HEADER_BYTES, count),
    times: new Uint16Array(buffer, HEADER_BYTES + count * 4, count),
  };
}

/** First index whose key is >= value. */
function lowerBound(keys, value) {
  let lo = 0;
  let hi = keys.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (keys[mid] < value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** The [start, end) range of database entries with this hash. */
export function lookup(db, hash) {
  return [lowerBound(db.keys, hash * 256), lowerBound(db.keys, (hash + 1) * 256)];
}

export const songOf = (db, i) => db.keys[i] % 256;
