// Ported from frontend/src/api/liveWrites.api.js (unchanged).
//
// The console's own write transport.
//
// Every live write the scorer makes goes out through here, in one of two
// shapes: one action at a time with `?view=delta`, or a whole queue in one
// request. Both answer with only what changed — the version, the log entries
// the write touched — rather than the match and its whole log, so an answer
// does not grow with the match.
//
// It is deliberately generic: a queued action already carries the endpoint it
// belongs to and the body it was built with (`lib/liveActions.js`), so there is
// nothing here per action and no second copy of the write list.
//
// Why not `api/matches.api.js`: that file is ported to the mobile app and held
// to it by `npm run drift`, and the mobile app has no console. `liveApi` there
// keeps the console's reads — the control view, starting a match, the display
// cue — and this file keeps its writes. The two sets of paths should become one
// the next time the mobile port is revisited (see PROJECT_STATUS).
import { recordServerTime } from '../lib/serverClock.js';
import { apiClient, unwrap } from './client.js';

// The path each queued action is sent to. The keys are what a descriptor
// carries and what a queued action was saved to the device with, so they are
// the console's own names (`liveApi`'s method names); the values are the
// server's routes, which are also the endpoint names the batch endpoint takes
// (backend live.writes.js). A queue saved by an earlier build still names its
// actions this way, which is why the two are mapped rather than renamed.
export const LIVE_WRITE_PATHS = Object.freeze({
  raid: 'raid',
  raidStart: 'raid-start',
  raidCancel: 'raid-cancel',
  undoLastRaid: 'raid-undo-last',
  nextRaid: 'next-raid',
  event: 'event',
  clock: 'clock',
  extendHalf: 'extend-half',
  lastRaid: 'last-raid',
  tieBreaker: 'tie-breaker',
  tieBreakRaid: 'tie-break-raid',
  halfTime: 'half-time',
  secondHalf: 'second-half',
  end: 'end',
  undo: 'undo',
});

// How many actions one batch may carry (backend live.writes.js MAX_BATCH_ITEMS).
export const MAX_BATCH_ITEMS = 100;

// Both answers carry the server's time, so both tell the live clocks how far
// this device's clock is from the server's — exactly as `timed()` does for the
// reads (api/matches.api.js). A console that is batching its queue is a console
// whose clock most needs the samples.
function sampled(request) {
  const sentAt = Date.now();
  return request().then((data) => {
    if (data?.serverTime) recordServerTime(data.serverTime, sentAt, Date.now());
    return data;
  });
}

const pathFor = (endpoint) => {
  const path = LIVE_WRITE_PATHS[endpoint];
  if (!path) throw new Error(`Unknown live write endpoint: ${endpoint}`);
  return path;
};

export const liveWrites = {
  /** The endpoint names the batch takes, by the console's own name for them. */
  pathFor,

  /**
   * One action, answered with what it changed:
   * `{ version, serverTime, actions, duplicate? }`.
   */
  send: (matchId, endpoint, body) =>
    sampled(() =>
      apiClient
        .post(`/admin/matches/${matchId}/${pathFor(endpoint)}`, body, { params: { view: 'delta' } })
        .then(unwrap),
    ),

  /**
   * A queue in one request. `expectedVersion` is the version the queue was
   * built on; each item carries its own body and no version of its own.
   * Answers `{ version, serverTime, results, actions, stopped }`.
   */
  batch: (matchId, expectedVersion, items) =>
    sampled(() =>
      apiClient
        .post(`/admin/matches/${matchId}/live/batch`, {
          expectedVersion,
          items: items.map(({ endpoint, body }) => ({ endpoint: pathFor(endpoint), body })),
        })
        .then(unwrap),
    ),
};
