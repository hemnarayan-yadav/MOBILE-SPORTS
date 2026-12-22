// KhelScore's Instagram profile — the same address the emails link to
// (backend modules/email/email.layout.js).
//
// It is opened as a plain https link rather than through Instagram's own
// scheme: Android hands an instagram.com link straight to the Instagram app
// when it is installed (the app claims those links), and to the browser when
// it is not, so it needs no store build and no package query to work.
import { Linking } from 'react-native';

export const INSTAGRAM_URL = 'https://www.instagram.com/khelscore/';

/** Opens the profile; resolves false if the phone could not open it. Never throws. */
export async function openInstagram() {
  try {
    await Linking.openURL(INSTAGRAM_URL);
    return true;
  } catch {
    return false;
  }
}
