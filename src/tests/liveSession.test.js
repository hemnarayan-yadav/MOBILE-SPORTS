// Adapted from frontend/src/tests/liveSession.test.js (Vitest → Jest). One check
// differs: every descriptor must name a path of the console's write transport
// (api/liveWrites.api.js) — the mobile `liveApi` carries only the console's read.
//
import { LIVE_WRITE_PATHS } from '../api/liveWrites.api.js';
import { liveActions, switchRaider } from '../lib/liveActions.js';
import { createLiveSession, RATE_LIMIT_DELAYS_MS, RETRY_DELAYS_MS } from '../lib/liveSession.js';
import { ACTION_TYPES } from '../sports/kabaddi/engine.js';
import { START_MS, fakeServer, raiderOf, setup } from './helpers/liveServer.js';

// The scorer's session: local-first state and the serial outbox.
//
// The fake server below behaves like the live-control API — one version per
// write, `clientActionId` answered as a duplicate, a stale version refused with
// 409, a rule violation with 422 — so these tests exercise the real handling
// rather than a mock's idea of it.


let clock;
let timers;
let server;
let session;

function open() {
  clock = { ms: START_MS };
  timers = [];
  server = fakeServer({ clock });
  session = createLiveSession({
    send: (item, expectedVersion) => server.send(item, expectedVersion),
    fetchControl: () => server.fetchControl(),
    now: () => clock.ms,
    schedule: (ms, run) => timers.push({ ms, run }),
  });
  session.receive(server.view());
  return session;
}

const runTimers = () => {
  const due = timers;
  timers = [];
  for (const timer of due) timer.run();
};

const tick = (ms) => {
  clock.ms += ms;
};

const kickOff = () => session.dispatch(liveActions.startClock());
const score = (team = 'A') => session.dispatch(liveActions.event({ type: 'technical_point', team }));

beforeEach(() => {
  open();
});

describe('the live session applies taps locally and sends them in order', () => {
  it('shows a tap at once, before anything is sent', () => {
    kickOff();
    tick(1000);
    score('A');

    expect(session.getSnapshot().state.score).toEqual({ A: 1, B: 0 });
    expect(session.getSnapshot().pending).toBe(2);
    // Nothing has been confirmed yet: the panel is ahead of the server.
    expect(server.version).toBe(0);
  });

  it('sends one action at a time, in order, and never twice', async () => {
    kickOff();
    for (let i = 0; i < 5; i += 1) {
      tick(500);
      score(i % 2 === 0 ? 'A' : 'B');
    }
    await session.settled();

    expect(server.version).toBe(6);
    expect(server.actions.map((action) => action.type)).toEqual([
      ACTION_TYPES.START_CLOCK,
      ...Array(5).fill('technical_point'),
    ]);
    expect(server.actions.map((action) => action.payload.team)).toEqual([
      undefined,
      'A',
      'B',
      'A',
      'B',
      'A',
    ]);
    // One request per action: no retry, no duplicate.
    expect(server.sent).toHaveLength(6);
    expect(new Set(server.sent).size).toBe(6);
    expect(session.getSnapshot().pending).toBe(0);
    expect(session.getSnapshot().state.score).toEqual(server.state().score);
  });

  it('stamps a device time that never goes backwards, and sends none the server would refuse', async () => {
    kickOff();
    tick(2000);
    score('A');
    await session.settled();
    expect(server.bodies.at(-1).clientAt).toBe(new Date(clock.ms).toISOString());

    // A device clock that jumps back must not stamp an action before the one it
    // follows — and such a time is further ahead than the server accepts, so
    // none is sent and the server stamps its own.
    clock.ms -= 60_000;
    score('A');
    await session.settled();

    const times = session.getSnapshot().actions.map((action) => new Date(action.at).getTime());
    expect([...times]).toEqual([...times].sort((a, b) => a - b));
    expect(server.bodies.at(-1).clientAt).toBeUndefined();
  });
});

describe('the outbox survives a network that comes and goes', () => {
  it('queues everything while offline and sends it in order once back', async () => {
    kickOff();
    await session.settled();

    server.offline = true;
    tick(1000);
    score('A');
    score('B');
    score('A');
    await session.settled();

    // The panel is complete and usable; the server has none of it.
    expect(session.getSnapshot().state.score).toEqual({ A: 2, B: 1 });
    expect(session.getSnapshot().pending).toBe(3);
    expect(session.getSnapshot().waiting).toBe(true);
    expect(server.version).toBe(1);

    server.offline = false;
    runTimers();
    await session.settled();

    expect(server.version).toBe(4);
    expect(server.actions.slice(1).map((action) => action.payload.team)).toEqual(['A', 'B', 'A']);
    expect(session.getSnapshot().pending).toBe(0);
    expect(session.getSnapshot().waiting).toBe(false);
  });

  it('backs off between attempts rather than hammering a server that is down', async () => {
    server.offline = true;
    kickOff();
    await session.settled();
    expect(timers.map((timer) => timer.ms)).toEqual([RETRY_DELAYS_MS[0]]);

    runTimers();
    await session.settled();
    expect(timers.map((timer) => timer.ms)).toEqual([RETRY_DELAYS_MS[1]]);
    expect(server.sent).toHaveLength(2);
  });

  it('treats a duplicate answer as success, so a lost response is harmless', async () => {
    kickOff();
    await session.settled();

    // The first answer never arrived, so the panel sends the same item again.
    const sameItem = {
      clientActionId: server.actions[0].clientActionId,
      action: { type: ACTION_TYPES.START_CLOCK, payload: {} },
      endpoint: 'clock',
      body: {},
    };
    const answer = await server.send(sameItem, 0);

    expect(answer.duplicate).toBe(true);
    expect(server.version).toBe(1);
    session.receive(answer);
    expect(session.getSnapshot().pending).toBe(0);
    expect(session.getSnapshot().state.clock.running).toBe(true);
  });
});

describe('a version conflict is rebased, not lost', () => {
  it('takes the server state, replays what is still queued on top and sends it', async () => {
    kickOff();
    await session.settled();

    // Another device scores while this panel has three taps queued behind an
    // offline moment.
    server.offline = true;
    tick(1000);
    score('A');
    score('A');
    await session.settled();
    server.offline = false;
    server.writeElsewhere({ type: 'technical_point', payload: { team: 'B' } });

    runTimers();
    await session.settled();

    // Both panels' work is in, in a single consistent log.
    expect(server.state().score).toEqual({ A: 2, B: 1 });
    expect(session.getSnapshot().state.score).toEqual({ A: 2, B: 1 });
    expect(session.getSnapshot().version).toBe(server.version);
    expect(session.getSnapshot().pending).toBe(0);
    // The conflicted item was sent more than once, with the same id each time,
    // and the server logged it exactly once.
    expect(server.sent.length).toBeGreaterThan(new Set(server.sent).size);
    const ids = server.actions.map((action) => action.clientActionId).filter(Boolean);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('a refused action takes its queue with it', () => {
  // The honest way a queued tap becomes impossible: the panel was offline while
  // another device ended the half, so points tapped during the gap belong to a
  // state the server never had.
  it('drops the refused tap and everything queued behind it, and reports it', async () => {
    kickOff();
    await session.settled();

    server.offline = true;
    tick(1000);
    score('A');
    score('B');
    expect(session.getSnapshot().pending).toBe(2);

    server.writeElsewhere({ type: ACTION_TYPES.END_HALF });
    server.offline = false;
    runTimers();
    await session.settled();

    const { rejection, state, pending } = session.getSnapshot();
    expect(rejection.code).toBe('NOT_IN_PLAY');
    // The refused tap and the tap queued behind it are both gone.
    expect(rejection.droppedCount).toBe(2);
    expect(pending).toBe(0);
    // The panel is back on exactly what the server has.
    expect(state).toEqual(server.state());
    expect(state.phase).toBe('half_time');

    session.clearRejection();
    expect(session.getSnapshot().rejection).toBeNull();
  });

  it('refuses an impossible tap on the spot, without queueing or sending it', () => {
    const result = session.dispatch(liveActions.event({ type: 'technical_point', team: 'C' }));

    expect(result.accepted).toBe(false);
    expect(session.getSnapshot().pending).toBe(0);
    expect(server.sent).toHaveLength(0);
    expect(session.getSnapshot().rejection).toMatchObject({ code: 'INVALID_TEAM', local: true });
  });
});

describe('the raid flow', () => {
  it('starts the raid clock on the raider tap and completes the raid with its own duration', async () => {
    kickOff();
    session.dispatch(liveActions.startRaid(raiderOf('A')));
    await session.settled();

    expect(session.getSnapshot().state.currentRaid).toMatchObject({ team: 'A', raider: raiderOf('A') });

    tick(12_000);
    session.dispatch(
      liveActions.raid({ raiderId: raiderOf('A'), touchedDefenderIds: [setup.teams.B.starting[0]], durationSeconds: 12 }),
    );
    await session.settled();

    const { state } = session.getSnapshot();
    expect(state.currentRaid).toBeNull();
    expect(state.score).toEqual({ A: 1, B: 0 });
    expect(state.raids).toHaveLength(1);
  });

  it('charges the raid-delay penalty once when the raider is switched', async () => {
    // The official raid-delay rule is on in this fixture's rules snapshot.
    expect(setup.rules.officialRaidDelayRule).toBe(true);
    const delaySeconds = setup.rules.raidDelayPenaltySeconds;

    kickOff();
    await session.settled();
    // The raiding side dawdles past the penalty step, then sends a raider in.
    tick((delaySeconds + 1) * 1000);
    session.dispatch(liveActions.startRaid(raiderOf('A')));
    await session.settled();
    const afterFirstStart = session.getSnapshot().state.score;
    expect(afterFirstStart.B).toBe(1);

    // The scorer picked the wrong raider and switches straight away: the raid on
    // the mat is taken back and the new raider sent in, both through the outbox.
    for (const descriptor of switchRaider(raiderOf('A', 1))) session.dispatch(descriptor);
    await session.settled();

    const { state } = session.getSnapshot();
    expect(state.currentRaid.raider).toBe(raiderOf('A', 1));
    // Still one penalty: the cancellation started the gap again from zero.
    expect(state.score).toEqual(afterFirstStart);
  });
});

describe('undo and the raid rollbacks go through the outbox like any other action', () => {
  async function aCompletedRaid() {
    kickOff();
    session.dispatch(liveActions.startRaid(raiderOf('A')));
    tick(10_000);
    session.dispatch(
      liveActions.raid({ raiderId: raiderOf('A'), touchedDefenderIds: [setup.teams.B.starting[0]], durationSeconds: 10 }),
    );
    await session.settled();
  }

  it('undoes the last action locally and on the server, and the two agree', async () => {
    await aCompletedRaid();
    const scoreWithRaid = session.getSnapshot().state.score;

    session.dispatch(liveActions.undo());
    // Applied before the server has even been asked.
    expect(session.getSnapshot().state.score).not.toEqual(scoreWithRaid);
    await session.settled();

    expect(session.getSnapshot().state.score).toEqual(server.state().score);
    expect(session.getSnapshot().state.score).toEqual({ A: 0, B: 0 });
    expect(session.getSnapshot().pending).toBe(0);
  });

  it('undoes the whole of the last raid, clock included, and matches the server', async () => {
    await aCompletedRaid();
    tick(3000);
    session.dispatch(liveActions.event({ type: 'technical_point', team: 'B' }));
    await session.settled();

    session.dispatch(liveActions.undoLastRaid());
    const local = session.getSnapshot().state;
    await session.settled();

    // The raid, and the point recorded after it, are both gone.
    expect(local.score).toEqual({ A: 0, B: 0 });
    expect(session.getSnapshot().state).toEqual(server.state());
    expect(session.getSnapshot().state.raids).toHaveLength(0);
    expect(session.getSnapshot().pending).toBe(0);
  });
});

describe('every descriptor names an endpoint the API has', () => {
  // A descriptor naming an endpoint the transport does not know fails only when
  // the scorer taps it.
  it('maps every live action to a path of the write transport', () => {
    const descriptors = [
      liveActions.startClock(),
      liveActions.pauseClock(),
      liveActions.startRaid('p1'),
      liveActions.cancelRaid(),
      liveActions.raid({ raiderId: 'p1' }),
      liveActions.event({ type: 'technical_point', team: 'A' }),
      liveActions.nextRaid('A'),
      liveActions.halfTime(),
      liveActions.secondHalf(),
      liveActions.endMatch(),
      liveActions.endMatch({ forced: true, winnerTeamId: 't1', winner: 'A' }),
      liveActions.undo(),
      liveActions.undoLastRaid(),
      ...switchRaider('p2'),
    ];

    expect(descriptors.length).toBeGreaterThan(0);
    for (const { endpoint } of descriptors) {
      expect(typeof LIVE_WRITE_PATHS[endpoint]).toBe('string');
    }
  });
});

describe('an answer the outbox cannot act on stops it, and keeps the queue', () => {
  // 401/403/404 and a bug in the panel are neither worth retrying nor a reason
  // to throw away what the scorer has recorded.
  it.each([
    { status: 403, code: 'FORBIDDEN' },
    { status: 404, code: 'NOT_FOUND' },
  ])('blocks on $status without touching the queue, and resumes on retryNow', async ({ status, code }) => {
    kickOff();
    await session.settled();
    server.fail = { status, code };
    tick(1000);
    score('A');
    await session.settled();

    const held = session.getSnapshot();
    expect(held.blocked).toEqual({ status, code, message: undefined });
    // Nothing dropped, nothing retried, and the panel still shows the tap.
    expect(held.pending).toBe(1);
    expect(held.rejection).toBeNull();
    expect(held.state.score).toEqual({ A: 1, B: 0 });
    expect(timers).toHaveLength(0);
    const attempts = server.sent.length;

    // Still blocked: another tap queues behind it but nothing is sent.
    score('A');
    await session.settled();
    expect(server.sent).toHaveLength(attempts);
    expect(session.getSnapshot().pending).toBe(2);

    server.fail = null;
    session.retryNow();
    await session.settled();

    expect(session.getSnapshot().blocked).toBeNull();
    expect(session.getSnapshot().pending).toBe(0);
    expect(server.state().score).toEqual({ A: 2, B: 0 });
  });

  it('blocks on a bug in the panel rather than retrying it for ever', async () => {
    kickOff();
    await session.settled();
    server.fail = new TypeError('x is not a function');
    tick(1000);
    score('A');
    await session.settled();

    expect(session.getSnapshot().blocked).toMatchObject({ status: 0, code: 'TypeError' });
    expect(session.getSnapshot().pending).toBe(1);
    expect(timers).toHaveLength(0);
  });

  it('retries a 5xx and a timeout', async () => {
    for (const fail of [{ status: 500, code: 'SERVER_ERROR' }, { status: 408, code: 'TIMEOUT' }]) {
      open();
      server.fail = fail;
      kickOff();
      await session.settled();

      expect(session.getSnapshot().blocked).toBeNull();
      expect(session.getSnapshot().waiting).toBe(true);
      expect(session.getSnapshot().pending).toBe(1);
      expect(timers.map((timer) => timer.ms)).toEqual([RETRY_DELAYS_MS[0]]);
    }
  });

  it('waits far longer for a rate limit, and does not call it a connection problem', async () => {
    // 429 is the server asking the console to come back later, not a failure to
    // reach it: the queue is kept, nothing is dropped, and the scorer is not
    // told they are offline (`waiting` is what the header shows that with).
    open();
    server.fail = { status: 429, code: 'RATE_LIMITED' };
    kickOff();
    await session.settled();

    expect(session.getSnapshot().blocked).toBeNull();
    expect(session.getSnapshot().waiting).toBe(false);
    expect(session.getSnapshot().pending).toBe(1);
    const [first] = timers.map((timer) => timer.ms);
    expect(first).toBeGreaterThanOrEqual(RATE_LIMIT_DELAYS_MS[0]);
    expect(first).toBeLessThanOrEqual(RATE_LIMIT_DELAYS_MS[0] * 1.25);
  });

  it('clears a block when a fresh server view arrives', async () => {
    kickOff();
    await session.settled();
    server.fail = { status: 403, code: 'FORBIDDEN' };
    tick(1000);
    score('A');
    await session.settled();
    expect(session.getSnapshot().blocked).not.toBeNull();

    server.fail = null;
    session.receive(server.view());
    await session.settled();

    expect(session.getSnapshot().blocked).toBeNull();
    expect(server.state().score).toEqual({ A: 1, B: 0 });
  });

  it('backs off when conflicts keep coming without the version moving', async () => {
    kickOff();
    await session.settled();
    // A server stuck answering 409 at a version that never changes: without a
    // backoff the panel would spin on it.
    server.fail = { status: 409, code: 'LIVE_STATE_CONFLICT' };
    tick(1000);
    score('A');
    await session.settled();

    expect(session.getSnapshot().pending).toBe(1);
    expect(session.getSnapshot().waiting).toBe(true);
    expect(timers.map((timer) => timer.ms)).toEqual([RETRY_DELAYS_MS[0]]);
    // It stopped asking well before a thousand attempts.
    expect(server.sent.length).toBeLessThan(10);

    server.fail = null;
    runTimers();
    await session.settled();
    expect(session.getSnapshot().pending).toBe(0);
    expect(session.getSnapshot().waiting).toBe(false);
  });
});

describe('a view older than the panel is ignored', () => {
  it('does not roll the screen back when a stale control view arrives', async () => {
    kickOff();
    await session.settled();
    tick(1000);
    score('A');
    await session.settled();

    const current = session.getSnapshot();
    expect(current.state.score).toEqual({ A: 1, B: 0 });
    expect(current.version).toBe(2);
    // A cached read answered late, or a socket event overtaken by this panel's
    // own writes: it describes the match two actions ago.
    const stale = { live: { version: 1 }, actions: server.actions.slice(0, 1), setup };

    session.receive(stale);

    const after = session.getSnapshot();
    expect(after.version).toBe(2);
    expect(after.state.score).toEqual({ A: 1, B: 0 });
    expect(after.actions).toHaveLength(2);

    // The current view is still taken.
    session.receive(server.view());
    expect(session.getSnapshot().state.score).toEqual({ A: 1, B: 0 });
    expect(session.getSnapshot().version).toBe(2);
  });
});

describe('a burst of taps', () => {
  it('takes 60 taps without waiting for the network and drains them in order', async () => {
    kickOff();
    const taps = 60;
    const started = Date.now();
    for (let i = 0; i < taps; i += 1) {
      tick(200);
      score('A');
    }
    const dispatched = Date.now() - started;

    // Every tap is already on screen while the first request is still in flight.
    expect(session.getSnapshot().state.score).toEqual({ A: taps, B: 0 });
    expect(session.getSnapshot().pending).toBeGreaterThan(1);
    // The UI thread is not what the queue waits on.
    expect(dispatched).toBeLessThan(2000);

    await session.settled();

    expect(server.version).toBe(taps + 1);
    expect(server.sent).toHaveLength(taps + 1);
    expect(new Set(server.sent).size).toBe(taps + 1);
    expect(session.getSnapshot().state.score).toEqual({ A: taps, B: 0 });
    expect(session.getSnapshot().pending).toBe(0);
  });
});
