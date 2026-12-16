# Nemo Mobile

Expo Router (SDK 58) app for **Nemo**, the AI personal finance companion. Milestone 2 covers the
app shell, theme, Three.js components, auth, and the 6-step onboarding wizard.

## Run

```bash
npm install
npm run start        # Expo dev server, then press w for web or a for Android
npm run web          # web only
npm run typecheck    # tsc --noEmit
npm run export:web   # production web bundle sanity check
```

The API defaults to `http://localhost:3001` on web/iOS and `http://10.0.2.2:3001` on the Android
emulator. Point it anywhere with:

```bash
EXPO_PUBLIC_API_URL=http://192.168.1.20:3001 npm run start
```

Start the backend first (`cd ../api && npm start`). The demo account (`alex@nemo.ai` / `demo1234`)
is available from the splash and login screens.

## Layout

Routes live in `src/app/`; every non-route module (components, services, theme, context) stays at the
project root and is imported through the `@/*` alias.

## Routes

| Path | Screen |
| --- | --- |
| `/` | Onboarding wizard (auth-gated; entry after sign-in) |
| `/splash` | 3D Nemo intro, demo + get started |
| `/login`, `/signup` | Auth |
| `/home` | Dashboard preview with live API data |
| `/money`, `/nemo`, `/goals` | Milestone 3 placeholders that demo the 3D scenes |
| `/settings` | Account, notification prefs, privacy, sign out |

`/` belongs to onboarding because React Navigation cannot host two index routes; the dashboard
therefore lives at `/home`.

## 3D components

`components/three` ships `NemoMascot3D`, `SavingsOrb3D`, and `PaycheckRing3D`. Every component has:

- `.web.tsx`: direct Three.js `WebGLRenderer` on a `<canvas>`.
- `.native.tsx`: `react-native-webview` hosting the same scene through `postMessage`.
- `.tsx`: a two-line type shim so `tsc` resolves the component before Metro picks a platform file.

One scene implementation (`scenes/sceneRuntime.js`) drives both surfaces. `scenes/sceneBundle.generated.ts`
contains the esbuild-bundled Three.js + scene runtime used by the WebView, so native works offline.
Regenerate it after editing the runtime:

```bash
npm run scene:bundle
```

## Voice onboarding

Web uses the browser Web Speech API (`SpeechRecognition`). Native shows a guided prompt fallback and
never crashes when the API is missing. Voice parsing normalizes spoken numbers ("four thousand two
hundred", "4.2k") and maps utterances onto the active step's fields.

## Theme

`theme/tokens.ts` implements the "Tactile Calm Fintech" brief: warm paper `#FFFCF8`, white cards,
`#EAE4DA` borders, Nemo teal `#00C9B7`, lavender `#8B5CF6`, amber `#F59E0B`, coral `#EF4444`, with
tabular figures for money.
