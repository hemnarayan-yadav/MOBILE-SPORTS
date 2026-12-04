// Ported from frontend/src/tests/liveBatch.test.js (Vitest → Jest: the test functions are Jest's globals).
//
import { liveActions, rollbackPlan } from '../lib/liveActions.js';
import { pickDirectory } from '../lib/liveDirectory.js';
import {
  BATCH_GAP_MS,
  MAX_BATCH_ITEMS,
  RATE_LIMIT_DELAYS_MS,
  RETRY_DELAYS_MS,
  createLiveSession,
} from '../lib/liveSession.js';
import { START_MS, fakeServer, raiderOf } from './helpers/liveServer.js';

// The queue goes in one request, and the answers are merged rather than
// swallowed whole.
//
// One tap still goes on its own and lands as fast as it ever did. Two or more —
// a console coming back from being offline, or taps that piled up behind a
// request in flight — go together, and what comes back says what each one did.
// Answers carry only what changed (`?view=delta` and the batch's own `actions`),
// which the session upserts into its copy of the log by `seq`.
//
// The fake server here is the backend's own contract (see helpers/liveServer.js).

let clock;
let timers;
let server;
let controlReads;
let session;

const MATCH = {
  teamA: { id: 'team-a', name: 'Raiders', shortName: 'RAI' },
  teamB: { id: 'team-b', name: 'Tigers', shortName: 'TIG' },
  lineups: [{ player: { id: raiderOf('A'), name: 'Arjun' }, jerseyNumber: '7' }],
  status: 'live',
};

const build = (options = {}) =>
  createLiveSession({
    send: (item, expectedVersion) => server.sendDelta(item, expectedVersion),
    sendBatch: (items, expectedVersion) => server.batch(items, expectedVersion),
    fetchControl: () => {
      controlReads += 1;
      return server.fetchControl();
    },
    now: () => clock.ms,
    schedule: (ms, run) => timers.push({ ms, run }),
    rollbackPlan,
    directoryOf: pickDirectory,
    // No jitter unless a test asks for it, so a delay can be asserted exactly.
    random: () => 0,
    ...options,
  });

const view = () => ({ ...server.view(), ...MATCH });

// Lets every timer the outbox set run, repeatedly, until it is quiet.
async function drain(times = 12) {
  for (let i = 0; i < times; i += 1) {
    const due = timers.splice(0);
    if (due.length === 0) break;
    for (const timer of due) {
      clock.ms += timer.ms;
      timer.run();
    }
    await session.settled();
  }
  return session.getSnapshot();
}

// Far enough on that neither the batch gap nor the budget holds anything up.
const waitOutTheGap = () => {
  clock.ms += BATCH_GAP_MS;
};

const tap = (descriptor) => session.dispatch(descriptor);
const score = (team) => tap(liveActions.event({ type: 'technical_point', team }));

// A match the way the server has one: started, so there is a version to write
// against and a clock to hang the actions off.
async function kickOff(panel) {
  panel.receive(view());
  panel.dispatch(liveActions.startClock());
  await panel.settled();
  return panel;
}

beforeEach(async () => {
  clock = { ms: START_MS };
  timers = [];
  controlReads = 0;
  server = fakeServer({ clock });
  session = build();
  await kickOff(session);
});

describe('one tap, two taps', () => {
  it('sends a single tap on its own, at once', async () => {
    const before = server.sent.length;
    score('A');
    await session.settled();

    expect(server.batches).toHaveLength(0);
    expect(server.sent).toHaveLength(before + 1);
    expect(session.getSnapshot().pending).toBe(0);
    expect(server.state().score).toEqual({ A: 1, B: 0 });
  });

  it('sends what piled up behind it as one batch', async () => {
    const before = server.sent.length;
    // The first tap is in flight; the next three queue behind it.
    score('A');
    score('B');
    score('A');
    score('A');
    await session.settled();
    await drain();

    expect(server.sent).toHaveLength(before + 1);
    expect(server.batches).toEqual([expect.arrayContaining([expect.any(String)])]);
    expect(server.batches[0]).toHaveLength(3);
    expect(session.getSnapshot().pending).toBe(0);
    expect(server.state().score).toEqual({ A: 3, B: 1 });
  });

  it('leaves the gap between batches, and never delays a single tap', async () => {
    const queueTwo = async () => {
      server.offline = true;
      score('A');
      score('B');
      await session.settled();
      server.offline = false;
    };

    // Back online with a queue: the first batch goes at once, because none has
    // gone yet — a console coming back does not wait.
    await queueTwo();
    await drain(2);
    expect(server.batches).toHaveLength(1);

    // The next queue waits out the gap instead of following it straight away.
    await queueTwo();
    await session.settled();
    expect(server.batches).toHaveLength(1);
    expect(timers.map((timer) => timer.ms)).toEqual([expect.any(Number)]);
    expect(timers[0].ms).toBeLessThanOrEqual(BATCH_GAP_MS);
    await drain(4);
    expect(server.batches).toHaveLength(2);

    // A lone tap is never held up by it.
    const before = server.sent.length;
    score('A');
    await session.settled();
    expect(server.sent).toHaveLength(before + 1);
    expect(session.getSnapshot().pending).toBe(0);
  });

  it('breaks a queue longer than the server takes into batches, one after another', async () => {
    server.offline = true;
    for (let i = 0; i < MAX_BATCH_ITEMS + 5; i += 1) score('A');
    await session.settled();
    expect(session.getSnapshot().pending).toBe(MAX_BATCH_ITEMS + 5);

    server.offline = false;
    await drain(20);

    expect(server.batches.map((batch) => batch.length)).toEqual([MAX_BATCH_ITEMS, 5]);
    expect(session.getSnapshot().pending).toBe(0);
    // The kick-off, and then every queued action.
    expect(server.actions).toHaveLength(MAX_BATCH_ITEMS + 6);
  });
});

describe('the same taps, serially or in one request', () => {
  // The tap sequence both runs make, mixing the three kinds of write the log
  // can hold: appends, a rollback, and an undo of the rollback.
  const sequence = (play) => {
    play(liveActions.event({ type: 'technical_point', team: 'A' }));
    play(liveActions.startRaid(raiderOf('A')));
    play(liveActions.cancelRaid());
    play(liveActions.event({ type: 'technical_point', team: 'B' }));
    play(liveActions.undo());
    play(liveActions.event({ type: 'timeout', team: 'A' }));
  };

  const run = async (batched) => {
    clock = { ms: START_MS };
    timers = [];
    server = fakeServer({ clock });
    session = build(batched ? {} : { sendBatch: null });
    await kickOff(session);
    if (batched) server.offline = true;
    sequence(tap);
    await session.settled();
    if (batched) {
      server.offline = false;
      waitOutTheGap();
      await drain(20);
    }
    const { state, pending } = session.getSnapshot();
    return {
      // Everything about the state except the clocks: a queue that waited is
      // applied later by the clock, and the two runs are compared for what the
      // scorer sees, not for when the server stamped it.
      state: {
        phase: state.phase,
        half: state.half,
        score: state.score,
        raidNumber: state.raidNumber,
        nextRaidingTeam: state.nextRaidingTeam,
        currentRaid: state.currentRaid,
        onCourt: state.onCourt,
        raids: state.raids.length,
        events: state.events.map((event) => event.type),
      },
      actions: server.actions.map((action) => [action.seq, action.type, action.undone]),
      pending,
      batches: server.batches.length,
    };
  };

  it('ends in the same place, with the same log and nothing left to send', async () => {
    const serial = await run(false);
    const batched = await run(true);

    expect(serial.pending).toBe(0);
    expect(batched.pending).toBe(0);
    expect(batched.actions).toEqual(serial.actions);
    expect(batched.state).toEqual(serial.state);
    // And the two runs really did take the two paths (the kick-off is a single
    // in both, so only the queue tells them apart).
    expect(serial.batches).toBe(0);
    expect(batched.batches).toBeGreaterThan(0);
  });
});

describe('a batch that stops part-way', () => {
  it('keeps what was applied and resends the rest after a conflict', async () => {
    server.offline = true;
    score('A');
    score('B');
    await session.settled();

    // Another controller writes while this queue was waiting: the server is at
    // a version the queue was not built on.
    server.writeElsewhere({ type: 'technical_point', payload: { team: 'B' } });
    server.offline = false;
    await drain(10);

    // Nothing was applied by the refused batch; the state was read again, the
    // queue rebased onto it, and sent with the same ids.
    expect(controlReads).toBeGreaterThan(0);
    expect(session.getSnapshot().pending).toBe(0);
    expect(server.state().score).toEqual({ A: 1, B: 2 });
  });

  it('drops the item the server refuses, and everything queued behind it', async () => {
    server.offline = true;
    score('A');
    // The panel's own engine let this one through and the server did not — a
    // rule it evaluates against state the panel cannot see, or an older build.
    const refused = tap(liveActions.event({ type: 'technical_point', team: 'B' }));
    score('A');
    await session.settled();
    expect(session.getSnapshot().pending).toBe(3);

    server.refuseId = refused.clientActionId;
    server.offline = false;
    await drain(10);

    const snapshot = session.getSnapshot();
    expect(snapshot.pending).toBe(0);
    // The refused one and the one queued behind it.
    expect(snapshot.rejection).toMatchObject({ code: 'RULE_VIOLATION', droppedCount: 2 });
    // The point before it stands; the two behind it never happened.
    expect(server.state().score).toEqual({ A: 1, B: 0 });
  });

  it('keeps the queue and waits when the server falls over mid-queue', async () => {
    server.offline = true;
    score('A');
    score('B');
    await session.settled();

    server.offline = false;
    server.fail = { status: 500, code: 'SERVER_ERROR' };
    await drain(1);

    expect(session.getSnapshot().pending).toBe(2);
    expect(session.getSnapshot().waiting).toBe(true);
    expect(RETRY_DELAYS_MS).toContain(timers[0].ms);

    server.fail = null;
    await drain(10);
    expect(session.getSnapshot().pending).toBe(0);
    expect(server.state().score).toEqual({ A: 1, B: 1 });
  });

  it('waits on its own, longer ladder when the server says there have been too many', async () => {
    // Nothing has failed to reach the server here: the first tap goes on its
    // own and is rate limited, and the two behind it queue into a batch that is
    // rate limited too.
    server.fail = { status: 429, code: 'RATE_LIMITED' };
    score('A');
    score('B');
    score('A');
    await session.settled();
    // The single tap's own 429: the first rung of the ladder.
    expect(timers.map((timer) => timer.ms)).toEqual([RATE_LIMIT_DELAYS_MS[0]]);
    await drain(1);

    const snapshot = session.getSnapshot();
    expect(snapshot.pending).toBe(3);
    // Not a connection problem: the console does not tell the scorer it is
    // offline, and nothing is dropped.
    expect(snapshot.waiting).toBe(false);
    expect(snapshot.blocked).toBeNull();
    // And the batch behind it climbs to the next rung rather than hammering.
    expect(timers.map((timer) => timer.ms)).toEqual([RATE_LIMIT_DELAYS_MS[1]]);

    server.fail = null;
    await drain(10);
    expect(session.getSnapshot().pending).toBe(0);
  });

  it('spreads the wait with a little jitter, so two consoles do not come back in step', async () => {
    const jittered = build({ random: () => 1 });
    jittered.receive(view());
    server.fail = { status: 429, code: 'RATE_LIMITED' };
    jittered.dispatch(liveActions.event({ type: 'technical_point', team: 'A' }));
    await jittered.settled();

    expect(timers[0].ms).toBe(Math.round(RATE_LIMIT_DELAYS_MS[0] * 1.25));
  });

  it('sends the same ids again when the answer is lost, and nothing happens twice', async () => {
    server.offline = true;
    score('A');
    score('B');
    await session.settled();
    const queued = server.batches;

    // The batch reaches the server and is applied; the answer never arrives.
    server.offline = false;
    const lost = build({
      sendBatch: async (items, expectedVersion) => {
        await server.batch(items, expectedVersion);
        throw { status: 0, code: 'NETWORK_ERROR' };
      },
    });
    // The same queue, on a session that loses the answer.
    expect(queued).toHaveLength(0);
    lost.receive(view());
    server.offline = true;
    lost.dispatch(liveActions.event({ type: 'technical_point', team: 'A' }));
    lost.dispatch(liveActions.event({ type: 'technical_point', team: 'B' }));
    await lost.settled();
    server.offline = false;
    const applied = server.actions.length;

    for (let i = 0; i < 6 && lost.getSnapshot().pending > 0; i += 1) {
      const due = timers.splice(0);
      for (const timer of due) {
        clock.ms += timer.ms;
        timer.run();
      }
      await lost.settled();
    }

    // The second attempt is answered with duplicates: the log did not grow.
    expect(server.actions.length).toBeGreaterThanOrEqual(applied);
    expect(server.batches.length).toBeGreaterThan(1);
    expect(server.actions.filter((action) => action.type === 'technical_point')).toHaveLength(2);
  });
});

// What a light answer is allowed to do to the console's copy of the log.
//
// The entries are merged by `seq`, so the same answer twice, or two answers out
// of order, land in the same place. Anything that does not add up — a hole in
// the log, a version that is not what this write should have produced, one
// behind what is already held — is not merged at all: the whole state is read
// again instead, because a log with a hole in it replays to a wrong score.
describe('merging the light answers', () => {
  // The next sequence number and version, as the server would hand them out.
  const nextSeq = () => server.actions.length + 1;
  const action = (seq, team) => ({
    seq,
    type: 'technical_point',
    payload: { team },
    at: new Date(START_MS + seq * 1000).toISOString(),
    undone: false,
    clientActionId: null,
  });

  // A session whose answers a test writes itself, over a real server to read
  // the whole state back from. The server stamps the action it recorded with
  // the panel's own id, so these answers do too — that id is what takes the tap
  // out of the queue.
  const canned = (answers) => {
    let index = 0;
    const built = build({
      send: async (item) => {
        const answer = answers[index++];
        if (!answer) return undefined;
        return {
          ...answer,
          actions: answer.actions.map((entry) =>
            entry.seq > server.actions.length
              ? { ...entry, clientActionId: item.clientActionId }
              : entry,
          ),
        };
      },
    });
    built.receive(view());
    return built;
  };

  it('puts the same entry in once, however often it arrives, and in order', async () => {
    const held = server.version;
    const one = action(nextSeq(), 'A');
    const two = action(nextSeq() + 1, 'B');
    const panel = canned([
      { version: held + 1, serverTime: null, actions: [one] },
      // The first entry again, and the new one before it.
      { version: held + 2, serverTime: null, actions: [two, one] },
    ]);

    panel.dispatch(liveActions.event({ type: 'technical_point', team: 'A' }));
    await panel.settled();
    panel.dispatch(liveActions.event({ type: 'technical_point', team: 'B' }));
    await panel.settled();

    const snapshot = panel.getSnapshot();
    expect(snapshot.version).toBe(held + 2);
    expect(snapshot.actions.map((entry) => entry.seq)).toEqual([one.seq - 1, one.seq, two.seq]);
    expect(snapshot.state.score).toEqual({ A: 1, B: 1 });
    expect(controlReads).toBe(0);
  });

  it('reads the whole state again when an answer would leave a hole in the log', async () => {
    const held = server.version;
    const panel = canned([
      { version: held + 1, serverTime: null, actions: [action(nextSeq(), 'A')] },
      // The entry between them never arrived.
      { version: held + 2, serverTime: null, actions: [action(nextSeq() + 2, 'B')] },
    ]);

    panel.dispatch(liveActions.event({ type: 'technical_point', team: 'A' }));
    await panel.settled();
    expect(controlReads).toBe(0);

    panel.dispatch(liveActions.event({ type: 'technical_point', team: 'B' }));
    await panel.settled();

    // Nothing was replayed around the hole: the server's own state stands.
    expect(controlReads).toBe(1);
    expect(panel.getSnapshot().version).toBe(server.version);
    expect(panel.getSnapshot().actions).toHaveLength(server.actions.length);
  });

  it('ignores an answer from behind, and one that moved the version too far', async () => {
    const at = server.version;
    for (const stray of [
      // A straggler: older than what is already held.
      { version: at, serverTime: null, actions: [] },
      // Three versions on from a write that moves it by one.
      { version: at + 4, serverTime: null, actions: [action(nextSeq() + 1, 'B')] },
    ]) {
      controlReads = 0;
      const panel = canned([
        { version: at + 1, serverTime: null, actions: [action(nextSeq(), 'A')] },
        stray,
      ]);
      panel.dispatch(liveActions.event({ type: 'technical_point', team: 'A' }));
      await panel.settled();
      expect(panel.getSnapshot().version).toBe(at + 1);

      panel.dispatch(liveActions.event({ type: 'technical_point', team: 'B' }));
      await panel.settled();

      expect(controlReads).toBe(1);
      expect(panel.getSnapshot().version).toBe(server.version);
    }
  });
});
