/** Node-only audio helpers for the data scripts. */
import { spawn } from "node:child_process";

/** Decodes any audio file to mono Float32 samples at sampleRate, using ffmpeg. */
export function decodeMono(path, sampleRate) {
  return new Promise((resolve, reject) => {
    const ff = spawn("ffmpeg", ["-v", "error", "-i", path, "-ac", "1", "-ar", String(sampleRate), "-f", "f32le", "-"]);
    const chunks = [];
    let errors = "";
    ff.stdout.on("data", (c) => chunks.push(c));
    ff.stderr.on("data", (d) => (errors += d));
    ff.on("error", (e) => reject(new Error(`could not run ffmpeg (is it installed?): ${e.message}`)));
    ff.on("close", (code) => {
      if (code !== 0) return reject(new Error(`ffmpeg failed on ${path}: ${errors}`));
      const bytes = Buffer.concat(chunks);
      const samples = new Float32Array(Math.floor(bytes.length / 4));
      new Uint8Array(samples.buffer).set(bytes.subarray(0, samples.length * 4));
      resolve(samples);
    });
  });
}

export const clipPath = (root, id) => new URL(`data/raw/clips/${String(id).padStart(6, "0")}.mp3`, root);
