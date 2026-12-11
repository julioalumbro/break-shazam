/**
 * Shared chart frame for the time-by-frequency views: a canvas for the heatmap,
 * an SVG layer on top for axes, marks, and the playhead, and one tooltip.
 */
import * as d3 from "d3";
import { axisTitle, freqAxis, freqScale } from "../freq-scale.js";

export const MARGIN = { top: 12, right: 16, bottom: 44, left: 64 };

export const formatTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
/** Where spectrogram cells sit: frame f is centered at frameCenter(spec, f), bin b at binCenter(spec, b). */
export const frameCenter = (spec, f) => spec.startSeconds + f * spec.secondsPerFrame;
export const frameAt = (spec, seconds) => Math.round((seconds - spec.startSeconds) / spec.secondsPerFrame);
export const binCenter = (spec, b) => b * spec.hzPerBin;
export const binAt = (spec, hz) => Math.round(hz / spec.hzPerBin);

export const formatHz = (hz) => (hz >= 1000 ? `${(hz / 1000).toFixed(2)} kHz` : `${Math.round(hz)} Hz`);

export function createChart(container, { height = 320, label }) {
  container.classList.add("chart");
  container.style.height = `${height}px`;

  const canvas = document.createElement("canvas");
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", label);
  container.append(canvas);

  const svg = d3.select(container).append("svg").attr("class", "overlay").attr("aria-hidden", "true");
  const gx = svg.append("g").attr("class", "axis");
  const gy = svg.append("g").attr("class", "axis");
  const xTitle = svg.append("text").attr("class", "axis-title").attr("text-anchor", "middle").text("Time");
  const yTitle = svg.append("text").attr("class", "axis-title").attr("text-anchor", "middle");
  const marks = svg.append("g");
  const annotations = svg.append("g").attr("class", "annotations");
  const playhead = svg.append("line").attr("class", "playhead");
  const hover = svg.append("g").attr("class", "hover").attr("visibility", "hidden");
  const hit = svg.append("rect").attr("class", "hit");

  const tooltip = document.createElement("div");
  tooltip.className = "tooltip";
  tooltip.hidden = true;
  const tipValue = document.createElement("strong");
  const tipLabel = document.createElement("span");
  tooltip.append(tipValue, tipLabel);
  container.append(tooltip);

  const x = d3.scaleLinear();
  const api = { canvas, svg, marks, annotations, hover, hit, x, y: d3.scaleLinear() };

  /**
   * Sizes everything to the container and applies the shared pitch-axis setting (linear or
   * log). Call before drawing, on resize, and when the pitch axis changes.
   */
  function layout(duration, maxHz) {
    const width = container.clientWidth;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    svg.attr("width", width).attr("height", height);

    x.domain([0, duration]).range([MARGIN.left, width - MARGIN.right]);
    const y = (api.y = freqScale(maxHz, [height - MARGIN.bottom, MARGIN.top]));

    gx.attr("transform", `translate(0,${height - MARGIN.bottom})`)
      .call(d3.axisBottom(x).ticks(Math.max(2, width / 90)).tickFormat(formatTime).tickSizeOuter(0));
    gy.attr("transform", `translate(${MARGIN.left},0)`)
      .call(freqAxis(y));
    xTitle.attr("x", (x.range()[0] + x.range()[1]) / 2).attr("y", height - 6);
    yTitle.text(axisTitle()).attr("transform", `translate(14,${(y.range()[0] + y.range()[1]) / 2}) rotate(-90)`);
    hit.attr("x", x.range()[0]).attr("y", y.range()[1])
      .attr("width", x.range()[1] - x.range()[0]).attr("height", y.range()[0] - y.range()[1]);
    playhead.attr("y1", y.range()[1]).attr("y2", y.range()[0]);
  }

  function setPlayhead(time) {
    playhead.attr("x1", x(time)).attr("x2", x(time));
  }

  /** Shows the tooltip near (px, py), flipping sides so it stays inside the chart. */
  function showTooltip(px, py, value, labelText) {
    tipValue.textContent = value;
    tipLabel.textContent = labelText;
    tooltip.hidden = false;
    const flipX = px > container.clientWidth - tooltip.offsetWidth - 24;
    const flipY = py < tooltip.offsetHeight + 16;
    tooltip.style.left = `${flipX ? px - tooltip.offsetWidth - 12 : px + 12}px`;
    tooltip.style.top = `${flipY ? py + 12 : py - tooltip.offsetHeight - 12}px`;
  }
  const hideTooltip = () => (tooltip.hidden = true);

  return Object.assign(api, { layout, setPlayhead, showTooltip, hideTooltip });
}

/**
 * Paints a spectrogram into a small offscreen canvas, one pixel per cell, low pitches at
 * the bottom. Loudness maps to `color` over [loudest - range, loudest] dB.
 */
export function spectrogramImage(spec, color, rangeDb) {
  const { frames, bins, db } = spec;
  let loudest = -Infinity;
  for (const v of db) if (v > loudest) loudest = v;

  // Precompute 256 colors instead of calling the scale 330,000 times.
  const lut = d3.range(256).map((i) => d3.rgb(color(i / 255)));
  const image = new ImageData(frames, bins);
  for (let f = 0; f < frames; f++) {
    for (let b = 0; b < bins; b++) {
      const t = (db[f * bins + b] - (loudest - rangeDb)) / rangeDb;
      const c = lut[Math.max(0, Math.min(255, Math.round(t * 255)))];
      const p = ((bins - 1 - b) * frames + f) * 4;
      image.data[p] = c.r;
      image.data[p + 1] = c.g;
      image.data[p + 2] = c.b;
      image.data[p + 3] = 255;
    }
  }
  const offscreen = document.createElement("canvas");
  offscreen.width = frames;
  offscreen.height = bins;
  offscreen.getContext("2d").putImageData(image, 0, 0);
  return { image: offscreen, loudest };
}

/**
 * Draws one-pixel-per-cell images (a spectrogram, then any overlays such as an erase mask)
 * into the chart's plot area. Each layer is {image, opacity, timeScale}; timeScale stretches
 * the layer along the time axis (audio sped up by 1.03 is drawn 1.03x wider, back on the
 * song's timeline).
 */
export function drawLayers(chart, spec, layers) {
  const ctx = chart.canvas.getContext("2d");
  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, chart.canvas.width, chart.canvas.height);
  const [x0, x1] = chart.x.range();
  const [y1, y0] = chart.y.range();
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y0, x1 - x0, y1 - y0);
  ctx.clip();
  ctx.imageSmoothingEnabled = true;
  for (const { image, opacity = 1, timeScale = 1 } of layers) {
    // Cell edges sit half a cell either side of their centers.
    const left = chart.x(frameCenter(spec, -0.5) * timeScale);
    const right = chart.x(frameCenter(spec, spec.frames - 0.5) * timeScale);
    ctx.globalAlpha = opacity;
    if (!chart.y.log) {
      const top = chart.y(binCenter(spec, spec.bins - 0.5));
      const bottom = chart.y(binCenter(spec, -0.5));
      ctx.drawImage(image, left, top, right - left, bottom - top);
      continue;
    }
    // On a log axis each bin gets a different height, so draw the image one row (bin) at a time.
    for (let b = 0; b < spec.bins; b++) {
      const top = chart.y(binCenter(spec, b + 0.5));
      const bottom = chart.y(binCenter(spec, b - 0.5));
      if (bottom - top < 0.05) continue; // squeezed below the axis floor
      ctx.drawImage(image, 0, spec.bins - 1 - b, spec.frames, 1, left, top, right - left, bottom - top + 0.5);
    }
  }
  ctx.restore();
}

/** Draws a spectrogram image into the chart's plot area at the given opacity. */
export const drawSpectrogram = (chart, img, spec, opacity = 1) => drawLayers(chart, spec, [{ image: img.image, opacity }]);

/** Loudness colors: one hue (blue), from white (quiet) to dark blue (loud), so loudness reads as darkness on a white page. */
export const loudnessColor = d3.interpolateRgbBasis(["#ffffff", "#cce3fd", "#84b9f3", "#257de0", "#1757ac", "#0e3d7e"]);
