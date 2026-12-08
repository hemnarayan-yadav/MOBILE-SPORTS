// The offline scoreboard's settings menu, opened from the operator's •••.
// The announcer's calls are not in it, nor anywhere to tap: the board makes
// them itself (boardCalls.test.js).
import { act, render } from '@testing-library/react-native';
import BoardMenu from '../components/scoreboard/BoardMenu.jsx';
import { BOARD_THEMES, boardPalette } from '../components/scoreboard/boardTheme.js';
import { useBoardStore } from '../store/boardStore.js';
import '../i18n/index.js';

describe('the settings menu', () => {
  beforeEach(() => {
    useBoardStore.setState({ theme: BOARD_THEMES.CLEAN, sound: true });
  });

  const showMenu = async (props = {}) => {
    const view = await render(
      <BoardMenu
        open
        onClose={jest.fn()}
        palette={boardPalette(BOARD_THEMES.CLEAN)}
        inPlay
        phaseAction={{ label: 'End half', onPress: jest.fn() }}
        onNewMatch={jest.fn()}
        {...props}
      />,
    );
    await act(async () => {});
    return view;
  };

  it('holds the board’s settings, and no calls to tap', async () => {
    const view = await showMenu();
    expect(view.getByText('Board settings')).toBeTruthy();
    expect(view.getByLabelText('Clean')).toBeTruthy();
    expect(view.getByLabelText('Night')).toBeTruthy();
    expect(view.getByLabelText('Sound is on')).toBeTruthy();
    expect(view.getByLabelText('+30 s')).toBeTruthy();
    expect(view.getByLabelText('−30 s')).toBeTruthy();
    expect(view.getByLabelText('First half (minutes)')).toBeTruthy();
    expect(view.getByLabelText('Second half (minutes)')).toBeTruthy();
    expect(view.getByText('New match')).toBeTruthy();
    expect(view.getByTestId('board-phase-action')).toBeTruthy();
    expect(view.queryByLabelText('Play sound 1, 1 Min')).toBeNull();
  });

  it('draws nothing while it is closed', async () => {
    const view = await showMenu({ open: false });
    expect(view.queryByText('Board settings')).toBeNull();
  });
});
