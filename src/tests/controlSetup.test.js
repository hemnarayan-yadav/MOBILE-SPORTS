// The control app's match setup rules (components/control/setup/lineup.js,
// adapted from the website's setup page) and the pre-match checklist
// (components/control/console/PreMatch.jsx).
import { preMatchChecks } from '../components/live/console/preMatch.js';
import {
  cycle,
  initialSides,
  setupPayload,
  setupReady,
} from '../components/control/setup/lineup.js';
import { KABADDI } from '../utils/constants.js';

const member = (id, isPlayingSeven = false) => ({ player: { id, name: id }, isPlayingSeven });
const squad = (prefix, count, seven = 0) =>
  Array.from({ length: count }, (_, i) => member(`${prefix}${i + 1}`, i < seven));
const empty = { starting: [], substitutes: [], captainId: '' };

describe('a tap cycles a player through the lineup', () => {
  it('goes starting seven → substitute → out', () => {
    let side = cycle(empty, 'p1');
    expect(side.starting).toEqual(['p1']);
    side = cycle(side, 'p1');
    expect(side).toMatchObject({ starting: [], substitutes: ['p1'] });
    side = cycle({ ...side, captainId: 'p1' }, 'p1');
    expect(side).toEqual(empty);
  });

  // The bench has no cap of its own: a full squad of 25 is seven and eighteen.
  it('fills the seven first, then the bench, then takes nobody more', () => {
    const oneTooMany = KABADDI.playersOnCourt + KABADDI.maxSubstitutes + 1;
    let side = empty;
    for (let i = 1; i <= oneTooMany; i += 1) side = cycle(side, `p${i}`);
    expect(side.starting).toHaveLength(7);
    expect(side.substitutes).toHaveLength(18);
    expect(cycle(side, `p${oneTooMany}`)).toBe(side);
  });
});

describe('the sides a form opens with', () => {
  it('reads a saved lineup, captain included', () => {
    const match = {
      lineups: [
        { team: 'A', player: { id: 'a1' }, isStartingSeven: true, isMatchCaptain: true },
        { team: 'A', player: { id: 'a9' }, isStartingSeven: false },
      ],
    };
    const sides = initialSides(match, { id: 'A', squad: [] }, { id: 'B', squad: squad('b', 7, 7) });
    expect(sides.A).toEqual({ starting: ['a1'], substitutes: ['a9'], captainId: 'a1' });
    expect(sides.B.starting).toHaveLength(7);
  });

  it('gives a player both squads hold to team A only', () => {
    const shared = member('both', true);
    const teamA = { id: 'A', squad: [shared, ...squad('a', 6, 6)] };
    const teamB = { id: 'B', squad: [shared, ...squad('b', 6, 6)] };
    const sides = initialSides({ lineups: [] }, teamA, teamB);
    expect(sides.A.starting).toContain('both');
    expect(sides.B.starting).not.toContain('both');
  });
});

describe('saving', () => {
  const full = (prefix) => ({
    starting: Array.from({ length: 7 }, (_, i) => `${prefix}${i}`),
    substitutes: [],
    captainId: '',
  });

  it('is ready only with the toss and two full sevens', () => {
    expect(setupReady({ tossWinner: '', sides: { A: full('a'), B: full('b') } })).toBe(false);
    expect(setupReady({ tossWinner: 'A', sides: { A: full('a'), B: empty } })).toBe(false);
    expect(setupReady({ tossWinner: 'A', sides: { A: full('a'), B: full('b') } })).toBe(true);
  });

  it('sends the body the API takes, with no captain as null', () => {
    const body = setupPayload({
      tossWinner: 'A',
      tossDecision: 'court',
      sides: { A: { ...full('a'), captainId: 'a1' }, B: full('b') },
    });
    expect(body).toEqual({
      tossWinner: 'A',
      tossDecision: 'court',
      lineups: {
        teamA: { starting: full('a').starting, substitutes: [], captainId: 'a1' },
        teamB: { starting: full('b').starting, substitutes: [], captainId: null },
      },
    });
  });
});

describe('the pre-match checklist', () => {
  it('ticks the toss and each starting seven', () => {
    const lineups = (team, count) =>
      Array.from({ length: count }, () => ({ team, isStartingSeven: true }));
    const match = {
      tossWinner: 'A',
      teamA: { id: 'A' },
      teamB: { id: 'B' },
      lineups: [...lineups('A', 7), ...lineups('B', 6)],
    };
    expect(preMatchChecks(match)).toEqual([
      ['toss', true],
      ['lineupA', true],
      ['lineupB', false],
    ]);
  });
});
