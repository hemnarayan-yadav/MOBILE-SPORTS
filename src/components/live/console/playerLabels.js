// Ported from frontend/src/components/live/console/playerLabels.js (unchanged).
//
// What a player chip is written with.
//
// A chip is about 70px wide, so a full name never fits: the scorer reads a
// first name. Two players of the same side can share one, though, and then the
// short form would be a lie — so a shared first name falls back to the whole
// name, for both of them. The full name is always on the chip's `aria-label`
// and `title`, so a screen reader and a hover say who it is either way.
//
// Pure, and worked out once per side, so the chips themselves stay memoized.

const parts = (name) => String(name ?? '').trim().split(/\s+/).filter(Boolean);

/** "Arjun Sharma" → "Arjun S."; a one-word name is left as it is. */
export function shortName(name) {
  const words = parts(name);
  if (words.length === 0) return '—';
  if (words.length === 1) return words[0];
  return `${words[0]} ${words.at(-1)[0]}.`;
}

/**
 * Chip labels for one side's players: the short form, unless two of them share
 * a first name.
 *
 * @param {string[]} playerIds Every player of the side — on court, out and bench.
 * @param {(id: string) => string} nameOf
 * @returns {Map<string, string>} player id → the label to write on the chip
 */
export function sideLabels(playerIds, nameOf) {
  const counts = new Map();
  for (const id of playerIds) {
    const first = parts(nameOf(id))[0] ?? '';
    counts.set(first, (counts.get(first) ?? 0) + 1);
  }
  return new Map(
    playerIds.map((id) => {
      const name = nameOf(id);
      const first = parts(name)[0] ?? '';
      return [id, counts.get(first) > 1 ? name : shortName(name)];
    }),
  );
}
