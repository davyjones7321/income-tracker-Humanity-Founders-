# Nemo AI — UI/UX & Three.js Design Brief

## 1. Visual Identity & Aesthetic Direction
- **Theme**: *"Tactile Calm Fintech"* — warm paper surfaces paired with bioluminescent teal/mint and soft lavender 3D accents, avoiding cold dark-mode trading-app clichés or generic AI purple gradients.
- **Color Tokens**:
  - Background Canvas: `#FFFCF8` (Warm Paper) with subtle radial ambient glow `#E6FAF7` / `#F3EFFF`
  - Surface / Card: `#FFFFFF` with `1px` border `#EAE4DA` and soft elevation shadow
  - Primary Brand (Nemo Teal): `#00C9B7` (deep text `#00786C`)
  - Secondary Accent (Goals / 3D Highlights): `#8B5CF6` / `#B69CFF` (soft tint `#F3EFFF`)
  - Spending / Insight Accent: `#F59E0B` / `#FFD966` (soft tint `#FFF9E6`)
  - Alert / Shortfall: `#EF4444` / `#FF829E` (soft tint `#FFF0F3`)
  - Ink Primary: `#1E293B` | Ink Muted: `#64748B`
- **Typography**: Clean rounded/humanist sans (`Plus Jakarta Sans` / `Nunito` on web, system rounded fallback on native) with tabular numbers (`fontVariant: ['tabular-nums']`) for all currency figures.

## 2. Novel Three.js Experiences
1. **3D Nemo Companion (`NemoMascot3D`)**:
   - Procedural 3D character built in Three.js: stylized smooth oceanic/teal companion with glossy expressive eyes, subtle translucent fin/ear accents, floating orbital ring/halo, and soft studio + rim lighting.
   - **Interactive**: Responds to pointer/touch drag (smooth spring look-at / tilt) and tap (playful bounce + expression cycle).
   - **6 Live States**:
     - `idle`: gentle sinusoidal bobbing, breathing scale, periodic eye blinks
     - `happy` / `surplus`: warm golden-teal rim light, cheerful bounce, upward eye curve
     - `thinking`: head tilt, orbiting glowing data-dots around Nemo's halo
     - `talking`: rhythmic mouth/body pulse synced to message streaming
     - `celebrating`: celebratory spin + 3D confetti/sparkle particle burst when a savings goal or onboarding completes
     - `alert` / `shortfall`: soft coral rim light, empathetic tilt
2. **3D Savings Orb / Vault (`SavingsOrb3D`)**:
   - Interactive 3D glass sphere on the Dashboard / Goals screen whose internal glowing liquid/particle fill rises smoothly to match `current_amount / target_amount` percentage.
3. **3D Paycheck Allocation Prism / Ring (`PaycheckRing3D`)**:
   - Visualizes `Essentials` (`#00C9B7`), `Savings` (`#8B5CF6`), and `Spending` (`#F59E0B`) as smooth rotating 3D torus arcs that update live as budgets or expenses change.

## 3. Navigation & Screen Map
- **Auth Stack**: `Splash (3D Nemo Intro)` → `Login` / `Sign Up` (with `Try Demo Account` shortcut)
- **Onboarding Wizard** (resumable, step indicator, Manual + Voice toggle):
  - Step 1: Personal Info
  - Step 2: Income & Pay Frequency
  - Step 3: Monthly Expenses
  - Step 4: Savings, Debt & Commitments
  - Step 5: Goals & Challenges
  - Step 6: Bank Statement PDF Upload & Review
- **Main App Tabs**:
  - `Home` (Dashboard): 3D Nemo contextual greeting, Income/Expense/Left-this-month cards with `ACTUAL` vs `ESTIMATE` badges, 3D Paycheck Ring, 3D Savings Orb, AI Insights, Recent Transactions.
  - `Money`: Income CRUD, Expense CRUD (filterable by category/period), Category & Monthly Budget sliders/editors.
  - `Nemo`: Full-stage 3D Nemo + multi-thread chat history drawer, quick-prompt chips, scenario cards, grounded Q&A.
  - `Goals`: Savings Goals CRUD + Bank Statement Upload & History.
- **Header Actions**: Notification Bell (unread badge → Notifications sheet/screen) & Settings Gear → `Settings` screen.
