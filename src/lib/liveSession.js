// Ported from frontend/src/lib/liveSession.js (unchanged).
//
// The scorer's live session: local-first state and a serial outbox.
//
// A plain module with no React and no Zustand in it, so the whole machine can
// be tested without a DOM (`src/tests/liveSession.test.js`); `store/liveStore.js`
// is the thin wrapper the components use.
//
// How it works
// ------------
// Every tap is applied locally first, through the ported engine, and only then
// sent. The screen therefore never waits on the network:
//
//     local state = replay(setup, server actions + pending actions)
//
// so "pending" is never a patch on top of a guess — it is the same replay the
// server will do, over the server's own log plus what has not reached it yet.
// A fresh server state rebases the queue: the pending actions are applied again
// on top of it, and any the new state refuses fall out (with everything queued
// behind them), because they were tapped on a state that no longer exists.
//
// The outbox is strictly serial — one request in flight, in the order the
// scorer tapped — and every item carries its own `clientActionId`, so a retry
// after a lost answer can never apply twice (the server answers `duplicate`).
// `expectedVersion` is always the last version the server confirmed.
//
// Answers:
//   200                     the version moves on, the item is done.
//   200 `duplicate: true`   the server already had it: the same as success.
//   409 LIVE_STATE_CONFLICT read the server's state, rebase, send the item again.
//   422 (a rule refused it) drop that item and every pending item behind it,
//                           and record a rejection for the UI to show.
//   network error/timeout   keep the queue, retry with backoff; nothing blocks.
//
// Durability
// -----------
// The queue and the last server-confirmed view are written to this device
// through an injected `store` (`lib/liveStorage.js`), so a refresh, a closed
// tab or a crash does not lose a tap. `restore()` puts both back: the base
// gives a screen with no network at all, and the queue is rebuilt — a rollback
// gets its `plan` again from its `kind`, because a function cannot be saved —
// and then rebased exactly as a fresh server view would rebase it. Anything the
// server already has is dropped from the queue on the first answer, by the same
// `clientActionId` match as always, so nothing is sent twice. A restored queue
// starts sending at once, without waiting to be handed a server view: with a
// restored version it sends against that (a stale one is answered 409, read
// again, rebased and sent), and with no version at all it asks for the view
// first, on the same backoff, because a write with no `expectedVersion` would
// be refused outright.
//
// Ownership
// ---------
// Only one tab may send and only one tab may write to the device, or two
// screens would be scoring the same match from the same saved queue. Which tab
// that is, is decided outside this module by a Web Lock (`lib/liveLock.js`)
// and handed in through `setOwnership`. A session that is not the owner still
// shows the match — a socket update is applied as always — but it sends
// nothing, queues nothing and writes nothing.
//
// Nothing here ticks: the clocks are timestamps in the state, which the few
// components that show them derive from the one match clock.
import { applyAction, replay } from '../sports/kabaddi/engine.js';
import { serverNow } from './serverClock.js';

// A device time this far ahead of the server is refused there, so the panel
// never stamps one (backend live.service.js `actionTime`).
export const MAX_CLIENT_AHEAD_MS = 5_000;
export const RETRY_DELAYS_MS = Object.freeze([500, 1_000, 2_000, 5_000, 10_000]);

// How many actions one request may carry (the server's own cap, backend
// live.writes.js `MAX_BATCH_ITEMS`). A longer queue goes as several batches,
// one after another.
export const MAX_BATCH_ITEMS = 100;

// The server allows one scorer 240 live writes and 20 queued batches a minute,
// each counted in a one-minute window (backend rateLimiter.js). The console
// keeps its own rolling count a little under the first, and leaves at least
// this long between batches — ~17 a minute — so a queue draining in batches
// cannot reach either cap. The gap is what the big display waits for in the
// worst case; a single tap is never delayed by it.
export const BATCH_GAP_MS = 3_500;
const REQUEST_BUDGET = 200;
const BUDGET_WINDOW_MS = 60_000;

// Being rate limited is not a failed send: the server is telling the console to
// come back later, so it waits far longer than it does for a dropped
// connection, and with a little jitter so two consoles do not come back in
// step. (The server does say `Retry-After`, but the browser cannot read it —
// the API does not expose it through CORS. See PROJECT_STATUS, known gaps.)
export const RATE_LIMIT_DELAYS_MS = Object.freeze([2_000, 4_000, 8_000, 16_000, 30_000]);
const RATE_LIMIT_JITTER = 0.25;

// How an answer is read. Anything not listed here — 401, 403, 404, or a bug in
// the panel itself (a TypeError from this module) — stops the outbox rather
// than retrying forever or throwing the queue away: the queue is kept untouched
// and `blocked` says why, so the UI can show it and the scorer loses nothing.
const isConflict = (error) => error?.code === 'LIVE_STATE_CONFLICT' || error?.status === 409;
// A rule or the request schema refused it: sending it again would be refused
// again, so it leaves the queue.
const isRejection = (error) => error?.status === 422 || error?.status === 400;
// Every failure the API client hands over carries a numeric status: 0 when no
// answer arrived at all. Anything without one is a fault in this code, not an
// answer, and is never retried.
const isApiError = (error) => typeof error?.status === 'number';
/**
 * The connection rather than an answer: nothing arrived, it timed out, or the
 * server fell over on its own account. The console treats these as "not yet" —
 * it goes on showing what this device has — while a 401, 403 or 404 is an
 * answer the scorer has to see.
 */
export const isOffline = (error) =>
  error?.status === 0 || error?.status === 408 || (error?.status >= 500 && error?.status < 600);
// Too many writes in a minute. Worth trying again, but on a far longer wait of
// its own, and never shown as "offline": nothing is wrong with the connection.
const isRateLimited = (error) => error?.status === 429;
// Worth trying again on the ordinary backoff.
const isRetryable = (error) => isApiError(error) && isOffline(error);
const MAX_CONFLICTS_BEFORE_BACKOFF = 5;

const lastActionTime = (actions) => {
  const last = actions.at(-1);
  return last ? new Date(last.at).getTime() : 0;
};

// crypto.randomUUID is unavailable on an insecure origin (a laptop reaching the
// panel by LAN address), where the ids still have to be real UUIDs for the API.
function newActionId() {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return uuid;
  const bytes = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const defaultSchedule = (ms, run) => setTimeout(run, ms);

// A session with nowhere to save: everything works as it always did, in memory,
// and the snapshot says so.
const NO_STORE = Object.freeze({
  saveQueue: () => 'unavailable',
  saveBase: () => 'unavailable',
  status: () => 'unavailable',
});

/**
 * @param {object} options
 * @param {(item: object, expectedVersion: number|null) => Promise<object>} options.send
 *   Sends one queued action; resolves with the control view the API answered.
 * @param {() => Promise<object>} options.fetchControl Re-reads the server's control view.
 * @param {() => number} [options.now] Server-corrected clock, replaceable in tests.
 * @param {(ms: number, run: () => void) => void} [options.schedule] Retry timer, likewise.
 * @param {{saveQueue: Function, saveBase: Function, status: Function}} [options.store]
 *   Where the queue and the last confirmed view are kept for the next load.
 * @param {(kind: string) => Function|null} [options.rollbackPlan]
 *   Rebuilds a restored rollback's plan from its kind (`lib/liveActions.js`).
 * @param {(control: object) => object|null} [options.directoryOf]
 *   The part of the server's view the screen needs saved with the base — the
 *   names and jerseys a replayed log cannot supply.
 * @param {(items: object[], expectedVersion: number) => Promise<object>} [options.sendBatch]
 *   Sends a whole queue in one request (`api/liveWrites.api.js`). Without it
 *   the outbox sends one action at a time, as it always did.
 * @param {() => number} [options.random] The jitter source, fixed in tests.
 */
export function createLiveSession({
  send,
  fetchControl,
  now = serverNow,
  schedule = defaultSchedule,
  store = NO_STORE,
  rollbackPlan = () => null,
  directoryOf = () => null,
  sendBatch = null,
  random = Math.random,
}) {
  let setup = null;
  let serverActions = [];
  let serverState = null;
  let version = null;
  let queue = [];
  // The local view: the server's log and state with the queue applied on top.
  let local = { state: null, actions: [] };
  let sending = false;
  let rejection = null;
  let blocked = null;
  let retries = 0;
  // Conflicts in a row that made no progress: another device is writing at the
  // same time, so the panel stops asking as fast as it can.
  let conflicts = 0;
  // Rate limits in a row, counted separately from the failures above: a longer
  // wait, and not something the scorer is told about as a connection problem.
  let rateLimited = 0;
  // When the requests inside the budget window were made, and when the last
  // batch went, so neither of the server's two caps is ever approached.
  let requests = [];
  let lastBatchAt = 0;
  // True while the outbox is doing nothing on purpose: waiting out the gap
  // between batches, or for room in the request budget. Not a failure, and
  // nothing the scorer is told about — the pending count already says it.
  let holding = false;
  let snapshot = null;
  // The names and jerseys the screen shows, as last seen from the server and as
  // saved with the base: a replayed log holds player ids and nothing else.
  let directory = null;
  // When the server last answered anything, and whether it has answered at all
  // since this session was restored from the device.
  let lastSyncedAt = null;
  let confirmed = false;
  // The queue as it was last written to the device, by reference: a tap, a
  // confirmation and a drop each change the array, while `sending` toggles do
  // not, so this is all it takes to write exactly when there is something new.
  let persistedQueue = queue;
  // Whether this tab is the one scoring. 'owner' by default: a session with
  // nobody managing a lock for it — a test, or a browser with no Locks API —
  // works exactly as it always did.
  let ownership = 'owner';
  const listeners = new Set();

  // The owner sends, queues and writes to the device. Nobody else does any of
  // the three, so a tab that has lost the lock cannot touch the saved queue it
  // no longer owns.
  const writable = () => ownership === 'owner';

  function changed() {
    snapshot = null;
    // Not the owner: `persistedQueue` is deliberately left where it is, so
    // whatever has built up is written by the first `changed()` after the lock
    // is granted.
    if (writable() && queue !== persistedQueue) {
      persistedQueue = queue;
      store.saveQueue(queue.map(persisted));
    }
    for (const listener of listeners) listener();
  }

  // What a queued item looks like on the device: no closures, and the action's
  // time as an ISO string. Its `plan` is rebuilt from `kind` on the way back.
  const persisted = (item) => ({
    clientActionId: item.clientActionId,
    kind: item.kind,
    endpoint: item.endpoint,
    body: item.body,
    action: { ...item.action, at: new Date(item.action.at).toISOString() },
  });

  // One queued action, built either by a tap (`dispatch`), which hands in the
  // plan from the registry, or by a restore, which has only the kind to look it
  // up by — a function cannot be saved to a device.
  function queued({ clientActionId, kind, action, endpoint, body, plan = rollbackPlan(kind) }) {
    return {
      clientActionId,
      kind,
      action,
      endpoint,
      body,
      // A rollback rewrites the log; everything else appends to it.
      rewrites: Boolean(plan),
      plan: plan
        ? (log) => plan(setup, log, replay(setup, log), action.at)
        : (log) => [...log, { ...action, seq: log.length + 1 }],
    };
  }

  function getSnapshot() {
    snapshot ??= {
      state: local.state,
      actions: local.actions,
      setup,
      version,
      pending: queue.length,
      sending,
      // True while the queue is held by a network failure rather than by work.
      waiting: retries > 0,
      rejection,
      // Set when the outbox has stopped and needs the scorer or a resync:
      // { status, code, message }. The queue is still intact behind it.
      blocked,
      // The names the screen needs, which a replayed log cannot supply: from
      // the server's view, or from what was saved with the base.
      directory,
      // When the server last answered, as an ISO string — restored from the
      // base, so a reload with no network can still say how old the screen is.
      lastSyncedAt,
      // True while what is on screen came from this device and the server has
      // not answered since. The console says so in a line of its own.
      fromStorage: Boolean(local.state) && !confirmed,
      // 'ok', or 'unavailable' on a device that cannot keep the queue.
      persistence: store.status(),
      // 'owner' | 'pending' (waiting to hear about the lock) | 'blocked'
      // (another tab is scoring this match) | 'readonly' (another tab took it
      // over). The console shows the last three instead of itself.
      ownership,
    };
    return snapshot;
  }

  function reject(item, error, droppedCount, extra) {
    rejection = {
      clientActionId: item.clientActionId,
      type: item.action.type,
      code: error?.code ?? 'UNKNOWN',
      message: error?.message,
      droppedCount,
      ...extra,
    };
  }

  // Lays the queue over the server's state again. An ordinary action is applied
  // to the state already in hand — a tap costs the same in the 400th minute as
  // in the first — while a rollback rewrites the log and is replayed. The first
  // action the state refuses ends the queue: it and everything behind it were
  // tapped on a state that never reached the server.
  function rebase() {
    // A queue restored before any server view has arrived has nothing to lay
    // itself over yet. It waits, untouched, for the first answer.
    if (!setup) {
      local = { state: null, actions: [] };
      return;
    }
    let state = serverState;
    let actions = serverActions;
    const kept = [];

    for (const item of queue) {
      try {
        if (item.rewrites) {
          actions = item.plan(actions);
          state = replay(setup, actions);
        } else {
          const action = { ...item.action, seq: actions.length + 1 };
          state = applyAction(state, action, setup);
          actions = [...actions, action];
        }
        kept.push(item);
      } catch (error) {
        reject(item, error, queue.length - kept.length, { rebased: true });
        break;
      }
    }

    // The same array when nothing fell out, so a rebase that changed nothing
    // does not rewrite the device's copy.
    queue = kept.length === queue.length ? queue : kept;
    local = { state, actions };
  }

  // Server time for an action. The floor wins: an action is never stamped before
  // the one it follows, or the local clock arithmetic would run backwards. When
  // that floor is further ahead than the server accepts — a device clock behind
  // the server — no device time is sent at all and the server stamps its own,
  // rather than sending one it would refuse anyway.
  function stampAt() {
    const at = Math.max(now(), lastActionTime(local.actions));
    return { at: new Date(at), trusted: at <= now() + MAX_CLIENT_AHEAD_MS };
  }

  /**
   * The items the server's log already holds, taken out. An undo is recognised
   * by the id the server stamped on the action it took back. The same array is
   * returned when nothing was dropped, so a caller can tell.
   */
  function dropApplied(items) {
    if (items.length === 0 || serverActions.length === 0) return items;
    const applied = new Set(
      serverActions.flatMap((action) =>
        [action.clientActionId, action.undoClientActionId].filter(Boolean),
      ),
    );
    const kept = items.filter((item) => !applied.has(item.clientActionId));
    return kept.length === items.length ? items : kept;
  }

  // A whole control view — the first load, a socket update, a resync — as
  // against the light answer a write gives now. Told apart by what is in it,
  // so a server that ignores `?view=delta` is still understood.
  const isControlView = (answer) => Boolean(answer?.setup || answer?.live);

  // The log with the entries an answer changed put back into it, by `seq`: an
  // appended action, an action marked undone, one a rollback restored. Doing it
  // by key rather than by position is what makes the same answer twice, or two
  // answers out of order, land in the same place.
  function upsertActions(log, actions) {
    if (!actions?.length) return log;
    const merged = new Map(log.map((action) => [action.seq, action]));
    for (const action of actions) merged.set(action.seq, action);
    return [...merged.values()].sort((a, b) => a.seq - b.seq);
  }

  // The log a replay may be run on: every sequence number from 1, with nothing
  // missing. A hole means an answer went astray, and replaying around it would
  // put a wrong score on the screen.
  const contiguous = (log) => log.every((action, index) => action.seq === index + 1);
  const lastSeq = (log) => log.at(-1)?.seq ?? 0;

  /**
   * Takes in the light answer a write gives: the new version and only the log
   * entries it changed.
   *
   * Refuses — and says so — anything it cannot trust: a version behind the one
   * already held (a straggler), a version that is not what this write should
   * have produced, or a merge that leaves a hole in the log. The caller then
   * reads the whole state again rather than replaying something incomplete.
   *
   * @param {number} [expected] The version this answer must carry.
   * @returns {boolean} whether the answer was taken.
   */
  function applyDelta(answer, expected) {
    const incoming = answer?.version;
    if (typeof incoming !== 'number' || incoming < version) return false;
    if (expected !== undefined && incoming !== expected) return false;
    const merged = upsertActions(serverActions, answer.actions);
    if (!contiguous(merged)) return false;

    try {
      // Almost every answer only adds to the end of the log, and the state for
      // that is the one already in hand with those few actions applied to it —
      // the same arithmetic `rebase` does for a tap. It matters: `replay` folds
      // the whole log and each step clones a state that grows with it, so
      // refolding costs more and more as the match goes on (measured: 0.84 s at
      // a thousand actions, 7.4 s at three thousand). Only an answer that
      // changes an entry already held — a rollback marking actions undone —
      // needs the fold.
      const grown = answer.actions.filter((action) => action.seq > lastSeq(serverActions));
      const appendsOnly =
        serverState !== null &&
        grown.length === answer.actions.length &&
        grown.every((action) => !action.undone);
      serverState = setup
        ? appendsOnly
          ? grown
              .slice()
              .sort((a, b) => a.seq - b.seq)
              .reduce((state, action) => applyAction(state, action, setup), serverState)
          : replay(setup, merged)
        : null;
    } catch {
      // An entry this build cannot apply. Rather than stopping the console,
      // the whole state is read again (the caller's fallback).
      return false;
    }

    confirmed = true;
    lastSyncedAt = new Date(now()).toISOString();
    version = incoming;
    serverActions = merged;
    queue = dropApplied(queue);
    rebase();
    if (setup && writable()) store.saveBase({ setup, serverActions, version, directory });
    return true;
  }

  /**
   * An answer of either shape, taken in. A full view is always taken; a delta
   * only when it adds up.
   *
   * @returns {'merged'|'empty'|'refused'} what happened: the log moved, the
   *   answer held nothing to move it with, or it could not be trusted and the
   *   caller must read the whole state again.
   */
  function absorb(answer, expected) {
    // An answer with nothing in it changes nothing — and nothing is wrong: the
    // write was accepted, and the version it moved is learnt from the next one
    // (or from the conflict it answers with).
    if (!answer) return 'empty';
    if (isControlView(answer)) {
      applyControl(answer);
      return 'merged';
    }
    return applyDelta(answer, expected) ? 'merged' : 'refused';
  }

  /**
   * The whole control view, taken in.
   *
   * @param {{replace?: boolean}} [options] `replace` is for the read that
   *   follows an answer the session refused: the version it is holding came
   *   from something it has decided not to trust, so the server's view stands
   *   whatever the two versions say.
   */
  function applyControl(control, { replace = false } = {}) {
    if (!control) return;
    // The server answered, whatever the answer said: the screen is no longer
    // this device's own copy.
    confirmed = true;
    lastSyncedAt = new Date(now()).toISOString();
    // A view older than the version already confirmed is a straggler — a cached
    // read answered late, or a socket event overtaken by this panel's own
    // writes. Taking it would roll the screen backwards.
    const incoming = control.live?.version;
    if (!replace && typeof incoming === 'number' && typeof version === 'number' && incoming < version)
      return;
    setup = control.setup ?? setup;
    version = incoming ?? version;
    directory = directoryOf(control) ?? directory;
    if (control.actions) {
      serverActions = control.actions;
      serverState = setup ? replay(setup, serverActions) : null;
    }
    // Anything the server has logged is no longer pending — a retry whose first
    // answer was lost lands here.
    queue = dropApplied(queue);
    rebase();
    // The view the next load starts from. Written through the store, which
    // decides how often it is really worth writing.
    if (setup && writable()) store.saveBase({ setup, serverActions, version, directory });
  }

  // How long before the next request may go out: the gap a batch leaves behind
  // the last one, or the wait for the oldest request to fall out of the budget
  // window. Zero when it may go now.
  function waitFor(batching) {
    const at = now();
    requests = requests.filter((sentAt) => at - sentAt < BUDGET_WINDOW_MS);
    if (requests.length >= REQUEST_BUDGET) return BUDGET_WINDOW_MS - (at - requests[0]);
    return batching ? Math.max(0, BATCH_GAP_MS - (at - lastBatchAt)) : 0;
  }

  // Another device wrote first. Take the server's state — the queue is rebased
  // onto it — and send again with the same ids, which the server accepts at the
  // version it answered. Two devices scoring at once could otherwise spin here,
  // so a run of conflicts starts backing off like any other failure.
  async function resyncAfterConflict() {
    const before = version;
    try {
      applyControl(await fetchControl());
      conflicts = version === before ? conflicts + 1 : 0;
      retries = conflicts > MAX_CONFLICTS_BEFORE_BACKOFF ? retries + 1 : 0;
    } catch {
      retries += 1;
    }
  }

  // An item the server refused: it and everything queued behind it never
  // happened, because they were tapped on a state the server never had.
  function dropFrom(item, error) {
    const index = Math.max(queue.indexOf(item), 0);
    reject(item, error, queue.length - index);
    queue = queue.slice(0, index);
    rebase();
    retries = 0;
    conflicts = 0;
  }

  // What a failure does to the outbox, wherever it came from: the answer to one
  // action, the answer to a batch's stopped item, or the request itself.
  function handleFailure(item, error) {
    if (isConflict(error)) return resyncAfterConflict();
    if (isRejection(error)) {
      dropFrom(item, error);
      return undefined;
    }
    if (isRateLimited(error)) {
      rateLimited += 1;
      return undefined;
    }
    if (isRetryable(error)) {
      // Offline, a timeout, a server that is down: keep the queue and wait.
      retries += 1;
      return undefined;
    }
    // Not something sending again can fix — a session that is no longer allowed
    // to score, a match that is gone, or a bug here. The queue is left exactly
    // as it is and the outbox waits to be told to go on.
    blocked = {
      status: error?.status ?? 0,
      code: error?.code ?? error?.name ?? 'UNKNOWN',
      message: error?.message,
    };
    return undefined;
  }

  // One action, sent on its own: the shortest path there is, because this is
  // what normal scoring looks like. A repeat the server already has is an
  // answer, not a failure — it says so and the version has not moved.
  async function sendOne() {
    const item = queue[0];
    const answer = await send(item, version);
    const expected = answer?.duplicate ? undefined : version + 1;
    // The answer is taken in first, and only then does the tap leave the queue:
    // a read that fails on the way takes this path out through the catch, with
    // the tap still queued and still on the screen, rather than losing it.
    const taken = absorb(answer, expected);
    if (taken === 'refused') applyControl(await fetchControl(), { replace: true });
    // Usually it has already gone, dropped by its own id as the answer was
    // merged (`dropApplied`); an answer that carried nothing to merge leaves it
    // here, and it is done either way.
    queue = queue.filter((queued) => queued !== item);
    // The screen is the log with what is left of the queue on it. An answer
    // that moved the log is laid out again now the tap has gone from it; one
    // that taught the session nothing is not, because re-deriving from a log
    // that did not move would drop everything queued behind this tap.
    if (taken !== 'empty') rebase();
    retries = 0;
    conflicts = 0;
    rateLimited = 0;
  }

  // The queue in one request. What comes back says what each item did and where
  // it stopped if it did: everything the server took is dropped from the queue
  // in the same step as the merge, so the device's copy shrinks exactly once.
  async function sendQueue() {
    const items = queue.slice(0, MAX_BATCH_ITEMS);
    lastBatchAt = now();
    // The transport takes each item's `endpoint` and `body` and nothing else
    // (`api/liveWrites.api.js`); the rest of a queued item never leaves here.
    const answer = await sendBatch(items, version);
    const results = answer?.results ?? [];
    const stopped = answer?.stopped ?? null;
    const conflicted = stopped?.status === 409;
    // Every applied item moved the version by one, and so did each of the
    // duplicates the queue began with — they moved it when they were first
    // applied, which is why the server counts them before checking.
    const applied = results.filter((result) => result.status === 'applied').length;
    const first = results.findIndex((result) => result.status === 'applied');
    const leading = first === -1 ? results.length : first;
    // Nothing leaves the queue until the answer has been taken in — by the
    // merge, or by the read that stands in for it. `results[i]` is `items[i]`,
    // but what empties the queue is the log itself (`dropApplied`, by id), so a
    // conflict whose re-read then fails leaves every tap on the screen and in
    // the queue; they go again, and the server answers them as duplicates.
    if (!conflicted && absorb(answer, version + leading + applied) === 'refused') {
      applyControl(await fetchControl(), { replace: true });
    }

    if (!stopped) {
      retries = 0;
      conflicts = 0;
      rateLimited = 0;
      return;
    }
    if (conflicted) {
      await resyncAfterConflict();
      return;
    }
    // The item that stopped the batch is the head of what is left, and it is
    // answered exactly as it would have been on its own.
    handleFailure(queue[0], {
      status: stopped.status,
      code: stopped.code,
      message: stopped.message,
      details: stopped.details,
    });
  }

  async function pump() {
    if (sending || blocked || queue.length === 0) return;
    // Another tab is the one sending this match's queue.
    if (!writable()) return;
    // A queue restored from this device, before any server view has arrived,
    // has no confirmed version to send against. A write carrying a null
    // `expectedVersion` would be refused as a bad request — and a refusal drops
    // the queue — so the view is asked for first, on the same backoff.
    if (typeof version !== 'number') {
      await catchUp();
      return;
    }
    // One action goes on its own, however it got there; two or more go
    // together. A tap during normal scoring is therefore never held up by the
    // gap a batch leaves — it is only a queue that waits.
    const batching = queue.length > 1 && Boolean(sendBatch);
    const wait = waitFor(batching);
    if (wait > 0) {
      holding = true;
      schedule(wait, () => {
        holding = false;
        pump();
      });
      return;
    }
    holding = false;

    sending = true;
    requests.push(now());
    changed();
    try {
      if (batching) await sendQueue();
      else await sendOne();
    } catch (error) {
      await handleFailure(queue[0], error);
    } finally {
      sending = false;
      changed();
    }

    schedulePump();
  }

  // Keeps the outbox going: straight on when the last attempt made progress,
  // on the wait it earned when it did not.
  function schedulePump() {
    if (blocked || queue.length === 0) return;
    const delay = nextDelay();
    if (delay === 0) {
      pump();
      return;
    }
    schedule(delay, () => pump());
  }

  function nextDelay() {
    if (rateLimited > 0) {
      const base = RATE_LIMIT_DELAYS_MS[Math.min(rateLimited - 1, RATE_LIMIT_DELAYS_MS.length - 1)];
      return Math.round(base * (1 + random() * RATE_LIMIT_JITTER));
    }
    if (retries > 0) return RETRY_DELAYS_MS[Math.min(retries - 1, RETRY_DELAYS_MS.length - 1)];
    return 0;
  }

  // Asks for the server's view, so a queue restored from this device has a
  // version to send against. Every failure is treated exactly as a failed send
  // is: the queue is kept, and it waits.
  async function catchUp() {
    sending = true;
    requests.push(now());
    changed();
    try {
      applyControl(await fetchControl());
      // A view that carried no version leaves nothing to send against either,
      // so it waits rather than asking again at once.
      if (typeof version === 'number') {
        retries = 0;
        conflicts = 0;
        rateLimited = 0;
      } else {
        retries += 1;
      }
    } catch (error) {
      if (isRateLimited(error)) rateLimited += 1;
      else if (isRetryable(error)) retries += 1;
      else {
        blocked = {
          status: error?.status ?? 0,
          code: error?.code ?? error?.name ?? 'UNKNOWN',
          message: error?.message,
        };
      }
    } finally {
      sending = false;
      changed();
    }
    schedulePump();
  }

  return {
    /**
     * The server's control view: the first load, a socket update or a resync.
     * A fresh view also clears a block — whatever the panel was told, the
     * answer that just arrived proves the session works again.
     */
    receive(control) {
      blocked = null;
      conflicts = 0;
      applyControl(control);
      changed();
      pump();
    },

    /**
     * Puts back what this device saved: the last server-confirmed view and the
     * queue that had not reached the server. Called once, when the session is
     * created, before anything is fetched — so the screen can be drawn with no
     * network at all. The queue is rebased on the restored view exactly as it
     * is after a conflict, and the first server answer then drops whatever the
     * server already has.
     *
     * @param {{base?: object, queue?: object[]}} saved
     */
    restore({ base, queue: saved } = {}) {
      // Reading a device is the one place a session can be handed something it
      // did not build itself, so a throw must leave it exactly as it was —
      // half a restored match is worse than none.
      const before = {
        setup,
        serverActions,
        serverState,
        version,
        queue,
        persistedQueue,
        local,
        directory,
        lastSyncedAt,
      };
      try {
        // The lock is answered asynchronously, so the server's own view may
        // already have arrived by the time the device is read. It is the fresher
        // of the two by definition, and taking the base over it would roll the
        // screen backwards and throw away the log that was fetched.
        if (base && !confirmed) {
          setup = base.setup ?? null;
          serverActions = base.serverActions ?? [];
          version = base.version ?? null;
          directory = base.directory ?? null;
          serverState = setup ? replay(setup, serverActions) : null;
          lastSyncedAt = base.savedAt ?? null;
        }
        // The device's queue is the queue, including when it is empty: a tab
        // that lost the lock and has taken it back must not send again what
        // the other tab sent while it held it.
        const adopted = saved?.length ? saved.map(queued) : [];
        // Whatever the server's view already holds is not pending any more.
        // Waiting for "the first answer drops it" would be waiting for an
        // answer that has already been given, and the item would be sent again.
        queue = dropApplied(adopted);
        // What the device holds is the untrimmed queue, so a trim is something
        // new to write; otherwise nothing has been written that was not just
        // read.
        persistedQueue = adopted;
        rebase();
        changed();
        // What was restored is sent without waiting for a tap or a server view:
        // the match may have been waiting for this device to come back.
        pump();
        return getSnapshot();
      } catch (error) {
        ({
          setup,
          serverActions,
          serverState,
          version,
          queue,
          persistedQueue,
          local,
          directory,
          lastSyncedAt,
        } = before);
        changed();
        throw error;
      }
    },

    /**
     * Which tab this is: 'owner', 'pending', 'blocked' or 'readonly'
     * (`lib/liveLock.js`). Everything that writes — the outbox, the queue on
     * the device, the saved view — waits for 'owner'.
     */
    setOwnership(next) {
      if (ownership === next) return;
      ownership = next;
      changed();
      pump();
    },

    /** "Try again", after a block the scorer has seen. */
    retryNow() {
      blocked = null;
      retries = 0;
      conflicts = 0;
      changed();
      pump();
    },

    /**
     * Queues one action: applied locally at once, sent in its turn.
     * `plan(setup, actions, state, at)` builds the local log for the writes that
     * do more than append (undo and the two raid rollbacks); everything else
     * appends. `kind` is what the same plan is found again by after a restore.
     * A tap the engine itself refuses is never queued.
     *
     * @returns {{ accepted: boolean, clientActionId?: string, error?: Error,
     *            readOnly?: boolean }}
     */
    dispatch({ kind, type, payload = {}, endpoint, body = {}, plan }) {
      // A tab that does not own the queue records nothing: the console shows a
      // notice instead of itself, and this is the backstop behind it.
      if (!writable()) return { accepted: false, readOnly: true };
      const { at, trusted } = stampAt();
      const clientActionId = newActionId();
      const action = { seq: local.actions.length + 1, type, payload, at, undone: false, clientActionId };
      const item = queued({
        clientActionId,
        kind,
        action,
        endpoint,
        body: { ...body, clientActionId, ...(trusted && { clientAt: at.toISOString() }) },
        plan,
      });

      try {
        // The refusal the server would answer with, without the round trip —
        // and without replaying the match: an ordinary action is applied to the
        // state the panel is already showing.
        const actions = item.rewrites ? item.plan(local.actions) : null;
        local = actions
          ? { state: replay(setup, actions), actions }
          : { state: applyAction(local.state, action, setup), actions: [...local.actions, action] };
      } catch (error) {
        reject(item, error, 0, { local: true });
        changed();
        return { accepted: false, error };
      }

      queue = [...queue, item];
      changed();
      pump();
      return { accepted: true, clientActionId };
    },

    /** The UI shows a rejection once and clears it. */
    clearRejection() {
      rejection = null;
      changed();
    },

    getSnapshot,

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /**
     * Test seam: resolves once the outbox has stopped doing work — the queue is
     * empty, or it is waiting on a retry, or it is blocked.
     */
    async settled() {
      while (
        sending ||
        (queue.length > 0 && !holding && retries === 0 && rateLimited === 0 && !blocked)
      ) {
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      return getSnapshot();
    },
  };
}
