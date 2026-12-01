import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { usageApi } from '../api/usage.api.js';
import { useBoardUsage } from '../hooks/useBoardUsage.js';
import { updateNotes, watchBoard } from '../lib/boardUsageNotes.js';
import { useAuthStore } from '../store/authStore.js';
import { useBoardStore } from '../store/boardStore.js';
import { BOARD_USAGE_KEY, parseNotes } from '../utils/boardUsage.js';

const notes = async () => parseNotes(await AsyncStorage.getItem(BOARD_USAGE_KEY));
// Every queued note written.
const settled = () => updateNotes((current) => current);

beforeEach(async () => {
  await settled();
  await AsyncStorage.clear();
  useBoardStore.getState().newMatch();
  useBoardStore.setState({ hasHydrated: true });
  useAuthStore.setState({ user: null, accessToken: null });
});
afterEach(() => jest.restoreAllMocks());

describe('the scoreboard’s notes on the phone', () => {
  it('are one finished match, with no names or scores, however fast it is tapped', async () => {
    const stop = watchBoard(useBoardStore, () => 'u1');
    const board = useBoardStore.getState();
    board.setName('A', 'Rohtak');
    for (let i = 0; i < 5; i += 1) board.addPoint('A', 1);
    board.endHalf();
    board.endMatch();
    stop();
    await settled();

    const kept = await notes();
    expect(kept).toMatchObject({ open: null, done: [{ userId: 'u1', finished: true }] });
    expect(kept.done).toHaveLength(1);
    expect(JSON.stringify(kept)).not.toMatch(/Rohtak|score/);
  });

  it('do not begin because a saved match came back', async () => {
    useBoardStore.setState({ hasHydrated: false });
    const stop = watchBoard(useBoardStore, () => 'u1');
    useBoardStore.getState().addPoint('A', 3);
    stop();
    await settled();
    expect((await notes()).open).toBeNull();
  });
});

describe('sending them', () => {
  const done = [{ id: 'board-1', userId: 'u1', startedAt: 1000, endedAt: 2000, finished: true }];

  it('waits for somebody to be signed in, and lets go of what was sent', async () => {
    const send = jest.spyOn(usageApi, 'boardSessions').mockResolvedValue({});
    await AsyncStorage.setItem(BOARD_USAGE_KEY, JSON.stringify({ open: null, done }));
    await renderHook(() => useBoardUsage());
    await settled();
    expect(send).not.toHaveBeenCalled();

    await act(async () => useAuthStore.setState({ user: { id: 'u1', role: 'user' }, accessToken: 't' }));
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    expect(send.mock.calls[0][0]).toMatchObject({ client: 'mobile', sessions: [{ id: 'board-1', finished: true }] });
    await waitFor(async () => expect((await notes()).done).toEqual([]));
  });

  it('keeps them when the phone has no signal', async () => {
    jest.spyOn(usageApi, 'boardSessions').mockRejectedValue(new Error('offline'));
    await AsyncStorage.setItem(BOARD_USAGE_KEY, JSON.stringify({ open: null, done }));
    useAuthStore.setState({ user: { id: 'u1', role: 'user' }, accessToken: 't' });
    await renderHook(() => useBoardUsage());
    await waitFor(() => expect(usageApi.boardSessions).toHaveBeenCalled());
    await settled();
    expect((await notes()).done).toEqual(done);
  });
});
