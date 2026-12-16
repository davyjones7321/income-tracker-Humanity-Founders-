# Implementation Tasks (for OpenCode pstack)

## Milestone 1: Backend & Database (`apps/api`)
- Initialize `apps/api/package.json` (Express, cors, multer, pdf-parse, bcryptjs, jsonwebtoken, better-sqlite3 or sql.js).
- Implement SQLite schema, migrations, and seeded `Alex` demo user (`alex@nemo.ai` / `demo1234`).
- Implement REST endpoints:
  - `/api/auth` (`register`, `login`, `me`, `demo`)
  - `/api/onboarding` (`get`, `save`, `complete`)
  - `/api/statements` (`upload` PDF + extract + review/confirm transactions)
  - `/api/finance` (`dashboard`, `incomes` CRUD, `transactions` CRUD, `budgets` upsert, `goals` CRUD)
  - `/api/chat` (`threads` list/create/delete, `messages` list/send with grounded Nemo AI)
  - `/api/notifications` (`list`, `mark-read`, `prefs` get/update)
  - `/api/settings` (`profile` update, `clear-history`)
- Verify all endpoints with a smoke test script.

## Milestone 2: Expo App Shell, Theme & Three.js Components (`apps/mobile`)
- Initialize Expo Router TypeScript app (`apps/mobile`) with web + mobile support (`three`, `@types/three`, `react-native-webview`, `expo-document-picker`, `@expo/vector-icons`, `@react-native-async-storage/async-storage`).
- Build `components/three/NemoMascot3D` (`.web.tsx` + `.native.tsx`) with 6 animated states and pointer/tap interactivity.
- Build `components/three/SavingsOrb3D` and `components/three/PaycheckRing3D`.
- Build Auth (`splash`, `login`, `signup`) and Onboarding Wizard (Steps 1–6 including Voice Mode + PDF Bank Statement Upload & Transaction Review).

## Milestone 3: Main Tabs, Settings & End-to-End Integration (`apps/mobile`)
- Build `Home` (Dashboard), `Money` (Income/Expense/Budget CRUD), `Nemo` (3D AI Chat + Thread History), `Goals` (Savings Goals + Statements), `Notifications`, and `Settings`.
- Ensure `expo export --platform web` / `npx expo start --web` compiles cleanly with zero TypeScript/bundler errors.
