// Ported from frontend/src/scoreboard/boardUsage.js — the functions over the
// notes; keeping them is lib/boardUsageNotes.js here.
//
// That a match was run on the offline scoreboard: when it started, when it was
// last touched and whether it was finished — never the names or the scores.
//
// The board itself sends nothing, ever. It leaves these notes on the phone
// (lib/boardUsageNotes.js), and the app sends them the next time it is open with
// a connection (hooks/useBoardUsage.js).

export const BOARD_USAGE_KEY = 'lk-board-usage';

const IN_PLAY = ['first', 'second'];
const FIRST = 'first';
const FULL_TIME = 'fullTime';
// The oldest notes go first; nobody runs this many matches without signal.
const MAX_DONE = 50;
// A match not touched for this long was left, not finished.
const ABANDONED_MS = 6 * 60 * 60 * 1000;

export const emptyNotes = () => ({ open: null, done: [] });

const isInPlay = (board) => IN_PLAY.includes(board.phase);
const points = (board) => board.teams.A.score + board.teams.B.score;
const clockUntouched = (clock) => clock.runningSince === null && clock.elapsedMs === 0;
// The half clock or the first point: opening the board is not using it.
const isUnderWay = (board) => isInPlay(board) && (!clockUntouched(board.clock) || points(board) > 0);
const isCleared = (board) => board.phase === FIRST && clockUntouched(board.clock) && points(board) === 0;

const newId = (now) => `${now.toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

function close(notes, finished, endedAt) {
  if (!notes.open) return notes;
  const { lastAt, ...session } = notes.open;
  return { open: null, done: [...notes.done, { ...session, endedAt: endedAt ?? lastAt, finished }].slice(-MAX_DONE) };
}

/** The notes after the board went from `previous` to `board`. The same object when nothing is worth noting. */
export function noteChange(notes, board, previous, { userId, now }) {
  if (board.phase === FULL_TIME) return previous.phase === FULL_TIME ? notes : close(notes, true, now);
  // Everything back to nothing with a match open: "New match" part way through.
  if (notes.open && isCleared(board) && !isCleared(previous)) return close(notes, false);
  const played = points(board) !== points(previous) || board.phase !== previous.phase || board.clock !== previous.clock;
  if (!played || !isUnderWay(board)) return notes;
  if (!notes.open) return { ...notes, open: { id: newId(now), userId: userId ?? null, startedAt: now, lastAt: now } };
  return { ...notes, open: { ...notes.open, lastAt: now } };
}

/** The notes with a match left long ago put among the finished-with ones. */
export function closeAbandoned(notes, now) {
  return notes.open && now - notes.open.lastAt > ABANDONED_MS ? close(notes, false) : notes;
}

/** What may be sent for this account: its own matches, and those nobody was signed in for. */
export const sendable = (notes, userId) =>
  notes.done.filter((session) => session.userId === null || session.userId === userId);

/** As the API takes them. */
export const toPayload = (sessions) =>
  sessions.map(({ id, startedAt, endedAt, finished }) => ({
    id,
    startedAt: new Date(startedAt).toISOString(),
    endedAt: new Date(endedAt).toISOString(),
    finished,
  }));

export const withoutSent = (notes, ids) => ({ ...notes, done: notes.done.filter((session) => !ids.includes(session.id)) });

/** What was kept, whatever is in storage. */
export function parseNotes(raw) {
  try {
    const notes = JSON.parse(raw);
    if (!notes || !Array.isArray(notes.done)) return emptyNotes();
    return { open: notes.open ?? null, done: notes.done };
  } catch {
    return emptyNotes();
  }
}
