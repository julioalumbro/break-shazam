/** Section 1, "See the sound": the current song's spectrogram, with a synced playhead. */
import { CONFIG } from "../engine/config.js";
import { createChart, drawSpectrogram, formatHz, loudnessColor, spectrogramImage } from "./chart.js";

export const RANGE_DB = 70; // colors span the loudest 70 dB of each song

/** The gradient key for loudness, shared with the star map. */
export function loudnessLegend() {
  const legend = document.createElement("div");
  legend.className = "legend";
  const ramp = document.createElement("span");
  ramp.className = "ramp";
  ramp.style.background = `linear-gradient(to right, ${[0, 0.25, 0.5, 0.75, 1].map(loudnessColor).join(",")})`;
  legend.append("Loudness: quiet", ramp, "loud");
  return legend;
}

export function mountSpectrogram(view, { player }) {
  const hint = document.createElement("p");
  hint.className = "hint";
  hint.textContent = "Press play and follow the line. Hover to read any point; click to jump there.";

  const chartEl = document.createElement("div");
  view.append(loudnessLegend(), chartEl, hint);
  const chart = createChart(chartEl, { height: 340, label: "Spectrogram of the current song" });

  let img = null;
  let analysis = null;

  function render() {
    if (!analysis) return;
    chart.layout(player.state.buffer.duration, CONFIG.sampleRate / 2);
    drawSpectrogram(chart, img, analysis.spec);
    chart.setPlayhead(player.state.time);
  }

  player.on((state, event) => {
    view.classList.toggle("loading", event === "loading");
    if (event === "song" && state.analysis) {
      analysis = state.analysis;
      img = spectrogramImage(analysis.spec, loudnessColor, RANGE_DB);
      chartEl.querySelector("canvas").setAttribute("aria-label",
        `Spectrogram of ${state.song.title} by ${state.song.artist}: ${Math.round(state.buffer.duration)} seconds, 0 to 5.5 kHz`);
      render();
    }
    if (event === "time") chart.setPlayhead(state.time);
  });
  new ResizeObserver(render).observe(chartEl);

  // Hover: a crosshair and the loudness of the cell under the pointer.
  const crossX = chart.hover.append("line").attr("class", "crosshair");
  const crossY = chart.hover.append("line").attr("class", "crosshair");
  chart.hit
    .on("pointermove", (event) => {
      if (!analysis) return;
      const [px, py] = [event.offsetX, event.offsetY];
      const { spec } = analysis;
      const frame = Math.floor(chart.x.invert(px) / spec.secondsPerFrame);
      const bin = Math.floor(chart.y.invert(py) / spec.hzPerBin);
      if (frame < 0 || frame >= spec.frames || bin < 0 || bin >= spec.bins) return hide();
      const db = spec.db[frame * spec.bins + bin];
      const [x0, x1] = chart.x.range();
      const [y1, y0] = chart.y.range();
      crossX.attr("x1", px).attr("x2", px).attr("y1", y0).attr("y2", y1);
      crossY.attr("x1", x0).attr("x2", x1).attr("y1", py).attr("y2", py);
      chart.hover.attr("visibility", "visible");
      const loudness = Math.round(db - img.loudest);
      chart.showTooltip(px, py, `${loudness === 0 ? 0 : loudness} dB`,
        `${loudness === 0 ? "the loudest point, " : "below the loudest point, "}at ${chart.x.invert(px).toFixed(1)} s, ${formatHz(chart.y.invert(py))}`);
    })
    .on("pointerleave", hide)
    .on("click", (event) => player.seek(chart.x.invert(event.offsetX)));

  function hide() {
    chart.hover.attr("visibility", "hidden");
    chart.hideTooltip();
  }
}
