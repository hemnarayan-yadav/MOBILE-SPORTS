// The offline scoreboard driven from the screen: a team's song on a double
// tap, and the call the second half's first start makes. The native pieces and
// the sounds are faked, as in scoreboard.test.jsx; everything that taps is one
// test in one render (see the note at the top of that file). The renderer does
// not mount a modal opened by an event, so the two full screens themselves are
// boardScreenViews.test.jsx.
jest.mock('../lib/boardNative.js', () => ({
  holdScreenOn: jest.fn().mockResolvedValue(true),
  releaseScreen: jest.fn().mockResolvedValue(true),
  lockOrientation: jest.fn().mockResolvedValue(true),
  canShare: jest.fn().mockResolvedValue(true),
}));
jest.mock('../lib/shareResultCard.js', () => ({ shareResultCard: jest.fn().mockResolvedValue(true) }));
jest.mock('../lib/boardSounds.js', () => ({
  COUNTDOWN_AT_SECONDS: 10,
  BOARD_CALLS: jest.requireActual('../lib/boardSounds.js').BOARD_CALLS,
  playBoardSound: jest.fn().mockResolvedValue(true),
  stopCountdown: jest.fn(),
  releaseBoardSounds: jest.fn(),
  preloadBoardSounds: jest.fn(),
  playCall: jest.fn(),
  stopCall: jest.fn(),
  playEntry: jest.fn(),
  stopEntry: jest.fn(),
}));

import { act, fireEvent, render } from '@testing-library/react-native';
import ScoreboardScreen from '../app/scoreboard.jsx';
import { playCall, playEntry } from '../lib/boardSounds.js';
import { BOARD_THEMES } from '../components/scoreboard/boardTheme.js';
import { useBoardStore } from '../store/boardStore.js';
import '../i18n/index.js';

const board = () => useBoardStore.getState();
const settle = () => act(async () => {});
const press = async (element) => {
  fireEvent.press(element);
  await settle();
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  board().newMatch();
  board().setHalfMinutes(1, 10);
  board().setHalfMinutes(2, 10);
  useBoardStore.setState({ theme: BOARD_THEMES.CLEAN, sound: true });
});

afterEach(() => {
  jest.useRealTimers();
});

it('plays a team’s song on a double tap, and calls the second half’s start once', async () => {
  board().setName('A', 'Raipur');
  board().endHalf();
  const view = await render(<ScoreboardScreen />);
  await settle();

  // No call row on the board any more.
  expect(view.queryByLabelText('Play sound 1, 1 Min')).toBeNull();
  expect(view.getByTestId('board-home')).toBeTruthy();

  // One tap on the song button does nothing; a second, at once, plays it.
  const [songA] = view.getAllByTestId('board-entry-song');
  await press(songA);
  expect(playEntry).not.toHaveBeenCalled();
  await press(songA);
  expect(playEntry).toHaveBeenCalledWith('A', expect.any(Function));

  // The second half's first start is announced; a restart is not.
  await press(view.getByTestId('board-clock-toggle'));
  expect(playCall).toHaveBeenCalledWith('secondHalfStart');
  await act(async () => {
    jest.advanceTimersByTime(1000);
  });
  await press(view.getByTestId('board-clock-toggle'));
  await press(view.getByTestId('board-clock-toggle'));
  expect(playCall).toHaveBeenCalledTimes(1);
});
