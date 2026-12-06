// The announcer's calls on the offline scoreboard: the sound module's list and
// its fallback, the row of tiles the board always shows, and the settings menu
// that the ••• opens.
//
// The players themselves are not driven here: expo-audio is loaded with a
// dynamic import (so a build without it still opens the board), and this test
// runner cannot run one — so in Jest the module finds no audio, which is
// exactly the old-build case. One call at a time, the second tap and the end
// of a take are the web's same rules, covered in frontend
// offlineScoreboard.test.jsx.
import { act, render } from '@testing-library/react-native';
import BoardMenu from '../components/scoreboard/BoardMenu.jsx';
import BoardVoices from '../components/scoreboard/BoardVoices.jsx';
import { BOARD_THEMES, boardPalette } from '../components/scoreboard/boardTheme.js';
import { BOARD_VOICES, playingVoice, subscribeVoice, toggleVoice } from '../lib/boardSounds.js';
import { useBoardStore } from '../store/boardStore.js';
import '../i18n/index.js';

describe('the announcer’s calls', () => {
  it('are the nineteen in the design, in its order', () => {
    expect(BOARD_VOICES).toHaveLength(19);
    expect(BOARD_VOICES.slice(0, 4)).toEqual([
      'oneMinute',
      'secondHalfStart',
      'threeMinutes',
      'allOut',
    ]);
    expect(BOARD_VOICES[18]).toBe('tossDone');
  });

  it('leave no tile lit when this build cannot play audio', async () => {
    const heard = jest.fn();
    const unsubscribe = subscribeVoice(heard);
    await toggleVoice('allOut');
    expect(playingVoice()).toBeNull();
    // Lit for the tap, then dark again: the tile answered and did not lie.
    expect(heard).toHaveBeenCalledTimes(2);
    unsubscribe();
  });
});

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

  it('holds the board’s settings, and none of the calls', async () => {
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

describe('the row of calls', () => {
  const showRow = async (muted) => {
    const view = await render(
      <BoardVoices palette={boardPalette(BOARD_THEMES.CLEAN)} muted={muted} />,
    );
    await act(async () => {});
    return view;
  };

  it('draws the nineteen calls as numbered tiles', async () => {
    const view = await showRow(false);
    expect(view.getByLabelText('Play sound 1, 1 Min')).toBeTruthy();
    expect(view.getByLabelText('Play sound 4, All Out')).toBeTruthy();
    expect(view.getByLabelText('Play sound 19, Toss Done')).toBeTruthy();
    expect(view.getByText('19')).toBeTruthy();
    expect(view.getByLabelText('Play sound 4, All Out').props.accessibilityState.disabled).toBe(
      false,
    );
  });

  it('leaves the calls untappable while the board is silent', async () => {
    const view = await showRow(true);
    expect(view.getByLabelText('Play sound 4, All Out').props.accessibilityState.disabled).toBe(
      true,
    );
  });
});
