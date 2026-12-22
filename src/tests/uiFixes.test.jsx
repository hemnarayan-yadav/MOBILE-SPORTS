// The 2026-12-22 layout fixes for phones set to a large text or display size,
// and the "Follow on Instagram" entry points (owner's screenshots).
import { Dimensions, Linking, StyleSheet } from 'react-native';
import { fireEvent, screen, within } from '@testing-library/react-native';
import AppText, { MAX_FONT_SCALE } from '../components/common/AppText.jsx';
import SegmentedControl from '../components/common/SegmentedControl.jsx';
import FeaturedStrip from '../components/home/FeaturedStrip.jsx';
import InstagramCard from '../components/home/InstagramCard.jsx';
import { StandingsTable } from '../components/tournament/TournamentBits.jsx';
import { INSTAGRAM_URL } from '../lib/instagram.js';
import { renderWithQuery } from './helpers.jsx';

describe('text size', () => {
  it('lets the phone enlarge text up to 1.3×, unless a caller sets its own limit', async () => {
    await renderWithQuery(
      <>
        <AppText>Capped</AppText>
        <AppText maxFontSizeMultiplier={1}>Fixed</AppText>
      </>,
    );
    expect(MAX_FONT_SCALE).toBe(1.3);
    expect(screen.getByText('Capped').props.maxFontSizeMultiplier).toBe(1.3);
    expect(screen.getByText('Fixed').props.maxFontSizeMultiplier).toBe(1);
  });
});

describe('the team toggle', () => {
  it('keeps a long team name inside its own segment, over two lines at most', async () => {
    await renderWithQuery(
      <SegmentedControl
        label="Teams"
        value="A"
        onChange={jest.fn()}
        options={[
          { value: 'A', label: 'BHILORI' },
          { value: 'B', label: 'DARGAON VEER SHIVA JII' },
        ]}
      />,
    );
    const long = screen.getByText('DARGAON VEER SHIVA JII');
    expect(long.props.numberOfLines).toBe(2);
    expect(StyleSheet.flatten(long.props.style).textAlign).toBe('center');
  });
});

const TABLE_ROW = {
  rank: 1,
  team: { id: 't1', name: 'Veer Shivajii Chingraj Para', shortName: 'VSCPB' },
  played: 7,
  won: 7,
  lost: 0,
  tied: 0,
  scoreDiff: 90,
  points: 14,
  form: ['win', 'win', 'win', 'win', 'win'],
};

describe('the points table', () => {
  it('puts the form on its own line, apart from the P W L T columns', async () => {
    await renderWithQuery(<StandingsTable rows={[TABLE_ROW]} />);
    const row = screen.getByRole('button');
    expect(within(row).getAllByText('W', { includeHiddenElements: true })).toHaveLength(5);
    // The line the numbers sit on is the nearest row above "played"; none of
    // the five chips is inside it any more.
    let numbersLine = within(row).getAllByText('7')[0];
    while (StyleSheet.flatten(numbersLine.props.style)?.flexDirection !== 'row') {
      numbersLine = numbersLine.parent;
    }
    expect(within(numbersLine).queryAllByText('W', { includeHiddenElements: true })).toHaveLength(
      0,
    );
  });

  it('moves the counts under the name on a narrow screen, leaving the name room', async () => {
    const wide = Dimensions.get('window');
    Dimensions.set({ window: { ...wide, width: 308 } });
    try {
      await renderWithQuery(<StandingsTable rows={[TABLE_ROW]} />);
      expect(screen.getByText('P 7 · W 7 · L 0 · T 0')).toBeTruthy();
      expect(screen.getAllByText('VSCPB').length).toBeGreaterThan(0);
      // No P column heading: the counts carry their own letters.
      expect(screen.queryByLabelText('Played')).toBeNull();
    } finally {
      Dimensions.set({ window: wide });
    }
  });
});

describe('Instagram', () => {
  it('opens the KhelScore profile from the home card', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    await renderWithQuery(<InstagramCard />);
    fireEvent.press(screen.getByTestId('instagram-card'));
    expect(open).toHaveBeenCalledWith('https://www.instagram.com/khelscore/');
    expect(INSTAGRAM_URL).toBe('https://www.instagram.com/khelscore/');
    open.mockRestore();
  });
});

describe('Spotlight', () => {
  it("shows a linked player's role in words, and a typed title as it was typed", async () => {
    await renderWithQuery(
      <FeaturedStrip
        people={[
          { id: '1', name: 'Vinay', title: 'all_rounder', playerId: 'p1' },
          { id: '2', name: 'Coach', title: 'Head coach', playerId: null },
        ]}
      />,
    );
    expect(screen.getByText('All-rounder')).toBeTruthy();
    expect(screen.queryByText('all_rounder')).toBeNull();
    expect(screen.getByText('Head coach')).toBeTruthy();
  });
});
