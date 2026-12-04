// The one timer behind every running clock on the live console.
//
// The console's rule is that time never re-renders the panel: the match clock
// and the raid clock are two small texts that read the time themselves. They
// share this single interval rather than keeping one each, it runs only while
// one of them is counting, and a listener re-renders only when the text it
// shows has changed — once a second, not four times.
const TICK_MS = 250;

const listeners = new Set();
let timer = null;

function tick() {
  for (const listener of listeners) listener();
}

/** Calls `listener` every tick until the returned function is called. */
export function subscribeTick(listener) {
  listeners.add(listener);
  timer ??= setInterval(tick, TICK_MS);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };
}

/** How many listeners are counting. Read by tests. */
export const tickListenerCount = () => listeners.size;
