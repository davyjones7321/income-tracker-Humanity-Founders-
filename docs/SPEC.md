# Nemo AI — Product Specification

## 1. Objective
Build a polished, end-to-end mobile application prototype (**Nemo – An AI-Powered Personal Finance Companion**) using **React Native + Expo**, **Three.js**, **Node.js**, and a **Database**. Users move seamlessly from splash and authentication through guided onboarding (manual + voice + PDF bank statement upload) into a live financial dashboard, income/expense/budget/goal management, and context-aware conversations with an animated 3D **Nemo** companion.

## 2. Core User Journey & Functional Requirements

### 2.1 Splash Screen & Introduction
- Animated 3D **Nemo** mascot greeting the user on a warm, approachable intro canvas.
- Clear value proposition: understand your money, track monthly spending, and get personalized AI guidance.
- Primary CTA (`Get Started`) → Sign Up / Login, plus a quick `Explore Demo` / `I already have an account` path.

### 2.2 Authentication & Profile Setup
- **Sign Up**: Name, email, password (hashed on backend, JWT session token).
- **Login**: Email + password authentication with persistent session.
- **Demo Mode**: One-tap seeded demo account (`Alex`) so reviewers can also test a rich pre-populated profile immediately, while preserving real persistence for newly registered users.

### 2.3 Financial Onboarding (Manual + Voice Mode + PDF Bank Statement)
Guided, resumable, multi-step onboarding with **Manual Mode** and **Voice Mode** (speech-to-text / voice input prompt):
1. **Personal Info**: Name, age range, employment status, occupation.
2. **Income Info**: Monthly/annual income, primary income source, additional income sources, pay frequency (`Weekly`, `Bi-weekly`, `Twice a month`, `Monthly`) with accurate monthly normalization.
3. **Monthly Expenses**: Housing/rent, groceries, transportation, utilities & bills, shopping, entertainment, subscriptions, healthcare, other.
4. **Savings & Commitments**: Current savings, existing debt, monthly debt repayments, other commitments.
5. **Financial Goals & Challenges**: Multi-select goals (build savings, reduce spending, manage expenses, reduce debt, major purchase, wellness) and current challenges.
6. **Bank Statement PDF Upload (Optional, Integrated)**:
   - Upload a `.pdf` bank statement (file picker / drag-drop on web).
   - Preview selected file metadata/status (`uploading` → `processing` → `extracted` or clear error message).
   - Backend parses transaction dates, descriptions, amounts, classifies `income` vs `expense` and categories, and generates a structured summary.
   - User can review, edit/correct extracted transactions, and merge them with manual onboarding answers.
   - Users can skip PDF upload and still complete onboarding, and can edit or revisit incomplete sections anytime.

### 2.4 Financial Dashboard
- Personalized greeting + plan/profile summary.
- **Key Metrics**: Total monthly income, total monthly expenses, available balance / left this month, total savings.
- **Actual vs. Estimate Distinction**: Clear badges (`ACTUAL · STATEMENT`, `RECORDED`, `ESTIMATE · ENTERED BY YOU`) so users know what is real vs. estimated.
- **3D & Visual Elements**:
  - Interactive 3D **Nemo** companion reacting contextually to surplus vs. shortfall.
  - Interactive 3D Savings Orb/Jar showing progress toward savings goals.
  - Expense breakdown chart by category, monthly budget progress bar, recent transactions list, and personalized AI insight cards.

### 2.5 Income, Expenses, Budgets & Savings Goals Management
- **Income CRUD**: Add, edit, delete income entries (amount, source, pay frequency).
- **Expense CRUD**: Add, edit, delete expenses (amount, category, date, description); filter by category and time period.
- **Budgets**: Set overall monthly budget and per-category budgets; live spent vs. remaining indicators.
- **Savings Goals**: Create/edit/delete savings goals with target amount, current saved amount, and progress percentage.
- All changes immediately recalculate Dashboard figures and ground Nemo's AI responses.

### 2.6 AI Companion — Nemo (3D Character & Grounded Chat)
- **3D Animated Character**: Rendered via Three.js with distinct animated states (`idle`, `happy`, `thinking`, `talking`, `celebrating`, `alert`) and pointer/touch interactivity.
- **Context-Aware Conversations**:
  - Answers natural questions (*"How much do I have left this month?"*, *"Where am I spending most?"*, *"Can I afford a $500 trip?"*, *"How much am I spending on subscriptions?"*).
  - Strictly grounded in the user's real database profile, budgets, goals, and transactions (never invents numbers; asks for clarification if data is missing).
  - Supports follow-up questions and actionable next steps.
- **Personalized Insights**: Surfaces patterns (largest expense, over-budget categories, recurring subscriptions, surplus allocation opportunities).
- **Conversation History**: Persistent multi-thread chat history — view past threads, continue a thread, start a new thread, or delete threads.

### 2.7 Daily Experience & Notifications
- In-app notification center + local/scheduled reminder preferences:
  - Monthly budget reminders
  - Savings goal reminders
  - Spending limit alerts (auto-triggered when a category exceeds 80% / 100% of budget)
  - Monthly financial summary
- Tapping a notification navigates directly to the relevant screen (Budget, Goals, Dashboard, or Nemo).

### 2.8 Main Navigation & User Settings
- Persistent bottom tab navigation: **Home** (Dashboard), **Money** (Transactions & Budgets), **Nemo** (3D AI Companion & Chat), **Goals** (Savings & Statement), plus **Settings** accessible from the header.
- **Settings**: View/edit personal & financial profile, manage notification preferences, manage/clear conversation history, review privacy notice, and log out.
