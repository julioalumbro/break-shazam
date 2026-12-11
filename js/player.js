/**
 * Shared player state for every view: the current song, its analysis, the attacked
 * version (if any), and playback. Views subscribe with player.on(fn) and get
 * (state, event) where event is one of "loading", "song", "attack", "listen", "play",
 * "pause", "time".
 */
import { analyze } from "./engine/index.js";
import { audioContext, loadAudio } from "./audio.js";

export function createPlayer() {
  const listeners = new Set();
  const state = {
    song: null,
    buffer: null, // original audio
    analysis: null, // original spectrogram, stars, fingerprints
    samples: null, // original audio as the engine hears it (mono, CONFIG.sampleRate)
    attacked: null, // {buffer, samples, analysis, comparison, rate} once an attack is applied
    listen: "original", // which version plays: "original" or "attacked"
    playing: false,
    time: 0, // seconds on the original song's timeline, even when the attacked audio is sped up
    error: null,
  };
  let source = null;
  let startedAt = 0;
  let frame = 0;
  let request = 0;

  const emit = (event) => listeners.forEach((fn) => fn(state, event));
  const current = () => (state.listen === "attacked" && state.attacked ? state.attacked.buffer : state.buffer);
  const duration = () => state.buffer?.duration ?? 0;
  /** Speed of what's playing relative to the original: song time = buffer time * rate. */
  const rate = () => (state.listen === "attacked" && state.attacked ? state.attacked.rate ?? 1 : 1);

  async function select(song) {
    pause();
    const mine = ++request;
    state.song = song;
    state.error = null;
    state.attacked = null;
    emit("loading");
    try {
      const { buffer, samples } = await loadAudio(song.id);
      if (mine !== request) return; // the reader picked another song meanwhile
      state.buffer = buffer;
      state.samples = samples;
      state.analysis = analyze(samples);
      state.time = 0;
      emit("song");
    } catch (error) {
      if (mine !== request) return;
      state.error = error;
      emit("song");
    }
  }

  /** Swaps what's playing without losing the reader's place. */
  function restartIfPlaying(change) {
    const wasPlaying = state.playing;
    pause();
    change();
    if (wasPlaying) play();
  }

  function play() {
    if (!state.buffer || state.playing) return;
    const ctx = audioContext();
    ctx.resume();
    if (state.time >= duration()) state.time = 0;
    source = ctx.createBufferSource();
    source.buffer = current();
    source.connect(ctx.destination);
    source.start(0, state.time / rate());
    startedAt = ctx.currentTime - state.time / rate();
    state.playing = true;
    emit("play");
    frame = requestAnimationFrame(tick);
  }

  function tick() {
    state.time = Math.min((audioContext().currentTime - startedAt) * rate(), duration());
    if (state.time >= duration()) {
      pause();
      state.time = duration();
    }
    emit("time");
    if (state.playing) frame = requestAnimationFrame(tick);
  }

  function pause() {
    if (!state.playing) return;
    state.time = Math.min((audioContext().currentTime - startedAt) * rate(), duration());
    source.stop();
    source = null;
    state.playing = false;
    cancelAnimationFrame(frame);
    emit("pause");
  }

  function seek(time) {
    restartIfPlaying(() => {
      state.time = Math.max(0, Math.min(time, duration()));
      emit("time");
    });
  }

  /** @param {null | {buffer: AudioBuffer, samples: Float32Array, analysis: object, comparison: object, rate: number}} attacked */
  function setAttacked(attacked) {
    restartIfPlaying(() => {
      state.attacked = attacked;
      if (!attacked) state.listen = "original";
      emit("attack");
    });
  }

  function setListen(mode) {
    if (mode === state.listen || (mode === "attacked" && !state.attacked)) return;
    restartIfPlaying(() => {
      state.listen = mode;
      emit("listen");
    });
  }

  return {
    state,
    select,
    play,
    pause,
    seek,
    setAttacked,
    setListen,
    toggle: () => (state.playing ? pause() : play()),
    on(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
