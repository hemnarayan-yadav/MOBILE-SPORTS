import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import PlayerForm, { toPlayerFormValues } from '../components/player/PlayerForm.jsx';
import { fakeApi, ok, renderWithQuery } from './helpers.jsx';

// A player with an account sets their own photo (owner, 2026-12-08), so the
// captain's form shows it without letting it change, and never sends it.
const PHOTO = 'https://cdn.test/player.jpg';
const PLAYER = { name: 'Ravi Kumar', photoUrl: PHOTO, location: null, dob: null, hometown: 'Durg' };
let api;

beforeEach(() => {
  api = fakeApi(({ url }) => (url === '/media/config' ? ok({ enabled: true, maxImageMb: 5 }) : ok({})));
});
afterEach(() => api.restore());

async function renderForm(props) {
  const onSubmit = jest.fn();
  await renderWithQuery(
    <PlayerForm
      mode="profile"
      defaultValues={toPlayerFormValues(PLAYER)}
      onSubmit={onSubmit}
      submitLabel="Save changes"
      {...props}
    />,
  );
  return onSubmit;
}

describe("the captain's player form", () => {
  it('shows a locked photo for a player who sets their own, and leaves it out of the save', async () => {
    const onSubmit = await renderForm({ photoLocked: true });

    expect(screen.getByText('This player sets their own photo.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Replace' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).not.toHaveProperty('photoUrl');
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ name: 'Ravi Kumar', hometown: 'Durg' });
  });

  it('still lets the captain set the photo of a player without an account', async () => {
    const onSubmit = await renderForm({ photoLocked: false });

    expect(screen.queryByText('This player sets their own photo.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Replace' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ photoUrl: PHOTO });
  });
});
