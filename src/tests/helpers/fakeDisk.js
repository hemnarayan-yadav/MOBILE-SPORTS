// AsyncStorage's interface in memory, for lib/liveStorageDriver.js. Unlike the
// library's own Jest mock it can be made to fail, and it records the calls, so
// a test can see what reached the disk and in which order.
export function fakeDisk(initial = {}) {
  const held = new Map(Object.entries(initial));
  const calls = [];
  let failing = false;
  let reads = 0;

  const guard = (name) => {
    calls.push(name);
    if (failing) return Promise.reject(new Error(`${name} failed`));
    return null;
  };

  return {
    held,
    calls,
    /** Every call from now on rejects, until `fail(false)`. */
    fail(value = true) {
      failing = value;
    },
    get reads() {
      return reads;
    },
    getAllKeys() {
      reads += 1;
      return guard('getAllKeys') ?? Promise.resolve([...held.keys()]);
    },
    multiGet(keys) {
      return guard('multiGet') ?? Promise.resolve(keys.map((key) => [key, held.get(key) ?? null]));
    },
    multiSet(pairs) {
      const failed = guard('multiSet');
      if (failed) return failed;
      for (const [key, value] of pairs) held.set(key, value);
      return Promise.resolve();
    },
    multiRemove(keys) {
      const failed = guard('multiRemove');
      if (failed) return failed;
      for (const key of keys) held.delete(key);
      return Promise.resolve();
    },
  };
}
