// The offline scoreboard's two full screens, drawn on their own: a team's
// entry (its name alone, in the team's light) and the home screen (the
// wordmark and "Free Scoreboard"). Each closes with its ✕. One render per test
// file would be safest in this renderer (see scoreboard.test.jsx), so the
// event is the last thing each test does.
import { act, fireEvent, render } from '@testing-library/react-native';
import { BoardEntry, BoardHome } from '../components/scoreboard/BoardScreens.jsx';
import { BOARD_THEMES, boardPalette } from '../components/scoreboard/boardTheme.js';
import '../i18n/index.js';

const settle = () => act(async () => {});

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

it('draws the home screen: the wordmark and its one line, in both languages alike', async () => {
  const onClose = jest.fn();
  const view = await render(
    <BoardHome palette={boardPalette(BOARD_THEMES.CLEAN)} onClose={onClose} />,
  );
  await settle();
  expect(view.getByTestId('board-home-screen')).toBeTruthy();
  expect(view.getByLabelText('KhelScore')).toBeTruthy();
  expect(view.getByText('FREE SCOREBOARD')).toBeTruthy();
  expect(view.queryByTestId('board-entry')).toBeNull();
});

it('draws a team’s entry — its name, nothing else — and closes on ✕', async () => {
  const onClose = jest.fn();
  const view = await render(<BoardEntry name="Raipur" accent="#C2410C" onClose={onClose} />);
  await settle();
  expect(view.getByTestId('board-entry')).toBeTruthy();
  // The name is drawn once a scene; the rising scene draws it a letter at a time.
  expect(view.getAllByText('RAIPUR').length).toBeGreaterThan(0);
  expect(view.getAllByText('R').length).toBeGreaterThan(0);

  fireEvent.press(view.getByTestId('board-screen-close'));
  expect(onClose).toHaveBeenCalledTimes(1);
});
