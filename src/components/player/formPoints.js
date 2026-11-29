// Ported from frontend/src/components/player/formPoints.js — the geometry of a
// player's form chart (components/player/FormChart.jsx). The app draws only the
// phone layout (`compact`); the wide one is the web's laptop chart.

export const FORM_MATCHES = 6;

// The phone chart and the wide one beside a laptop's hero card (the two
// mockups). Each match sits in the middle of its own equal band; the highest
// score of the set touches `top`, a zero sits on `baseline`. The baseline
// leaves room under it for the picked point's 16px halo (and, on the wide
// chart, for the opponent labels), so a match without points is not cut off.
export const FORM_LAYOUTS = Object.freeze({
  compact: Object.freeze({ width: 318, height: 140, baseline: 122, top: 30, inset: 8 }),
  wide: Object.freeze({ width: 700, height: 190, baseline: 154, top: 36, inset: 10 }),
});

export const oneDecimal = (value) => (Math.round(value * 10) / 10).toFixed(1);

/** The matches the chart shows, oldest first. */
export const formMatches = (matches) => matches.slice(0, FORM_MATCHES).reverse();

const highestOf = (matches) => Math.max(1, ...matches.map((m) => m.totalPoints ?? 0));

const heightFor = (points, highest, { baseline, top }) => baseline - (points / highest) * (baseline - top);

/** Where each match sits on the chart in `layout`, oldest first. */
export function formPoints(matches, layout) {
  const shown = formMatches(matches);
  const highest = highestOf(shown);
  return shown.map((match, index) => ({
    match,
    points: match.totalPoints ?? 0,
    x: (layout.width * (2 * index + 1)) / (2 * shown.length),
    y: heightFor(match.totalPoints ?? 0, highest, layout),
  }));
}

/** The average of the shown matches, and the height its dashed line is drawn at. */
export function formAverage(matches, layout) {
  const shown = formMatches(matches);
  const value = shown.reduce((sum, m) => sum + (m.totalPoints ?? 0), 0) / shown.length;
  return { value, y: heightFor(value, highestOf(shown), layout) };
}

// The "Avg" label sits above the dashed line at the right end, as in the
// mockups — unless a point there would sit on it, then at the left end, and if
// both ends are taken, at whichever end leaves it more room.
const LABEL_CLEARANCE = 22;
export function averageLabelSide(points, averageY) {
  const room = (point) => Math.abs(point.y - (averageY - LABEL_CLEARANCE / 2));
  const last = points[points.length - 1];
  const first = points[0];
  if (room(last) >= LABEL_CLEARANCE || room(last) >= room(first)) return 'end';
  return 'start';
}

// A smooth line through the points: each bend is eased horizontally, as in
// the mockups, so the line never overshoots a match's real value.
export function linePath(points) {
  return points
    .map(({ x, y }, index) => {
      if (index === 0) return `M${x} ${y}`;
      const previous = points[index - 1];
      const mid = (previous.x + x) / 2;
      return `C${mid} ${previous.y} ${mid} ${y} ${x} ${y}`;
    })
    .join('');
}

/** The team a player faced in a match line (`team` is their own side). */
export function opponentOf(match) {
  const ownId = match.team?.id;
  if (!ownId) return null;
  return match.teamA?.id === ownId ? match.teamB : match.teamA;
}
