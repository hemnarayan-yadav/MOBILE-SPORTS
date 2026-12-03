// The console's chip rows (components/control/console/ChipSection.jsx). When a
// raid ends the sides swap and every row shows the other team: the chips must
// be relabelled in place, not torn down and built again, which cost a long
// frame on each commit in a release build.
import { fireEvent, render, screen, userEvent } from '@testing-library/react-native';
import ChipSection from '../components/control/console/ChipSection.jsx';

const team = (prefix, count) =>
  Array.from({ length: count }, (_, index) => ({
    id: `${prefix}${index}`,
    number: String(index + 1),
    label: `${prefix} ${index + 1}`,
    fullName: `${prefix} player ${index + 1}`,
    state: 'idle',
  }));

const row = (chips, onPick = jest.fn()) => (
  <ChipSection row="raid" title="Raid list" hint="Tap the raider" chips={chips} onPick={onPick} />
);

describe('a chip row', () => {
  it('keeps its chips when the other team takes the row', async () => {
    const view = await render(row(team('Home', 7)));
    const before = screen.getAllByRole('button');

    await view.rerender(row(team('Away', 7)));
    const after = screen.getAllByRole('button');

    expect(after).toHaveLength(7);
    after.forEach((chip, slot) => expect(chip).toBe(before[slot]));
    expect(screen.getByLabelText('Away player 1')).toBe(before[0]);
  });

  it('picks the player now shown in the chip', async () => {
    const onPick = jest.fn();
    const view = await render(row(team('Home', 7), onPick));
    await view.rerender(row(team('Away', 7), onPick));

    fireEvent(screen.getByLabelText('Away player 3'), 'pressIn');

    expect(onPick).toHaveBeenCalledWith('Away2');
  });

  // A line sized to its name would move on every chip when the sides swap.
  it('spans each line across the chip, whatever the name', async () => {
    await render(row(team('Home', 7)));

    const lines = [screen.getByText('1'), screen.getByText('Home 1')];
    lines.forEach((line) =>
      expect(line).toHaveStyle({ alignSelf: 'stretch', textAlign: 'center' }),
    );
  });

  it('follows a squad of a different size', async () => {
    const view = await render(row(team('Home', 7)));
    await view.rerender(row(team('Away', 6)));

    expect(screen.getAllByRole('button')).toHaveLength(6);
    expect(screen.queryByLabelText('Home player 7')).toBeNull();
  });
});

// Both teams' chips stay mounted; a swap changes only which grid is seen.
describe('a row with both teams ready', () => {
  const both = (side, home, away, onPick = jest.fn()) => (
    <ChipSection
      row="raid"
      title="Raid list"
      hint="Tap the raider"
      side={side}
      chips={side === 'A' ? home : away}
      standby={side === 'A' ? away : home}
      onPick={onPick}
    />
  );
  const home = team('Home', 7);
  const away = team('Away', 6);

  it('shows only the team whose row it is', async () => {
    await render(both('A', home, away));

    expect(screen.getAllByRole('button')).toHaveLength(7);
    expect(screen.queryByLabelText('Away player 1')).toBeNull();
    expect(screen.getAllByRole('button', { includeHiddenElements: true })).toHaveLength(13);
  });

  // Both grids fill the row, one over the other; in the flow they would split
  // it and squash every chip (React Native 0.86 has no absoluteFillObject).
  it('lays both grids over the whole row', async () => {
    await render(both('A', home, away));
    const grids = ['Home player 1', 'Away player 1'].map(
      (name) => screen.getByLabelText(name, { includeHiddenElements: true }).parent.parent,
    );

    grids.forEach((grid) =>
      expect(grid).toHaveStyle({ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }),
    );
    expect(grids[1]).toHaveStyle({ opacity: 0 });
  });

  it('swaps by showing the other grid, keeping every chip it already had', async () => {
    const view = await render(both('A', home, away));
    const homeChip = screen.getByLabelText('Home player 1');
    const awayChip = screen.getByLabelText('Away player 1', { includeHiddenElements: true });

    await view.rerender(both('B', home, away));

    expect(screen.getByLabelText('Away player 1')).toBe(awayChip);
    expect(screen.getByLabelText('Home player 1', { includeHiddenElements: true })).toBe(homeChip);
    expect(screen.queryByLabelText('Home player 1')).toBeNull();
  });

  it('takes no touch on the team out of sight', async () => {
    const onPick = jest.fn();
    const user = userEvent.setup();
    await render(both('A', home, away, onPick));

    await user.press(screen.getByLabelText('Away player 2', { includeHiddenElements: true }));
    expect(onPick).not.toHaveBeenCalled();

    await user.press(screen.getByLabelText('Home player 2'));
    expect(onPick).toHaveBeenCalledWith('Home1');
  });
});
