/**
 * The pitch (frequency) axis, shared by every time-by-pitch chart so they stay consistent:
 * "linear" spaces hertz evenly; "log" spaces octaves evenly. On a log axis, multiplying every
 * pitch by the same factor (as speeding a song up does) shifts every star by the same distance.
 */
import * as d3 from "d3";

export const MIN_HZ = 30; // log(0) is undefined, so the log axis starts here (the engine ignores below ~32 Hz)
const LOG_TICKS = [50, 100, 200, 500, 1000, 2000, 5000];

let mode = "linear";
const listeners = new Set();

export const freqMode = () => mode;
export function setFreqMode(next) {
  if (next === mode) return;
  mode = next;
  listeners.forEach((fn) => fn(mode));
}
export function onFreqMode(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** A y scale for pitch over [0 or MIN_HZ, maxHz]. Values at or below 0 clamp to the axis bottom. */
export function freqScale(maxHz, range) {
  if (mode === "log") {
    const log = d3.scaleLog().domain([MIN_HZ, maxHz]).range(range).clamp(true);
    const scale = (hz) => log(Math.max(hz, MIN_HZ));
    return Object.assign(scale, { invert: log.invert, range: () => log.range(), domain: () => log.domain(), log: true, base: log });
  }
  return d3.scaleLinear().domain([0, maxHz]).range(range);
}

export const formatAxisHz = (hz) => (hz >= 1000 ? `${hz / 1000} kHz` : `${hz} Hz`);

/** The matching left axis. */
export function freqAxis(scale) {
  return scale.log
    ? d3.axisLeft(scale.base).tickValues(LOG_TICKS).tickFormat(formatAxisHz).tickSizeOuter(0)
    : d3.axisLeft(scale).ticks(5).tickFormat((hz) => `${hz / 1000} kHz`).tickSizeOuter(0);
}

export const axisTitle = () => (mode === "log" ? "Pitch (log scale)" : "Pitch (frequency)");

/** A "Pitch axis: Linear | Log" switch. Every copy on the page stays in sync. */
export function freqToggle() {
  const group = document.createElement("span");
  group.className = "freq-toggle";
  const label = document.createElement("span");
  label.textContent = "Pitch axis:";
  const buttons = document.createElement("span");
  buttons.className = "segmented";
  buttons.setAttribute("role", "group");
  buttons.setAttribute("aria-label", "Pitch axis scale");
  const options = [["linear", "Linear"], ["log", "Log"]].map(([value, text]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.addEventListener("click", () => setFreqMode(value));
    buttons.append(b);
    return [value, b];
  });
  const sync = () => options.forEach(([value, b]) => b.setAttribute("aria-pressed", String(value === mode)));
  onFreqMode(sync);
  sync();
  group.append(label, buttons);
  return group;
}
