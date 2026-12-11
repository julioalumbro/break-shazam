/**
 * Section 5, "The weak spot": a speed change the ear barely notices breaks the match.
 *   - speed slider and a challenge: the smallest change that fools the matcher
 *   - constellation: original stars vs. the sped-up song's stars, over the clip being heard
 *   - one fingerprint before and after, showing why its lookup fails
 *   - measured on all 200 songs: recognition vs. noise, next to recognition vs. speed
 */
import * as d3 from "d3";
import { CONFIG, isConfident } from "../engine/index.js";
import { lookup, songOf } from "../engine/database.js";
import { packHash } from "../engine/fingerprints.js";
import { CLIP_SECONDS, listen } from "../listen.js";
import { binCenter, formatHz, formatTime, frameCenter } from "./chart.js";
import { freqAxis, freqMode, freqScale, freqToggle, onFreqMode } from "../freq-scale.js";

const SPEED_STEP = 0.005;
const SPEED_RANGE = 0.1;
const UPDATE_MS = 250;
const MAX_HZ = CONFIG.sampleRate / 2;

function element(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
}

export const describeSpeed = (rate) => {
  if (Math.abs(rate - 1) < 1e-9) return "Normal speed (1.00×)";
  const pct = Math.abs(rate - 1) * 100;
  return `${rate.toFixed(3).replace(/0$/, "")}×: ${pct % 1 ? pct.toFixed(1) : pct.toFixed(0)}% ${rate > 1 ? "faster" : "slower"}`;
};

export function mountWeakSpot(view, { player, attacks, catalog, database }) {
  // Controls, verdict, and the challenge record.
  const slider = element("input", { type: "range", min: -SPEED_RANGE / SPEED_STEP, max: SPEED_RANGE / SPEED_STEP, value: 0, step: 1 });
  slider.setAttribute("aria-label", "Playback speed");
  const speedText = element("span", { className: "readout" });
  const reset = element("button", { type: "button", className: "ghost", textContent: "Normal speed" });
  slider.addEventListener("input", () => attacks.setSpeed(+(1 + slider.value * SPEED_STEP).toFixed(3)));
  reset.addEventListener("click", () => attacks.setSpeed(1));

  const verdict = element("p", { className: "verdict" });
  const record = element("p", { className: "record" });
  view.append(
    element("div", { className: "controls" },
      element("div", { className: "control-group" },
        element("label", { className: "fade" }, "Slower", slider, "Faster"), speedText, reset)),
    verdict,
    record);

  // Constellation and fingerprint card, side by side.
  const starsEl = element("div", { className: "mini-chart" });
  const card = element("table", { className: "card" });
  const legend = element("div", { className: "legend" },
    element("span", { className: "key-orig" }), "original stars",
    element("span", { className: "key-fake" }), "stars of the version playing",
    element("span", { className: "key-pair" }), "one fingerprint (a pair of stars)");
  legend.append(freqToggle());
  const caption = element("p", { className: "hint" });
  view.append(element("div", { className: "match-grid wide-first" },
    element("div", {}, element("p", { className: "inspecting", textContent: "The 5 seconds the matcher is hearing" }), legend, starsEl, caption),
    element("div", {}, element("p", { className: "inspecting", textContent: "One fingerprint, before and after" }), card)));

  // Measured robustness: noise and speed, side by side on the same 0-100% scale.
  const noiseEl = element("div", { className: "mini-chart" });
  const speedEl = element("div", { className: "mini-chart" });
  const numbers = element("details", { className: "numbers" }, element("summary", { textContent: "Show the numbers" }));
  view.append(
    element("h3", { textContent: "Measured on all 200 songs" }),
    element("p", { className: "hint", textContent: "Share of 5-second clips recognized (400 clips per point: 2 from each song). The black line marks your current setting." }),
    element("div", { className: "match-grid even" }, noiseEl, speedEl),
    numbers);

  const constellation = miniChart(starsEl, 260);
  const noiseChart = miniChart(noiseEl, 220);
  const speedChart = miniChart(speedEl, 220);

  let db = null;
  let robustness = null;
  let heard = null;
  let lastRun = -Infinity;
  let best = null; // smallest speed change that fooled the matcher: {rate, song}

  database.then((d) => {
    db = d;
    update(true);
  });
  fetch("data/robustness.json").then((r) => r.json()).then((data) => {
    robustness = data;
    renderNumbers();
    renderCurves();
  });

  const playingIndex = () => catalog.findIndex((s) => s.id === player.state.song?.id);
  const onlySpeed = () => attacks.settings.snrDb === null && !attacks.settings.mask?.count;

  function update(force = false) {
    const now = performance.now();
    if (!force && now - lastRun < UPDATE_MS) return;
    lastRun = now;
    if (!db || !player.state.samples) return;
    heard = listen(player.state, db, { minEnd: CLIP_SECONDS, top: 2 });
    renderVerdict();
    renderConstellation();
    renderCard();
    renderCurves();
  }

  function renderVerdict() {
    const rate = heard?.rate ?? 1;
    const [top, second] = heard?.results ?? [];
    const right = top && top.song === playingIndex() && isConfident(top, second);
    const where = `${formatTime(heard?.start ?? 0)}–${formatTime(heard?.end ?? 0)}`;
    if (right) {
      verdict.replaceChildren(element("strong", { className: "right", textContent: "✓ Still recognized " }), `at ${describeSpeed(rate).toLowerCase()}, hearing ${where}.`);
    } else {
      verdict.replaceChildren(element("strong", { className: "wrong", textContent: "✗ Fooled! " }),
        `At ${describeSpeed(rate).toLowerCase()} the matcher no longer recognizes the song (hearing ${where}), though you still would.`);
      if (rate !== 1 && heard?.version === "attacked" && onlySpeed()) {
        const change = Math.abs(rate - 1);
        if (!best || change < Math.abs(best.rate - 1) - 1e-9) best = { rate, song: player.state.song.title };
      }
    }
    record.textContent = best
      ? `Your record: fooled it with ${describeSpeed(best.rate).split(": ")[1]} (${best.song}). Can you go smaller?`
      : "Challenge: find the smallest speed change that fools the matcher, with noise and erasing turned off.";
    if (!onlySpeed()) record.textContent += " (Noise or erasing is on, so this won't count as a record.)";
  }

  /** The original stars and the playing version's stars, over the clip being heard. */
  function renderConstellation() {
    const { analysis, attacked } = player.state;
    if (!analysis || !heard) return;
    const t0 = heard.end - CLIP_SECONDS;
    const t1 = heard.end;
    const { x, y, marks } = constellation.layout([t0, t1], "freq", formatTime);
    caption.textContent = freqMode() === "log"
      ? "On a log pitch axis, speeding up multiplies every pitch by the same factor, so every star moves up by the same distance. Every fingerprint changes at once."
      : "Switch the pitch axis to Log: speeding up multiplies every pitch, which a log axis turns into one equal shift for every star.";
    const spec = analysis.spec;
    const inWindow = (s) => s >= t0 && s <= t1;
    const original = analysis.stars.map((s) => ({ s: frameCenter(spec, s.t), hz: binCenter(spec, s.f) })).filter((p) => inWindow(p.s));
    const rate = heard.version === "attacked" ? attacked.rate ?? 1 : 1;
    const playing = heard.version === "attacked"
      ? attacked.analysis.stars.map((s) => ({ s: frameCenter(attacked.analysis.spec, s.t) * rate, hz: binCenter(spec, s.f) })).filter((p) => inWindow(p.s))
      : [];
    const pair = chosenPair();
    const pairs = pair ? [{ kind: "orig", ...pair.before }, ...(rate !== 1 ? [{ kind: "fast", ...pair.after }] : [])] : [];

    marks.selectAll("line.pair").data(pairs).join("line").attr("class", (d) => `pair ${d.kind}`)
      .attr("x1", (d) => x(d.a.s)).attr("y1", (d) => y(d.a.hz)).attr("x2", (d) => x(d.b.s)).attr("y2", (d) => y(d.b.hz));
    marks.selectAll("circle.orig").data(original).join("circle").attr("class", "orig")
      .attr("cx", (p) => x(p.s)).attr("cy", (p) => y(p.hz)).attr("r", 4);
    marks.selectAll("circle.fast").data(playing).join("circle").attr("class", "fast")
      .attr("cx", (p) => x(p.s)).attr("cy", (p) => y(p.hz)).attr("r", 3);
  }

  /**
   * One fingerprint from the clip being heard, and where its two stars land when the song is
   * sped up. Only pairs whose fingerprint is in the database for this song qualify (the browser
   * decodes audio slightly differently from the Node build, so a few aren't). Among those it
   * prefers pairs that show the change clearly: both stars above 1 kHz (pitch moves in
   * proportion to frequency) and at least 20 frames apart (so the gap visibly shrinks).
   */
  function chosenPair() {
    const { analysis } = player.state;
    if (!analysis || !heard) return null;
    const spec = analysis.spec;
    const t0 = heard.end - CLIP_SECONDS;
    const stars = analysis.stars;
    const inClip = analysis.prints.filter((p) => {
      const s = frameCenter(spec, stars[p.anchor].t);
      return s >= t0 + 0.5 && frameCenter(spec, stars[p.target].t) <= heard.end - 0.5 && countInSong(p.hash) > 0;
    });
    const high = (p) => Math.min(stars[p.anchor].f, stars[p.target].f) * spec.hzPerBin > 1000;
    const wide = (p) => stars[p.target].t - stars[p.anchor].t >= 20;
    const print = inClip.find((p) => high(p) && wide(p)) ?? inClip.find(high) ?? inClip[0];
    if (!print) return null;
    const rate = heard.rate;
    const a = stars[print.anchor];
    const b = stars[print.target];
    const before = (st) => ({ s: frameCenter(spec, st.t), hz: binCenter(spec, st.f), t: st.t, f: st.f });
    // Sped up by `rate`, a star at song time s and bin f plays at audio time s / rate, at bin
    // f * rate. The engine sees it at that audio frame; we draw it back on the song's timeline.
    const after = (st) => {
      const audioSeconds = frameCenter(spec, st.t) / rate;
      const f = Math.min(spec.bins - 1, Math.round(st.f * rate));
      const t = Math.round((audioSeconds - spec.startSeconds) / spec.secondsPerFrame);
      return { s: audioSeconds * rate, hz: binCenter(spec, f), t, f };
    };
    const [fa, fb] = [after(a), after(b)];
    const dtAfter = fb.t - fa.t;
    return {
      before: { a: before(a), b: before(b), dt: b.t - a.t, hash: print.hash },
      after: { a: fa, b: fb, dt: dtAfter, hash: dtAfter >= 1 && dtAfter <= 63 ? packHash(fa.f, fb.f, dtAfter) : null },
    };
  }

  /** How many times a fingerprint appears in the database for the song that's playing. */
  function countInSong(hash) {
    if (!db) return 0;
    const song = playingIndex();
    const [start, end] = lookup(db, hash);
    let n = 0;
    for (let i = start; i < end; i++) if (songOf(db, i) === song) n++;
    return n;
  }

  function renderCard() {
    const pair = chosenPair();
    if (!pair || !db) return card.replaceChildren();
    const inSong = countInSong;
    const gap = (frames) => `${(frames * analysisSpf()).toFixed(3)} s`;
    const rows = [
      ["Anchor pitch", formatHz(pair.before.a.hz), formatHz(pair.after.a.hz)],
      ["Target pitch", formatHz(pair.before.b.hz), formatHz(pair.after.b.hz)],
      ["Gap between them", gap(pair.before.dt), gap(pair.after.dt)],
      ["Fingerprint", hex(pair.before.hash), pair.after.hash === null ? "none (gap out of range)" : hex(pair.after.hash)],
      ["Found for this song?", found(inSong(pair.before.hash)), pair.after.hash === null ? "No" : found(inSong(pair.after.hash))],
    ];
    const rate = heard.rate;
    card.replaceChildren(
      element("thead", {}, element("tr", {}, element("th"), element("th", { textContent: "Normal speed" }), element("th", { textContent: rate === 1 ? "Sped up (move the slider)" : describeSpeed(rate).split(": ")[0] }))),
      element("tbody", {}, ...rows.map(([label, before, after]) => element("tr", {},
        element("th", { textContent: label, scope: "row" }),
        element("td", { textContent: before }),
        element("td", { textContent: rate === 1 ? "—" : after, className: rate !== 1 && before !== after ? "changed" : "" })))));
  }

  const analysisSpf = () => player.state.analysis.spec.secondsPerFrame;
  const hex = (h) => `0x${h.toString(16).padStart(6, "0")}`;
  const found = (n) => (n ? `Yes (${n})` : "No");

  function renderCurves() {
    if (!robustness) return;
    const snr = attacks.settings.snrDb;
    const rate = attacks.settings.speed;
    curve(noiseChart, robustness.noise.map((d) => [d.snrDb, d.recognized]), {
      domain: [30, -15], format: (v) => `${v} dB`, title: "Noise: music louder ← → noise louder (dB)",
      current: snr ?? 30, label: (v) => (v === 0 ? "as loud as the music" : `${v} dB`),
      note: { at: 0, text: "Noise as loud as the music" },
    });
    curve(speedChart, robustness.speed.map((d) => [d.rate, d.recognized]), {
      domain: [0.9, 1.1], format: (v) => `${v.toFixed(2)}×`, title: "Speed (1.00× = normal)",
      current: rate, label: (v) => describeSpeed(v),
      band: { from: 0.99, to: 1.01, lines: ["Recognized only", "within about 1%", "of normal speed"] },
    });
  }

  function renderNumbers() {
    const table = (title, rows) => element("table", { className: "card" },
      element("caption", { textContent: title }),
      element("tbody", {}, ...rows.map(([a, b]) => element("tr", {}, element("th", { textContent: a, scope: "row" }), element("td", { textContent: `${b}%` })))));
    numbers.append(
      table("Noise (signal-to-noise ratio)", robustness.noise.map((d) => [`${d.snrDb} dB`, d.recognized])),
      table("Speed", robustness.speed.map((d) => [`${d.rate.toFixed(3)}×`, d.recognized])),
      element("p", { className: "hint", textContent: robustness.method }));
  }

  function syncControls(settings) {
    slider.value = String(Math.round((settings.speed - 1) / SPEED_STEP));
    speedText.textContent = describeSpeed(settings.speed);
    reset.disabled = settings.speed === 1;
    renderCurves();
  }

  attacks.on(syncControls);
  syncControls(attacks.settings);
  player.on((state, event) => {
    if (event === "time") update();
    if (["song", "attack", "listen", "pause"].includes(event)) update(true);
  });
  new ResizeObserver(() => update(true)).observe(starsEl);
  onFreqMode(() => update(true));
  verdict.textContent = "Loading…";
}

/** One line chart: a measured curve, with the reader's current setting marked. */
function curve(chart, points, { domain, format, title, current, label, note, band }) {
  const { x, y, marks, svg } = chart.layout(domain, [0, 100], format, (v) => `${v}%`, title);
  const line = d3.line().x((d) => x(d[0])).y((d) => y(d[1]));
  marks.selectAll("path.curve").data([points]).join("path").attr("class", "curve").attr("d", line);
  marks.selectAll("circle.point").data(points).join("circle").attr("class", "point")
    .attr("cx", (d) => x(d[0])).attr("cy", (d) => y(d[1])).attr("r", 3);
  const [lo, hi] = [Math.min(...domain), Math.max(...domain)];
  const c = Math.max(lo, Math.min(hi, current));
  marks.selectAll("line.current").data([c]).join("line").attr("class", "current")
    .attr("x1", (v) => x(v)).attr("x2", (v) => x(v)).attr("y1", y(0)).attr("y2", y(100));
  const n = note && points.find((d) => Math.abs(d[0] - note.at) < 1e-9);
  // Label the point on whichever side has room.
  const [left, right] = x.range();
  const roomRight = (d) => x(d[0]) < (left + right) / 2;
  svg.selectAll("text.annotation").data(n ? [n] : []).join("text").attr("class", "annotation")
    .attr("x", (d) => x(d[0]) + (roomRight(d) ? 8 : -8)).attr("y", (d) => y(d[1]) - 8)
    .attr("text-anchor", (d) => (roomRight(d) ? "start" : "end"))
    .text((d) => `${note.text}: ${d[1]}%`);

  // Optional enclosure annotation around a range of x, with a label beside it.
  svg.selectAll("g.band").remove();
  if (band) {
    const g = svg.append("g").attr("class", "band");
    const [b0, b1] = [x(band.from), x(band.to)];
    g.append("rect").attr("class", "ann-enclosure").attr("x", b0 - 3).attr("y", y(100) - 4)
      .attr("width", b1 - b0 + 6).attr("height", y(0) - y(100) + 8).attr("rx", 4);
    // Short lines beside the box, on the right if they fit there, otherwise on the left.
    const textWidth = Math.max(...band.lines.map((l) => l.length)) * 6.6; // ~6.6 px per 12px character
    const side = right - b1 - 10 >= textWidth || right - b1 >= b0 - left ? "right" : "left";
    const tx = side === "right" ? b1 + 10 : b0 - 10;
    for (const [i, line] of band.lines.entries()) {
      g.append("text").attr("class", "annotation").attr("x", tx).attr("y", y(70) + i * 14)
        .attr("text-anchor", side === "right" ? "start" : "end").text(line);
    }
  }

  // Hover: snap to the nearest measured point.
  chart.hit.on("pointermove", (event) => {
    const v = x.invert(event.offsetX);
    const d = points.reduce((a, b) => (Math.abs(b[0] - v) < Math.abs(a[0] - v) ? b : a));
    chart.tip(x(d[0]), y(d[1]), `${d[1]}% recognized`, label(d[0]));
  }).on("pointerleave", () => chart.tip(null));
}

/** A small SVG chart with axes and a tooltip. */
function miniChart(container, height) {
  const margin = { top: 12, right: 14, bottom: 42, left: 52 };
  container.style.height = `${height}px`;
  const svg = d3.select(container).append("svg").attr("height", height);
  const grid = svg.append("g").attr("class", "grid");
  const gx = svg.append("g").attr("class", "axis");
  const gy = svg.append("g").attr("class", "axis");
  const xt = svg.append("text").attr("class", "axis-title").attr("text-anchor", "middle");
  const clipId = `clip-${Math.random().toString(36).slice(2)}`;
  const clipRect = svg.append("clipPath").attr("id", clipId).append("rect");
  const marks = svg.append("g").attr("clip-path", `url(#${clipId})`);
  const hit = svg.append("rect").attr("class", "hit");
  const tooltip = element("div", { className: "tooltip", hidden: true }, element("strong"), element("span"));
  container.append(tooltip);
  const x = d3.scaleLinear();
  let y = d3.scaleLinear();

  /** yDomain "freq" means the shared pitch axis (linear or log, whichever is selected). */
  function layout(xDomain, yDomain, xFormat, yFormat, title = "Time") {
    const width = container.clientWidth;
    svg.attr("width", width);
    x.domain(xDomain).range([margin.left, width - margin.right]);
    const range = [height - margin.bottom, margin.top];
    y = yDomain === "freq" ? freqScale(MAX_HZ, range) : d3.scaleLinear().domain(yDomain).range(range);
    gx.attr("transform", `translate(0,${height - margin.bottom})`)
      .call(d3.axisBottom(x).ticks(Math.max(3, width / 90)).tickFormat(xFormat).tickSizeOuter(0));
    gy.attr("transform", `translate(${margin.left},0)`)
      .call(yDomain === "freq" ? freqAxis(y) : d3.axisLeft(y).ticks(5).tickFormat(yFormat).tickSizeOuter(0));
    const gridTicks = yDomain === "freq" ? (y.log ? [100, 1000] : [1000, 2000, 3000, 4000, 5000]) : y.ticks(5);
    grid.selectAll("line").data(gridTicks).join("line")
      .attr("x1", margin.left).attr("x2", width - margin.right).attr("y1", (v) => y(v)).attr("y2", (v) => y(v));
    xt.attr("x", (margin.left + width - margin.right) / 2).attr("y", height - 6).text(title);
    for (const r of [hit, clipRect]) {
      r.attr("x", margin.left).attr("y", margin.top - 6).attr("width", Math.max(0, width - margin.left - margin.right))
        .attr("height", height - margin.top - margin.bottom + 12);
    }
    return { x, y, marks, svg };
  }

  function tip(px, py, value, label) {
    if (px === null) return (tooltip.hidden = true);
    tooltip.firstChild.textContent = value;
    tooltip.lastChild.textContent = label;
    tooltip.hidden = false;
    tooltip.style.left = `${Math.min(px + 12, container.clientWidth - tooltip.offsetWidth - 4)}px`;
    tooltip.style.top = `${Math.max(0, py - tooltip.offsetHeight - 10)}px`;
  }
  return { layout, hit, tip };
}
