/**
 * Shared player state for every view: the current song, its analysis, and playback.
 * Views subscribe with player.on(fn) and get (state, event) where event is one of
 * "loading", "song", "play", "pause", "time".
 */
import { analyze } from "./engine/index.js";
import { audioContext, loadAudio } from "./audio.js";

export function createPlayer() {
  const listeners = new Set();
  const state = { song: null, buffer: null, analysis: null, playing: false, time: 0, error: null };
  let source = null;
  let startedAt = 0;
  let frame = 0;
  let request = 0;

  const emit = (event) => listeners.forEach((fn) => fn(state, event));
  const duration = () => state.buffer?.duration ?? 0;

  async function select(song) {
    pause();
    const mine = ++request;
    state.song = song;
    state.error = null;
    emit("loading");
    try {
      const { buffer, samples } = await loadAudio(song.id);
      if (mine !== request) return; // the reader picked another song meanwhile
      state.buffer = buffer;
      state.analysis = analyze(samples);
      state.time = 0;
      emit("song");
    } catch (error) {
      if (mine !== request) return;
      state.error = error;
      emit("song");
    }
  }

  function play() {
    if (!state.buffer || state.playing) return;
    const ctx = audioContext();
    ctx.resume();
    if (state.time >= duration()) state.time = 0;
    source = ctx.createBufferSource();
    source.buffer = state.buffer;
    source.connect(ctx.destination);
    source.start(0, state.time);
    startedAt = ctx.currentTime - state.time;
    state.playing = true;
    emit("play");
    frame = requestAnimationFrame(tick);
  }

  function tick() {
    state.time = Math.min(audioContext().currentTime - startedAt, duration());
    if (state.time >= duration()) {
      pause();
      state.time = duration();
    }
    emit("time");
    if (state.playing) frame = requestAnimationFrame(tick);
  }

  function pause() {
    if (!state.playing) return;
    state.time = Math.min(audioContext().currentTime - startedAt, duration());
    source.stop();
    source = null;
    state.playing = false;
    cancelAnimationFrame(frame);
    emit("pause");
  }

  function seek(time) {
    const wasPlaying = state.playing;
    pause();
    state.time = Math.max(0, Math.min(time, duration()));
    emit("time");
    if (wasPlaying) play();
  }

  return {
    state,
    select,
    play,
    pause,
    seek,
    toggle: () => (state.playing ? pause() : play()),
    on(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
