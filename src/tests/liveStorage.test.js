// Adapted from frontend/src/tests/liveStorage.test.js (Vitest → Jest). Where the
// web runs against jsdom's `localStorage`, this runs against the phone's real
// driver (lib/liveStorageDriver.js) over an in-memory disk, so the JSON round
// trip, the key layout and the `Storage` surface are the ones the app uses.
import { createLiveStorage } from '../lib/liveStorage.js';
import { createLiveStorageDriver } from '../lib/liveStorageDriver.js';
import { fakeDisk } from './helpers/fakeDisk.js';

// The device store itself: what it keeps, whose it is, and what it does when
// the device will not have it.

// A queued item and a base as the session really writes them: the shape checks
// below are only worth anything if what passes them is the real thing.
const QUEUE = [
  {
    clientActionId: 'id-1',
    kind: 'raid',
    endpoint: 'raid',
    body: { bonus: true },
    action: { seq: 1, type: 'raid', payload: {}, at: '2026-10-13T10:00:00.000Z', undone: false },
  },
];
const BASE = {
  setup: { sport: 'kabaddi', teams: { A: { teamId: 'tA' }, B: { teamId: 'tB' } } },
  serverActions: [{ seq: 1 }],
  version: 4,
};

// A whole device store in memory, which — unlike the driver — can be made to
// run out of room.
function fakeDevice({ failAfter = Infinity } = {}) {
  const held = new Map();
  let writes = 0;
  return {
    get length() {
      return held.size;
    },
    key: (index) => [...held.keys()][index] ?? null,
    getItem: (key) => held.get(key) ?? null,
    setItem(key, value) {
      writes += 1;
      if (writes > failAfter) throw new Error('full');
      held.set(key, String(value));
    },
    removeItem: (key) => void held.delete(key),
  };
}

let warnings;
let storage;
let device;

beforeEach(() => {
  warnings = [];
  device = createLiveStorageDriver({ disk: fakeDisk(), warn: () => {} });
  storage = createLiveStorage({ driver: device, warn: (message) => warnings.push(message) });
});

describe('what the device keeps', () => {
  it('round-trips a queue, a base and a draft through real storage', () => {
    expect(storage.status()).toBe('ok');
    storage.saveQueue('u1', 'm1', QUEUE);
    storage.saveBase('u1', 'm1', BASE);
    storage.saveDraft('u1', 'm1', {
      raiderId: 'p1',
      raidNumber: 3,
      touched: ['p9'],
      tackled: [],
      bonus: true,
    });

    expect(storage.loadQueue('u1', 'm1')).toEqual(QUEUE);
    expect(storage.loadBase('u1', 'm1')).toMatchObject(BASE);
    expect(storage.loadDraft('u1', 'm1')).toMatchObject({ raiderId: 'p1', touched: ['p9'] });
    // Each record says whose it is and when it was written.
    expect(storage.loadBase('u1', 'm1')).toMatchObject({ userId: 'u1', matchId: 'm1' });
    expect(storage.loadBase('u1', 'm1').savedAt).toEqual(expect.any(String));

    // The keys are the ones the rest of the app expects to find.
    expect(device.getItem('khelscore.live.u1.m1.queue')).toContain('id-1');
  });

  it('forgets a queue once it is empty, so a device does not collect them', () => {
    storage.saveQueue('u1', 'm1', QUEUE);
    storage.saveQueue('u1', 'm1', []);

    expect(storage.loadQueue('u1', 'm1')).toBeNull();
    expect(device.getItem('khelscore.live.u1.m1.queue')).toBeNull();
  });

  it('keeps one match apart from another, and one scorer from another', () => {
    storage.saveQueue('u1', 'm1', QUEUE);
    const other = (id) => [{ ...QUEUE[0], clientActionId: id }];
    storage.saveQueue('u1', 'm2', other('id-2'));
    storage.saveQueue('u2', 'm1', other('id-3'));

    expect(storage.loadQueue('u1', 'm1')).toEqual(QUEUE);
    expect(storage.loadQueue('u1', 'm2')).toEqual(other('id-2'));
    expect(storage.loadQueue('u2', 'm1')).toEqual(other('id-3'));

    storage.clear('u1', 'm1');
    expect(storage.loadQueue('u1', 'm1')).toBeNull();
    // Clearing one match leaves the others, including the other scorer's.
    expect(storage.loadQueue('u1', 'm2')).not.toBeNull();
    expect(storage.loadQueue('u2', 'm1')).not.toBeNull();
  });
});

describe('whose record it is', () => {
  it('will not hand one scorer another scorer record, and will not delete it', () => {
    storage.saveQueue('u2', 'm1', QUEUE);
    // The same key read as somebody else: a record that does not say it is
    // theirs is not theirs.
    expect(storage.loadQueue('u1', 'm1')).toBeNull();

    device.setItem(
      'khelscore.live.u1.m1.queue',
      JSON.stringify({ userId: 'u2', matchId: 'm1', items: QUEUE }),
    );
    expect(storage.loadQueue('u1', 'm1')).toBeNull();
    // Still there, untouched.
    expect(device.getItem('khelscore.live.u1.m1.queue')).toContain('u2');
    expect(storage.loadQueue('u2', 'm1')).toEqual(QUEUE);
  });

  it('reads a record that is not JSON, or is from another build, as absent', () => {
    device.setItem('khelscore.live.u1.m1.queue', 'not json');
    expect(storage.loadQueue('u1', 'm1')).toBeNull();
    device.setItem('khelscore.live.u1.m1.base', JSON.stringify({ nothing: true }));
    expect(storage.loadBase('u1', 'm1')).toBeNull();
  });
});

describe('how much the device keeps', () => {
  const savedDaysAgo = (matchId, days) => {
    storage.saveBase('u1', matchId, BASE);
    const key = `khelscore.live.u1.${matchId}.base`;
    const record = JSON.parse(device.getItem(key));
    const savedAt = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
    device.setItem(key, JSON.stringify({ ...record, savedAt }));
  };

  it('keeps the three newest matches and drops anything older than a fortnight', () => {
    savedDaysAgo('old', 20);
    savedDaysAgo('m1', 3);
    savedDaysAgo('m2', 2);
    savedDaysAgo('m3', 1);
    // A fourth match pushes the oldest of those out, and the stale one goes
    // whatever its place.
    storage.saveBase('u1', 'm4', BASE);

    expect(storage.list('u1').map((entry) => entry.matchId)).toEqual(['m4', 'm3', 'm2']);
    expect(storage.loadBase('u1', 'm1')).toBeNull();
    expect(storage.loadBase('u1', 'old')).toBeNull();
    // Only the base is tidied; a queue is the scorer's unsent work.
    storage.saveQueue('u1', 'm1', QUEUE);
    storage.saveBase('u1', 'm5', BASE);
    expect(storage.loadQueue('u1', 'm1')).toEqual(QUEUE);
  });

  it('tidies only the scorer own bases', () => {
    storage.saveBase('u2', 'theirs', BASE);
    for (const matchId of ['m1', 'm2', 'm3', 'm4']) storage.saveBase('u1', matchId, BASE);

    expect(storage.list('u1')).toHaveLength(3);
    expect(storage.loadBase('u2', 'theirs')).not.toBeNull();
  });
});

describe('a device that will not keep anything', () => {
  it('says so once when storage cannot be written at all', () => {
    const blocked = {
      length: 0,
      key: () => null,
      getItem: () => null,
      setItem: () => {
        throw new Error('denied');
      },
      removeItem: () => {},
    };
    const store = createLiveStorage({ driver: blocked, warn: (message) => warnings.push(message) });

    expect(store.status()).toBe('unavailable');
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('keep the app open');
    // Everything still answers, with nothing kept.
    expect(store.saveQueue('u1', 'm1', QUEUE)).toBe('unavailable');
    expect(store.loadQueue('u1', 'm1')).toBeNull();
    expect(store.list('u1')).toEqual([]);
  });

  it('stops the base but keeps the queue when there is no room left', () => {
    // The driver never throws (it answers from memory), so the full device is a
    // fake here — one that still round-trips everything, like the real one above.
    // The probe was the first write, the queue the second, so the base fails.
    const almostFull = fakeDevice({ failAfter: 2 });
    const store = createLiveStorage({
      driver: almostFull,
      warn: (message) => warnings.push(message),
    });

    expect(store.saveQueue('u1', 'm1', QUEUE)).toBe('ok');
    expect(store.saveBase('u1', 'm1', BASE)).toBe('ok');

    // The base did not fit, and says so — but the scorer's queue is what
    // durability means, and it is still being kept and still readable.
    expect(store.status()).toBe('ok');
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('cannot save the match view');
    expect(store.loadQueue('u1', 'm1')).toEqual(QUEUE);
    expect(store.loadBase('u1', 'm1')).toBeNull();
  });

  it('reports itself unavailable only when the queue cannot be written', () => {
    const noRoomAtAll = fakeDevice({ failAfter: 1 });
    const store = createLiveStorage({
      driver: noRoomAtAll,
      warn: (message) => warnings.push(message),
    });

    expect(store.saveQueue('u1', 'm1', QUEUE)).toBe('unavailable');
    expect(store.status()).toBe('unavailable');
    expect(warnings[0]).toContain('keep the app open');
  });
});

describe('a record that cannot be read', () => {
  const badRecords = {
    'a queue that is not a list': { part: 'queue', body: { items: 'oops' } },
    'a queue of nothing': { part: 'queue', body: { items: [null] } },
    'an item with no action': {
      part: 'queue',
      body: { items: [{ clientActionId: 'x', kind: 'raid', endpoint: 'raid', action: null }] },
    },
    'an item whose action has no time': {
      part: 'queue',
      body: {
        items: [{ clientActionId: 'x', kind: 'raid', endpoint: 'raid', action: { type: 'raid' } }],
      },
    },
    'a base whose log is a string': {
      part: 'base',
      body: { setup: { teams: {} }, serverActions: 'nope', version: 1 },
    },
    'a base with no usable setup': {
      part: 'base',
      body: { setup: { sport: 'kabaddi' }, serverActions: [], version: 1 },
    },
    'a base with no version': { part: 'base', body: { setup: { teams: {} }, serverActions: [] } },
    'a draft of nothing': { part: 'draft', body: { raiderId: 'p1', touched: 'all' } },
  };

  for (const [name, { part, body }] of Object.entries(badRecords)) {
    it(`reads ${name} as absent, and leaves it alone`, () => {
      const key = `khelscore.live.u1.m1.${part}`;
      device.setItem(
        key,
        JSON.stringify({ v: 1, userId: 'u1', matchId: 'm1', ...body }),
      );

      const load = { queue: storage.loadQueue, base: storage.loadBase, draft: storage.loadDraft };
      expect(load[part]('u1', 'm1')).toBeNull();
      expect(device.getItem(key)).not.toBeNull();
    });
  }

  it('reads a record from a build that knew other rules as absent', () => {
    storage.saveQueue('u1', 'm1', QUEUE);
    const key = 'khelscore.live.u1.m1.queue';
    const record = JSON.parse(device.getItem(key));
    expect(record.v).toBe(1);

    for (const v of [undefined, 0, 2, 'one']) {
      device.setItem(key, JSON.stringify({ ...record, v }));
      expect(storage.loadQueue('u1', 'm1')).toBeNull();
    }
  });

  it('sets a match records aside without deleting them, and starts clean', () => {
    storage.saveQueue('u1', 'm1', QUEUE);
    storage.saveBase('u1', 'm1', BASE);
    storage.saveQueue('u1', 'm2', QUEUE);

    expect(storage.quarantine('u1', 'm1')).toEqual([
      'khelscore.live.u1.m1.queue',
      'khelscore.live.u1.m1.base',
    ]);

    // Gone from where the console looks, still on the device under its own name.
    expect(storage.loadQueue('u1', 'm1')).toBeNull();
    expect(storage.loadBase('u1', 'm1')).toBeNull();
    expect(device.getItem('khelscore.live.u1.m1.queue.unreadable')).toContain('id-1');
    expect(device.getItem('khelscore.live.u1.m1.base.unreadable')).toContain('kabaddi');
    // And nothing else was touched.
    expect(storage.loadQueue('u1', 'm2')).toEqual(QUEUE);
  });
});
