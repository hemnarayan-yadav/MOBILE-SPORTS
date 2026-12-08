// The two team cards on a 4:3 tablet: the + and − go under the score, the +
// at the board's outer edge on both cards, and the song button answers a
// double tap only. One render, events last (see scoreboard.test.jsx).
import { StyleSheet, View } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import BoardSide from '../components/scoreboard/BoardSide.jsx';
import { BOARD_THEMES, boardPalette, boardScale } from '../components/scoreboard/boardTheme.js';
import '../i18n/index.js';

const IPAD = boardScale({ width: 1024, height: 768 });

const card = (side, onEntry) => (
  <BoardSide
    side={side}
    name="Raipur"
    score={7}
    placeholder={`Team ${side}`}
    scoreLabel="Score"
    addLabel="Add a point"
    removeLabel="Take a point back"
    entryLabel="Entry song: tap twice to play"
    palette={boardPalette(BOARD_THEMES.CLEAN)}
    scale={IPAD}
    onAdd={jest.fn()}
    onRemove={jest.fn()}
    onRename={jest.fn()}
    onEntry={onEntry}
  />
);

const flexOf = (node) => StyleSheet.flatten(node.props.style).flexDirection;

it('puts + and − under the score on a 4:3 tablet, + outermost, and plays a song on a double tap', async () => {
  expect(boardScale({ width: 915, height: 412 }).stepsBelow).toBe(false);
  expect(boardScale({ width: 1280, height: 800 }).stepsBelow).toBe(false);
  expect(IPAD.stepsBelow).toBe(true);

  const onEntry = jest.fn();
  const view = await render(
    <View>
      {card('A', onEntry)}
      {card('B', jest.fn())}
    </View>,
  );
  await act(async () => {});

  const [rowA, rowB] = view.getAllByTestId('board-steps-below');
  expect(flexOf(rowA)).toBe('row');
  expect(flexOf(rowB)).toBe('row-reverse');
  expect(view.getAllByLabelText('Add a point')).toHaveLength(2);

  const [songA] = view.getAllByTestId('board-entry-song');
  fireEvent.press(songA);
  expect(onEntry).not.toHaveBeenCalled();
  fireEvent.press(songA);
  expect(onEntry).toHaveBeenCalledTimes(1);
});
