// The console's clocks: one shared timer, running only while something counts,
// and a clock text that re-renders only when what it shows has changed
// (lib/ticker.js, hooks/useTickingValue.js).
import { act, render } from '@testing-library/react-native';
import { Text } from 'react-native';
import { useTickingValue } from '../hooks/useTickingValue.js';
import { tickListenerCount } from '../lib/ticker.js';

let renders;
let now;

function Clock({ running }) {
  renders += 1;
  const seconds = useTickingValue(() => Math.floor(now / 1000), running);
  return <Text>{seconds}</Text>;
}

beforeEach(() => {
  jest.useFakeTimers();
  renders = 0;
  now = 0;
});

afterEach(() => {
  jest.useRealTimers();
});

it('re-renders once a second however often it ticks', async () => {
  const screen = await render(<Clock running />);
  const first = renders;

  // Four ticks inside the same second change nothing on screen.
  await act(async () => {
    now = 900;
    jest.advanceTimersByTime(1_000);
  });
  expect(renders).toBe(first);

  await act(async () => {
    now = 1_100;
    jest.advanceTimersByTime(250);
  });
  expect(renders).toBe(first + 1);
  expect(screen.getByText('1')).toBeTruthy();
  await screen.unmount();
});

it('keeps no timer while nothing is counting, and one for any number of clocks', async () => {
  const stopped = await render(<Clock running={false} />);
  expect(tickListenerCount()).toBe(0);
  await stopped.unmount();

  const started = jest.spyOn(global, 'setInterval');
  const cleared = jest.spyOn(global, 'clearInterval');
  const a = await render(<Clock running />);
  const b = await render(<Clock running />);
  expect(tickListenerCount()).toBe(2);
  expect(started).toHaveBeenCalledTimes(1);

  await a.unmount();
  expect(cleared).not.toHaveBeenCalled();
  await b.unmount();
  expect(tickListenerCount()).toBe(0);
  expect(cleared).toHaveBeenCalledTimes(1);
  started.mockRestore();
  cleared.mockRestore();
});
