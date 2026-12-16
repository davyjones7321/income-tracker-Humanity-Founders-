# Nemo API (`apps/api`)

Express + SQLite backend for the Nemo AI finance companion. Pure Node, no external database daemon.

## Run

```bash
cd apps/api
npm install
npm start          # http://localhost:3001
npm run dev        # nodemon
npm run smoke      # 21 endpoint checks against a real SQLite file
```

First start creates `data/nemo.db`, applies the schema and seeds the demo account.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3001` | HTTP port |
| `NEMO_DB` | `apps/api/data/nemo.db` | SQLite file path |
| `JWT_SECRET` | dev fallback | JWT signing secret |
| `AI_API_KEY` | unset | Enables the optional LLM reply layer (`OPENAI_API_KEY` also works) |
| `AI_BASE_URL` | `https://api.openai.com/v1` | OpenAI-compatible endpoint |
| `AI_MODEL` | `gpt-4o-mini` | Model used when an API key is set |

Demo login: `alex@nemo.ai` / `demo1234`.

## Endpoints

| Area | Routes |
| --- | --- |
| Auth | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/demo`, `GET /api/auth/me` |
| Onboarding | `GET /api/onboarding`, `POST /api/onboarding/save`, `POST /api/onboarding/complete` |
| Statements | `POST /api/statements/upload` (multipart `file`), `GET /api/statements`, `GET /api/statements/:id`, `POST /api/statements/:id/confirm` |
| Finance | `GET /api/finance/dashboard`, `GET/POST /api/finance/incomes`, `PATCH/DELETE /api/finance/incomes/:id`, `GET/POST /api/finance/transactions`, `PATCH/DELETE /api/finance/transactions/:id`, `GET /api/finance/budgets`, `PUT /api/finance/budgets`, `DELETE /api/finance/budgets/:category`, `GET/POST /api/finance/goals`, `PATCH/DELETE /api/finance/goals/:id` |
| Chat | `GET/POST /api/chat/threads`, `DELETE /api/chat/threads/:id`, `GET/POST /api/chat/threads/:id/messages` |
| Notifications | `GET /api/notifications`, `POST /api/notifications/:id/read`, `POST /api/notifications/read-all`, `GET/PUT /api/notifications/prefs` |
| Settings | `PUT /api/settings/profile`, `GET /api/settings/profile`, `POST /api/settings/clear-history` |

Every route except auth and health requires `Authorization: Bearer <token>`. Failures return
`{ "error": { "message": "...", "code": "..." } }`.

## Data model

Money is stored as integer cents and serialized as dollars at the API boundary, so totals never drift.

- `users`, `financial_profiles`, `incomes`, `transactions`, `budgets`, `savings_goals`, `statements`, `chat_threads`, `chat_messages`, `notifications`, `notification_prefs`.
- Amount provenance lives on each row: `transactions.source` is `statement` for parsed statement rows and `manual` for recorded ones; `incomes.is_estimate` marks recurring income the user declared but has not received yet.
- Schema changes are append-only entries in `MIGRATIONS` inside `src/db/database.js` and are recorded in `schema_migrations`.

## Services

- `services/pdfParser.js` reads a PDF with `pdf-parse`, extracts dated transaction lines, infers income vs expense and a category, and returns a reviewable summary. Unreadable, encrypted or transaction-free PDFs fail with `statement_unreadable`.
- `services/financeEngine.js` builds one snapshot (income actual vs estimate, expense actual vs estimate, budgets, goals, insights) that powers the dashboard and Nemo's answers.
- `services/nemoAi.js` answers only from that snapshot: balance, spending breakdown, subscriptions, budget status, goal pace, debt payoff and affordability math. With an API key it asks an OpenAI-compatible model using the same snapshot; on any failure it returns the deterministic answer.
- `services/notifications.js` writes budget threshold alerts at 80% and 100%, deduplicated per category per month.
