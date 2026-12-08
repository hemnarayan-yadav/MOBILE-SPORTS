// The score on the offline scoreboard keeps one size from 0 to 99: it is
// sized for two figures, so "8" is drawn as large as "10" in the same box. The
// two cards mirror each other, the + at the board's outer edge on both.
// One render per file: in this renderer a render after an event comes back
// empty (see the note in scoreboard.test.jsx), and a layout is an event.
import { StyleSheet, View } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import BoardSide from '../components/scoreboard/BoardSide.jsx';
import { BOARD_THEMES, boardPalette, boardScale } from '../components/scoreboard/boardTheme.js';
import '../i18n/index.js';

const scale = boardScale({ width: 915, height: 412 });
const palette = boardPalette(BOARD_THEMES.CLEAN);

const card = (side, score) => (
  <BoardSide
    side={side}
    name=""
    score={score}
    placeholder={`Team ${side}`}
    scoreLabel="Score"
    addLabel="Add a point"
    removeLabel="Take a point back"
    entryLabel="Entry song: tap twice to play"
    palette={palette}
    scale={scale}
    onAdd={jest.fn()}
    onRemove={jest.fn()}
    onRename={jest.fn()}
    onEntry={jest.fn()}
  />
);

it('mirrors the cards, and draws a score of one figure at the size of a score of two', async () => {
  const view = await render(
    <View>
      {card('A', 8)}
      {card('B', 10)}
    </View>,
  );
  await act(async () => {});
  // Side by side on a phone: the + at the outer edge of each card.
  const [boxA, boxB] = view.getAllByTestId('board-score-box');
  expect(StyleSheet.flatten(boxA.parent.props.style).flexDirection).toBe('row');
  expect(StyleSheet.flatten(boxB.parent.props.style).flexDirection).toBe('row-reverse');

  const layout = { nativeEvent: { layout: { width: 200, height: 300, x: 0, y: 0 } } };
  for (const box of view.getAllByTestId('board-score-box')) fireEvent(box, 'layout', layout);
  await act(async () => {});

  const sizeOf = (label) => StyleSheet.flatten(view.getByLabelText(label).props.style).fontSize;
  expect(sizeOf('Score: 8')).toBe(Math.floor(200 / (2 * 0.52)));
  expect(sizeOf('Score: 10')).toBe(sizeOf('Score: 8'));
});
