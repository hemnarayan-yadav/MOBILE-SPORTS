// Where the app keeps the offline scoreboard's notes (utils/boardUsage.js):
// AsyncStorage, on this phone. The board never sends them; hooks/useBoardUsage.js
// does, later. Every failure is ignored — a board that cannot keep a note is
// still a board.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { BOARD_USAGE_KEY, emptyNotes, noteChange, parseNotes } from '../utils/boardUsage.js';

// One change at a time: two quick taps must not each write over the other.
let queue = Promise.resolve();

/** Reads the notes, applies `change`, and writes them back when it changed them. */
export function updateNotes(change) {
  const run = queue.then(async () => {
    const notes = parseNotes(await AsyncStorage.getItem(BOARD_USAGE_KEY));
    const next = change(notes);
    if (next !== notes) await AsyncStorage.setItem(BOARD_USAGE_KEY, JSON.stringify(next));
    return next;
  });
  queue = run.catch(() => {});
  return run.catch(() => emptyNotes());
}

/**
 * Notes a board store's changes; returns the unsubscribe. Writes happen on a
 * tap, like the board's own — never while a clock runs.
 */
export function watchBoard(store, userIdOf) {
  return store.subscribe((board, previous) => {
    // The saved match coming back when the board opens is not somebody using it.
    if (!previous.hasHydrated) return;
    const context = { userId: userIdOf(), now: Date.now() };
    updateNotes((notes) => noteChange(notes, board, previous, context));
  });
}
