import AsyncStorage from '@react-native-async-storage/async-storage';
import { renderHook, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { usePendingSignIn } from '../hooks/usePendingSignIn.js';
import {
  PENDING_SIGN_IN_MS,
  forgetSignIn,
  pendingSignIn,
  rememberSignIn,
} from '../lib/pendingSignIn.js';
import { AUTH_STATUS, useAuthStore } from '../store/authStore.js';

const KEY = 'khelscore.pendingSignIn';
const NOW = Date.parse('2026-12-22T10:00:00Z');
const PHONE = '+919876543210';
const challenge = (expiresInMs = 5 * 60_000) => ({
  challengeId: 'c1',
  expiresAt: new Date(NOW + expiresInMs).toISOString(),
});

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
});

describe('pendingSignIn', () => {
  it('gives back the number and the code it was sent for', async () => {
    await rememberSignIn(PHONE, challenge(), NOW);
    expect(await pendingSignIn(NOW + 60_000)).toEqual({ phone: PHONE, challenge: challenge() });
  });

  it('is empty once forgotten', async () => {
    await rememberSignIn(PHONE, challenge(), NOW);
    await forgetSignIn();
    expect(await pendingSignIn(NOW)).toBeNull();
  });

  it('drops a sign-in kept too long', async () => {
    await rememberSignIn(PHONE, challenge(60 * 60_000), NOW);
    expect(await pendingSignIn(NOW + PENDING_SIGN_IN_MS)).toBeNull();
    expect(await AsyncStorage.getItem(KEY)).toBeNull();
  });

  it('drops a sign-in whose code has expired', async () => {
    await rememberSignIn(PHONE, challenge(30_000), NOW);
    expect(await pendingSignIn(NOW + 31_000)).toBeNull();
    expect(await AsyncStorage.getItem(KEY)).toBeNull();
  });

  it('drops anything that is not a sign-in it kept', async () => {
    await AsyncStorage.setItem(KEY, 'not json');
    expect(await pendingSignIn(NOW)).toBeNull();
    await AsyncStorage.setItem(KEY, JSON.stringify({ phone: PHONE, challenge: {}, savedAt: NOW }));
    expect(await pendingSignIn(NOW)).toBeNull();
    expect(await AsyncStorage.getItem(KEY)).toBeNull();
  });

  it('never throws when storage fails', async () => {
    const broken = () => Promise.reject(new Error('disk full'));
    jest.spyOn(AsyncStorage, 'setItem').mockImplementationOnce(broken);
    jest.spyOn(AsyncStorage, 'getItem').mockImplementationOnce(broken);
    jest.spyOn(AsyncStorage, 'removeItem').mockImplementationOnce(broken);
    await expect(rememberSignIn(PHONE, challenge(), NOW)).resolves.toBeUndefined();
    await expect(pendingSignIn(NOW)).resolves.toBeNull();
    await expect(forgetSignIn()).resolves.toBeUndefined();
  });
});

describe('usePendingSignIn', () => {
  const keep = () => rememberSignIn(PHONE, challenge(5 * 60_000 + (Date.now() - NOW)));

  it('takes a signed-out phone back to sign-in when a code is on its way', async () => {
    await keep();
    useAuthStore.setState({ status: AUTH_STATUS.ANONYMOUS });
    renderHook(() => usePendingSignIn());
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/auth/login'));
  });

  it('waits until the session is known', async () => {
    await keep();
    useAuthStore.setState({ status: AUTH_STATUS.UNKNOWN });
    renderHook(() => usePendingSignIn());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(router.push).not.toHaveBeenCalled();
  });

  it('stays put with nothing on its way', async () => {
    useAuthStore.setState({ status: AUTH_STATUS.ANONYMOUS });
    renderHook(() => usePendingSignIn());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(router.push).not.toHaveBeenCalled();
  });

  it('forgets the kept sign-in on a phone that is already signed in', async () => {
    await keep();
    useAuthStore.setState({ status: AUTH_STATUS.AUTHENTICATED });
    renderHook(() => usePendingSignIn());
    await waitFor(async () => expect(await AsyncStorage.getItem(KEY)).toBeNull());
    expect(router.push).not.toHaveBeenCalled();
  });
});
