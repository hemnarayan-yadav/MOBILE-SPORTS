// Ported from frontend/src/tests/livePersistence.test.js (Vitest → Jest: the test functions are Jest's globals).
//
import { liveActions, rollbackPlan } from '../lib/liveActions.js';
import { pickDirectory } from '../lib/liveDirectory.js';
import { createLiveSession } from '../lib/liveSession.js';
import { START_MS, fakeServer, raiderOf } from './helpers/liveServer.js';

// What survives the page going away.
//
// The session writes its queue and the last confirmed view to a store
// (`lib/liveStorage.js`, faked here) and `restore()` puts them back. A reload
// is modelled the way it really happens: the first session is thrown away and a
// second one is built over the same store, as `liveSessionFor` does after a
// refresh.

// The store, in memory, counting what it was asked to keep.
function fakeStore({ status = 'ok' } = {}) {
  const store = {
    queue: null,
    base: null,
    writes: { queue: 0, base: 0 },
    status: () => status,
    saveQueue(items) {
      store.writes.queue += 1;
      // JSON on the way in and out, exactly as a device store does it: a
      // record that cannot survive that round trip is a bug worth failing on.
      store.queue = items.length ? JSON.parse(JSON.stringify(items)) : null;
      return status;
    },
    saveBase(base) {
      store.writes.base += 1;
      store.base = JSON.parse(JSON.stringify({ ...base, savedAt: new Date(START_MS).toISOString() }));
      return status;
    },
  };
  return store;
}

const MATCH = {
  teamA: { id: 'team-a', name: 'Raiders', shortName: 'RAI', extra: 'dropped' },
  teamB: { id: 'team-b', name: 'Tigers', shortName: 'TIG' },
  lineups: [{ player: { id: raiderOf('A'), name: 'Arjun' }, jerseyNumber: '7', extra: 'dropped' }],
  status: 'live',
};

let clock;
let timers;
let server;
let store;
// The id whose answer never arrives: the server applies the write and the
// client is told nothing, which is the case a retry has to get right.
let answerLost;
let controlReads;

const build = () =>
  createLiveSession({
    async send(item, expectedVersion) {
      const control = await server.send(item, expectedVersion);
      if (item.clientActionId === answerLost) throw { status: 0, code: 'NETWORK_ERROR' };
      return control;
    },
    fetchControl: () => {
      controlReads += 1;
      return server.fetchControl();
    },
    now: () => clock.ms,
    schedule: (ms, run) => timers.push({ ms, run }),
    store,
    rollbackPlan,
    directoryOf: pickDirectory,
  });

// A session as `liveSessionFor` builds one: restored from the device first,
// before anything is fetched.
function reload() {
  const session = build();
  session.restore({ base: store.base, queue: store.queue });
  return session;
}

beforeEach(() => {
  clock = { ms: START_MS };
  timers = [];
  server = fakeServer({ clock });
  store = fakeStore();
  answerLost = null;
  controlReads = 0;
});

const view = () => ({ ...server.view(), ...MATCH });

// A device store keeps JSON, so a restored log holds its instants as ISO
// strings — exactly as a log fetched from the server does, and unlike the Dates
// a session stamps on its own pending actions. The state is otherwise
// identical, so states are compared as they would be stored.
const asStored = (value) => JSON.parse(JSON.stringify(value));

// The retries the session scheduled, run as the clock would run them.
const runTimers = () => {
  const due = timers;
  timers = [];
  for (const timer of due) timer.run();
};

describe('the queue on this device', () => {
  it('is written on every tap and gives the item back on confirmation', async () => {
    const session = build();
    session.receive(view());
    server.offline = true;

    session.dispatch(liveActions.startClock());
    expect(store.queue).toHaveLength(1);
    expect(store.queue[0]).toMatchObject({
      kind: 'startClock',
      endpoint: 'clock',
      body: { command: 'start' },
      action: { type: 'start_clock', at: new Date(START_MS).toISOString() },
    });
    expect(store.queue[0].clientActionId).toEqual(expect.any(String));

    session.dispatch(liveActions.event({ type: 'technical_point', team: 'A' }));
    expect(store.queue).toHaveLength(2);

    // Everything lands: the key goes with the last item.
    server.offline = false;
    session.retryNow();
    await session.settled();
    expect(store.queue).toBeNull();
  });

  it('keeps the base only when the server has confirmed something', async () => {
    const session = build();
    expect(store.base).toBeNull();
    session.receive(view());

    expect(store.base).toMatchObject({ version: 0, serverActions: [] });
    expect(store.base.setup.sport).toBe('kabaddi');
    // Only what the screen needs, and nothing else from the view.
    expect(store.base.directory).toEqual({
      teamA: { id: 'team-a', name: 'Raiders', shortName: 'RAI' },
      teamB: { id: 'team-b', name: 'Tigers', shortName: 'TIG' },
      lineups: [{ player: { id: raiderOf('A'), name: 'Arjun' }, jerseyNumber: '7' }],
    });

    session.dispatch(liveActions.startClock());
    await session.settled();
    expect(store.base.version).toBe(1);
    expect(store.base.serverActions).toHaveLength(1);
  });
});

describe('a reload', () => {
  it('gives back the same screen and the same queue, with no network at all', async () => {
    const first = build();
    first.receive(view());
    first.dispatch(liveActions.startClock());
    await first.settled();
    // These two never reach the server.
    server.offline = true;
    first.dispatch(liveActions.event({ type: 'technical_point', team: 'A' }));
    first.dispatch(liveActions.event({ type: 'technical_point', team: 'B' }));
    const before = first.getSnapshot();
    expect(before.pending).toBe(2);

    // The page goes away and comes back. Nothing is fetched.
    const session = reload();
    const after = session.getSnapshot();

    expect(asStored(after.state)).toEqual(asStored(before.state));
    expect(after.actions.map((action) => action.type)).toEqual(
      before.actions.map((action) => action.type),
    );
    expect(after.pending).toBe(2);
    expect(after.version).toBe(before.version);
    expect(after.directory).toEqual(before.directory);
    // The screen says it is this device's own copy until the server answers.
    expect(after.fromStorage).toBe(true);
    expect(after.lastSyncedAt).toBe(new Date(START_MS).toISOString());

    // And it sends what it was holding.
    server.offline = false;
    session.retryNow();
    await session.settled();
    expect(session.getSnapshot().pending).toBe(0);
    expect(session.getSnapshot().fromStorage).toBe(false);
    expect(server.version).toBe(3);
  });

  it('rebuilds a rollback from its kind, which no store could have saved', async () => {
    const first = build();
    first.receive(view());
    first.dispatch(liveActions.startClock());
    first.dispatch(liveActions.startRaid(raiderOf('A')));
    await first.settled();
    server.offline = true;
    // A raid, then an undo of it: the undo rewrites the log rather than
    // appending to it, through a plan that is a function.
    first.dispatch(liveActions.raid({ raiderId: raiderOf('A'), touchedDefenderIds: [], bonus: false }));
    first.dispatch(liveActions.undo());
    const before = first.getSnapshot();
    expect(store.queue.map((item) => item.kind)).toEqual(['raid', 'undo']);

    const session = reload();
    const after = session.getSnapshot();

    // The undo is an undo again, not an appended action nobody understands.
    expect(asStored(after.state)).toEqual(asStored(before.state));
    expect(after.actions.filter((action) => action.undone)).toHaveLength(1);
    expect(after.pending).toBe(2);

    server.offline = false;
    session.retryNow();
    await session.settled();
    expect(asStored(session.getSnapshot().state)).toEqual(asStored(server.state()));
  });
});

describe('a reload, and what the server has done meanwhile', () => {
  it('drops the items the server already has and sends nothing twice', async () => {
    const first = build();
    first.receive(view());
    first.dispatch(liveActions.startClock());
    await first.settled();

    // A tap whose answer is lost: the server records it, this device is never
    // told, so the item stays in the queue — and on the device.
    answerLost = first.dispatch(liveActions.event({ type: 'technical_point', team: 'A' })).clientActionId;
    await first.settled();
    expect(store.queue).toHaveLength(1);
    expect(server.actions.filter((action) => action.type === 'technical_point')).toHaveLength(1);

    // The connection is well again, so the next attempt gets its answer.
    answerLost = null;

    // The page comes back and sends it again, on its own: the server
    // recognises the id and answers `duplicate`, so it leaves the queue
    // without being applied a second time.
    const session = reload();
    expect(session.getSnapshot().pending).toBe(1);
    await session.settled();

    expect(session.getSnapshot().pending).toBe(0);
    expect(server.actions.filter((action) => action.type === 'technical_point')).toHaveLength(1);
    expect(store.queue).toBeNull();
  });

  it('sends what it restored without waiting for a tap or a server view', async () => {
    const first = build();
    first.receive(view());
    first.dispatch(liveActions.startClock());
    await first.settled();
    server.offline = true;
    first.dispatch(liveActions.event({ type: 'technical_point', team: 'A' }));
    await first.settled();
    expect(store.queue).toHaveLength(1);

    // The page comes back while the server is still down: the restored queue
    // tries at once, fails, and waits on the backoff.
    const session = reload();
    await session.settled();
    expect(session.getSnapshot()).toMatchObject({ pending: 1, waiting: true });
    expect(timers).not.toHaveLength(0);

    // The server comes back. Nobody taps anything and no view is handed in.
    server.offline = false;
    runTimers();
    await session.settled();

    expect(session.getSnapshot().pending).toBe(0);
    expect(store.queue).toBeNull();
    expect(server.actions.at(-1).type).toBe('technical_point');
  });

  it('asks for the server view before sending anything when it has no base', async () => {
    const first = build();
    first.receive(view());
    server.offline = true;
    first.dispatch(liveActions.startClock());
    await first.settled();
    // A queue with no base at all: the device never kept a confirmed view (the
    // base is written a moment after a confirmation, and nothing was confirmed).
    const queue = store.queue;
    expect(queue).toHaveLength(1);

    const session = build();
    controlReads = 0;
    // Only what the restored session asks for is of interest here.
    server.sent.length = 0;
    session.restore({ base: null, queue });
    await session.settled();

    // Not one write was attempted: with no version to send against, a write
    // would be refused as a bad request and the queue would be dropped.
    expect(server.sent).toEqual([]);
    expect(session.getSnapshot()).toMatchObject({ pending: 1, version: null, state: null });
    expect(controlReads).toBeGreaterThan(0);

    // The view arrives on the backoff, and then the queue goes.
    server.offline = false;
    runTimers();
    await session.settled();
    expect(session.getSnapshot().pending).toBe(0);
    expect(server.actions.at(-1).type).toBe('start_clock');
  });

  it('drops a restored item the engine now refuses, and the ones behind it, with a rejection', async () => {
    const first = build();
    first.receive(view());
    first.dispatch(liveActions.startClock());
    await first.settled();
    server.offline = true;
    first.dispatch(liveActions.startRaid(raiderOf('A')));
    first.dispatch(liveActions.event({ type: 'technical_point', team: 'A' }));
    expect(store.queue).toHaveLength(2);

    // Another console sent that raider in meanwhile, so the restored start is
    // refused by the engine the moment the queue is laid over the server's view.
    server.offline = false;
    server.writeElsewhere({ type: 'start_raid', payload: { raiderId: raiderOf('A') } });

    const session = reload();
    session.receive(await server.fetchControl());
    const snapshot = session.getSnapshot();

    expect(snapshot.pending).toBe(0);
    expect(snapshot.rejection).toMatchObject({ rebased: true, droppedCount: 2 });
    expect(snapshot.rejection.code).toBe('RAID_IN_PROGRESS');
  });

  it('shows the rejection when the match has ended since, rather than dropping the queue quietly', async () => {
    const first = build();
    first.receive(view());
    first.dispatch(liveActions.startClock());
    await first.settled();
    server.offline = true;
    first.dispatch(liveActions.event({ type: 'technical_point', team: 'A' }));
    first.dispatch(liveActions.event({ type: 'technical_point', team: 'B' }));
    expect(store.queue).toHaveLength(2);

    // The match was ended elsewhere while this device was away.
    server.offline = false;
    server.writeElsewhere({ type: 'end_half' });
    server.writeElsewhere({ type: 'start_second_half' });
    server.writeElsewhere({ type: 'end_match' });

    const session = reload();
    session.receive(await server.fetchControl());
    const snapshot = session.getSnapshot();

    // Nothing is left pending and the scorer is told what fell, and how much.
    expect(snapshot.pending).toBe(0);
    expect(snapshot.rejection).toMatchObject({ rebased: true, droppedCount: 2 });
    expect(snapshot.rejection.code).toBe('NOT_IN_PLAY');
    expect(store.queue).toBeNull();
  });
});

describe('a device that cannot keep anything', () => {
  it('works exactly as before, and says the queue is not being saved', async () => {
    store = fakeStore({ status: 'unavailable' });
    const session = build();
    session.receive(view());
    expect(session.getSnapshot().persistence).toBe('unavailable');

    server.offline = true;
    session.dispatch(liveActions.startClock());
    session.dispatch(liveActions.event({ type: 'technical_point', team: 'A' }));
    expect(session.getSnapshot().pending).toBe(2);

    server.offline = false;
    session.retryNow();
    await session.settled();
    expect(session.getSnapshot().pending).toBe(0);
    expect(server.version).toBe(2);
  });
});
