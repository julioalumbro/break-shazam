/**
 * Section 4, "Watch the match": the matcher listens to the last 5 seconds of whatever is
 * playing and searches all 200 songs. Three linked views explain the result:
 *   - leaderboard: the top 5 songs by score (click one to inspect it)
 *   - diagonal: every matching fingerprint as (time in clip, time in song); a real match
 *     lines up on a diagonal, because the clip sits at one spot in the song
 *   - spike: the same matches counted by start time; the diagonal becomes one tall bar
 */
import * as d3 from "d3";
import { CHANCE_MAX, CONFIG, isConfident, matchPairs } from "../engine/index.js";
import { listen } from "../listen.js";
import { formatTime } from "./chart.js";
import { callout } from "./annotate.js";

const CLIP_SECONDS = 5;
const UPDATE_MS = 200; // how often to re-listen while playing
const TOP = 5;
const SECONDS_PER_FRAME = CONFIG.hopSize / CONFIG.sampleRate;
const SONG_SECONDS = 30;



function element(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
}

export function mountMatch(view, { player, catalog, database }) {
  const verdict = element("p", { className: "verdict" });
  const listening = element("p", { className: "hint" });
  const board = element("ol", { className: "leaderboard" });
  const boardNote = element("p", { className: "hint", textContent: "Score: matching fingerprints that agree on one start time. Click a song to inspect it." });

  const diagonalEl = element("div", { className: "mini-chart" });
  const spikeEl = element("div", { className: "mini-chart" });
  const inspecting = element("p", { className: "inspecting" });
  const legend = element("div", { className: "legend" },
    element("span", { className: "key-star" }), "agrees on the start time",
    element("span", { className: "key-chance" }), "chance match");

  view.append(
    verdict,
    listening,
    element("div", { className: "match-grid" },
      element("div", {}, board, boardNote),
      element("div", {}, inspecting, legend, diagonalEl, spikeEl)));

  const diagonal = createMiniChart(diagonalEl, { height: 240, xTitle: "Time in the clip", yTitle: "Time in the song" });
  const spike = createMiniChart(spikeEl, { height: 170, xTitle: "Where the clip starts in the song (votes per start time)", yTitle: "Votes" });
  const tooltip = element("div", { className: "tooltip", hidden: true }, element("strong"), element("span"));
  spikeEl.append(tooltip);
  const dotTip = element("div", { className: "tooltip", hidden: true }, element("strong"), element("span"));
  diagonalEl.append(dotTip);
  let dotPoints = []; // the diagonal's dots in pixels, for hover
  let dotDelaunay = null;

  let db = null;
  let results = [];
  let pairs = [];
  let selected = null; // song index being inspected
  let pinned = false; // true once the reader picks a song themselves
  let clipFrames = 0;
  let lastRun = -Infinity;
  let hoverOffset = null;

  database.then((d) => {
    db = d;
    update(true);
  });

  const playingIndex = () => catalog.findIndex((s) => s.id === player.state.song?.id);

  function update(force = false) {
    const now = performance.now();
    if (!force && now - lastRun < UPDATE_MS) return;
    lastRun = now;
    if (!db || !player.state.samples) return;
    const heard = listen(player.state, db, { top: TOP });
    if (!heard) {
      results = [];
      pairs = [];
      verdict.replaceChildren("Press play. The matcher listens to the last 5 seconds of whatever is playing.");
      listening.textContent = "";
      return render();
    }
    const { prints, start, end, version, rate } = heard;
    clipFrames = heard.clipFrames;
    results = heard.results;
    if (!pinned || !results.some((r) => r.song === selected)) {
      selected = results[0]?.song ?? null;
      pinned = false;
    }
    pairs = selected === null ? [] : matchPairs(db, prints, selected);
    const speed = rate === 1 ? "" : ` (played at ${rate.toFixed(2)}×)`;
    listening.textContent = `Listening to ${formatTime(start)}–${formatTime(end)} of the ${version} version${speed}: ${prints.length} fingerprints, looked up in all ${catalog.length} songs.`;
    renderVerdict();
    render();
  }

  function renderVerdict() {
    const [best, second] = results;
    if (!isConfident(best, second)) {
      const why = best ? `the leader has ${best.score} agreeing vote${best.score === 1 ? "" : "s"}, and chance alone can reach ${CHANCE_MAX}.` : "nothing matched.";
      verdict.replaceChildren(element("strong", { textContent: "? Not sure: " }), why);
      return;
    }
    const song = catalog[best.song];
    const right = best.song === playingIndex();
    verdict.replaceChildren(
      element("strong", { className: right ? "right" : "wrong", textContent: right ? "✓ Recognized: " : "✗ Wrong song: " }),
      `${song.title} by ${song.artist}`,
      right ? "" : ". The attack fooled it!");
  }

  function render() {
    // The data under the pointer just changed, so any hover readout is stale.
    hoverOffset = null;
    tooltip.hidden = true;
    dotTip.hidden = true;
    renderBoard();
    renderDiagonal();
    renderSpike();
  }

  function renderBoard() {
    const top = results[0]?.score || 1;
    board.replaceChildren(...results.map((r, i) => {
      const song = catalog[r.song];
      const bar = element("span", { className: "bar" });
      bar.style.width = `${(100 * r.score) / top}%`;
      const row = element("button", { type: "button", className: "row" },
        element("span", { className: "rank", textContent: String(i + 1) }),
        element("span", { className: "name" },
          element("span", { className: "title", textContent: song.title }),
          element("span", { className: "artist", textContent: `${song.artist} · ${song.genre}${r.song === playingIndex() ? " · playing now" : ""}` }),
          element("span", { className: "track" }, bar)),
        element("span", { className: "score", textContent: String(r.score) }));
      row.setAttribute("aria-pressed", String(r.song === selected));
      row.classList.toggle("is-playing", r.song === playingIndex());
      row.addEventListener("click", () => {
        selected = r.song;
        pinned = true;
        update(true);
      });
      return element("li", {}, row);
    }));
    if (results.length === 0) board.replaceChildren(element("li", { className: "empty", textContent: "No matches yet." }));
  }

  const selectedResult = () => results.find((r) => r.song === selected);
  const agrees = (offset, best) => best && Math.abs(offset - best.offset) <= 1;

  function renderDiagonal() {
    const r = selectedResult();
    inspecting.textContent = r ? `Inspecting: ${catalog[r.song].title}. ${pairs.length} matching fingerprints, ${r.score} agree on one start time.` : "";
    const { x, y, marks, svg } = diagonal.layout([0, CLIP_SECONDS], [0, SONG_SECONDS], (s) => `${s}s`, formatTime);
    const line = r ? [[0, r.offset * SECONDS_PER_FRAME], [CLIP_SECONDS, (r.offset + clipFrames) * SECONDS_PER_FRAME]] : [];
    svg.select("g.clipped").selectAll("line.diagonal").data(line.length ? [line] : []).join("line").attr("class", "diagonal")
      .attr("x1", (d) => x(d[0][0])).attr("y1", (d) => y(d[0][1])).attr("x2", (d) => x(d[1][0])).attr("y2", (d) => y(d[1][1]));
    marks.selectAll("circle").data(pairs).join("circle")
      .attr("cx", (p) => x(p.clip * SECONDS_PER_FRAME))
      .attr("cy", (p) => y(p.song * SECONDS_PER_FRAME))
      .attr("r", 3)
      .attr("class", (p) => {
        const offset = p.song - p.clip;
        return `dot ${agrees(offset, r) ? "agree" : "chance"}${hoverOffset !== null && Math.abs(offset - hoverOffset) <= 0 ? " hovered" : ""}`;
      });
    dotPoints = pairs.map((p) => ({ p, x: x(p.clip * SECONDS_PER_FRAME), y: y(p.song * SECONDS_PER_FRAME) }));
    dotDelaunay = dotPoints.length ? d3.Delaunay.from(dotPoints, (d) => d.x, (d) => d.y) : null;

    // Annotation: name the diagonal, so readers know what the line of dots means.
    svg.selectAll("g.ann").remove();
    if (r && r.score > CHANCE_MAX && hoverOffset === null) {
      const at = Math.min(CLIP_SECONDS * 0.3, (clipFrames * SECONDS_PER_FRAME) / 2);
      const bounds = { left: x.range()[0], right: x.range()[1], top: y.range()[1], bottom: y.range()[0] };
      const group = svg.append("g").attr("class", "ann");
      callout(group, {
        x: x(at), y: y((r.offset * SECONDS_PER_FRAME) + at), circle: 6, bounds, maxChars: 26,
        text: "These matches agree: the clip starts at one spot in the song",
      });
    }
  }

  function renderSpike() {
    const r = selectedResult();
    const counts = r ? [...r.histogram].map(([offset, votes]) => ({ offset, votes })) : [];
    const maxVotes = Math.max(4, ...counts.map((c) => c.votes));
    const { x, y, marks, svg } = spike.layout([-CLIP_SECONDS, SONG_SECONDS], [0, maxVotes], formatStart, (v) => String(v));
    const w = Math.max(2, x(SECONDS_PER_FRAME) - x(0));
    marks.selectAll("rect").data(counts, (c) => c.offset).join("rect")
      .attr("x", (c) => x(c.offset * SECONDS_PER_FRAME) - w / 2)
      .attr("y", (c) => y(c.votes))
      .attr("width", w)
      .attr("height", (c) => y(0) - y(c.votes))
      .attr("class", (c) => `bar ${agrees(c.offset, r) ? "agree" : "chance"}${c.offset === hoverOffset ? " hovered" : ""}`);
    const peak = r ? [{ offset: r.offset, votes: r.histogram.get(r.offset) ?? 0 }] : [];
    svg.selectAll("text.annotation").data(peak).join("text").attr("class", "annotation")
      .attr("x", (c) => x(c.offset * SECONDS_PER_FRAME) + 8)
      .attr("y", (c) => Math.max(14, y(c.votes) + 10))
      .attr("text-anchor", (c) => (c.offset * SECONDS_PER_FRAME > SONG_SECONDS * 0.7 ? "end" : "start"))
      .attr("dx", (c) => (c.offset * SECONDS_PER_FRAME > SONG_SECONDS * 0.7 ? -16 : 0))
      .text((c) => `${r.score} votes: the clip starts at ${formatStart(c.offset * SECONDS_PER_FRAME)}`);
  }

  // Hover the histogram: highlight that start time's dots in the diagonal view.
  spike.hit
    .on("pointermove", (event) => {
      const r = selectedResult();
      if (!r) return;
      const offset = Math.round(spike.x.invert(event.offsetX) / SECONDS_PER_FRAME);
      // Snap to the nearest start time that has votes, within a few pixels.
      let best = null;
      for (const o of r.histogram.keys()) if (best === null || Math.abs(o - offset) < Math.abs(best - offset)) best = o;
      if (best === null || Math.abs(spike.x(best * SECONDS_PER_FRAME) - event.offsetX) > 8) return clearHover();
      hoverOffset = best;
      renderDiagonal();
      renderSpike();
      const votes = r.histogram.get(best);
      tooltip.hidden = false;
      tooltip.firstChild.textContent = `${votes} vote${votes === 1 ? "" : "s"}`;
      tooltip.lastChild.textContent = `for the clip starting at ${formatStart(best * SECONDS_PER_FRAME)} in ${catalog[r.song].title}`;
      const left = Math.min(event.offsetX + 12, spikeEl.clientWidth - tooltip.offsetWidth - 4);
      tooltip.style.left = `${left}px`;
      tooltip.style.top = `${Math.max(0, event.offsetY - tooltip.offsetHeight - 12)}px`;
    })
    .on("pointerleave", clearHover);

  // Hover a dot in the diagonal: highlight every dot with the same start time, and its bar in
  // the spike (linking runs both ways between the two views).
  diagonal.hit
    .on("pointermove", (event) => {
      const r = selectedResult();
      if (!r || !dotDelaunay) return;
      const d = dotPoints[dotDelaunay.find(event.offsetX, event.offsetY)];
      if (Math.hypot(d.x - event.offsetX, d.y - event.offsetY) > 16) return clearHover();
      hoverOffset = d.p.song - d.p.clip;
      renderDiagonal();
      renderSpike();
      const votes = r.histogram.get(hoverOffset) ?? 0;
      dotTip.hidden = false;
      dotTip.firstChild.textContent = `This match says the clip starts at ${formatStart(hoverOffset * SECONDS_PER_FRAME)}`;
      dotTip.lastChild.textContent = `${votes} match${votes === 1 ? "" : "es"} agree (highlighted here and in the bar below)`;
      dotTip.style.left = `${Math.min(d.x + 12, diagonalEl.clientWidth - dotTip.offsetWidth - 4)}px`;
      dotTip.style.top = `${Math.max(0, d.y - dotTip.offsetHeight - 10)}px`;
    })
    .on("pointerleave", clearHover);

  function clearHover() {
    hoverOffset = null;
    tooltip.hidden = true;
    dotTip.hidden = true;
    renderDiagonal();
    renderSpike();
  }

  player.on((state, event) => {
    if (event === "loading") {
      pinned = false;
      selected = null;
    }
    if (event === "time") update();
    if (["song", "attack", "listen", "pause"].includes(event)) update(true);
  });
  new ResizeObserver(() => render()).observe(diagonalEl);
  verdict.replaceChildren("Loading the fingerprint database…");
}

/** Start times can be negative: a clip that began before the song did. */
const formatStart = (s) => (s < 0 ? `−${formatTime(-s)}` : formatTime(s));

/** A small SVG chart with axes, used for the diagonal and the spike. */
function createMiniChart(container, { height, xTitle, yTitle }) {
  const margin = { top: 10, right: 12, bottom: 40, left: 52 };
  container.style.height = `${height}px`;
  const svg = d3.select(container).append("svg").attr("height", height);
  const grid = svg.append("g").attr("class", "grid");
  const gx = svg.append("g").attr("class", "axis");
  const gy = svg.append("g").attr("class", "axis");
  const xt = svg.append("text").attr("class", "axis-title").attr("text-anchor", "middle").text(xTitle);
  const yt = svg.append("text").attr("class", "axis-title").attr("text-anchor", "middle").text(yTitle);
  // Marks are clipped to the plot area, so a diagonal running off the song's end stops at the edge.
  const clipId = `clip-${Math.random().toString(36).slice(2)}`;
  const clipRect = svg.append("clipPath").attr("id", clipId).append("rect");
  const marks = svg.append("g").attr("class", "clipped").attr("clip-path", `url(#${clipId})`);
  const hit = svg.append("rect").attr("class", "hit");
  const x = d3.scaleLinear();
  const y = d3.scaleLinear();

  function layout(xDomain, yDomain, xFormat, yFormat) {
    const width = container.clientWidth;
    svg.attr("width", width);
    x.domain(xDomain).range([margin.left, width - margin.right]);
    y.domain(yDomain).range([height - margin.bottom, margin.top]);
    const yTicks = Math.max(2, Math.min(5, yDomain[1]));
    gx.attr("transform", `translate(0,${height - margin.bottom})`)
      .call(d3.axisBottom(x).ticks(Math.max(3, width / 80)).tickFormat(xFormat).tickSizeOuter(0));
    gy.attr("transform", `translate(${margin.left},0)`)
      .call(d3.axisLeft(y).ticks(yTicks).tickFormat(yFormat).tickSizeOuter(0));
    grid.selectAll("line").data(y.ticks(yTicks)).join("line")
      .attr("x1", margin.left).attr("x2", width - margin.right).attr("y1", (v) => y(v)).attr("y2", (v) => y(v));
    xt.attr("x", (margin.left + width - margin.right) / 2).attr("y", height - 6);
    yt.attr("transform", `translate(14,${(margin.top + height - margin.bottom) / 2}) rotate(-90)`);
    for (const r of [hit, clipRect]) {
      r.attr("x", margin.left).attr("y", margin.top).attr("width", Math.max(0, width - margin.left - margin.right))
        .attr("height", height - margin.top - margin.bottom);
    }
    clipRect.attr("y", margin.top - 4).attr("height", height - margin.top - margin.bottom + 8); // room for dot edges
    return { x, y, marks, svg };
  }
  return { layout, x, y, hit };
}
