// The device store behind lib/liveStorage.js on a phone. Mobile only.
//
// liveStorage was written against the browser's `localStorage`, whose reads and
// writes are synchronous: a tap is saved before anything else can happen, and
// the session never waits on the disk. A phone has no such store — AsyncStorage
// is asynchronous — so this driver gives liveStorage the same synchronous
// `Storage` surface over memory, and writes through to AsyncStorage behind it:
//
//   - every read and write is answered from memory at once, so a tap never waits
//     on the disk and the console's speed is not the storage's business;
//   - each change marks its key, and one writer at a time copies the marked keys'
//     *current* values to AsyncStorage, in order. A burst of taps is a handful of
//     disk writes, never one per tap, and a key written then removed can never
//     reach the disk the other way round;
//   - what the disk already holds is read once (`ready()`), before a session may
//     restore from it. A key written in the meantime is newer than the disk's
//     copy and keeps its value.
//
// The one thing an asynchronous disk cannot give: the few milliseconds between
// a tap and its write. An app killed outright in that gap loses that tap's
// record; Android lets a backgrounded app finish such a write.
//
// Only liveStorage's own keys (`khelscore.live.`) are read back; everything
// else in AsyncStorage belongs to someone else.
import AsyncStorage from '@react-native-async-storage/async-storage';

export const LIVE_KEY_PREFIX = 'khelscore.live.';

/**
 * @param {object} [options]
 * @param {object} [options.disk] AsyncStorage's interface; the real one by default.
 * @param {(message: string, error: unknown) => void} [options.warn]
 */
export function createLiveStorageDriver({ disk = AsyncStorage, warn = console.warn } = {}) {
  const memory = new Map();
  // Keys changed since they were last written to the disk.
  const dirty = new Set();
  // Keys changed before the disk was read: the disk's copy of them is older.
  const touched = new Set();
  let hydration = null;
  let writing = null;
  let warned = false;

  function report(error) {
    if (warned) return;
    warned = true;
    warn('KhelScore: the live queue could not be written to this device.', error);
  }

  async function writeDirty() {
    while (dirty.size > 0) {
      const keys = [...dirty];
      dirty.clear();
      const sets = [];
      const removes = [];
      for (const key of keys) {
        if (memory.has(key)) sets.push([key, memory.get(key)]);
        else removes.push(key);
      }
      try {
        if (sets.length > 0) await disk.multiSet(sets);
        if (removes.length > 0) await disk.multiRemove(removes);
      } catch (error) {
        // Not retried here: the next change marks its key again, and the memory
        // copy — what the session reads — is untouched.
        report(error);
      }
    }
  }

  // The writer starts a microtask later, so every change made in the same
  // stretch of JavaScript — one tap's queue and draft, a burst of taps — leaves
  // one disk write behind it.
  function scheduleWrite() {
    writing ??= Promise.resolve()
      .then(writeDirty)
      .finally(() => {
        writing = null;
        if (dirty.size > 0) scheduleWrite();
      });
  }

  function changed(key) {
    touched.add(key);
    dirty.add(key);
    scheduleWrite();
  }

  async function hydrate() {
    try {
      const keys = (await disk.getAllKeys()).filter((key) => key.startsWith(LIVE_KEY_PREFIX));
      const pairs = keys.length > 0 ? await disk.multiGet(keys) : [];
      for (const [key, value] of pairs) {
        if (value !== null && !touched.has(key)) memory.set(key, value);
      }
    } catch (error) {
      // The console still works from memory; it just starts without what the
      // device held.
      warn('KhelScore: the live data saved on this device could not be read.', error);
    }
  }

  return {
    // The `Storage` surface liveStorage uses.
    getItem: (key) => (memory.has(key) ? memory.get(key) : null),
    setItem(key, value) {
      memory.set(key, String(value));
      changed(key);
    },
    removeItem(key) {
      if (!memory.has(key) && touched.has(key)) return;
      memory.delete(key);
      changed(key);
    },
    key: (index) => [...memory.keys()][index] ?? null,
    get length() {
      return memory.size;
    },

    /** Resolves once the disk's records are in memory. Safe to call repeatedly. */
    ready() {
      hydration ??= hydrate();
      return hydration;
    },

    /** Resolves once every change so far is on the disk. */
    async flush() {
      while (writing) await writing;
    },
  };
}

/** The driver the app uses. Tests build their own over a fake disk. */
export const liveStorageDriver = createLiveStorageDriver();
