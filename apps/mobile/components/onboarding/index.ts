import type { OnboardingDraft } from '@/services/onboarding';

/** A validation message from `validateStep`, optionally tied to one field key. */
export interface StepError {
  message: string;
  field?: string;
}

/** Every step screen takes the same three pieces of wiring from the wizard shell. */
export interface StepProps {
  draft: OnboardingDraft;
  update: (patch: Partial<OnboardingDraft>) => void;
  error: StepError | null;
  /** Only the statement step uses this, to finish onboarding without a PDF. */
  onSkip?: () => void;
}

export { OnboardingHeader } from './OnboardingHeader';
export type { OnboardingMode } from './OnboardingHeader';
export { VoiceModeBar } from './VoiceModeBar';
export { PersonalStep } from './PersonalStep';
export { IncomeStep } from './IncomeStep';
export { ExpensesStep } from './ExpensesStep';
export { CommitmentsStep } from './CommitmentsStep';
export { GoalsStep } from './GoalsStep';
export { StatementStep } from './StatementStep';
