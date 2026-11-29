import { configure, fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import PlayerScreen from '../app/player/[id].jsx';
import { accentColors, accentPalette, contrastRatio, DEFAULT_ACCENT } from '../utils/accentPalette.js';
import { fakeApi, ok, renderWithQuery } from './helpers.jsx';

configure({ asyncUtilTimeout: 5000 });
jest.setTimeout(20_000);

// Design v2: a player's screen wears the colour read from their photo (the
// API's `accentColor`) — the glow, the photo ring, the High 5s count and the
// form chart all read the shades made from it.
const PLAYER = {
  id: 'p4',
  name: 'Sanskar Mishra',
  currentTeam: null,
  membership: { jerseyNumber: 11, playingRole: 'raider' },
  careerStats: { matches: 3, totalPoints: 27, raidPoints: 27, tacklePoints: 0, super10s: 2, high5s: 1 },
  age: null,
  history: [],
  accentColor: null,
};

const MATCHES = [
  { matchId: 'm3', playedAt: '2026-11-20T10:00:00Z', totalPoints: 8, teamAScore: 30, teamBScore: 20 },
  { matchId: 'm2', playedAt: '2026-11-13T10:00:00Z', totalPoints: 8, teamAScore: 30, teamBScore: 20 },
  { matchId: 'm1', playedAt: '2026-11-06T10:00:00Z', totalPoints: 11, teamAScore: 30, teamBScore: 20 },
];

let api;

afterEach(() => api?.restore());

async function renderPlayer(extra, recentMatches = []) {
  useLocalSearchParams.mockReturnValue({ id: 'p4' });
  api = fakeApi(({ url }) =>
    url === '/players/p4'
      ? ok({ ...PLAYER, ...extra })
      : ok({ rates: { raidSuccessRate: 0.65, tackleSuccessRate: 0 }, recentMatches }),
  );
  const view = await renderWithQuery(<PlayerScreen />);
  await screen.findByText('Sanskar Mishra');
  return view;
}

// The colour the High 5s count is written in.
const high5sColour = () => StyleSheet.flatten(screen.getByText('1').props.style).color;

describe('the screen colour', () => {
  it('follows the colour of the photo', async () => {
    await renderPlayer({ accentColor: '#1a6be0' });
    expect(high5sColour()).toBe(accentColors('#1a6be0', 'light').text);
  });

  it.each([null, 'url(x)'])('falls back to the default colour for %s', async (accentColor) => {
    await renderPlayer({ accentColor });
    expect(high5sColour()).toBe(accentColors(DEFAULT_ACCENT, 'light').text);
  });

  it('keeps a strong shade white text reads on, whatever the colour', () => {
    for (const hex of ['#ffff00', '#f4f4f4', '#101010', '#1a6be0']) {
      expect(contrastRatio(accentPalette(hex).strong, [255, 255, 255])).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('the hero and the tiles', () => {
  it('show points per match and count Super 10s and High 5s', async () => {
    await renderPlayer({});
    expect(screen.getByText('9.0')).toBeTruthy();
    expect(screen.getByText('Super 10s')).toBeTruthy();
    expect(screen.getByText('High 5s')).toBeTruthy();
  });
});

describe('the recent form', () => {
  it('starts on the latest match and lets each match be picked', async () => {
    await renderPlayer({}, MATCHES);
    await screen.findByText(/below average/);
    expect(screen.getByText(/below average/)).toHaveTextContent(/8 points · 1\.0 below average/);

    // The chips come before the match list, which repeats each score.
    await fireEvent.press(screen.getAllByText('11')[0]);
    expect(screen.getByText(/above average/)).toHaveTextContent(/11 points · 2\.0 above average/);
    expect(screen.getByLabelText('Points in the latest matches: 11, 8, 8. Average 9.0.')).toBeTruthy();
  });
});
