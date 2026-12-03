// Adapted from frontend/src/lib/liveStorage.js. Unchanged but for the store
// underneath: a phone has no `localStorage`, so the default driver is
// lib/liveStorageDriver.js — the same synchronous `Storage` surface over
// memory, written through to AsyncStorage. What is said below about
// `localStorage` describes the surface this module is written against.
//
// Where the scorer's work survives the page going away.
//
// The console is local-first: every tap is applied and queued in memory
// (`lib/liveSession.js`) and sent in its turn. The page going away — a refresh,
// a closed tab, a crash, a laptop that slept — used to take the queue with it.
// This is the small store behind it, and it holds three things per match:
//
//   queue  what has not reached the server yet, written on every tap
//   base   the last server-confirmed view, so a reload draws a screen at once
//   draft  the raid being marked, so a reload does not lose the touches
//
// `localStorage` on purpose, not IndexedDB. Writing is **synchronous**, so a
// tap is saved before the tab can close — an async store has a gap between the
// tap and the write that is exactly where a closing tab loses work. It is also
// the one store jsdom gives us without a new dependency, and what is kept is
// small (a queue is a handful of actions; a base is one match's log). The
// interface below is deliberately narrow so IndexedDB can replace the driver
// later without the session knowing.
//
// Keys and records both carry the scorer's id and the match id:
//
//   khelscore.live.<userId>.<matchId>.queue
//
// so one device used by two scorers never restores the other's queue — and
// never deletes it either.
//
// Nothing read from a device is trusted. A record must carry this version and
// the shape its part expects, or it reads as absent: a half-written value, a
// record from another build, or anything hand-edited must never reach the
// engine, because a throw on the way in would take the whole console down with
// it. What cannot be read is left where it is (`quarantine` renames it) and
// never deleted.

import { liveStorageDriver } from './liveStorageDriver.js';

const PREFIX = 'khelscore.live';
const PROBE_KEY = `${PREFIX}.probe`;
// The shape of what is written here. A record without it, or with another, is
// from a build that knew different rules and is not read.
const VERSION = 1;
// How many matches keep a base, and for how long: the base is a convenience for
// the next load, not an archive.
const MAX_SAVED_MATCHES = 3;
const MAX_BASE_AGE_MS = 14 * 24 * 60 * 60 * 1000;

const PARTS = ['queue', 'base', 'draft'];
const keyFor = (userId, matchId, part) => `${PREFIX}.${userId}.${matchId}.${part}`;

// A device that cannot keep the queue: private browsing with storage blocked, a
// disabled store, or a quota that is already full. The console goes on exactly
// as it did before any of this existed — in memory, with the unload guard — so
// the only thing the scorer must know is that the tab has to stay open.
const UNAVAILABLE_NOTICE =
  'KhelScore: this device cannot save the live queue (storage is unavailable or full). ' +
  'Scoring still works, but keep the app open until everything has been sent.';
// The base is a convenience, not the scorer's work. Losing it costs the next
// load a screen it has to wait for, and nothing else.
const BASE_NOTICE =
  'KhelScore: this device cannot save the match view (storage is full). ' +
  'The queue is still being saved; a reload will wait for the server instead.';

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const isStrings = (value) => Array.isArray(value) && value.every((id) => typeof id === 'string');

// What each part has to look like to be worth handing to the session. Checked
// field by field rather than trusted, because the only thing between a mangled
// record and a white screen is this.
const SHAPES = {
  queue: (record) =>
    Array.isArray(record.items) &&
    record.items.every(
      (item) =>
        isObject(item) &&
        typeof item.clientActionId === 'string' &&
        typeof item.kind === 'string' &&
        typeof item.endpoint === 'string' &&
        isObject(item.action) &&
        typeof item.action.type === 'string' &&
        typeof item.action.at === 'string',
    ),
  base: (record) =>
    isObject(record.setup) &&
    isObject(record.setup.teams) &&
    Array.isArray(record.serverActions) &&
    typeof record.version === 'number',
  draft: (record) =>
    typeof record.raiderId === 'string' && isStrings(record.touched) && isStrings(record.tackled),
};

const defaultDriver = () => liveStorageDriver;

/**
 * @param {object} [options]
 * @param {Storage} [options.driver] The store to use; the phone's by default.
 * @param {(message: string) => void} [options.warn] Where the notices go.
 */
export function createLiveStorage({ driver = defaultDriver(), warn = console.warn } = {}) {
  let store = driver;
  // A write that fails is recorded per part, not for the whole device: the base
  // is tens of kilobytes and the queue a few hundred bytes, so a full quota
  // stops the one long before the other — and the queue is the scorer's work.
  const failed = { queue: false, base: false, draft: false };
  const notified = new Set();

  function notify(message) {
    if (notified.has(message)) return;
    notified.add(message);
    warn(message);
  }

  // Probing by writing is the only honest test: Safari in private mode offers a
  // `localStorage` that throws on the first `setItem`.
  try {
    store?.setItem(PROBE_KEY, '1');
    store?.removeItem(PROBE_KEY);
  } catch {
    store = null;
  }
  if (!store) notify(UNAVAILABLE_NOTICE);

  function write(part, key, value) {
    if (!store) return false;
    try {
      store.setItem(key, JSON.stringify(value));
      failed[part] = false;
      return true;
    } catch {
      // The device is kept: the other parts are smaller and may still fit, and
      // what is already written stays readable.
      failed[part] = true;
      notify(part === 'queue' ? UNAVAILABLE_NOTICE : BASE_NOTICE);
      return false;
    }
  }

  function remove(key) {
    if (!store) return;
    try {
      store.removeItem(key);
    } catch {
      // Nothing to do and nothing to lose: a store that will not even delete is
      // already reported by the write that failed.
    }
  }

  function raw(key) {
    if (!store) return null;
    try {
      return store.getItem(key);
    } catch {
      return null;
    }
  }

  // A record is only this user's, this match's, this version's, and of the
  // shape its part expects. Anything else reads as absent and is left alone.
  function read(userId, matchId, part) {
    const value = raw(keyFor(userId, matchId, part));
    if (!value) return null;
    try {
      const record = JSON.parse(value);
      if (!isObject(record)) return null;
      if (record.v !== VERSION) return null;
      if (String(record.userId) !== String(userId)) return null;
      if (String(record.matchId) !== String(matchId)) return null;
      return SHAPES[part](record) ? record : null;
    } catch {
      return null;
    }
  }

  const stamp = (userId, matchId) => ({
    v: VERSION,
    userId: String(userId),
    matchId: String(matchId),
    savedAt: new Date().toISOString(),
  });

  // The matches this scorer has a base for, newest first.
  function list(userId) {
    if (!store) return [];
    const found = [];
    for (let i = 0; i < store.length; i += 1) {
      const key = store.key(i);
      if (!key?.startsWith(`${PREFIX}.${userId}.`) || !key.endsWith('.base')) continue;
      const matchId = key.slice(`${PREFIX}.${userId}.`.length, -'.base'.length);
      const record = read(userId, matchId, 'base');
      if (record) found.push({ matchId, savedAt: record.savedAt });
    }
    return found.sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt)));
  }

  // Keeps this scorer's newest few bases and nothing older than a fortnight.
  // Only ever within one scorer's own keys: another account's work is not this
  // account's to tidy away.
  function prune(userId) {
    const cutoff = Date.now() - MAX_BASE_AGE_MS;
    list(userId).forEach(({ matchId, savedAt }, index) => {
      const stale = !savedAt || new Date(savedAt).getTime() < cutoff;
      if (index < MAX_SAVED_MATCHES && !stale) return;
      remove(keyFor(userId, matchId, 'base'));
    });
  }

  return {
    // What the console reports: whether the scorer's queue is being kept. A
    // base that will not fit is a slower next load, not lost work.
    status: () => (store && !failed.queue ? 'ok' : 'unavailable'),

    loadQueue: (userId, matchId) => read(userId, matchId, 'queue')?.items ?? null,

    // An empty queue is an absent key, so a device does not accumulate one per
    // match played.
    saveQueue(userId, matchId, items) {
      const key = keyFor(userId, matchId, 'queue');
      if (!items || items.length === 0) remove(key);
      else write('queue', key, { ...stamp(userId, matchId), items });
      return this.status();
    },

    loadBase: (userId, matchId) => read(userId, matchId, 'base'),

    saveBase(userId, matchId, base) {
      write('base', keyFor(userId, matchId, 'base'), { ...stamp(userId, matchId), ...base });
      prune(userId);
      return this.status();
    },

    loadDraft: (userId, matchId) => read(userId, matchId, 'draft'),

    saveDraft(userId, matchId, draft) {
      const key = keyFor(userId, matchId, 'draft');
      if (!draft) remove(key);
      else write('draft', key, { ...stamp(userId, matchId), ...draft });
      return this.status();
    },

    clear(userId, matchId) {
      for (const part of PARTS) remove(keyFor(userId, matchId, part));
    },

    /**
     * Moves one match's records aside, under `<key>.unreadable`, when the
     * session could not be restored from them. Nothing is deleted — whoever
     * looks into it later still has the record — and the next load starts clean
     * rather than failing on the same value again.
     *
     * @returns {string[]} the keys that were moved.
     */
    quarantine(userId, matchId) {
      const moved = [];
      if (!store) return moved;
      for (const part of PARTS) {
        const key = keyFor(userId, matchId, part);
        const value = raw(key);
        if (value === null) continue;
        try {
          store.setItem(`${key}.unreadable`, value);
          remove(key);
          moved.push(key);
        } catch {
          // No room to keep it aside: the record stays where it is, unread.
          failed[part] = true;
        }
      }
      return moved;
    },

    list,
  };
}

/** The store the app uses. Tests build their own with a fake driver. */
export const liveStorage = createLiveStorage();
