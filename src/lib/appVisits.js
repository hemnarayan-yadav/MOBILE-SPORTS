// How many came to the app and how many of them signed in (owner, 2026-12-04;
// backend modules/usage). The install calls itself by a random id of its own,
// kept on this phone — no phone number, no hardware id — and says it was
// opened once a day, and once more when somebody signs in on it that day.
// Whether it was signed in is the server's to say, from the token.
import AsyncStorage from '@react-native-async-storage/async-storage';

const INSTALL_ID_KEY = 'khelscore.installId';
const LAST_VISIT_KEY = 'khelscore.appVisit';
const IST_OFFSET_MS = 330 * 60 * 1000;
const PART_LENGTH = 10;

const randomPart = () =>
  Math.random()
    .toString(36)
    .slice(2, 2 + PART_LENGTH)
    .padEnd(PART_LENGTH, '0');

/** The calendar day in India, as the server counts it. */
export const istDay = (now) => new Date(now + IST_OFFSET_MS).toISOString().slice(0, 10);

/** Worth telling: the first visit of a day, or the first signed in on it. */
export const isNewVisit = (last, day, signedIn) =>
  !last || last.day !== day || (signedIn && !last.signedIn);

function parse(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function installId(storage) {
  const saved = await storage.getItem(INSTALL_ID_KEY);
  if (saved) return saved;
  const id = `i-${randomPart()}${randomPart()}${randomPart()}`;
  await storage.setItem(INSTALL_ID_KEY, id);
  return id;
}

async function report({ signedIn, send, now, storage }) {
  const day = istDay(now);
  if (!isNewVisit(parse(await storage.getItem(LAST_VISIT_KEY)), day, signedIn)) return false;
  await send({ installId: await installId(storage) });
  // Noted only once it was told: a failed report is tried at the next opening.
  await storage.setItem(LAST_VISIT_KEY, JSON.stringify({ day, signedIn }));
  return true;
}

// One report at a time, so the first two at a fresh install's start-up cannot
// make two ids for one phone, or tell the same day twice.
let queue = Promise.resolve();

export function reportAppVisit({ signedIn, send, now = Date.now(), storage = AsyncStorage }) {
  const run = queue.then(() => report({ signedIn, send, now, storage }));
  queue = run.catch(() => {});
  return run;
}
