// Ported from frontend/src/tests/helpers/liveServer.js (unchanged).
//
// The live-control API as a fake server, shared by the suites that exercise the
// scorer's session (`liveSession.test.js`, `livePersistence.test.js`,
// `liveOwnership.test.js`, `liveBatch.test.js`).
//
// It behaves like the real one — one version per write, a `clientActionId`
// answered as a duplicate, a stale version refused with 409, a rule violation
// with 422 — so the tests exercise the session's real handling rather than a
// mock's idea of it.
//
// It answers in all three shapes the real one does, and the two light ones are
// written from the backend's own rules (backend live.service.js):
//
//   send        the whole control view, as every write answered before Slice 3a
//   sendDelta   `?view=delta`: { version, serverTime, actions } and nothing else
//   batch       a queue in one request: { version, serverTime, results,
//               actions, stopped }
//
// `actions` in the light answers is the log entries the write *changed* —
// appended, marked undone, restored — which is what the console upserts by
// `seq`. A batch's `results[i]` is `items[i]`, the list stops at the item that
// failed, and the version check is the backend's: the server must be exactly as
// many versions ahead as the queue's leading run of already-known items.
import fixture from '../fixtures/kabaddiGoldenLogs.json';
import { replay } from '../../sports/kabaddi/engine.js';
import { planUndoLastRaid } from '../../sports/kabaddi/rollback.js';

// The snapshot with every official rule module on (raid delay, the running
// clock a raid start needs), so the session is tested against the strictest
// rules the engine has.
export const { setup } = fixture.scenarios[1];
export const raiderOf = (side, index = 0) => setup.teams[side].starting[index];

export const START_MS = Date.UTC(2026, 9, 12, 10, 0, 0);

const lastAt = (actions) => (actions.length ? new Date(actions.at(-1).at).getTime() : 0);

export function fakeServer({ clock }) {
  let actions = [];
  let version = 0;
  const view = (extra) => ({
    live: { version },
    actions: actions.map((action) => ({ ...action })),
    setup,
    ...extra,
  });

  // The log surgery the server does for the three writes that take something
  // back. `undo` is written out here rather than imported, so the ported
  // planner is checked against a second implementation; the two raid rollbacks
  // use the ported ones, whose parity with the backend is held by `npm run drift`.
  // The server's own clock: it never goes backwards, whatever a device's does.
  const serverTime = () => new Date(Math.max(clock.ms, lastAt(actions)));
  function plan(item) {
    const at = serverTime();
    if (item.endpoint === 'undo') {
      const index = actions.findLastIndex((action) => !action.undone);
      if (index < 0) throw { status: 422, code: 'NOTHING_TO_UNDO' };
      const restore = new Set(actions[index].payload?.undoneSeqs ?? []);
      return actions.map((action, i) => {
        if (i === index) return { ...action, undone: true, undoClientActionId: item.clientActionId };
        if (restore.has(action.seq)) return { ...action, undone: false };
        return action;
      });
    }
    const state = replay(setup, actions);
    const stamp = (log) => [
      ...log.slice(0, -1),
      { ...log.at(-1), clientActionId: item.clientActionId },
    ];
    if (item.endpoint === 'undoLastRaid') return stamp(planUndoLastRaid(setup, actions, state, at).actions);
    return [
      ...actions,
      { ...item.action, seq: actions.length + 1, at, clientActionId: item.clientActionId },
    ];
  }

  // The action a `clientActionId` is responsible for, and the sequence numbers
  // it is answerable for — its own, and any a rollback took out.
  const logged = (clientActionId) =>
    clientActionId
      ? actions.find(
          (action) =>
            action.clientActionId === clientActionId ||
            action.undoClientActionId === clientActionId,
        ) ?? null
      : null;
  const known = (clientActionId) => Boolean(logged(clientActionId));
  const touched = (clientActionId) => {
    const action = logged(clientActionId);
    return action ? [action.seq, ...(action.payload?.undoneSeqs ?? [])] : [];
  };
  const idOf = (item) => item.clientActionId ?? item.body?.clientActionId ?? null;

  const server = {
    sent: [],
    bodies: [],
    // The queues this server was sent, by the ids they carried.
    batches: [],
    get version() {
      return version;
    },
    get actions() {
      return actions;
    },
    state: () => replay(setup, actions),
    view,
    offline: false,
    // Whatever the next answers should fail with, set by a test.
    fail: null,
    // The one queued action this server refuses when its turn comes, by id: a
    // rule the panel's own engine let through and the server did not, which is
    // what a batch's `stopped` reports with a 422.
    refuseId: null,
    async send(item, expectedVersion) {
      server.sent.push(item.clientActionId);
      server.bodies.push(item.body);
      await Promise.resolve(); // an answer never arrives in the same tick
      if (server.offline) throw { status: 0, code: 'NETWORK_ERROR' };
      if (server.fail) throw server.fail;

      const already = actions.some(
        (action) =>
          action.clientActionId === item.clientActionId ||
          action.undoClientActionId === item.clientActionId,
      );
      if (already) return view({ duplicate: true });
      if (expectedVersion !== version) {
        throw { status: 409, code: 'LIVE_STATE_CONFLICT', currentVersion: version };
      }

      let next;
      try {
        next = plan(item);
        replay(setup, next); // the engine refuses the same things the server would
      } catch (error) {
        throw error.status ? error : { status: 422, code: error.code, message: error.message };
      }
      actions = next;
      version += 1;
      return view();
    },
    async fetchControl() {
      await Promise.resolve();
      if (server.offline) throw { status: 0, code: 'NETWORK_ERROR' };
      return view();
    },
    // The log entries one write changed, as the backend works them out: by
    // comparing the log as it was with the log as it is, plus any sequence
    // numbers the caller asks for (what a skipped duplicate did the first time).
    changedSince(before, alsoSeqs = new Set()) {
      const was = new Map(before.map((action) => [action.seq, JSON.stringify(action)]));
      return actions
        .filter((action) => alsoSeqs.has(action.seq) || was.get(action.seq) !== JSON.stringify(action))
        .map((action) => ({ ...action }))
        .sort((a, b) => a.seq - b.seq);
    },

    // One write, answered with only what it changed (`?view=delta`).
    async sendDelta(item, expectedVersion) {
      const before = actions;
      const view = await server.send(item, expectedVersion);
      if (!view.duplicate) {
        return { version, serverTime: serverTime().toISOString(), actions: server.changedSince(before) };
      }
      // A repeat is told what its id did the first time, and the version has
      // not moved.
      return {
        version,
        serverTime: serverTime().toISOString(),
        actions: server.changedSince(actions, new Set(touched(item.clientActionId))),
        duplicate: true,
      };
    },

    // A queue in one request, by the backend's rules (live.service.js runBatch).
    async batch(items, expectedVersion) {
      server.batches.push(items.map((item) => item.clientActionId ?? item.body?.clientActionId));
      await Promise.resolve();
      if (server.offline) throw { status: 0, code: 'NETWORK_ERROR' };
      if (server.fail) throw server.fail;

      const before = actions;
      const results = [];
      const alsoSeqs = new Set();
      const answer = (stopped) => ({
        version,
        serverTime: serverTime().toISOString(),
        results,
        actions: server.changedSince(before, alsoSeqs),
        stopped,
      });
      const skip = (item) => {
        const id = idOf(item);
        for (const seq of touched(id)) alsoSeqs.add(seq);
        results.push({ clientActionId: id, status: 'duplicate' });
      };

      let index = 0;
      while (index < items.length && known(idOf(items[index]))) {
        skip(items[index]);
        index += 1;
      }
      // Nothing left to apply is never version-checked: the queue has already
      // happened, whatever the match has done since.
      if (index < items.length && version !== expectedVersion + index) {
        return answer({
          index,
          status: 409,
          code: 'LIVE_STATE_CONFLICT',
          message: 'The match changed since your panel loaded it.',
          currentVersion: version,
        });
      }

      for (; index < items.length; index += 1) {
        const item = items[index];
        if (known(idOf(item))) {
          skip(item);
          continue;
        }
        try {
          if (idOf(item) && idOf(item) === server.refuseId) {
            throw { status: 422, code: 'RULE_VIOLATION', message: 'The server refused it' };
          }
          const next = plan(item);
          replay(setup, next); // the engine refuses the same things the server would
          actions = next;
          version += 1;
          results.push({ clientActionId: idOf(item), status: 'applied' });
        } catch (error) {
          return answer({
            index,
            status: error.status ?? 422,
            code: error.code,
            message: error.message,
          });
        }
      }
      return answer(null);
    },

    // A write by another device, which is what makes the panel's version stale.
    writeElsewhere(descriptor) {
      actions = [
        ...actions,
        { ...descriptor, payload: descriptor.payload ?? {}, seq: actions.length + 1, at: serverTime(), undone: false },
      ];
      version += 1;
    },
  };
  return server;
}
