/**
 * Section 3, "Attack it": add noise or paint over the spectrogram to erase sound, then see
 * which stars survived, which were lost, and which fake stars the attack created.
 */
import * as d3 from "d3";
import { CONFIG } from "../engine/config.js";
import { paintEllipse } from "../attacks.js";
import { binAt, binCenter, createChart, drawLayers, formatHz, frameAt, frameCenter, loudnessColor, spectrogramImage } from "./chart.js";
import { RANGE_DB } from "./spectrogram.js";
import { freqToggle, onFreqMode } from "../freq-scale.js";

const SNR_STEPS = [null, 30, 20, 15, 10, 6, 3, 0, -3, -6, -10]; // slider positions; null = no noise

export function describeSnr(snr) {
  if (snr === null) return "No noise";
  if (snr === 0) return "Noise as loud as the music";
  return snr > 0 ? `Music ${snr} dB louder than the noise` : `Noise ${-snr} dB louder than the music`;
}

function element(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
}

export function mountAttack(view, { player, attacks }) {
  // Row 1: noise controls and the headline number.
  const kindButtons = [["hiss", "Hiss"], ["crowd", "Crowded bar"]].map(([kind, label]) => {
    const b = element("button", { type: "button", textContent: label });
    b.addEventListener("click", () => attacks.setNoise(kind));
    b.dataset.kind = kind;
    return b;
  });
  const slider = element("input", { type: "range", min: 0, max: SNR_STEPS.length - 1, value: 0 });
  slider.setAttribute("aria-label", "Noise loudness");
  const snrText = element("span", { className: "readout" });
  slider.addEventListener("input", () => attacks.setSnr(SNR_STEPS[slider.value]));

  const statValue = element("strong");
  const statLabel = element("span");
  const status = element("span", { className: "status" });

  const noiseRow = element("div", { className: "controls" },
    element("div", { className: "control-group" },
      element("div", { className: "segmented", role: "group", ariaLabel: "Kind of noise" }, ...kindButtons),
      element("label", { className: "fade" }, "Noise", slider),
      snrText),
    element("p", { className: "stat" }, statValue, statLabel, status));

  // Row 2: erase brush.
  const brush = element("input", { type: "range", min: 6, max: 40, value: 16 });
  brush.setAttribute("aria-label", "Brush size");
  const clear = element("button", { type: "button", className: "ghost", textContent: "Clear erasing" });
  clear.addEventListener("click", () => attacks.clearMask());
  const eraseRow = element("div", { className: "controls" },
    element("div", { className: "control-group" },
      element("span", { className: "hint", textContent: "Drag across the chart to erase sound." }),
      element("label", { className: "fade" }, "Brush", brush),
      clear));

  const legend = element("div", { className: "legend" },
    element("span", { className: "key-star" }), "survived",
    element("span", { className: "key-lost" }), "lost",
    element("span", { className: "key-fake" }), "fake (created by the attack)",
    element("span", { className: "key-erased" }), "erased",
    freqToggle());

  const chartEl = element("div");
  view.append(noiseRow, eraseRow, legend, chartEl);
  const chart = createChart(chartEl, { height: 340, label: "Stars of the attacked song" });
  chart.hit.attr("class", "hit paint");
  const ring = chart.hover.append("circle").attr("class", "star-ring").attr("r", 7);
  const brushOutline = chart.svg.append("ellipse").attr("class", "brush").attr("visibility", "hidden");

  let spec = null;
  let img = null;
  let maskImage = null;
  let points = [];
  let delaunay = null;

  function paintMaskImage() {
    const mask = attacks.settings.mask;
    if (!mask) return;
    const data = new ImageData(mask.frames, mask.bins);
    for (let f = 0; f < mask.frames; f++) {
      for (let b = 0; b < mask.bins; b++) {
        if (!mask.cells[f * mask.bins + b]) continue;
        const p = ((mask.bins - 1 - b) * mask.frames + f) * 4;
        data.data[p] = data.data[p + 1] = data.data[p + 2] = 25; // dark gray, shown translucent
        data.data[p + 3] = 255;
      }
    }
    maskImage ??= document.createElement("canvas");
    maskImage.width = mask.frames;
    maskImage.height = mask.bins;
    maskImage.getContext("2d").putImageData(data, 0, 0);
  }

  function drawCanvas() {
    if (!spec) return;
    const layers = [{ image: img.image, opacity: 0.55, timeScale: player.state.attacked?.rate ?? 1 }];
    if (attacks.settings.mask?.count) layers.push({ image: maskImage, opacity: 0.22 });
    drawLayers(chart, spec, layers);
  }

  function render() {
    const { analysis, attacked, buffer } = player.state;
    if (!analysis) return;
    chart.layout(buffer.duration, CONFIG.sampleRate / 2);
    drawCanvas();

    const c = attacked?.comparison;
    const stars = c
      ? [...c.lost.map((s) => ["lost", s]), ...c.survived.map((s) => ["survived", s]), ...c.fake.map((s) => ["fake", s])]
      : analysis.stars.map((s) => ["survived", s]);
    points = stars.map(([kind, star]) => ({
      kind, star, x: chart.x(frameCenter(spec, star.t)), y: chart.y(binCenter(spec, star.f)),
    }));
    delaunay = d3.Delaunay.from(points, (p) => p.x, (p) => p.y);
    chart.marks.selectAll("circle").data(points).join("circle")
      .attr("class", (p) => `star ${p.kind}`).attr("cx", (p) => p.x).attr("cy", (p) => p.y).attr("r", 3);
    chart.setPlayhead(player.state.time);

    if (c) {
      const total = analysis.stars.length;
      statValue.textContent = `${Math.round((100 * c.survived.length) / total)}%`;
      statLabel.textContent = `of stars survived: ${c.survived.length} of ${total}, plus ${c.fake.length} fake`;
    } else {
      statValue.textContent = "100%";
      statLabel.textContent = "of stars intact. Add noise or erase something.";
    }
  }

  function syncControls(settings, state) {
    kindButtons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.kind === settings.noise)));
    slider.value = String(Math.max(0, SNR_STEPS.indexOf(settings.snrDb)));
    snrText.textContent = describeSnr(settings.snrDb);
    clear.disabled = !settings.mask?.count;
    status.textContent = { working: "Updating…", crowd: "Gathering the crowd…" }[state] ?? "";
    view.classList.toggle("working", state !== "idle");
  }

  player.on((state, event) => {
    view.classList.toggle("loading", event === "loading");
    if (event === "song" && state.analysis) {
      spec = state.analysis.spec;
      img = spectrogramImage(spec, loudnessColor, RANGE_DB);
      paintMaskImage();
      render();
    }
    if (event === "attack" && state.analysis) {
      const shown = state.attacked?.analysis.spec ?? state.analysis.spec;
      img = spectrogramImage(shown, loudnessColor, RANGE_DB);
      render();
    }
    if (event === "time" || event === "play" || event === "pause") chart.setPlayhead(state.time);
  });
  attacks.on((settings, state) => {
    syncControls(settings, state);
    paintMaskImage();
    drawCanvas();
  });
  syncControls(attacks.settings, attacks.status);
  new ResizeObserver(render).observe(chartEl);
  onFreqMode(render);

  // Painting: drag to erase. The brush is a circle on screen, so an ellipse of cells.
  let painting = false;
  let last = null;
  const radius = () => Number(brush.value);

  function paintAt(px, py) {
    const mask = attacks.settings.mask;
    if (!mask || !spec) return false;
    const pxPerFrame = Math.abs(chart.x(frameCenter(spec, 1)) - chart.x(frameCenter(spec, 0)));
    // The brush is a circle on screen. On a log axis one pixel spans more hertz near the top,
    // so find the bins at its top and bottom edges rather than assuming a fixed bin height.
    const topBin = chart.y.invert(py - radius()) / spec.hzPerBin;
    const bottomBin = Math.max(0, chart.y.invert(py + radius()) / spec.hzPerBin);
    return paintEllipse(mask, frameAt(spec, chart.x.invert(px)), (topBin + bottomBin) / 2,
      radius() / pxPerFrame, Math.max(0.5, (topBin - bottomBin) / 2));
  }

  function paintStroke(px, py) {
    let changed = false;
    const steps = last ? Math.max(1, Math.ceil(Math.hypot(px - last[0], py - last[1]) / (radius() / 2))) : 1;
    for (let s = 1; s <= steps; s++) {
      const [x0, y0] = last ?? [px, py];
      changed = paintAt(x0 + ((px - x0) * s) / steps, y0 + ((py - y0) * s) / steps) || changed;
    }
    last = [px, py];
    if (changed) {
      paintMaskImage();
      drawCanvas();
    }
  }

  chart.hit
    .on("pointerdown", (event) => {
      if (!spec) return;
      painting = true;
      last = null;
      event.target.setPointerCapture(event.pointerId);
      hideTooltip();
      paintStroke(event.offsetX, event.offsetY);
    })
    .on("pointermove", (event) => {
      const [px, py] = [event.offsetX, event.offsetY];
      brushOutline.attr("visibility", "visible").attr("cx", px).attr("cy", py).attr("rx", radius()).attr("ry", radius());
      if (painting) return paintStroke(px, py);
      showStar(px, py);
    })
    .on("pointerup pointercancel", () => {
      if (!painting) return;
      painting = false;
      last = null;
      attacks.maskChanged();
    })
    .on("pointerleave", () => {
      brushOutline.attr("visibility", "hidden");
      hideTooltip();
    });

  const KIND_TEXT = {
    survived: "Survived the attack",
    lost: "Lost: the attack drowned it out or erased it",
    fake: "Fake: a new star created by the attack, not in the song",
  };

  function showStar(px, py) {
    if (!delaunay || points.length === 0) return;
    const p = points[delaunay.find(px, py)];
    if (Math.hypot(p.x - px, p.y - py) > 24) return hideTooltip();
    ring.attr("cx", p.x).attr("cy", p.y);
    chart.hover.attr("visibility", "visible");
    chart.showTooltip(p.x, p.y, KIND_TEXT[p.kind], `${formatHz(binCenter(spec, p.star.f))} at ${frameCenter(spec, p.star.t).toFixed(2)} s`);
  }

  function hideTooltip() {
    chart.hover.attr("visibility", "hidden");
    chart.hideTooltip();
  }
}
