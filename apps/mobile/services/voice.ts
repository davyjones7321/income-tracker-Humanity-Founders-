import * as Speech from 'expo-speech';
import { ExpoSpeechRecognitionModule } from 'expo-speech-recognition';
import { Platform } from 'react-native';

import { CHALLENGE_OPTIONS, GOAL_OPTIONS } from './onboarding';
import type { OnboardingDraft, OnboardingStepId } from './onboarding';
import type { ExpenseCategory, PayFrequency } from './types';

/* ------------------------------------------------------------------ */
/* Web Speech API                                                      */
/* ------------------------------------------------------------------ */

interface SpeechAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechAlternativeLike;
}

interface SpeechResultListLike {
  length: number;
  [index: number]: SpeechResultLike;
}

interface SpeechEventLike {
  resultIndex: number;
  results: SpeechResultListLike;
}

interface SpeechErrorLike {
  error: string;
  message?: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechEventLike) => void) | null;
  onerror: ((event: SpeechErrorLike) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

interface SpeechWindow {
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
}

function speechWindow(): SpeechWindow | null {
  if (typeof window === 'undefined') return null;
  return window as unknown as SpeechWindow;
}

export function speakPrompt(text: string): void {
  if (!text) return;
  try {
    Speech.stop();
    Speech.speak(text, { language: 'en-US', rate: 0.98 });
  } catch {
    // Ignore TTS failures on unsupported devices.
  }
}

export function stopSpeaking(): void {
  try {
    Speech.stop();
  } catch {
    // Ignore TTS stop failures.
  }
}

export function isVoiceSupported(): boolean {
  if (Platform.OS !== 'web') {
    try {
      return ExpoSpeechRecognitionModule.isRecognitionAvailable();
    } catch {
      return true;
    }
  }
  const scope = speechWindow();
  return Boolean(scope && (scope.SpeechRecognition || scope.webkitSpeechRecognition));
}

export interface VoiceCallbacks {
  onPartial?: (transcript: string) => void;
  onFinal: (transcript: string) => void;
  onError: (message: string) => void;
  onEnd?: () => void;
}

export interface VoiceCapture {
  stop: () => void;
}

/**
 * Starts a one-shot dictation session using native ExpoSpeechRecognition on
 * Android/iOS and the Web Speech API in browsers.
 */
export function startVoiceCapture(callbacks: VoiceCallbacks): VoiceCapture | null {
  stopSpeaking();

  if (Platform.OS !== 'web') {
    let stopped = false;
    let finalText = '';
    const subscriptions: { remove: () => void }[] = [];

    const cleanup = () => {
      while (subscriptions.length) {
        try {
          subscriptions.pop()?.remove();
        } catch {
          // Ignore listener removal errors.
        }
      }
    };

    void (async () => {
      try {
        const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
        if (!perm.granted) {
          callbacks.onError('Microphone permission is required for voice input. Allow it and try again.');
          callbacks.onEnd?.();
          return;
        }
        if (stopped) return;

        subscriptions.push(
          ExpoSpeechRecognitionModule.addListener('result', (event) => {
            const transcript = event.results?.[0]?.transcript?.trim() ?? '';
            if (!transcript) return;
            if (event.isFinal) {
              finalText = transcript;
            }
            callbacks.onPartial?.(transcript);
          }),
        );

        subscriptions.push(
          ExpoSpeechRecognitionModule.addListener('error', (event) => {
            cleanup();
            const msg =
              event.error === 'no-speech'
                ? 'I did not catch that. Try again a little closer to the mic.'
                : event.error === 'not-allowed'
                  ? 'Microphone permission was denied. Allow it in Settings and try again.'
                  : event.message || 'Voice input stopped. You can try again or type it.';
            callbacks.onError(msg);
          }),
        );

        subscriptions.push(
          ExpoSpeechRecognitionModule.addListener('end', () => {
            cleanup();
            if (!stopped && finalText.trim()) {
              callbacks.onFinal(finalText.trim());
            }
            callbacks.onEnd?.();
          }),
        );

        ExpoSpeechRecognitionModule.start({
          lang: 'en-US',
          interimResults: true,
          continuous: false,
        });
      } catch (err) {
        cleanup();
        callbacks.onError(err instanceof Error ? err.message : 'Could not start voice recognition.');
        callbacks.onEnd?.();
      }
    })();

    return {
      stop: () => {
        stopped = true;
        try {
          ExpoSpeechRecognitionModule.stop();
        } catch {
          // Already stopped.
        }
        if (finalText.trim()) {
          callbacks.onFinal(finalText.trim());
        }
        cleanup();
      },
    };
  }

  const scope = speechWindow();
  const Recognition = scope?.SpeechRecognition ?? scope?.webkitSpeechRecognition;
  if (!Recognition) {
    callbacks.onError('Voice input needs a browser with the Web Speech API. You can type instead.');
    return null;
  }

  const recognition = new Recognition();
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.lang = 'en-US';
  recognition.maxAlternatives = 1;

  let finalText = '';
  let stopped = false;

  recognition.onresult = (event) => {
    let interim = '';
    for (let index = event.resultIndex; index < event.results.length; index += 1) {
      const result = event.results[index];
      if (!result) continue;
      const alternative = result[0];
      if (!alternative) continue;
      if (result.isFinal) finalText += ` ${alternative.transcript}`;
      else interim += alternative.transcript;
    }
    const combined = `${finalText} ${interim}`.trim();
    if (combined) callbacks.onPartial?.(combined);
  };

  recognition.onerror = (event) => {
    const messages: Record<string, string> = {
      'not-allowed': 'Microphone access is blocked. Allow it in your browser and try again.',
      'service-not-allowed': 'Speech recognition is unavailable in this browser.',
      'no-speech': 'I did not catch that. Try again a little closer to the mic.',
      'audio-capture': 'No microphone was found. Check your input device.',
      network: 'Speech recognition needs a network connection.',
    };
    callbacks.onError(messages[event.error] ?? 'Voice input stopped. You can try again or type it.');
  };

  recognition.onend = () => {
    if (!stopped) {
      const transcript = finalText.trim();
      if (transcript) callbacks.onFinal(transcript);
    }
    callbacks.onEnd?.();
  };

  try {
    recognition.start();
  } catch {
    callbacks.onError('Voice input is already running.');
    return null;
  }

  return {
    stop: () => {
      stopped = true;
      try {
        recognition.stop();
      } catch {
        // Already stopped.
      }
    },
  };
}

/* ------------------------------------------------------------------ */
/* Spoken numbers                                                      */
/* ------------------------------------------------------------------ */

const SMALL_WORDS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

const SCALE_WORDS: Record<string, number> = {
  hundred: 100,
  thousand: 1_000,
  million: 1_000_000,
};

export interface SpokenNumber {
  value: number;
  index: number;
  end: number;
}

function flushWords(words: string[]): number | null {
  if (!words.length) return null;
  let total = 0;
  let current = 0;
  for (const word of words) {
    const small = SMALL_WORDS[word];
    const scale = SCALE_WORDS[word];
    if (small !== undefined) current += small;
    else if (scale !== undefined) {
      if (scale === 100) current = (current || 1) * 100;
      else {
        total += (current || 1) * scale;
        current = 0;
      }
    }
  }
  const result = total + current;
  return result > 0 ? result : null;
}

export function extractSpokenNumbers(text: string): SpokenNumber[] {
  const tokens = [...text.matchAll(/[a-z]+|\d[\d,]*(?:\.\d+)?k?/gi)];
  const found: SpokenNumber[] = [];
  let words: string[] = [];
  let wordStart = 0;
  let wordEnd = 0;

  const flush = () => {
    if (words.length) {
      const value = flushWords(words);
      if (value !== null) found.push({ value, index: wordStart, end: wordEnd });
    }
    words = [];
  };

  for (const token of tokens) {
    const raw = token[0];
    const index = token.index ?? 0;
    const lower = raw.toLowerCase();

    const numeric = raw.replace(/,/g, '');
    const numericValue = numeric.endsWith('k')
      ? Number(numeric.slice(0, -1)) * 1_000
      : /^\d/.test(numeric)
        ? Number(numeric)
        : Number.NaN;

    if (Number.isFinite(numericValue)) {
      flush();
      found.push({ value: numericValue, index, end: index + raw.length });
      continue;
    }

    if (SMALL_WORDS[lower] !== undefined || SCALE_WORDS[lower] !== undefined) {
      if (!words.length) wordStart = index;
      words.push(lower);
      wordEnd = index + raw.length;
      continue;
    }

    if (lower !== 'and') flush();
  }
  flush();

  return found.sort((left, right) => left.index - right.index);
}

/* ------------------------------------------------------------------ */
/* Dictation to onboarding fields                                      */
/* ------------------------------------------------------------------ */

const CATEGORY_PATTERNS: { category: ExpenseCategory; pattern: RegExp }[] = [
  { category: 'Housing', pattern: /\b(rent|mortgage|housing|landlord|apartment)\b/i },
  { category: 'Groceries', pattern: /\b(groceries|grocery|supermarket|food shop|food)\b/i },
  {
    category: 'Transportation',
    pattern: /\b(transport|gas|fuel|commute|uber|transit|parking|car payment|lyft)\b/i,
  },
  { category: 'Utilities', pattern: /\b(utilities|electric|electricity|water|internet|phone bill|power)\b/i },
  { category: 'Shopping', pattern: /\b(shopping|clothes|clothing|retail)\b/i },
  { category: 'Entertainment', pattern: /\b(entertainment|dining|restaurants?|movies|nights out)\b/i },
  {
    category: 'Subscriptions',
    pattern: /\b(subscriptions?|netflix|spotify|streaming|gym membership)\b/i,
  },
  { category: 'Healthcare', pattern: /\b(health|medical|pharmacy|doctor|dental|insurance)\b/i },
  { category: 'Other', pattern: /\b(other|misc|everything else)\b/i },
];

function nearestAfter(numbers: SpokenNumber[], index: number, window = 48): number | null {
  const candidate = numbers.find((entry) => entry.index >= index && entry.index - index <= window);
  return candidate ? candidate.value : null;
}

function detectFrequency(text: string): PayFrequency | null {
  if (/\b(bi-?weekly|every two weeks|fortnight)\b/i.test(text)) return 'Bi-weekly';
  if (/\b(twice a month|twice monthly|semi-?monthly)\b/i.test(text)) return 'Twice a month';
  if (/\b(weekly|every week|per week|a week)\b/i.test(text)) return 'Weekly';
  if (/\b(annual|annually|yearly|per year|a year)\b/i.test(text)) return 'Annual';
  if (/\b(monthly|per month|a month|every month)\b/i.test(text)) return 'Monthly';
  return null;
}

function detectIncomeSource(text: string): string | null {
  const explicit = text.match(/\b(?:from|work at|work for|job at)\s+([a-z0-9 &'-]{2,40})/i);
  if (explicit?.[1]) return explicit[1].trim().replace(/\s+(?:and|but|every|per|a|the)$/i, '').trim();
  if (/\bsalary|wages|payroll\b/i.test(text)) return 'Salary';
  if (/\bfreelanc|contract\b/i.test(text)) return 'Freelance work';
  if (/\bbusiness|self[- ]employed\b/i.test(text)) return 'Business income';
  if (/\brental\b/i.test(text)) return 'Rental income';
  if (/\bdividend|interest\b/i.test(text)) return 'Investments';
  return null;
}

function detectAgeRange(text: string): string | null {
  const spokenAge = extractSpokenNumbers(text).find(
    (entry) => entry.value >= 18 && entry.value <= 99,
  )?.value;
  if (spokenAge !== undefined) {
    if (spokenAge < 25) return '18–24';
    if (spokenAge < 35) return '25–34';
    if (spokenAge < 45) return '35–44';
    if (spokenAge < 55) return '45–54';
    if (spokenAge < 65) return '55–64';
    return '65+';
  }

  const ranges = [
    { range: '18–24', pattern: /\b(18|twenty|early twenties|college age)\b.*\b(24|twenties)\b|^18|under 25/i },
    { range: '25–34', pattern: /\b(25|thirty|late twenties|twenties)\b.*\b(34|thirties)\b|twenties|thirty/i },
    { range: '35–44', pattern: /\b(35|forty|thirties)\b.*\b(44|forties)\b|forties|forty/i },
    { range: '45–54', pattern: /\b(45|fifty|forties)\b.*\b(54|fifties)\b|fifties|fifty/i },
    { range: '55–64', pattern: /\b(55|sixty|fifties)\b.*\b(64|sixties)\b|sixties|sixty/i },
    { range: '65+', pattern: /\b(65|seventy|sixties|retired|retirement)\b/i },
  ];
  return ranges.find((entry) => entry.pattern.test(text))?.range ?? null;
}

function detectEmployment(text: string): string | null {
  if (/\bself[- ]employed|own business|freelanc/i.test(text)) return 'Self-employed';
  if (/\bfull[- ]time\b/i.test(text)) return 'Full-time';
  if (/\bpart[- ]time\b/i.test(text)) return 'Part-time';
  if (/\bstudent\b/i.test(text)) return 'Student';
  if (/\bunemployed|between (jobs|roles)|looking for work\b/i.test(text)) return 'Between roles';
  if (/\bretired|retirement\b/i.test(text)) return 'Retired';
  return null;
}

export interface VoiceApplyResult {
  patch: Partial<OnboardingDraft>;
  applied: string[];
  transcript: string;
}

export function applyVoiceTranscript(
  step: OnboardingStepId,
  transcript: string,
  draft: OnboardingDraft,
): VoiceApplyResult {
  const text = transcript.trim();
  const numbers = extractSpokenNumbers(text);
  const patch: Partial<OnboardingDraft> = {};
  const applied: string[] = [];

  if (step === 1) {
    const age = detectAgeRange(text);
    const employment = detectEmployment(text);
    const occupation = text.match(/\b(?:i(?:'m| am) a|i work as|my job is)\s+([a-z ]{3,40})/i)?.[1];
    if (age && age !== draft.ageRange) {
      patch.ageRange = age;
      applied.push(`Age ${age}`);
    }
    if (employment && employment !== draft.employmentStatus) {
      patch.employmentStatus = employment;
      applied.push(employment);
    }
    if (occupation) {
      patch.occupation = occupation.trim();
      applied.push(`Works as ${occupation.trim()}`);
    }
  }

  if (step === 2) {
    const frequency = detectFrequency(text);
    if (frequency) {
      patch.payFrequency = frequency;
      applied.push(frequency);
    }
    const amount = numbers.find((entry) => entry.value >= 50)?.value;
    if (amount) {
      patch.incomeAmount = String(amount);
      applied.push(`Income ${amount}`);
    }
    const source = detectIncomeSource(text);
    if (source) {
      patch.incomeSource = source;
      applied.push(source);
    }
  }

  if (step === 3) {
    const expenses: Record<string, string> = {};
    for (const { category, pattern } of CATEGORY_PATTERNS) {
      const match = pattern.exec(text);
      if (!match) continue;
      const amount = nearestAfter(numbers, (match.index ?? 0) + match[0].length);
      if (amount === null) continue;
      expenses[category] = String(amount);
      applied.push(`${category} ${amount}`);
    }
    // A single amount with no category maps to Housing, the largest line item for most people.
    if (!applied.length && numbers.length === 1 && numbers[0]) {
      expenses.Housing = String(numbers[0].value);
      applied.push(`Housing ${numbers[0].value}`);
    }
    if (Object.keys(expenses).length) {
      patch.expenses = { ...draft.expenses, ...expenses };
    }
  }

  if (step === 4) {
    const savingsMatch = /\b(saved|savings|save|emergency fund)\b/i.exec(text);
    const savingsNumber = savingsMatch ? nearestAfter(numbers, (savingsMatch.index ?? 0) + savingsMatch[0].length, 60) : null;
    if (savingsNumber !== null) {
      patch.currentSavings = String(savingsNumber);
      applied.push(`Savings ${savingsNumber}`);
    }

    const repaymentMatch = /\b(repay|repayment|paying off|monthly payment|minimum payment)\b/i.exec(text);
    const repayment = repaymentMatch
      ? nearestAfter(numbers, (repaymentMatch.index ?? 0) + repaymentMatch[0].length, 60)
      : null;
    if (repayment !== null) {
      patch.monthlyDebtRepayment = String(repayment);
      applied.push(`Debt repayment ${repayment}`);
    }

    const debtMatch = /\b(debt|owe|credit card|loan|student loan|car loan)\b/i.exec(text);
    const debt = debtMatch ? nearestAfter(numbers, (debtMatch.index ?? 0) + debtMatch[0].length, 60) : null;
    if (debt !== null && debt !== repayment) {
      patch.existingDebt = String(debt);
      applied.push(`Debt ${debt}`);
    }
  }

  if (step === 5) {
    const goals = new Set(draft.goals);
    const challenges = new Set(draft.challenges);

    const goalRules: { id: string; pattern: RegExp }[] = [
      { id: 'build-savings', pattern: /\bsav(e|ing)|emergency fund|nest egg\b/i },
      { id: 'reduce-spending', pattern: /\bspend less|reduce spending|cut back|stop overspending\b/i },
      { id: 'manage-expenses', pattern: /\bmanage (my )?expenses|track (my )?spending|budget better\b/i },
      { id: 'reduce-debt', pattern: /\b(debt|loans?|credit cards?)\b/i },
      { id: 'major-purchase', pattern: /\b(trip|vacation|house|home|car|wedding|purchase|buy)\b/i },
      { id: 'wellness', pattern: /\b(wellness|calm|peace|stress|anxiety)\b/i },
    ];
    for (const rule of goalRules) {
      const option = GOAL_OPTIONS.find((entry) => entry.id === rule.id);
      if (rule.pattern.test(text) && option && !goals.has(option.id)) {
        goals.add(option.id);
        applied.push(option.label);
      }
    }

    const challengeRules: { id: string; pattern: RegExp }[] = [
      { id: 'overspending', pattern: /\boverspend|spend too much\b/i },
      { id: 'no-budget', pattern: /\bno budget|never budget|wing it\b/i },
      { id: 'irregular-income', pattern: /\birregular|inconsistent income|gig work\b/i },
      { id: 'debt-pressure', pattern: /\bdebt pressure|debt stress|drowning in debt\b/i },
      { id: 'impulse-buys', pattern: /\bimpulse|buy things i don't need\b/i },
      { id: 'subscriptions', pattern: /\bsubscription|streaming services?|too many apps\b/i },
      { id: 'saving-slow', pattern: /\bsaving (feels )?slow|hard to save\b/i },
    ];
    for (const rule of challengeRules) {
      const option = CHALLENGE_OPTIONS.find((entry) => entry.id === rule.id);
      if (rule.pattern.test(text) && option && !challenges.has(option.id)) {
        challenges.add(option.id);
        applied.push(option.label);
      }
    }

    if (goals.size !== draft.goals.length) patch.goals = [...goals];
    if (challenges.size !== draft.challenges.length) patch.challenges = [...challenges];
  }

  return { patch, applied, transcript: text };
}

export function voicePromptForStep(step: OnboardingStepId): string {
  switch (step) {
    case 1:
      return 'Say something like: "I am 29, I work full-time as a product designer."';
    case 2:
      return 'Say something like: "I earn 4,200 a month from my salary."';
    case 3:
      return 'Say something like: "Rent is 1,800, groceries 420, transport 180 and subscriptions 60."';
    case 4:
      return 'Say something like: "I have 6,000 saved, 2,500 in debt and pay 220 a month."';
    case 5:
      return 'Say something like: "I want to build savings and reduce debt, but I overspend on subscriptions."';
    case 6:
      return 'Review the extracted transactions on screen. Dictation is not used for this step.';
  }
}
