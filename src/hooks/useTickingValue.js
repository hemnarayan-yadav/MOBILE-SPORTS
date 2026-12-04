import { useEffect, useReducer, useRef } from 'react';
import { subscribeTick } from '../lib/ticker.js';

// A value that changes with time — a clock's text, a colour band — read in the
// one small component that shows it. While `running`, the shared ticker
// (lib/ticker.js) asks again a few times a second, and the component re-renders
// only when the answer is different from what is on screen. Nothing above it
// re-renders for time at all.
//
// `read` is called during render, so it must be cheap and pure; it may change
// identity every render.
export function useTickingValue(read, running) {
  const [, rerender] = useReducer((count) => count + 1, 0);
  const latest = useRef(read);
  latest.current = read;
  const value = read();
  const shown = useRef(value);
  shown.current = value;

  useEffect(() => {
    if (!running) return undefined;
    return subscribeTick(() => {
      if (!Object.is(latest.current(), shown.current)) rerender();
    });
  }, [running]);

  return value;
}
