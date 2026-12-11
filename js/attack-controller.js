/**
 * Applies the reader's attacks to the current song and hands the result to the player.
 * Settings: noise kind ("hiss" or "crowd"), noise loudness (signal-to-noise ratio in dB,
 * or null for none), an erase mask painted on the spectrogram, and playback speed.
 * They apply in that order: erase (painted on the original), speed, then noise (the room).
 * Subscribe with attacks.on(fn) for (settings, status), status "idle", "working" or "crowd".
 */
import { analyze } from "./engine/index.js";
import { changeSpeed, compareStars, createMask, eraseMasked, mixAtSnr, random, toSongFrames, whiteNoise } from "./attacks.js";
import { decodeSong, monoBuffer, toEngineRate, toMono } from "./audio.js";

const DEBOUNCE_MS = 120;

export function createAttacks(player, songs) {
  const settings = { noise: "hiss", snrDb: null, mask: null, speed: 1 };
  const listeners = new Set();
  let status = "idle";
  let token = 0;
  let timer = 0;
  let mono = null; // the current song as mono at full quality
  let hiss = null;
  let crowd = null; // Promise of the "crowded bar": every playable song mixed together

  const emit = (next = status) => {
    status = next;
    listeners.forEach((fn) => fn(settings, status));
  };
  const isActive = () => settings.snrDb !== null || settings.speed !== 1 || (settings.mask && settings.mask.count > 0);

  player.on((state, event) => {
    if (event === "loading") token++; // drop any result for the previous song
    if (event === "song" && state.analysis) {
      mono = toMono(state.buffer);
      hiss = null;
      settings.mask = createMask(state.analysis.spec);
      emit();
      if (isActive()) apply();
    }
  });

  /**
   * Mixes all playable songs, each started at a random point and looped. The crowd for one
   * song is this mix minus that song, so it's built once rather than once per song.
   */
  function loadCrowd(length, sampleRate) {
    crowd ??= (async () => {
      const rand = random(2026);
      const mix = new Float32Array(length);
      const parts = new Map();
      for (const song of songs) {
        const x = toMono(await decodeSong(song.id));
        const offset = Math.floor(rand() * x.length);
        for (let i = 0; i < length; i++) mix[i] += x[(i + offset) % x.length];
        parts.set(song.id, offset);
      }
      return { mix, parts, sampleRate };
    })().catch((error) => {
      crowd = null;
      throw error;
    });
    return crowd;
  }

  async function crowdFor(song, x, sampleRate) {
    emit("crowd");
    const { mix, parts } = await loadCrowd(x.length, sampleRate);
    const offset = parts.get(song.id) ?? 0;
    const out = Float32Array.from(mix);
    for (let i = 0; i < out.length; i++) out[i] -= x[(i + offset) % x.length];
    return out;
  }

  async function apply() {
    clearTimeout(timer);
    const mine = ++token;
    const { song, buffer, analysis } = player.state;
    if (!buffer || !analysis) return;
    if (!isActive()) {
      player.setAttacked(null);
      emit("idle");
      return;
    }
    emit("working");
    try {
      const rate = settings.speed;
      let x = eraseMasked(mono, buffer.sampleRate, settings.mask);
      x = changeSpeed(x, rate);
      if (settings.snrDb !== null) {
        let noise;
        if (settings.noise === "crowd") noise = await crowdFor(song, mono, buffer.sampleRate);
        else noise = hiss ??= whiteNoise(mono.length, 1);
        if (mine !== token) return;
        // Noise is measured against the whole original song, so speed doesn't change its level.
        x = mixAtSnr(x, noise, settings.snrDb, mono);
      }
      // Turn the volume down if the mix would clip; stars depend on relative loudness, not volume.
      let peak = 0;
      for (const v of x) peak = Math.max(peak, Math.abs(v));
      if (peak > 0.99) for (let i = 0; i < x.length; i++) x[i] *= 0.99 / peak;

      const attackedBuffer = monoBuffer(x, buffer.sampleRate);
      const samples = await toEngineRate(attackedBuffer);
      if (mine !== token) return;
      const attackedAnalysis = analyze(samples);
      const onSongTimeline = toSongFrames(attackedAnalysis.stars, attackedAnalysis.spec, rate);
      player.setAttacked({
        buffer: attackedBuffer,
        samples,
        rate,
        analysis: attackedAnalysis,
        comparison: compareStars(analysis.stars, onSongTimeline),
      });
      player.setListen("attacked");
      emit("idle");
    } catch (error) {
      console.error(error);
      if (mine === token) emit("idle");
    }
  }

  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(apply, DEBOUNCE_MS);
  };

  return {
    settings,
    get status() {
      return status;
    },
    setNoise(kind) {
      settings.noise = kind;
      emit();
      if (settings.snrDb !== null) schedule();
    },
    setSpeed(rate) {
      settings.speed = rate;
      emit();
      schedule();
    },
    setSnr(snrDb) {
      settings.snrDb = snrDb;
      emit();
      schedule();
    },
    /** Call after painting on settings.mask. */
    maskChanged() {
      emit();
      schedule();
    },
    /** Turns every attack off, back to the original song. */
    resetAll() {
      settings.snrDb = null;
      settings.speed = 1;
      if (player.state.analysis) settings.mask = createMask(player.state.analysis.spec);
      emit();
      apply();
    },
    clearMask() {
      if (player.state.analysis) settings.mask = createMask(player.state.analysis.spec);
      emit();
      schedule();
    },
    on(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
