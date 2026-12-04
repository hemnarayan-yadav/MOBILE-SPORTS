// What an organiser can still change about a match before it starts, in
// KhelScore Control: the half lengths (on a new match and on the pre-match
// screen) and calling the match off — the same requests the website sends.
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import HalfLengthFields from '../components/control/match/HalfLengthFields.jsx';
import UpcomingMatchActions from '../components/control/match/UpcomingMatchActions.jsx';
import {
  DEFAULT_HALVES,
  HALF_MINUTE_CHOICES,
  halfRuleOverrides,
  halvesOf,
} from '../components/control/match/halfLengths.js';
import i18n from '../i18n/index.js';
import { fail, fakeApi, ok, renderWithQuery, resetSession } from './helpers.jsx';

const MATCH = {
  id: 'm1',
  status: 'upcoming',
  teamA: { id: 'tA', name: 'Tigers' },
  teamB: { id: 'tB', name: 'Lions' },
  rules: { firstHalfDurationSeconds: 900, secondHalfDurationSeconds: 1200 },
};

let api;

beforeAll(async () => {
  await i18n.changeLanguage('en');
});

beforeEach(() => {
  resetSession();
});

afterEach(() => {
  api?.restore();
});

describe('half lengths', () => {
  it('offers every whole minute from one to sixty', () => {
    expect(HALF_MINUTE_CHOICES).toHaveLength(60);
    expect(HALF_MINUTE_CHOICES[0]).toBe(1);
    expect(HALF_MINUTE_CHOICES.at(-1)).toBe(60);
  });

  it('reads the halves a match is set to, falling back to one length or the defaults', () => {
    expect(halvesOf(MATCH.rules)).toEqual({ first: 15, second: 20 });
    expect(halvesOf({ halfDurationSeconds: 600 })).toEqual({ first: 10, second: 10 });
    expect(halvesOf(undefined)).toEqual(DEFAULT_HALVES);
  });

  it('sends both halves in seconds, as the API keeps them', () => {
    expect(halfRuleOverrides({ first: 25, second: 15 })).toEqual({
      firstHalfDurationSeconds: 1500,
      secondHalfDurationSeconds: 900,
    });
  });

  it('keeps a half as it was when the blank row is picked', async () => {
    const onChange = jest.fn();
    await renderWithQuery(
      <HalfLengthFields value={{ first: 20, second: 20 }} onChange={onChange} />,
    );
    await fireEvent.press(screen.getByLabelText('1st half (minutes)'));
    await fireEvent.press(screen.getAllByRole('button').find((b) => !b.props.accessibilityLabel));

    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('changing the half lengths before kick-off', () => {
  it('opens on the current lengths and saves only the halves', async () => {
    api = fakeApi(() => ok({ ...MATCH }));
    await renderWithQuery(
      <UpcomingMatchActions matchId="m1" match={MATCH} onCancelled={jest.fn()} />,
    );
    await fireEvent.press(screen.getByText('Change half lengths'));
    expect(screen.getByLabelText('1st half (minutes)').props.accessibilityValue).toEqual({
      text: '15',
    });

    await fireEvent.press(screen.getByLabelText('1st half (minutes)'));
    await fireEvent.press(screen.getByLabelText('5'));
    await fireEvent.press(screen.getByText('Save changes'));

    await waitFor(() => expect(api.calls).toHaveLength(1));
    expect(api.calls[0]).toMatchObject({
      method: 'patch',
      url: '/admin/matches/m1',
      body: {
        ruleOverrides: { firstHalfDurationSeconds: 300, secondHalfDurationSeconds: 1200 },
      },
    });
  });

  it('says why when the server refuses', async () => {
    api = fakeApi(() => fail(409, 'MATCH_NOT_EDITABLE'));
    await renderWithQuery(
      <UpcomingMatchActions matchId="m1" match={MATCH} onCancelled={jest.fn()} />,
    );
    await fireEvent.press(screen.getByText('Change half lengths'));
    await fireEvent.press(screen.getByText('Save changes'));

    expect(await screen.findByText('Only upcoming matches can be changed')).toBeTruthy();
  });
});

describe('cancelling a match', () => {
  it('sends the reason given and leaves the match', async () => {
    api = fakeApi(() => ok({ ...MATCH, status: 'cancelled' }));
    const onCancelled = jest.fn();
    await renderWithQuery(
      <UpcomingMatchActions matchId="m1" match={MATCH} onCancelled={onCancelled} />,
    );
    await fireEvent.press(screen.getByText('Cancel match'));
    await fireEvent.changeText(screen.getByLabelText(/Reason/), '  Rain  ');
    await fireEvent.press(screen.getByText('Confirm'));

    await waitFor(() => expect(onCancelled).toHaveBeenCalled());
    expect(api.calls[0]).toMatchObject({
      method: 'patch',
      url: '/admin/matches/m1/cancel',
      body: { reason: 'Rain' },
    });
  });

  it('sends no reason when none is typed', async () => {
    api = fakeApi(() => ok({ ...MATCH, status: 'cancelled' }));
    const onCancelled = jest.fn();
    await renderWithQuery(
      <UpcomingMatchActions matchId="m1" match={MATCH} onCancelled={onCancelled} />,
    );
    await fireEvent.press(screen.getByText('Cancel match'));
    await fireEvent.press(screen.getByText('Confirm'));

    await waitFor(() => expect(onCancelled).toHaveBeenCalled());
    expect(api.calls[0].body).toEqual({});
  });
});
