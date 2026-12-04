import { usePathname, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { AUTH_STATUS, useAuthStore } from '../store/authStore.js';
import { ORGANISER_ROLES } from '../utils/constants.js';

const SIGN_IN = '/sign-in';

/** Whether this account may use KhelScore Control. */
export const isOrganiser = (user) => Boolean(user) && ORGANISER_ROLES.includes(user.role);

/**
 * KhelScore Control is signed in from the first screen: without a session every
 * route but the sign-in screen sends there, and a session that arrives sends
 * the sign-in screen home. It waits for the stored session to be restored
 * (`status !== UNKNOWN`), so a returning organiser never sees the sign-in
 * screen flash by. (The public app's counterpart is hooks/useLoginGate.js.)
 */
export function useControlGate() {
  const router = useRouter();
  const pathname = usePathname();
  const status = useAuthStore((s) => s.status);

  useEffect(() => {
    if (status === AUTH_STATUS.ANONYMOUS && pathname !== SIGN_IN) router.replace(SIGN_IN);
    if (status === AUTH_STATUS.AUTHENTICATED && pathname === SIGN_IN) router.replace('/');
  }, [status, pathname, router]);
}
