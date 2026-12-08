// One team's card on the offline scoreboard: the score must always show whole.
// On a tablet (or a narrow phone) a two-figure score did not fit between its + and − at full
// size and was cut to "1…"; it is now drawn small enough to fit the width its
// box is laid out at, and never ellipsized.
import { act, fireEvent, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import BoardSide from '../components/scoreboard/BoardSide.jsx';
import { BOARD_THEMES, boardPalette, boardScale } from '../components/scoreboard/boardTheme.js';

const scale = boardScale({ width: 780, height: 340 });

const showSide = async (score) => {
  const view = await render(
    <BoardSide
      side="A"
      name="Biroda"
      score={score}
      placeholder="Team A"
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
    />,
  );
  await act(async () => {});
  return view;
};

const sizeOf = (node) => StyleSheet.flatten(node.props.style).fontSize;

// The layout event of the score's box, as the native side reports it.
const layOut = async (node, width) => {
  fireEvent(node, 'layout', { nativeEvent: { layout: { width, height: 200, x: 0, y: 0 } } });
  await act(async () => {});
};

// One test, one render: in this project's renderer every render after an
// event in the same file comes back empty (see scoreboard.test.jsx).
describe('a team card on the scoreboard', () => {
  it('draws "10" small enough to fit a narrow box (a tablet), never cut short', async () => {
    const view = await showSide(10);
    const score = view.getByLabelText('Score: 10');
    expect(score.props.ellipsizeMode).toBe('clip');
    // Before its box is measured, the score is at full size.
    expect(sizeOf(score)).toBe(scale.score);

    await layOut(score, 150);
    const size = sizeOf(view.getByLabelText('Score: 10'));
    expect(size).toBeLessThan(scale.score);
    // Two figures, each at most 0.52 of the type size, within the 150 laid out.
    expect(size * 0.52 * 2).toBeLessThanOrEqual(150);
  });
});
