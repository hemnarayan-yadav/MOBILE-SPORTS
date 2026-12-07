// Google Play's in-app update library, loaded on demand rather than at the top
// of a module: it is native, so a build made without it would throw while the
// module is being evaluated and take the app's start-up down with it (see
// lib/boardNative.js). Jest cannot run a dynamic import, so tests mock this
// file.
export const loadPlayUpdates = () => import('sp-react-native-in-app-updates');
