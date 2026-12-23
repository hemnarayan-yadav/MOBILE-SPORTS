import { useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { forgetSignIn, pendingSignIn } from '../lib/pendingSignIn.js';
import { AUTH_STATUS, useAuthStore } from '../store/authStore.js';

// The app opened again while a sign-in code was still on its way — Android
// closed it while the person was reading the code in WhatsApp (2026-12-22
// report). They are taken straight back to the sign-in screen, which opens the
// same code box (app/auth/login.jsx), instead of landing on the home screen and
// asking for another code. Looked at once per launch; a signed-in phone has
// nothing to come back to.
export function usePendingSignIn() {
  const router = useRouter();
  const status = useAuthStore((s) => s.status);
  const looked = useRef(false);

  useEffect(() => {
    if (status === AUTH_STATUS.UNKNOWN || looked.current) return;
    looked.current = true;
    if (status === AUTH_STATUS.AUTHENTICATED) {
      forgetSignIn();
      return;
    }
    pendingSignIn().then((pending) => {
      if (pending) router.push('/auth/login');
    });
  }, [status, router]);
}
