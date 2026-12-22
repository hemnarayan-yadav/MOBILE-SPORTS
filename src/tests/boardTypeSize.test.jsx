// No text on the board is ever asked for at a size below MIN_TYPE. Android
// throws on a text size that is not positive when letter spacing is set
// ("FontSize should be a positive value"), which closed the app on phones whose
// first frame of the board — portrait, before the landscape lock — measured
// the team cards narrower than their names (Play vitals, build 27, 2026-12-22).
// One render per file: a layout is an event (see scoreboard.test.jsx).
import { StyleSheet, View } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import BoardSide from '../components/scoreboard/BoardSide.jsx';
import {
  BOARD_THEMES,
  MIN_TYPE,
  boardPalette,
  boardScale,
  typeSize,
} from '../components/scoreboard/boardTheme.js';
import '../i18n/index.js';

// The portrait frame of a small phone with a large display size.
const scale = boardScale({ width: 320, height: 640 });

const card = (side) => (
  <BoardSide
    side={side}
    name="DARGAON VEER SHIVA JII XI"
    score={12}
    placeholder={`Team ${side}`}
    scoreLabel="Score"
    addLabel="Add a point"
    removeLabel="Take a point back"
    entryLabel="Entry song: tap twice to play"
    palette={boardPalette(BOARD_THEMES.CLEAN)}
    scale={scale}
    onAdd={jest.fn()}
    onRemove={jest.fn()}
    onRename={jest.fn()}
    onEntry={jest.fn()}
  />
);

it('keeps every size positive however small the screen or the measured box', () => {
  expect(typeSize(0)).toBe(MIN_TYPE);
  expect(typeSize(-14)).toBe(MIN_TYPE);
  expect(typeSize(Number.NaN)).toBe(MIN_TYPE);
  expect(typeSize(Number.POSITIVE_INFINITY)).toBe(MIN_TYPE);
  expect(typeSize(40)).toBe(40);

  const empty = boardScale({ width: 0, height: 0 });
  for (const key of ['pill', 'clock', 'raidNumber', 'raidLabel', 'teamName', 'score', 'label']) {
    expect(empty[key]).toBeGreaterThanOrEqual(MIN_TYPE);
  }
});

it('draws a long name and the score at a positive size in a card too narrow for them', async () => {
  const view = await render(<View>{card('A')}</View>);
  await act(async () => {});

  // Narrower than the song button and the padding together: the room left
  // for the name is below zero, which used to give a negative size.
  const narrow = (width) => ({ nativeEvent: { layout: { width, height: 40, x: 0, y: 0 } } });
  fireEvent(view.getByTestId('board-name-row'), 'layout', narrow(30));
  fireEvent(view.getByTestId('board-score-box'), 'layout', narrow(0.5));
  await act(async () => {});

  const nameStyle = StyleSheet.flatten(view.getByText('DARGAON VEER SHIVA JII XI').props.style);
  expect(nameStyle.fontSize).toBe(MIN_TYPE);
  expect(nameStyle.letterSpacing).toBeGreaterThan(0);
  expect(StyleSheet.flatten(view.getByLabelText('Score: 12').props.style).fontSize).toBe(MIN_TYPE);
});
