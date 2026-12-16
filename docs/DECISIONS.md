# Architecture Decision Records (ADRs)

## ADR-001: Cross-Platform Three.js Strategy (Web Canvas + Native WebView Bridge)
- **Context**: The app must run as an Android APK (React Native + Expo) and also be testable end-to-end in a desktop/mobile web browser.
- **Decision**: Implement Three.js scenes with platform-specific `.web.tsx` (native `<canvas>` + `three`) and `.native.tsx` (`react-native-webview` running the same Three.js scene via `postMessage`), sharing a single scene controller/shader definition.
- **Rationale**: `expo-gl` requires custom native dev-client builds and breaks browser-only Three.js helpers (`OrbitControls`, `CanvasTexture`, post-processing). The `.web.tsx` / `.native.tsx` split gives 100% visual parity between browser testing and the final Android APK.

## ADR-002: SQLite (`better-sqlite3` / `sql.js`) for Backend Database
- **Context**: Hackathon prototype requiring reliable persistence for auth, onboarding, transactions, budgets, goals, statements, and multi-thread chat history.
- **Decision**: Use local SQLite in `apps/api/data/nemo.db` with automatic schema initialization and demo user seeding on startup.
- **Rationale**: Zero external database setup, instant startup, full relational integrity, and easy portability.

## ADR-003: Grounded AI Companion with Deterministic Fallback
- **Context**: Nemo must never invent financial figures and must work reliably during live demos and automated walkthroughs even without external API keys in `.env`.
- **Decision**: Build a live financial context assembler + deterministic financial math/NLP engine in `services/nemoAi.js`, optionally enhanced by an OpenAI-compatible LLM endpoint (`AI_API_KEY` / `AI_BASE_URL`) when configured.
- **Rationale**: Guarantees 100% accurate, profile-grounded answers (including affordability math like *"Can I afford a $500 trip?"*) offline or online.

## ADR-004: Paycheck-First UX + Full CRUD & Persistence
- **Context**: Reference app (`kip-black-six.vercel.app`) had strong calm aesthetics and paycheck-bucket framing, but lacked persistence, settings, transaction CRUD, PDF parsing, and bottom navigation.
- **Decision**: Keep the calm, trustworthy tone and `"ESTIMATE · ENTERED BY YOU"` vs `"ACTUAL"` transparency badges, while upgrading to persistent bottom tabs (`Home`, `Money`, `Nemo`, `Goals`), a dedicated `Settings` screen, full CRUD, and interactive 3D Nemo + 3D Savings Orb visuals.
