// Adapted from frontend/src/tests/liveWrites.test.js (Vitest → Jest; Jest's
// `expect` takes no message, so the one assertion that named its endpoint no
// longer does).
//
import { AxiosError } from 'axios';
import { apiClient } from '../api/client.js';
import { LIVE_WRITE_PATHS, MAX_BATCH_ITEMS, liveWrites } from '../api/liveWrites.api.js';
import { liveActions } from '../lib/liveActions.js';
import { resetServerClock, serverOffsetMs } from '../lib/serverClock.js';
import { AUTH_STATUS, useAuthStore } from '../store/authStore.js';

// The console's write transport: one action with `?view=delta`, or a queue in
// one request. Both answers are light — the version, the log entries the write
// changed — and both carry the server's time.
//
// Checked against the backend's own contract (live.routes.js, live.writes.js):
// the paths, the query, and the batch envelope. The adapter is swapped so the
// real request is inspected rather than mocked away.

const originalAdapter = apiClient.defaults.adapter;
// Two seconds ahead of this device, which is what the clock sampling should
// learn from the answer.
const SERVER_AHEAD_MS = 2_000;

let sent;

const answer = (config, data) => ({
  status: 200,
  statusText: '200',
  data: { success: true, data },
  headers: {},
  config,
});

beforeEach(() => {
  resetServerClock();
  useAuthStore.setState({
    status: AUTH_STATUS.AUTHENTICATED,
    accessToken: 'token',
    user: { id: 'admin', name: 'Scorer', role: 'admin' },
  });
  sent = [];
  apiClient.defaults.adapter = async (config) => {
    sent.push({ url: config.url, params: config.params, body: JSON.parse(config.data ?? '{}') });
    return answer(config, {
      version: 7,
      serverTime: new Date(Date.now() + SERVER_AHEAD_MS).toISOString(),
      actions: [],
      ...(config.url.endsWith('/live/batch') && { results: [], stopped: null }),
    });
  };
});

afterEach(() => {
  apiClient.defaults.adapter = originalAdapter;
  resetServerClock();
});

describe('one action at a time', () => {
  it('posts it to its own endpoint and asks for the light answer', async () => {
    const data = await liveWrites.send('m1', 'raidStart', {
      raiderId: 'a1',
      clientActionId: 'q1',
      expectedVersion: 6,
    });

    expect(sent).toEqual([
      {
        url: '/admin/matches/m1/raid-start',
        params: { view: 'delta' },
        body: { raiderId: 'a1', clientActionId: 'q1', expectedVersion: 6 },
      },
    ]);
    expect(data.version).toBe(7);
  });

  it('knows a path for every action the console can queue', () => {
    // The same parity the backend keeps between its router and its batch
    // registry: an action the console can tap is an action it can queue.
    const endpoints = new Set(
      Object.values(liveActions).map((build) => build({ raiderId: 'a1', type: 'timeout' }).endpoint),
    );
    for (const endpoint of endpoints) {
      expect(LIVE_WRITE_PATHS[endpoint]).toBeTruthy();
    }
    expect(() => liveWrites.pathFor('nonsense')).toThrow(/unknown live write endpoint/i);
  });
});

describe('a queue in one request', () => {
  it('sends the envelope the server takes, and nothing else from the item', async () => {
    const items = [
      {
        endpoint: 'event',
        body: { type: 'technical_point', team: 'A', clientActionId: 'q1' },
        // Everything else a queued item carries stays on this side of the wire.
        kind: 'event',
        action: { seq: 1, type: 'technical_point' },
        plan: () => [],
      },
      { endpoint: 'halfTime', body: { clientActionId: 'q2' } },
    ];

    const data = await liveWrites.batch('m1', 6, items);

    expect(sent).toEqual([
      {
        url: '/admin/matches/m1/live/batch',
        params: undefined,
        body: {
          expectedVersion: 6,
          items: [
            {
              endpoint: 'event',
              body: { type: 'technical_point', team: 'A', clientActionId: 'q1' },
            },
            { endpoint: 'half-time', body: { clientActionId: 'q2' } },
          ],
        },
      },
    ]);
    expect(data.results).toEqual([]);
  });

  it('carries the cap the server sets', () => {
    expect(MAX_BATCH_ITEMS).toBe(100);
  });
});

describe('the clock both answers carry', () => {
  it('learns the offset from a single write and from a batch', async () => {
    expect(serverOffsetMs()).toBe(0);

    await liveWrites.send('m1', 'clock', { command: 'start', expectedVersion: 6 });
    const afterSingle = serverOffsetMs();
    expect(afterSingle).toBeGreaterThan(SERVER_AHEAD_MS / 2);

    resetServerClock();
    await liveWrites.batch('m1', 6, [{ endpoint: 'clock', body: { command: 'start' } }]);
    expect(serverOffsetMs()).toBeGreaterThan(SERVER_AHEAD_MS / 2);
  });

  it('is left alone by an answer that carries no time', async () => {
    apiClient.defaults.adapter = async (config) => answer(config, { version: 7, actions: [] });

    await liveWrites.send('m1', 'clock', { command: 'start', expectedVersion: 6 });

    expect(serverOffsetMs()).toBe(0);
  });
});

describe('what the caller sees when it fails', () => {
  it('is the same error shape as every other call', async () => {
    apiClient.defaults.adapter = async (config) => {
      throw new AxiosError('HTTP 429', AxiosError.ERR_BAD_REQUEST, config, null, {
        status: 429,
        statusText: '429',
        data: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many' } },
        headers: {},
        config,
      });
    };

    await expect(liveWrites.batch('m1', 6, [{ endpoint: 'clock', body: {} }])).rejects.toMatchObject(
      { status: 429, code: 'RATE_LIMITED' },
    );
  });
});
