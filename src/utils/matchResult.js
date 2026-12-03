// Ported from frontend/src/utils/matchResult.js (unchanged).
// The result of a finished match: who won, and by how much.
//
// One pure function so that every surface says the same thing — the match page,
// a card in a list, the ground display, the share text a crawler reads, and the
// phone app (which ports this file). The margin is derived rather than stored:
// the API carries the winner's id and both scores, and nothing else is needed.
//
// Returns null when there is no result to announce: a match that is not
// finished, and a finished match whose winner is missing (the lifecycle job
// completes a match that was never played, and a team can be soft-deleted
// afterwards). A tie is a result, with no winner and no margin.
//
// A match ended by force (`isForcedResult`) was abandoned and its winner named
// by the organiser: the score never decided it, and the named side may even be
// behind. It is `forced`, with no margin — "won by 4 points" for a side that
// trails by 4 would be false.
export function matchResult(match) {
  if (match?.status !== 'completed') return null;
  if (match.isTie) return { isTie: true, winner: null, margin: 0 };

  const winner = [match.teamA, match.teamB].find((team) => team && team.id === match.winner);
  if (!winner) return null;

  if (match.isForcedResult) return { isTie: false, winner, margin: null, forced: true };
  return { isTie: false, winner, margin: Math.abs(match.teamAScore - match.teamBScore) };
}

// The words for a won result, so every surface says the same thing: the
// winner and by how much, or — for a forced result — that it was declared.
// `team` is the name to print, for a surface that cleans it first.
export function wonByText(t, result, team = result.winner.name) {
  return result.forced
    ? t('match.declaredWinner', { team })
    : t('match.wonBy', { team, count: result.margin });
}

// The same, for a place that already shows the winner's name.
export function marginText(t, result) {
  return result.forced
    ? t('match.declaredWinnerShort')
    : t('match.wonByMargin', { count: result.margin });
}
