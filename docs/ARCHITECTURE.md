# Nemo AI — System Architecture

## 1. Monorepo Structure
```text
humanity-founders/
├── apps/
│   ├── api/                  # Node.js + Express + SQLite backend
│   │   ├── src/
│   │   │   ├── db/           # SQLite schema, migrations, seed data
│   │   │   ├── middleware/   # JWT auth, error handling, file upload
│   │   │   ├── routes/       # auth, onboarding, transactions, budgets, goals, statements, chat, notifications, settings
│   │   │   ├── services/     # PDF parser, financial calculator, insights engine, AI companion service
│   │   │   └── index.js      # Express app entry
│   │   └── package.json
│   └── mobile/               # React Native + Expo Router app (Web + Android APK + iOS)
│       ├── app/              # Expo Router file-based routes
│       │   ├── (auth)/       # splash, login, signup
│       │   ├── (onboarding)/ # manual/voice wizard + PDF statement upload
│       │   ├── (tabs)/       # dashboard, money (income/expense/budget), nemo (chat), goals
│       │   └── settings.tsx  # profile, notifications, history, privacy, logout
│       ├── components/
│       │   ├── three/        # Cross-platform Three.js 3D Nemo mascot & 3D savings/budget scenes
│       │   ├── charts/       # Category breakdown & cashflow visualizations
│       │   └── ui/           # Design tokens, cards, pills, bottom sheets, badges
│       ├── services/         # Typed API client, auth token storage, voice helper
│       └── package.json
├── docs/
│   ├── SPEC.md
│   ├── ARCHITECTURE.md
│   ├── DECISIONS.md
│   ├── UI_UX_DESIGN.md
│   └── TASKS.md
└── README.md
```

## 2. Backend Architecture (`apps/api`)
- **Runtime**: Node.js (ESM) + Express on port `3001` (configurable via `PORT`).
- **Database**: SQLite (`apps/api/data/nemo.db`) using `better-sqlite3` (or `node:sqlite` / `sql.js` — pure JS/native with zero external DB daemon required).
- **Tables**:
  - `users` (`id`, `name`, `email`, `password_hash`, `created_at`)
  - `financial_profiles` (`user_id`, `age_range`, `employment_status`, `occupation`, `monthly_income`, `income_source`, `additional_income_sources`, `pay_frequency`, `current_savings`, `existing_debt`, `monthly_debt_repayment`, `goals_json`, `challenges_json`, `expense_estimates_json`, `onboarding_completed`, `onboarding_step`, `updated_at`)
  - `incomes` (`id`, `user_id`, `source`, `amount`, `frequency`, `is_estimate`, `created_at`)
  - `transactions` (`id`, `user_id`, `type` [`income`|`expense`], `category`, `amount`, `description`, `date`, `source` [`manual`|`statement`], `statement_id`, `created_at`)
  - `budgets` (`id`, `user_id`, `category` [`overall` or category name], `limit_amount`)
  - `savings_goals` (`id`, `user_id`, `title`, `target_amount`, `current_amount`, `deadline`, `created_at`)
  - `statements` (`id`, `user_id`, `filename`, `status`, `summary_json`, `error_message`, `created_at`)
  - `chat_threads` (`id`, `user_id`, `title`, `created_at`, `updated_at`)
  - `chat_messages` (`id`, `thread_id`, `role` [`user`|`assistant`], `content`, `metadata_json`, `created_at`)
  - `notifications` (`id`, `user_id`, `type`, `title`, `body`, `target_route`, `is_read`, `created_at`)
  - `notification_prefs` (`user_id`, `budget_reminders`, `goal_reminders`, `spending_alerts`, `monthly_summary`)

### Key Backend Services
1. **PDF Bank Statement Parser (`services/pdfParser.js`)**:
   - Uses `pdf-parse` to extract text from uploaded `.pdf` files.
   - Regex + heuristic line parser extracts `date`, `description`, `amount`, and infers `income` vs `expense` + category (`Housing`, `Groceries`, `Transportation`, `Utilities`, `Shopping`, `Entertainment`, `Subscriptions`, `Healthcare`, `Income`, `Other`).
   - Returns structured transactions for user review before committing, plus clear error messages for unreadable/encrypted/non-statement PDFs.
2. **Financial Summary & Insights Engine (`services/financeEngine.js`)**:
   - Computes normalized monthly income, actual vs. estimated expenses, available balance, budget utilization per category, recurring subscription detection, and actionable insights.
3. **Grounded AI Companion (`services/nemoAi.js`)**:
   - Builds a strict JSON financial context snapshot from the user's live DB state.
   - If `OPENAI_API_KEY` / `TOKENROUTER_API_KEY` is configured, calls the LLM with strict system instructions never to fabricate numbers; otherwise uses a deterministic, math-backed financial reasoning engine that handles balance, spending breakdown, subscription totals, affordability checks (`"Can I afford $X?"`), savings recommendations, and debt commitments using the user's exact numbers.

## 3. Frontend Architecture (`apps/mobile`)
- **Framework**: Expo SDK 52+ with **Expo Router** (`web`, `android`, `ios` targets).
- **3D Engine (`components/three/`)**:
  - **Cross-Platform Three.js Renderer**:
    - On **Web**: Direct `three` WebGLRenderer inside a responsive `<canvas>` component (`NemoScene.web.tsx`).
    - On **Native (Android/iOS)**: `react-native-webview` hosting the exact same self-contained Three.js HTML/JS scene (`NemoScene.native.tsx`) with `postMessage` state sync (`mood`, `isSpeaking`, `isThinking`, `savingsProgress`).
    - Why: Guarantees identical 60fps Three.js visuals (custom procedural clay/glass materials, dynamic lighting, smooth morphing expressions, particle celebrations) in both **browser walkthroughs** and **Android APK** builds without `expo-gl` shader/texture quirks.
- **State & Persistence**:
  - Auth token & user session persisted in `AsyncStorage` / `localStorage`.
  - Real-time API sync with optimistic UI feedback and loading/empty/error states.
- **Voice Onboarding**:
  - Uses browser Web Speech API (`SpeechRecognition`) on Web and `expo-speech` + guided voice-prompt fallback on native so voice mode works cleanly without crashing on unsupported devices.
