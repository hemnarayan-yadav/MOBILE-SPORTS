import { usePathname, useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { clearSignInReturn, rememberSignInReturn } from '../lib/signInReturn.js';
import { AUTH_STATUS, useAuthStore } from '../store/authStore.js';

// Open to anyone (owner, 2026-12-04): the home screen, the matches and every
// match, live or finished — live scores are what bring people in. More stays
// open too: it holds the way to sign in, the language and the website's pages.
// Everything else asks for a sign-in first. The sign-in and sign-up screens
// are what the gate sends people *to*, and the deep-link invitation joiner
// (/join/[token]) takes a signed-out visitor through its own flow.
const OPEN_PATHS = ['/', '/matches', '/more'];
const OPEN_PREFIXES = ['/auth', '/join', '/match/'];
// The tabs of app/(tabs) that need an account.
const CLOSED_TABS = ['/tournaments', '/rankings'];

export const isOpenPath = (pathname) =>
  typeof pathname === 'string' &&
  (OPEN_PATHS.includes(pathname) || OPEN_PREFIXES.some((prefix) => pathname.startsWith(prefix)));

const isAuthPath = (pathname) => typeof pathname === 'string' && pathname.startsWith('/auth');

/**
 * Sends a signed-out visitor from a page that needs an account to
 * `/auth/login`, remembering the page so signing in opens it
 * (`useGuestScreen`). The gate waits for the auth bootstrap to resolve
 * (`status !== UNKNOWN`), so a restored session never flashes the login screen.
 */
export function useLoginGate() {
  const router = useRouter();
  const pathname = usePathname();
  const status = useAuthStore((s) => s.status);
  const previous = useRef(pathname);

  useEffect(() => {
    const from = previous.current;
    previous.current = pathname;
    if (status !== AUTH_STATUS.ANONYMOUS) return;
    if (!isOpenPath(pathname)) {
      rememberSignInReturn(pathname);
      if (CLOSED_TABS.includes(pathname)) {
        // A tab is left by going back to the home tab, with the sign-in on
        // top. Replacing the tabs themselves while the new tab is still being
        // mounted crashes Android's renderer ("child already has a parent").
        router.navigate('/');
        router.push('/auth/login');
      } else {
        router.replace('/auth/login');
      }
    } else if (isAuthPath(from) && !isAuthPath(pathname)) {
      // Backed out of the sign-in: a later sign-in, from the home screen say,
      // is not taken somewhere it no longer asked for.
      clearSignInReturn();
    }
  }, [status, pathname, router]);
}
