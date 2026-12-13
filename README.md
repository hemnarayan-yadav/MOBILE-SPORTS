# KhelScore Mobile

The KhelScore app for Android (iOS later), built with React Native on **Expo** (managed workflow, Continuous Native Generation, development-client builds, EAS). It talks to the same backend as the website (`/api/v1`, Socket.io) and follows the conventions of `../frontend`.

Status: **Phase M3 — push notifications and deep links** on top of M0 (foundation), M1 (sign-in, session, profile) and M2 (the public live viewer): notifications about the matches and teams you follow, a notifications screen, and khelscore.in links that open in the app. The phased plan and its decisions are recorded in the root `PROJECT_STATUS.md`.

## Stack

Expo SDK 57 (React Native 0.86, Hermes) · expo-router · TanStack Query · Zustand · react-hook-form + Zod · i18next (English default, colloquial Hindi) · axios · expo-secure-store (refresh token) · expo-image-picker (profile photo) · expo-notifications (push) · socket.io-client (live rooms and notification pushes, WebSocket only) · expo-web-browser (website pages) · @expo/vector-icons (tab icons) · react-native-svg · Jest (jest-expo) + React Native Testing Library. JavaScript (ES modules), no TypeScript — as in the other two repositories.

## Structure

```
app.config.js      variants (development / staging / production): Android package, name, scheme
eas.json           EAS build profiles (public EXPO_PUBLIC_* values per environment)
scripts/           checkDrift.js + ported-files.json (code and translations ported from the web)
src/
  app/             expo-router routes mirroring the web paths: (tabs)/{index,matches,tournaments,rankings,more}, match/[id], tournament/[id], team/[id], teams, player/[id], players, news/{index,[slug]}, auth/*, dashboard/{profile,following}
  api/             axios client (API error envelope → { status, code, message }), one module per API area, query keys
  components/      common/ (AppText, Logo, States, Controls), match/
  config/env.js    validated EXPO_PUBLIC_* settings (the app refuses to start when invalid)
  hooks/           useAuth, useAuthBootstrap, usePhoneVerification (code flow), useEmailVerification, useCodeDialog, …
  lib/             secureSession (the only user of expo-secure-store), push/ (the only user of expo-notifications), socket (shared /matches socket, plus the authenticated one for notifications), serverClock, queryClient, appLifecycle
  sports/          getSportUI(sport) — kabaddi/: commentary, live panel (court, raid clock); a new sport is a new folder
  i18n/            en.json / hi.json — the web's keys and wording, plus mobile-only keys under app.*
  store/           authStore (user + access token, memory only), uiStore (theme, language; AsyncStorage), noticeStore
  theme/           tokens (the web's design tokens), fonts, useTheme
  utils/           apiErrors (error code → translation), format, constants
  tests/
```

## Setup and commands

Requirements: Node.js ≥ 20; for local Android builds, Android Studio (SDK, platform tools) and JDK 17.

```bash
npm install
cp .env.example .env         # local API address; every EXPO_PUBLIC_* value is public
npm test                     # Jest + React Native Testing Library
npm run lint                 # ESLint (mirrors the web config)
npm run format               # Prettier (same settings as the web)
npm run doctor               # expo-doctor
npm run drift                # ported code / shared translations still match ../frontend
```

### Running on an Android phone

The app runs in a **development build** (not Expo Go). Either:

- **Cloud build (EAS):** `npx eas-cli login`, `npx eas-cli init` (creates the EAS project; since `app.config.js` is dynamic, its id is added by hand as `extra.eas.projectId`), then `npx eas-cli build --profile development --platform android`, and install the APK on the phone.
- **Local build:** `npm run android` (runs `expo prebuild` + Gradle and installs on a USB-connected phone with USB debugging on).

Then start Metro with `npm start` and open the app. With the backend on the laptop, `adb reverse tcp:5000 tcp:5000` makes `http://localhost:5000` reachable from a USB-connected phone (the emulator uses `10.0.2.2`).

## Environments

|                   | development                     | staging                                              | production                        |
| ----------------- | ------------------------------- | ---------------------------------------------------- | --------------------------------- |
| Android package   | `in.khelscore.app.dev`          | `in.khelscore.app.staging`                           | `in.khelscore.app`                |
| App name / scheme | KhelScore Dev / `khelscore-dev` | KhelScore Staging / `khelscore-staging`              | KhelScore / `khelscore`           |
| API               | `.env` (http allowed)           | EAS profile (https; staging backend not created yet) | `https://api.khelscore.in/api/v1` |

`EXPO_PUBLIC_APP_ENV` selects the variant. `android/` and `ios/` are generated and never committed; change `app.config.js` instead.

## The control app (KhelScore Control)

This project builds two apps. `KHELSCORE_APP` (read by `app.config.js` only, never bundled) picks one: `public` (default — the KhelScore app, routes in `src/app/`) or `control` (the organisers' app — sign in, tournaments, matches, live scoring; routes in `src/control/`). Both share everything in `src/` below the routes; each bundle contains only its own route tree. The control app has its own package (`in.khelscore.control` + `.dev` / `.staging`), scheme (`khelscore-control`), version line and EAS project, and no Firebase push or App Links.

```bash
KHELSCORE_APP=control npx expo start --dev-client --clear        # bash
$env:KHELSCORE_APP='control'; npx expo start --dev-client --clear  # PowerShell
```

Switching app on one Metro needs `--clear`: the route tree is fixed when files are transformed. Its EAS project is `@khelscore/khelscore-control` (`APPS.control.easProjectId`). It takes over-the-air updates the way the public app does, but never restarts into one while a match is being set up or scored (`src/hooks/useOtaUpdate.js`).

## Conventions

- Shared logic is **copied from the web with a "Ported from …" / "Adapted from …" header**, never imported across repositories. `npm run drift` fails when a web source changed since it was ported, or a shared translation reads differently; after re-porting, `npm run drift -- --update` records the reviewed sources.
- Translations: keys identical in `en.json` and `hi.json` (a test enforces it); shared keys keep the web's exact wording; mobile-only keys live under `app.*`.
- API errors are shown through `errors.<camelCaseCode>`, never the server's text.
- Clocks tick in server time (`lib/serverClock.js`), each inside its own small component.
- No secrets in the app: only public `EXPO_PUBLIC_*` values.
- Sessions: every request names the app (`X-KhelScore-Client: mobile`), so the API returns the refresh token in the body instead of a cookie. It is stored only in the device keystore (`lib/secureSession.js`), written **before** the new session is used; the access token stays in memory. One refresh at a time, renewed 60 s before expiry, 401 → refresh → replay; a refused session wipes the keystore, a network failure keeps it and the session is restored when the device is back online. Signing out always wipes the device, even offline.
- Live matches: the match screen joins its Socket.io room (`hooks/useMatchSocket.js`); every (re)connect re-joins and replaces the match with the server's snapshot; stale versions are ignored; back from the background with the socket still open, the screen asks for `match:sync`. Clocks tick in server time, each in its own small component.
- Live control (KhelScore Control): the web console's local-first machine is ported unchanged — engine, rules and rollback (`sports/kabaddi/`), `lib/liveSession.js`, `lib/liveActions.js`, `lib/liveDirectory.js`, `api/liveWrites.api.js` — with the golden replay and the session suites. `lib/liveStorage.js` and `store/liveStore.js` are adapted: the device store is `lib/liveStorageDriver.js` (synchronous memory, written through to AsyncStorage), there is no tab lock (a session owns its match once the device has been read) and no display channel.
- Live console (KhelScore Control, `src/control/match/[id].jsx`): `components/control/console/` — `LiveConsole` (account, reads, socket, refusals) around `ConsoleBoard` (draft, model, handlers). The board subscribes to the session itself; `consoleModel.js` builds the screen once per change and keeps unchanged parts' identity (`shareUnchanged`) so memoized parts skip; clocks tick in leaf texts on one shared timer (`lib/ticker.js`, `hooks/useTickingValue.js`); haptics through Android's haptic engine (`lib/haptics.js`).
- Off the raid's own path: the More sheet (`MoreSheet.jsx` over the pure `moreModel.js` — team actions, phase steps, time, take-backs, cues, forced end, exit), the pre-match checklist (`PreMatch.jsx`) and toss & lineups (`src/control/match/[id]/setup.jsx`, rules in `components/control/setup/lineup.js`). A layer over the console uses `FILL` from `consoleStyles.js`: React Native 0.86 has no `StyleSheet.absoluteFillObject`.
- Organiser screens (KhelScore Control): email + password sign-in (`src/control/sign-in.jsx`; organisers never sign in by OTP), the gate `hooks/useControlGate.js` (and `NotOrganiser` for any other role), home (`src/control/index.jsx`: matches and tournaments), new tournament, tournament page with add-teams and new team (`tournament/[id]/new-team.jsx`: name, short name, a squad of at least 7 by name and mobile number, one captain — `components/control/team/`), new match — calls in `api/organiser.api.js` (`/admin/...`).
- Push notifications: `lib/push/expoPush.js` is the only file that talks to expo-notifications; `hooks/usePush.js` registers this installation while somebody is signed in and withdraws it on sign-out. Permission is asked on Home, by the app's own card (`components/home/PushAsk.jsx`) before the phone's question: "Allow" opens the phone's question, "Not now" asks once more a week later and then leaves it to the reminder on Home for somebody who refused. Phones that need no asking (Android 12 and older) never see the card. A tapped notification opens what it is about — but only the app's own paths. **Without an EAS project id and Firebase credentials, push reports itself unavailable and nothing else changes** (see the owner checklist in `PROJECT_STATUS.md`).
- Deep links: `https://www.khelscore.in/{match,team,tournament,player,join}/…` open the production app (App Links, which need the site's `assetlinks.json`); every variant also answers its own `khelscore*://` scheme.
- Forced update: `GET /mobile/config` names the oldest version allowed; an older app shows only the update screen. A failed request never blocks the app.
#   M O B I L E - S P O R T S  
 