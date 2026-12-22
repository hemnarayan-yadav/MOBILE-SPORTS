import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, configure, fireEvent, screen, waitFor } from '@testing-library/react-native';
import {
  onWhatsAppCode,
  startWhatsAppHandshake,
  takeWhatsAppCode,
} from '../../modules/whatsapp-otp/index.js';
import Login from '../app/auth/login.jsx';
import { AUTH_STATUS, useAuthStore } from '../store/authStore.js';
import { fakeApi, ok, renderWithQuery, resetSession } from './helpers.jsx';

// WhatsApp hands the sign-in code straight to the app (modules/whatsapp-otp):
// the app asks the server for a code WhatsApp can hand over, and fills in and
// checks whatever WhatsApp gives it — nothing to type, nothing to tap.
jest.mock('../../modules/whatsapp-otp/index.js', () => ({
  startWhatsAppHandshake: jest.fn(() => true),
  takeWhatsAppCode: jest.fn(() => null),
  onWhatsAppCode: jest.fn(() => () => {}),
}));

configure({ asyncUtilTimeout: 5000 });
jest.setTimeout(20_000);

const USER = { id: 'u1', name: 'Asha Devi', role: 'user' };
const FUTURE = () => new Date(Date.now() + 5 * 60_000).toISOString();
const PAST = new Date(Date.now() - 1000).toISOString();
let api;

function authApi(channel = 'whatsapp') {
  return fakeApi(({ url }) => {
    switch (url) {
      case '/otp/config':
        return ok({ available: true, flow: 'code', channel });
      case '/otp/send':
        return ok({ challengeId: 'c1', expiresAt: FUTURE(), resendAvailableAt: PAST }, 201);
      case '/otp/verify':
        return ok({ otpToken: 'proof-1' });
      case '/auth/otp/login':
        return ok({ user: USER, accessToken: 'at', refreshToken: 'rt-login' });
      default:
        return ok({});
    }
  });
}

async function sendOtp() {
  await fireEvent.changeText(await screen.findByLabelText('Phone number'), '9876543210');
  fireEvent.press(await screen.findByRole('button', { name: 'Send OTP', disabled: false }));
  await screen.findByLabelText('Verification code');
}

beforeEach(async () => {
  await AsyncStorage.clear();
  resetSession();
  useAuthStore.setState({ status: AUTH_STATUS.ANONYMOUS });
  jest.clearAllMocks();
  startWhatsAppHandshake.mockReturnValue(true);
  takeWhatsAppCode.mockReturnValue(null);
  onWhatsAppCode.mockReturnValue(() => {});
});
afterEach(() => api?.restore());

describe('WhatsApp autofill on sign-in', () => {
  it('tells WhatsApp a code is coming and asks for one it can hand over', async () => {
    api = authApi();
    await renderWithQuery(<Login />);
    await sendOtp();

    expect(startWhatsAppHandshake).toHaveBeenCalledTimes(1);
    expect(api.calls.find((c) => c.url === '/otp/send').body).toEqual({
      phone: '+919876543210',
      autofill: true,
    });
  });

  it('asks for an ordinary code where WhatsApp cannot hand it over', async () => {
    startWhatsAppHandshake.mockReturnValue(false);
    api = authApi();
    await renderWithQuery(<Login />);
    await sendOtp();

    expect(api.calls.find((c) => c.url === '/otp/send').body).toEqual({ phone: '+919876543210' });
  });

  it('signs in by itself with the code WhatsApp hands over', async () => {
    let codeArrived;
    onWhatsAppCode.mockImplementation((listener) => {
      codeArrived = listener;
      return () => {};
    });
    api = authApi();
    await renderWithQuery(<Login />);
    await sendOtp();

    takeWhatsAppCode.mockReturnValueOnce('4821');
    await act(async () => codeArrived());

    await waitFor(() => expect(useAuthStore.getState().status).toBe(AUTH_STATUS.AUTHENTICATED));
    expect(api.calls.find((c) => c.url === '/otp/verify').body).toEqual({
      challengeId: 'c1',
      code: '4821',
    });
  });

  it('uses a code that arrived while the app was closed as soon as the box is back', async () => {
    await AsyncStorage.setItem(
      'khelscore.pendingSignIn',
      JSON.stringify({
        phone: '+919876543210',
        challenge: { challengeId: 'c-kept', expiresAt: FUTURE(), resendAvailableAt: PAST },
        savedAt: Date.now() - 60_000,
      }),
    );
    takeWhatsAppCode.mockReturnValueOnce('4821');
    api = authApi();
    await renderWithQuery(<Login />);

    await waitFor(() => expect(useAuthStore.getState().status).toBe(AUTH_STATUS.AUTHENTICATED));
    expect(api.calls.some((c) => c.url === '/otp/send')).toBe(false);
    expect(api.calls.find((c) => c.url === '/otp/verify').body).toEqual({
      challengeId: 'c-kept',
      code: '4821',
    });
  });

  it('leaves WhatsApp out of a code sent by SMS', async () => {
    api = authApi('sms');
    await renderWithQuery(<Login />);
    await sendOtp();

    expect(startWhatsAppHandshake).not.toHaveBeenCalled();
    expect(takeWhatsAppCode).not.toHaveBeenCalled();
    expect(api.calls.find((c) => c.url === '/otp/send').body).toEqual({ phone: '+919876543210' });
  });
});
