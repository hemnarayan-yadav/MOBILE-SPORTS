// Ported from frontend/src/lib/viewerId.js (one app launch instead of one page load).
// What this page load calls itself to the match socket when nobody is signed in,
// so a reconnect is the same viewer (backend modules/usage). Random, held in
// memory and gone with the page: it follows nobody from one visit to the next.
export const VIEWER_ID = `v-${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 12)}`;
