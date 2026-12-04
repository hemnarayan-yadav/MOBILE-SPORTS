// The page a signed-out visitor asked for before the app asked them to sign in
// (hooks/useLoginGate.js), opened once they have (hooks/useGuestScreen.js). In
// memory: a restart starts from the home screen anyway.
const APP_PATH = /^\/[\w\-/]*$/;

let pending = null;

export function rememberSignInReturn(pathname) {
  pending =
    typeof pathname === 'string' && APP_PATH.test(pathname) && !pathname.startsWith('/auth')
      ? pathname
      : null;
}

export function clearSignInReturn() {
  pending = null;
}

/** The remembered page, once: taking it forgets it. */
export function takeSignInReturn() {
  const path = pending;
  pending = null;
  return path;
}
