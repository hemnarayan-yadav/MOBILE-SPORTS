// The control app's live store (store/liveStore.js, adapted from the web's):
// one session per match, the device read before a session may own its match,
// the queue surviving the app being closed, a session retired with its scorer,
// and the base written when the app leaves the foreground. Mobile only.
//
// Each "launch" is a fresh module registry over the same AsyncStorage contents,
// which is what closing the app and opening it again amounts to.
import { START_MS, fakeServer } from './helpers/liveServer.js';

const MATCH = 'm1';
const SCORER = { id: 'u1', name: 'Scorer', role: 'admin' };
const queueKey = (userId) => `khelscore.live.${userId}.${MATCH}.queue`;
const baseKey = (userId) => `khelscore.live.${userId}.${MATCH}.base`;

let server;
let disk;

// Everything a launch needs, from one registry. A write never gets its answer
// (the phone has no signal and the request just hangs), so whatever is tapped
// stays in the queue — and no retry timer outlives the test.
function launch({ user = SCORER } = {}) {
  let app;
  jest.isolateModules(() => {
    jest.doMock('../api/liveWrites.api.js', () => ({
      liveWrites: {
        send: jest.fn(() => new Promise(() => {})),
        batch: jest.fn(() => new Promise(() => {})),
      },
    }));
    jest.doMock('../api/matches.api.js', () => ({
      liveApi: { control: jest.fn(() => server.fetchControl()) },
    }));
    const AsyncStorage = require('@react-native-async-storage/async-storage');
    const { AppState } = require('react-native');
    const listen = jest.spyOn(AppState, 'addEventListener');
    const { AUTH_STATUS, useAuthStore } = require('../store/authStore.js');
    useAuthStore.setState(
      user
        ? { status: AUTH_STATUS.AUTHENTICATED, accessToken: 'token', user }
        : { status: AUTH_STATUS.ANONYMOUS, accessToken: null, user: null },
    );
    app = {
      AsyncStorage,
      AUTH_STATUS,
      useAuthStore,
      store: require('../store/liveStore.js'),
      driver: require('../lib/liveStorageDriver.js').liveStorageDriver,
      actions: require('../lib/liveActions.js').liveActions,
      appStateChange: listen.mock.calls.find(([type]) => type === 'change')?.[1],
    };
  });
  return app;
}

// The device's contents carried from one launch to the next.
async function seed(app) {
  if (disk) await app.AsyncStorage.multiSet(Object.entries(disk));
}
async function keep(app) {
  await app.driver.flush();
  const keys = await app.AsyncStorage.getAllKeys();
  disk = Object.fromEntries(await app.AsyncStorage.multiGet(keys));
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  server = fakeServer({ clock: { ms: START_MS } });
  disk = null;
});

afterEach(() => {
  jest.useRealTimers();
});

describe('a session owns its match only once the device has been read', () => {
  it('is pending at first, then the owner', async () => {
    const app = launch();
    const session = app.store.liveSessionFor(MATCH);

    expect(session.getSnapshot().ownership).toBe('pending');
    await app.driver.ready();
    await settle();
    expect(session.getSnapshot().ownership).toBe('owner');
  });

  it('owns it at once when nobody is signed in, and keeps nothing', async () => {
    const app = launch({ user: null });
    const session = app.store.liveSessionFor(MATCH);

    expect(session.getSnapshot().ownership).toBe('owner');
    session.receive(server.view());
    session.dispatch(app.actions.startClock());
    await app.driver.flush();

    expect(await app.AsyncStorage.getAllKeys()).toEqual([]);
  });
});

describe('the queue survives the app being closed', () => {
  it('is on the device after a tap, and back in the session on the next launch', async () => {
    const first = launch();
    const session = first.store.liveSessionFor(MATCH);
    await first.driver.ready();
    await settle();
    session.receive(server.view());

    const tap = session.dispatch(first.actions.startClock());
    expect(tap.accepted).toBe(true);
    await keep(first);
    expect(JSON.parse(disk[queueKey(SCORER.id)]).items).toHaveLength(1);

    // Closed and opened again, with the server never having heard of it.
    const second = launch();
    await seed(second);
    const restored = second.store.liveSessionFor(MATCH);
    await second.driver.ready();
    await settle();

    expect(restored.getSnapshot().ownership).toBe('owner');
    expect(restored.getSnapshot().pending).toBe(1);
  });

  it('belongs to the scorer who made it: another account neither sees nor deletes it', async () => {
    const first = launch();
    const session = first.store.liveSessionFor(MATCH);
    await first.driver.ready();
    await settle();
    session.receive(server.view());
    session.dispatch(first.actions.startClock());
    await keep(first);

    const other = launch({ user: { id: 'u2', name: 'Other', role: 'admin' } });
    await seed(other);
    const theirs = other.store.liveSessionFor(MATCH);
    await other.driver.ready();
    await settle();
    await other.driver.flush();

    expect(theirs.getSnapshot().pending).toBe(0);
    expect(await other.AsyncStorage.getItem(queueKey(SCORER.id))).not.toBeNull();
  });
});

describe('the scorer signing out', () => {
  it('retires the session and leaves the queue on the device', async () => {
    const app = launch();
    const session = app.store.liveSessionFor(MATCH);
    await app.driver.ready();
    await settle();
    session.receive(server.view());
    session.dispatch(app.actions.startClock());

    app.useAuthStore.setState({
      status: app.AUTH_STATUS.ANONYMOUS,
      accessToken: null,
      user: null,
    });
    await app.driver.flush();

    expect(session.getSnapshot().ownership).toBe('readonly');
    expect(await app.AsyncStorage.getItem(queueKey(SCORER.id))).not.toBeNull();
  });
});

describe('the app leaving the foreground', () => {
  it('writes the confirmed view at once instead of after its second', async () => {
    const app = launch();
    const session = app.store.liveSessionFor(MATCH);
    await app.driver.ready();
    await settle();
    jest.useFakeTimers();

    session.receive(server.view());
    expect(app.driver.getItem(baseKey(SCORER.id))).toBeNull();

    app.appStateChange('background');

    expect(JSON.parse(app.driver.getItem(baseKey(SCORER.id)))).toMatchObject({
      version: 0,
      serverActions: [],
    });
  });
});
