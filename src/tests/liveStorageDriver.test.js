// The phone's device store behind lib/liveStorage.js: a synchronous `Storage`
// surface over memory, written through to AsyncStorage. Mobile only.
import { LIVE_KEY_PREFIX, createLiveStorageDriver } from '../lib/liveStorageDriver.js';
import { fakeDisk } from './helpers/fakeDisk.js';

const KEY = `${LIVE_KEY_PREFIX}u1.m1.queue`;

let warnings;
const build = (disk) =>
  createLiveStorageDriver({ disk, warn: (message) => warnings.push(message) });

beforeEach(() => {
  warnings = [];
});

describe('a tap never waits on the disk', () => {
  it('answers a read straight after a write, before the disk has it', async () => {
    const disk = fakeDisk();
    const driver = build(disk);

    driver.setItem(KEY, 'one');

    expect(driver.getItem(KEY)).toBe('one');
    expect(driver.length).toBe(1);
    expect(driver.key(0)).toBe(KEY);
    expect(disk.held.has(KEY)).toBe(false);

    await driver.flush();
    expect(disk.held.get(KEY)).toBe('one');
  });

  it('writes a burst of taps as one disk write, of the last value', async () => {
    const disk = fakeDisk();
    const driver = build(disk);

    for (let i = 0; i < 60; i += 1) driver.setItem(KEY, `tap ${i}`);
    await driver.flush();

    expect(disk.held.get(KEY)).toBe('tap 59');
    expect(disk.calls).toEqual(['multiSet']);
  });

  it('never lets a write overtake a later removal of the same key', async () => {
    const disk = fakeDisk();
    const driver = build(disk);

    driver.setItem(KEY, 'queued');
    driver.removeItem(KEY);
    await driver.flush();

    expect(driver.getItem(KEY)).toBeNull();
    expect(disk.held.has(KEY)).toBe(false);
  });
});

describe('what the disk already holds', () => {
  it('is read once, and only the live store keys are taken', async () => {
    const disk = fakeDisk({ [KEY]: 'saved', 'khelscore.ui': 'someone else' });
    const driver = build(disk);

    await Promise.all([driver.ready(), driver.ready()]);
    await driver.ready();

    expect(driver.getItem(KEY)).toBe('saved');
    expect(driver.getItem('khelscore.ui')).toBeNull();
    expect(disk.reads).toBe(1);
  });

  it('keeps a value written before the read finished, as the newer one', async () => {
    const disk = fakeDisk({ [KEY]: 'older' });
    const driver = build(disk);

    const reading = driver.ready();
    driver.setItem(KEY, 'newer');
    await reading;
    await driver.flush();

    expect(driver.getItem(KEY)).toBe('newer');
    expect(disk.held.get(KEY)).toBe('newer');
  });

  it('does not bring back a key removed before the read finished', async () => {
    const disk = fakeDisk({ [KEY]: 'sent already' });
    const driver = build(disk);

    const reading = driver.ready();
    driver.removeItem(KEY);
    await reading;
    await driver.flush();

    expect(driver.getItem(KEY)).toBeNull();
    expect(disk.held.has(KEY)).toBe(false);
  });
});

describe('a disk that fails', () => {
  it('says so once and keeps answering from memory', async () => {
    const disk = fakeDisk();
    const driver = build(disk);
    disk.fail();

    driver.setItem(KEY, 'one');
    await driver.flush();
    driver.setItem(KEY, 'two');
    await driver.flush();

    expect(driver.getItem(KEY)).toBe('two');
    expect(warnings).toHaveLength(1);

    // Once the disk is back, the next change carries the current value down.
    disk.fail(false);
    driver.setItem(KEY, 'three');
    await driver.flush();
    expect(disk.held.get(KEY)).toBe('three');
  });

  it('starts from memory when the saved records cannot be read', async () => {
    const disk = fakeDisk({ [KEY]: 'saved' });
    disk.fail();
    const driver = build(disk);

    await driver.ready();

    expect(driver.getItem(KEY)).toBeNull();
    expect(warnings).toHaveLength(1);
    driver.setItem(KEY, 'fresh');
    expect(driver.getItem(KEY)).toBe('fresh');
  });
});
