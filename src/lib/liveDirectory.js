// Ported from frontend/src/lib/liveDirectory.js (unchanged).
//
// The part of the server's match view the console cannot replay for itself.
//
// A restored session has the engine state (the kick-off setup plus the log),
// which holds player **ids** and nothing else. Every name, shirt number and
// team name on the console screen comes from the match view instead, so a
// reload with no network would draw a console full of dashes. This picks out
// exactly those fields, and only those, to be saved with the base.
//
// What the live console reads from the match view, and therefore what is kept:
//
//   teamA / teamB   id          the forced-end winner → side mapping, and the
//                               team ids the bottom bar's End match needs
//                   name        the side headers and the log's event lines
//                   shortName   the compact side label
//   lineups[]       player.id   who a logged id is
//                   player.name the name shown on every chip and in the log
//                   jerseyNumber the number on the chip
//
// Deliberately not kept: everything else the view carries (the tournament, the
// schedule, the scores, the statistics, `status`). The scores and statistics
// are derived from the replayed state, and `status` is only read on the
// pre-kick-off screen, which a restored live session never shows.
//
// The result keeps the view's own shape, so `matchDirectory` (and the console)
// works the same whether it is given the real view or this.

const team = (side) =>
  side ? { id: side.id, name: side.name, shortName: side.shortName } : null;

const entry = (lineup) => ({
  player: { id: lineup?.player?.id, name: lineup?.player?.name },
  jerseyNumber: lineup?.jerseyNumber,
});

/**
 * @param {object} match The control view (a match detail).
 * @returns {object|null} The names the screen needs, or null if there are none.
 */
export function pickDirectory(match) {
  if (!match?.teamA && !match?.teamB && !match?.lineups) return null;
  return {
    teamA: team(match.teamA),
    teamB: team(match.teamB),
    lineups: (match.lineups ?? []).map(entry),
  };
}

/**
 * The match itself, for the board on the controller's own machine: the names,
 * crests and the line above them. The state travels separately
 * (`sports/kabaddi/liveSnapshot.js`); without this a display that cannot reach
 * the server has a score and no idea whose it is.
 *
 * Exactly what the board reads and nothing else — no squads beyond the people
 * on the sheet, no statistics, no history — because it goes over a channel on
 * every change.
 *
 * Read by: `TeamPanel`/`Crest` (`name`, `shortName`, `logoUrl`), the header
 * (`tournament.name`, `round`, `roundLabel`, `venue`, `scheduledAt`,
 * `friendly`), the result block (`status`, `winner`, `isTie`, both scores) and
 * `matchDirectory` (the lineups' player names and jersey numbers).
 */
export function pickDisplayMeta(match) {
  if (!match) return null;
  const team = (side) =>
    side && {
      id: side.id,
      name: side.name,
      shortName: side.shortName,
      logoUrl: side.logoUrl ?? null,
    };
  return {
    id: match.id,
    status: match.status,
    teamA: team(match.teamA),
    teamB: team(match.teamB),
    teamAScore: match.teamAScore,
    teamBScore: match.teamBScore,
    winner: match.winner ?? null,
    isTie: Boolean(match.isTie),
    tournament: match.tournament ? { id: match.tournament.id, name: match.tournament.name } : null,
    round: match.round ?? null,
    roundLabel: match.roundLabel ?? null,
    venue: match.venue ?? null,
    scheduledAt: match.scheduledAt ?? null,
    friendly: Boolean(match.friendly),
    lineups: (match.lineups ?? []).map((entry) => ({
      team: entry.team,
      jerseyNumber: entry.jerseyNumber,
      player: { id: entry.player?.id, name: entry.player?.name },
    })),
  };
}
