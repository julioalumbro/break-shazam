/** Browser audio: loading songs, and converting them to the engine's sample rate. */
import { CONFIG } from "./engine/config.js";

let context;
/** One shared AudioContext. Browsers keep it paused until the reader clicks something. */
export const audioContext = () => (context ??= new AudioContext());

export const audioUrl = (id) => `audio/${String(id).padStart(6, "0")}.mp3`;

/** Fetches and decodes a song at full quality (the AudioContext's sample rate). */
export async function decodeSong(id) {
  const response = await fetch(audioUrl(id));
  if (!response.ok) throw new Error(`could not load ${audioUrl(id)} (HTTP ${response.status})`);
  return audioContext().decodeAudioData(await response.arrayBuffer());
}

/**
 * @returns {Promise<{buffer: AudioBuffer, samples: Float32Array}>}
 *   buffer: full-quality stereo, for playback; samples: mono at CONFIG.sampleRate, for the engine
 */
export async function loadAudio(id) {
  const buffer = await decodeSong(id);
  return { buffer, samples: await toEngineRate(buffer) };
}

/** Mixes to mono and resamples to CONFIG.sampleRate, using the browser's own resampler. */
export async function toEngineRate(buffer) {
  const offline = new OfflineAudioContext(1, Math.ceil(buffer.duration * CONFIG.sampleRate), CONFIG.sampleRate);
  const source = offline.createBufferSource();
  source.buffer = buffer;
  source.connect(offline.destination);
  source.start();
  return (await offline.startRendering()).getChannelData(0);
}

/** Averages a buffer's channels into one, the same way toEngineRate mixes them. */
export function toMono(buffer) {
  const out = new Float32Array(buffer.length);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const channel = buffer.getChannelData(c);
    for (let i = 0; i < out.length; i++) out[i] += channel[i] / buffer.numberOfChannels;
  }
  return out;
}

export function monoBuffer(samples, sampleRate) {
  const buffer = new AudioBuffer({ length: samples.length, numberOfChannels: 1, sampleRate });
  buffer.copyToChannel(samples, 0);
  return buffer;
}
