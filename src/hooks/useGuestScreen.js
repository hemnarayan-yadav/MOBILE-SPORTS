import { useNavigation, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { takeSignInReturn } from '../lib/signInReturn.js';
import { AUTH_STATUS, useAuthStore } from '../store/authStore.js';

// Sign-in, sign-up and reset are for signed-out visitors, like the web's
// <GuestRoute>: once a session exists (just signed in, or restored), the app
// returns to the home screen, closing the auth screens on the way — and opens
// the page the visitor was asked to sign in for, if there was one
// (useLoginGate). Only the screen in front acts: sign-up lies on top of
// sign-in, and the page must be opened once.
export function useGuestScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const status = useAuthStore((s) => s.status);
  useEffect(() => {
    if (status !== AUTH_STATUS.AUTHENTICATED) return;
    // A screen rendered outside a navigator (a test) counts as in front.
    if (navigation.isFocused?.() === false) return;
    const page = takeSignInReturn();
    router.dismissTo('/');
    if (page) router.push(page);
  }, [status, navigation, router]);
}
