/**
 * Annotations, following the types in the narrative lecture: an enclosure (circle or box)
 * around the data it's about, a connector line, and a short text label with a white halo.
 */

const CHAR_PX = 6.6; // rough width of one 12px character, for placing labels
const LINE_PX = 14;

function wrap(text, maxChars) {
  const lines = [];
  let line = "";
  for (const word of text.split(" ")) {
    if (line && (line + " " + word).length > maxChars) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Draws one callout into a d3 group.
 * @param {object} o
 *   x, y: the point being annotated; circle: radius of a circle enclosure around it;
 *   box: {x0, y0, x1, y1} for a rectangular enclosure instead; vline: {y0, y1} for an
 *   indicator line through x; text; maxChars (default 30);
 *   bounds: {left, right, top, bottom} the label must stay inside;
 *   avoid: label boxes already placed (from earlier callout() calls) not to overlap
 * @returns {{x0, y0, x1, y1}} the label's box, to pass to later callouts in `avoid`
 */
export function callout(group, o) {
  const { x, y, text, bounds, maxChars = 30, avoid = [] } = o;
  const g = group.append("g").attr("class", "callout");
  if (o.circle) g.append("circle").attr("class", "ann-enclosure").attr("cx", x).attr("cy", y).attr("r", o.circle);
  if (o.box) {
    g.append("rect").attr("class", "ann-enclosure").attr("x", o.box.x0).attr("y", o.box.y0)
      .attr("width", o.box.x1 - o.box.x0).attr("height", o.box.y1 - o.box.y0).attr("rx", 3);
  }
  if (o.vline) g.append("line").attr("class", "ann-indicator").attr("x1", x).attr("x2", x).attr("y1", o.vline.y0).attr("y2", o.vline.y1);

  const reach = (o.circle ?? 0) + 28;
  let lines, width, height;

  // Try up-right, up-left, down-right, down-left: the first that fits inside the plot and
  // doesn't cover another label wins. On narrow charts, rewrap into narrower lines first;
  // if nothing fits at all, keep the enclosure and leave out the text.
  const place = (right, up) => {
    const lx = right ? x + reach : x - reach;
    const ly = up ? y - reach - height + LINE_PX : Math.min(y + reach + LINE_PX, bounds.bottom - height + LINE_PX);
    const box = { x0: right ? lx : lx - width, x1: right ? lx + width : lx, y0: ly - LINE_PX + 2, y1: ly - LINE_PX + 2 + height };
    const inside = box.x0 >= bounds.left && box.x1 <= bounds.right && box.y0 >= bounds.top && box.y1 <= bounds.bottom;
    const clear = avoid.every((a) => box.x1 < a.x0 || box.x0 > a.x1 || box.y1 < a.y0 || box.y0 > a.y1);
    return { right, up, lx, ly, box, inside, clear };
  };
  let chosen = null;
  for (const chars of [maxChars, Math.round(maxChars * 0.7), Math.round(maxChars * 0.5)]) {
    lines = wrap(text, chars);
    width = Math.max(...lines.map((l) => l.length)) * CHAR_PX;
    height = lines.length * LINE_PX;
    const options = [[true, true], [false, true], [true, false], [false, false]].map(([r, u]) => place(r, u));
    chosen = options.find((p) => p.inside && p.clear) ?? options.find((p) => p.inside);
    if (chosen) break;
  }
  if (!chosen) return { x0: 0, y0: 0, x1: 0, y1: 0 };
  const { right, up, lx, ly } = chosen;
  const edge = (o.circle ?? 0) + 2;
  const angle = Math.atan2(ly - LINE_PX / 2 - y, lx - x);
  g.append("line").attr("class", "ann-connector")
    .attr("x1", x + Math.cos(angle) * edge).attr("y1", y + Math.sin(angle) * edge)
    .attr("x2", right ? lx - 4 : lx + 4).attr("y2", ly - LINE_PX / 2 + (up ? height - LINE_PX : 0) / 2);
  const label = g.append("text").attr("class", "annotation").attr("text-anchor", right ? "start" : "end");
  lines.forEach((line, i) => label.append("tspan").attr("x", lx).attr("y", ly + i * LINE_PX).text(line));
  return chosen.box;
}

/** The plot-area bounds of a chart whose scales are x and y, for keeping labels inside. */
export const plotBounds = (x, y) => ({ left: x.range()[0], right: x.range()[1], top: y.range()[1], bottom: y.range()[0] });
