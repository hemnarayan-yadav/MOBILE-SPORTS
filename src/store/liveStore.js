// Adapted from frontend/src/store/liveStore.js — the same thin wrapper binding
// one session (`lib/liveSession.js`) to one match, without what only a browser
// tab needs:
//
//   - no tab lock. One app on a phone owns its sessions; another phone or a
//     laptop scoring the same match is met by the server's version check (a
//     409 rebases), exactly as two devices are on the web. In the lock's place
//     stands the device store's first read: a session restores from the device
//     only once AsyncStorage is in memory (`lib/liveStorageDriver.js`), and is
//     'pending' until then.
//   - no display channel: the ground's board listens to the server.
//   - no unload guard. The app going to the background takes the place of
//     `pagehide`: the base waiting out its second is written then.
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { liveWrites } from '../api/liveWrites.api.js';
import { liveApi } from '../api/matches.api.js';
import { liveActions, rollbackPlan, switchRaider } from '../lib/liveActions.js';
import { pickDirectory } from '../lib/liveDirectory.js';
import { createLiveSession } from '../lib/liveSession.js';
import { liveStorage } from '../lib/liveStorage.js';
import { liveStorageDriver } from '../lib/liveStorageDriver.js';
import { AUTH_STATUS, useAuthStore } from './authStore.js';

// One session per match id, with a count of the screens holding it open: a
// remount must not lose a queue that still has actions in it.
const sessions = new Map();

const snapshots = () => [...sessions.values()].map((entry) => entry.session.getSnapshot());

const unsavedWork = () =>
  snapshots().some(({ pending, blocked }) => pending > 0 || Boolean(blocked));

/** Whether anything is still waiting to reach the server. */
export const hasUnsavedLiveWork = unsavedWork;

// Anyone watching the sessions from outside the console. One set of listeners
// for all of them, told on every change to any session.
const workListeners = new Set();

// Told a moment later, once for a burst of changes. A session can change while
// a screen is rendering — the console creates its own during its first render
// (`liveSessionFor`) — and a listener setting React state right there would be
// updating another component in the middle of the console's render.
let workNoticeQueued = false;

const notifyWork = () => {
  if (workNoticeQueued) return;
  workNoticeQueued = true;
  queueMicrotask(() => {
    workNoticeQueued = false;
    for (const listener of workListeners) listener();
  });
};

export function subscribeLiveWork(listener) {
  workListeners.add(listener);
  return () => workListeners.delete(listener);
}

/**
 * What is still owed to the server, across every match this app has open:
 * how many actions, which match to go back to, whether an outbox has stopped,
 * and whether this device can keep the queue at all.
 */
export function liveWorkSummary() {
  let pending = 0;
  let matchId = null;
  let blocked = false;
  let storage = 'ok';
  for (const entry of sessions.values()) {
    const snapshot = entry.session.getSnapshot();
    const work = snapshot.pending > 0 || Boolean(snapshot.blocked);
    pending += snapshot.pending;
    if (snapshot.blocked) blocked = true;
    if (work && !matchId) matchId = entry.matchId;
    if (snapshot.persistence === 'unavailable' && (work || entry.mounts > 0)) {
      storage = 'unavailable';
    }
  }
  return { pending, matchId, blocked, storage };
}

const sameWork = (a, b) =>
  a.pending === b.pending &&
  a.matchId === b.matchId &&
  a.blocked === b.blocked &&
  a.storage === b.storage;

/** The same summary, as a React hook. */
export function useLiveWork() {
  const [work, setWork] = useState(liveWorkSummary);
  useEffect(() => {
    const check = () =>
      setWork((current) => {
        const next = liveWorkSummary();
        return sameWork(current, next) ? current : next;
      });
    check();
    return subscribeLiveWork(check);
  }, []);
  return work;
}

// How often the last confirmed view is really worth writing. Every tap writes
// the queue — that is the point of it — but the base is the whole log, so a
// burst of taps leaves one write behind it rather than one each.
const BASE_WRITE_INTERVAL_MS = 1_000;

// The base writes still waiting out that second, by match.
const pendingBases = new Map();

const flushBases = () => {
  for (const flush of pendingBases.values()) flush();
};

// A phone may never give a backgrounded app another moment, so leaving the
// foreground writes what is waiting.
AppState.addEventListener('change', (state) => {
  if (state !== 'active') flushBases();
});

// The device store, bound to one scorer and one match. Keys carry both, so a
// second scorer on the same phone neither restores nor loses the first's work;
// without a signed-in user there is nothing to key by and nothing is kept.
function storeFor(userId, matchId) {
  if (!userId) return undefined;
  let timer = null;
  let latest = null;
  const flush = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (!latest) return;
    const base = latest;
    latest = null;
    // A session retired in the second this was waiting is not this app's to
    // write for any more.
    const entry = sessions.get(matchId);
    if (entry && entry.session.getSnapshot().ownership !== 'owner') return;
    liveStorage.saveBase(userId, matchId, base);
  };
  pendingBases.set(matchId, flush);
  return {
    status: () => liveStorage.status(),
    saveQueue: (items) => liveStorage.saveQueue(userId, matchId, items),
    saveBase(base) {
      latest = base;
      timer ??= setTimeout(flush, BASE_WRITE_INTERVAL_MS);
      return liveStorage.status();
    },
  };
}

// How long a session with nothing left to do is kept. Navigating away and back
// is a remount: ending the session on the first unmount would read the device
// again for nothing.
const RELEASE_GRACE_MS = 500;

function createEntry(matchId) {
  const userId = useAuthStore.getState().user?.id ?? null;
  const store = storeFor(userId, matchId);
  const entry = {
    matchId,
    userId,
    store,
    mounts: 0,
    releaseTimer: null,
    restored: false,
    session: createLiveSession({
      // The console's writes go out through their own transport
      // (`api/liveWrites.api.js`): one action with `?view=delta`, or a whole
      // queue in one request. Both answer with only what changed.
      send: (item, expectedVersion) =>
        liveWrites.send(matchId, item.endpoint, { ...item.body, expectedVersion }),
      sendBatch: (items, expectedVersion) => liveWrites.batch(matchId, expectedVersion, items),
      fetchControl: () => liveApi.control(matchId),
      store,
      rollbackPlan,
      directoryOf: pickDirectory,
    }),
  };
  sessions.set(matchId, entry);
  entry.session.subscribe(() => {
    notifyWork();
    considerRelease(entry);
  });

  // Nothing is read from the device and nothing is sent until the device's
  // records are in memory. Without a signed-in user nothing is kept, and the
  // session stays as it always was: in memory, the owner from the start.
  if (store) {
    entry.session.setOwnership('pending');
    liveStorageDriver.ready().then(() => becomeOwner(entry));
  }
  notifyWork();
  return entry;
}

function becomeOwner(entry) {
  // Retired, or replaced by a later open of the same match, while the device
  // was being read.
  if (sessions.get(entry.matchId) !== entry) return;
  entry.session.setOwnership('owner');
  restoreOnce(entry);
  notifyWork();
}

// Reads back what the device saved. Nothing read from a device may take the
// console down with it: a record that breaks the restore leaves the session
// exactly as it was, is moved aside (never deleted), and the console goes on as
// if the device had held nothing.
function restoreOnce(entry) {
  if (entry.restored || !entry.store) return;
  entry.restored = true;
  const { userId, matchId } = entry;
  try {
    entry.session.restore({
      base: liveStorage.loadBase(userId, matchId),
      queue: liveStorage.loadQueue(userId, matchId),
    });
  } catch (error) {
    const moved = liveStorage.quarantine(userId, matchId);
    console.warn(
      `KhelScore: the live data saved for match ${matchId} could not be read and was set aside` +
        `${moved.length ? ` (${moved.join(', ')})` : ''}. Starting without it.`,
      error,
    );
  }
}

/**
 * The session for one match, created on the first ask. Safe to call during a
 * render: the device is read in the background and the console shows a
 * skeleton until it is (`snapshot.ownership`).
 *
 * @param {string} [forUser] The account it is wanted for. A session belonging
 *   to anybody else is retired first.
 */
export function liveSessionFor(matchId, forUser = signedIn) {
  const existing = sessions.get(matchId);
  if (existing && existing.userId !== forUser) retire(existing);
  return (sessions.get(matchId) ?? createEntry(matchId)).session;
}

/**
 * Keeps one match's session alive while a screen has it open. Called from an
 * effect; the returned function gives the hold back.
 */
export function holdLiveSession(matchId, forUser = signedIn) {
  liveSessionFor(matchId, forUser);
  const entry = sessions.get(matchId);
  entry.mounts += 1;
  clearTimeout(entry.releaseTimer);
  entry.releaseTimer = null;
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    entry.mounts -= 1;
    considerRelease(entry);
  };
}

// A session ends only when there is nothing left to do with it: no screen open,
// and nothing in the queue. A blocked outbox or one waiting out a retry still
// has work in hand, so it goes on.
function considerRelease(entry) {
  if (sessions.get(entry.matchId) !== entry) {
    clearTimeout(entry.releaseTimer);
    entry.releaseTimer = null;
    return;
  }
  if (entry.mounts > 0 || entry.session.getSnapshot().pending > 0) {
    clearTimeout(entry.releaseTimer);
    entry.releaseTimer = null;
    return;
  }
  if (entry.releaseTimer) return;
  entry.releaseTimer = setTimeout(() => {
    if (entry.mounts > 0 || entry.session.getSnapshot().pending > 0) return;
    if (sessions.get(entry.matchId) !== entry) return;
    endLiveSession(entry.matchId);
  }, RELEASE_GRACE_MS);
}

/**
 * The account a session belongs to has gone — signed out, or swapped for
 * another. The session stops sending and stops writing, its base is written,
 * and nothing on the device is touched: the queue stays under the key of the
 * scorer who made it, so when they sign in again it is restored and sent.
 */
function retire(entry) {
  endLiveSession(entry.matchId);
  entry.session.setOwnership('readonly');
}

// Who the sessions belong to; the moment the account changes, every session
// that is not theirs is retired.
let signedIn = useAuthStore.getState().user?.id ?? null;

useAuthStore.subscribe((state) => {
  const next = state.status === AUTH_STATUS.ANONYMOUS ? null : (state.user?.id ?? null);
  if (next === signedIn) return;
  signedIn = next;
  for (const entry of [...sessions.values()]) if (entry.userId !== next) retire(entry);
});

/**
 * Ends a session: the base it was holding back is written, and the next open
 * starts afresh from the device.
 */
export function endLiveSession(matchId) {
  const entry = sessions.get(matchId);
  pendingBases.get(matchId)?.();
  pendingBases.delete(matchId);
  sessions.delete(matchId);
  if (entry) {
    clearTimeout(entry.releaseTimer);
    entry.releaseTimer = null;
  }
  notifyWork();
}

// The raid the scorer is part-way through marking. It belongs to the screen
// rather than to the outbox — nothing has been queued yet — so it is saved and
// read here, beside the session's own store and keyed the same way.
const draftUser = () => useAuthStore.getState().user?.id ?? null;

// Only a session that has read the device writes or reads its draft.
const draftOwner = (matchId) => {
  const entry = sessions.get(matchId);
  return !entry || entry.session.getSnapshot().ownership === 'owner';
};

export function saveLiveDraft(matchId, draft) {
  const userId = draftUser();
  if (userId && draftOwner(matchId)) liveStorage.saveDraft(userId, matchId, draft);
}

export function loadLiveDraft(matchId) {
  const userId = draftUser();
  return userId && draftOwner(matchId) ? liveStorage.loadDraft(userId, matchId) : null;
}

// Zustand holds only the latest snapshot. The session is the source of truth,
// so a component subscribing late still sees everything that has happened.
export const useLiveStore = create((set) => ({
  matchId: null,
  snapshot: null,
  unsubscribe: null,

  open(matchId) {
    const session = liveSessionFor(matchId);
    set((current) => {
      current.unsubscribe?.();
      return {
        matchId,
        snapshot: session.getSnapshot(),
        unsubscribe: session.subscribe(() => set({ snapshot: session.getSnapshot() })),
      };
    });
    return session;
  },

  close() {
    set((current) => {
      current.unsubscribe?.();
      return { matchId: null, snapshot: null, unsubscribe: null };
    });
  },
}));

/**
 * Subscribes one component to one slice of the session: the slice is compared
 * before a re-render, so a tap that changes the score never repaints a chip it
 * did not touch. `selector` and `isEqual` must be stable (module scope or
 * `useCallback`).
 */
export function useLiveSelector(matchId, selector, isEqual = Object.is) {
  const session = liveSessionFor(matchId);
  const [value, setValue] = useState(() => selector(session.getSnapshot()));
  const current = useRef(value);

  useEffect(() => {
    const check = () => {
      const next = selector(session.getSnapshot());
      if (isEqual(current.current, next)) return;
      current.current = next;
      setValue(next);
    };
    check();
    return session.subscribe(check);
  }, [session, selector, isEqual]);

  return value;
}

/** Shallow equality for a slice that is an array of ids. */
export const sameIds = (a, b) =>
  Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((id, i) => id === b[i]);

// The taps themselves, so a component never builds a request by hand.
export const liveControl = {
  dispatch: (matchId, descriptor) => liveSessionFor(matchId).dispatch(descriptor),
  receive: (matchId, control) => liveSessionFor(matchId).receive(control),
  // A raider switch is two actions in order: take back the raid on the mat,
  // then send the new raider in.
  switchRaider(matchId, raiderId) {
    const session = liveSessionFor(matchId);
    return switchRaider(raiderId).map((descriptor) => session.dispatch(descriptor));
  },
  actions: liveActions,
};
