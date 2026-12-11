/**
 * Section 2, "Find the stars": the spectrogram fades away, leaving only the stars.
 * Hovering a star shows the neighborhood it is the loudest point in.
 */
import * as d3 from "d3";
import { CONFIG } from "../engine/config.js";
import { binCenter, createChart, drawSpectrogram, formatHz, frameCenter, loudnessColor, spectrogramImage } from "./chart.js";
import { loudnessLegend, RANGE_DB } from "./spectrogram.js";
import { freqToggle, onFreqMode } from "../freq-scale.js";
import { callout, plotBounds } from "./annotate.js";

const LIT_SECONDS = 0.12; // stars this close to the playhead light up

export function mountStarmap(view, { player }) {
  // Controls and headline number, in one row above the chart.
  const controls = document.createElement("div");
  controls.className = "controls";
  const sliderLabel = document.createElement("label");
  sliderLabel.className = "fade";
  const slider = Object.assign(document.createElement("input"), { type: "range", min: 0, max: 100, value: 0 });
  sliderLabel.append("Show everything", slider, "Only the stars");
  const stat = document.createElement("p");
  stat.className = "stat";
  const statValue = document.createElement("strong");
  const statLabel = document.createElement("span");
  stat.append(statValue, statLabel);
  controls.append(sliderLabel, stat);

  const legend = loudnessLegend();
  const starKey = document.createElement("span");
  starKey.className = "key-star";
  const boxKey = document.createElement("span");
  boxKey.className = "key-box";
  legend.append(starKey, "star", boxKey, "its neighborhood (hover a star)", freqToggle());

  const chartEl = document.createElement("div");
  view.append(controls, legend, chartEl);
  const chart = createChart(chartEl, { height: 340, label: "Star map of the current song" });

  const box = chart.hover.append("rect").attr("class", "neighborhood");
  const ring = chart.hover.append("circle").attr("class", "star-ring").attr("r", 7);

  let img = null;
  let analysis = null;
  let points = []; // stars in pixel space: {x, y, star}
  let delaunay = null;
  let circles = d3.select(null);

  const fade = () => slider.value / 100;
  const starTime = (star) => frameCenter(analysis.spec, star.t);
  const starHz = (star) => binCenter(analysis.spec, star.f);

  function render() {
    if (!analysis) return;
    chart.layout(player.state.buffer.duration, CONFIG.sampleRate / 2);
    drawSpectrogram(chart, img, analysis.spec, 1 - fade());
    points = analysis.stars.map((star) => ({ x: chart.x(starTime(star)), y: chart.y(starHz(star)), star }));
    delaunay = d3.Delaunay.from(points, (p) => p.x, (p) => p.y);
    circles = chart.marks.selectAll("circle.star").data(points).join("circle")
      .attr("class", "star").attr("cx", (p) => p.x).attr("cy", (p) => p.y);
    lightStars(player.state.time);
    annotate();
    chart.setPlayhead(player.state.time);
  }

  /** Circles one clear star, with its neighborhood box, and says what makes it a star. */
  function annotate() {
    chart.annotations.selectAll("*").remove();
    const { spec } = analysis;
    const third = spec.frames / 3;
    const candidates = points.filter((p) => p.star.t > third && p.star.t < 2 * third && p.star.f * spec.hzPerBin > 500 && p.star.f * spec.hzPerBin < 3500);
    const p = candidates.sort((a, b) => b.star.db - a.star.db)[0];
    if (!p) return;
    const bounds = plotBounds(chart.x, chart.y);
    const { t, f } = p.star;
    const box = {
      x0: chart.x(frameCenter(spec, t - CONFIG.timeRadius - 0.5)), x1: chart.x(frameCenter(spec, t + CONFIG.timeRadius + 0.5)),
      y0: chart.y(binCenter(spec, f + CONFIG.freqRadius + 0.5)), y1: chart.y(binCenter(spec, f - CONFIG.freqRadius - 0.5)),
    };
    chart.annotations.append("rect").attr("class", "neighborhood ann-box")
      .attr("x", box.x0).attr("y", box.y0).attr("width", box.x1 - box.x0).attr("height", box.y1 - box.y0);
    callout(chart.annotations, { x: p.x, y: p.y, circle: 8, text: "A star: louder than everything else in its box", bounds });
  }

  function lightStars(time) {
    circles.attr("r", (p) => (Math.abs(starTime(p.star) - time) < LIT_SECONDS && player.state.playing ? 5 : 3));
  }

  slider.addEventListener("input", () => analysis && drawSpectrogram(chart, img, analysis.spec, 1 - fade()));

  player.on((state, event) => {
    view.classList.toggle("loading", event === "loading");
    if (event === "song" && state.analysis) {
      analysis = state.analysis;
      img = spectrogramImage(analysis.spec, loudnessColor, RANGE_DB);
      const cells = analysis.spec.frames * analysis.spec.bins;
      const stars = analysis.stars.length;
      statValue.textContent = `1 in ${Math.round(cells / stars).toLocaleString()}`;
      statLabel.textContent = `points kept: ${cells.toLocaleString()} points became ${stars.toLocaleString()} stars`;
      chartEl.querySelector("canvas").setAttribute("aria-label",
        `Star map of ${state.song.title}: ${stars} stars kept from ${cells.toLocaleString()} spectrogram points`);
      render();
    }
    if (event === "time" || event === "pause" || event === "play") {
      chart.setPlayhead(state.time);
      if (analysis) lightStars(state.time);
    }
  });
  new ResizeObserver(render).observe(chartEl);
  onFreqMode(render);

  // Hover: the nearest star within 24 px, its neighborhood box, and a readout.
  chart.hit
    .on("pointermove", (event) => {
      if (!delaunay || points.length === 0) return;
      const [px, py] = [event.offsetX, event.offsetY];
      const p = points[delaunay.find(px, py)];
      if (Math.hypot(p.x - px, p.y - py) > 24) return hide();
      const { spec } = analysis;
      const { t, f } = p.star;
      const R = CONFIG.freqRadius;
      const T = CONFIG.timeRadius;
      const left = Math.max(chart.x.range()[0], chart.x(frameCenter(spec, t - T - 0.5)));
      // (chart.y clamps pitches below the axis floor, so the box stays inside on a log axis too)
      const right = Math.min(chart.x.range()[1], chart.x(frameCenter(spec, t + T + 0.5)));
      const top = Math.max(chart.y.range()[1], chart.y(binCenter(spec, f + R + 0.5)));
      const bottom = Math.min(chart.y.range()[0], chart.y(binCenter(spec, f - R - 0.5)));
      box.attr("x", left).attr("y", top).attr("width", right - left).attr("height", bottom - top);
      ring.attr("cx", p.x).attr("cy", p.y);
      chart.hover.attr("visibility", "visible");
      chart.annotations.attr("visibility", "hidden"); // the hovered star gets its own box
      const boxSeconds = ((2 * T + 1) * spec.secondsPerFrame).toFixed(1);
      const boxHz = Math.round((2 * R + 1) * spec.hzPerBin);
      chart.showTooltip(p.x, p.y, `${formatHz(starHz(p.star))} at ${starTime(p.star).toFixed(2)} s`,
        `The loudest point in its ${boxSeconds} s × ${boxHz} Hz box (${Math.round(img.loudest - p.star.db)} dB below the song's loudest)`);
    })
    .on("pointerleave", hide)
    .on("click", (event) => player.seek(chart.x.invert(event.offsetX)));

  function hide() {
    chart.hover.attr("visibility", "hidden");
    chart.annotations.attr("visibility", "visible");
    chart.hideTooltip();
  }
}
