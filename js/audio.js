/** Browser audio: loading songs, and converting them to the engine's sample rate. */
import { CONFIG } from "./engine/config.js";

let context;
/** One shared AudioContext. Browsers keep it paused until the reader clicks something. */
export const audioContext = () => (context ??= new AudioContext());

export const audioUrl = (id) => `audio/${String(id).padStart(6, "0")}.mp3`;

/**
 * @returns {Promise<{buffer: AudioBuffer, samples: Float32Array}>}
 *   buffer: full-quality stereo, for playback; samples: mono at CONFIG.sampleRate, for the engine
 */
export async function loadAudio(id) {
  const response = await fetch(audioUrl(id));
  if (!response.ok) throw new Error(`could not load ${audioUrl(id)} (HTTP ${response.status})`);
  const buffer = await audioContext().decodeAudioData(await response.arrayBuffer());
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
