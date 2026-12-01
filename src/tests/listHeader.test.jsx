import { act, configure, screen } from '@testing-library/react-native';
import Matches from '../app/(tabs)/matches.jsx';
import Rankings from '../app/(tabs)/rankings.jsx';
import Tournaments from '../app/(tabs)/tournaments.jsx';
import News from '../app/news/index.jsx';
import Notices from '../app/notices.jsx';
import Players from '../app/players.jsx';
import RankedMatches from '../app/ranked-matches.jsx';
import Teams from '../app/teams.jsx';
import AppText from '../components/common/AppText.jsx';
import Avatar from '../components/common/Avatar.jsx';
import i18n from '../i18n/index.js';
import { fakeApi, ok, renderWithQuery, resetSession } from './helpers.jsx';

configure({ asyncUtilTimeout: 5000 });
jest.setTimeout(20_000);

const page = { items: [], pagination: { page: 1, limit: 12, total: 7, totalPages: 1 } };
let api;

beforeEach(() => {
  resetSession();
  api = fakeApi(({ url }) =>
    url.startsWith('/rankings') ? ok({ entries: [], rows: [], computedAt: null }) : ok(page),
  );
});
afterEach(() => api?.restore());

describe('the top of a list screen', () => {
  it.each([
    ['Teams', Teams, '7 teams'],
    ['Players', Players, '7 players'],
    ['Tournaments & news', Notices, '7 posters'],
    ['News', News, '7 stories'],
    ['Ranked matches', RankedMatches, '7 competitions'],
  ])('%s: its name, how many there are, and the way back', async (title, Screen, count) => {
    await renderWithQuery(<Screen />);
    expect(await screen.findByText(count)).toBeTruthy();
    expect(screen.getByText(title)).toBeTruthy();
    expect(screen.getByLabelText('Back')).toBeTruthy();
    expect(screen.getByLabelText('Home')).toBeTruthy();
  });

  it.each([
    ['Live & upcoming matches', Matches, '7 matches'],
    ['Tournaments', Tournaments, '7 tournaments'],
  ])('%s is a tab, so it has no way back', async (title, Screen, count) => {
    await renderWithQuery(<Screen />);
    expect(await screen.findByText(count)).toBeTruthy();
    expect(screen.getByText(title)).toBeTruthy();
    expect(screen.queryByLabelText('Back')).toBeNull();
  });

  it('names the rankings, which have no total to show', async () => {
    await renderWithQuery(<Rankings />);
    expect(screen.getByText('Rankings')).toBeTruthy();
    expect(screen.queryByText(/^\d+ /)).toBeNull();
  });
});

describe('Hindi text', () => {
  afterEach(() => act(() => i18n.changeLanguage('en')));
  const leading = (text) =>
    [screen.getByText(text).props.style].flat(Infinity).find((style) => style?.lineHeight).lineHeight;

  it('has room for its last word, and for the marks above a heading', async () => {
    await act(() => i18n.changeLanguage('hi'));
    await renderWithQuery(<AppText variant="heading">रैंकिंग</AppText>);
    expect(screen.getByText('रैंकिंग').props.children).toBe('रैंकिंग ');
    expect(leading('रैंकिंग')).toBe(44);
  });

  it('leaves English as it is written', async () => {
    await renderWithQuery(<AppText variant="heading">Rankings</AppText>);
    expect(screen.getByText('Rankings').props.children).toBe('Rankings');
    expect(leading('Rankings')).toBe(38);
  });

  it('does not cut the initial in an empty picture', async () => {
    await renderWithQuery(<Avatar name="अनूप कुमार" size="xl" />);
    const { style } = screen.getByText('अक', { includeHiddenElements: true }).props;
    const { fontSize, lineHeight } = Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
    expect(lineHeight).toBeGreaterThanOrEqual(fontSize * 1.4);
  });
});
