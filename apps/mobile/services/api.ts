import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';

import type {
  AuthResponse,
  Budget,
  BudgetCategory,
  BudgetListResponse,
  ChatSendResponse,
  ChatThread,
  ChatThreadMessagesResponse,
  Dashboard,
  Goal,
  GoalInput,
  Income,
  IncomeInput,
  IncomeListResponse,
  MonthlyPeriodKey,
  NotificationItem,
  NotificationListResponse,
  NotificationPrefs,
  OnboardingCompleteResponse,
  OnboardingState,
  ProfilePatch,
  ReviewTransactionInput,
  SettingsProfilePatch,
  Statement,
  StatementConfirmResponse,
  StatementListItem,
  Transaction,
  TransactionFilters,
  TransactionInput,
  TransactionListResponse,
  User,
} from './types';

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, message: string, code = 'request_error') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

const TOKEN_KEY = 'nemo.auth.token';

/**
 * `EXPO_PUBLIC_API_URL` wins everywhere. Without it, the Android emulator maps the
 * host machine to 10.0.2.2 while web and iOS simulators reach localhost directly.
 */
export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL ??
  (Platform.OS === 'android' ? 'http://10.0.2.2:3001' : 'http://localhost:3001');

let tokenCache: string | null = null;
let sessionExpiredHandler: (() => void) | null = null;

export function onSessionExpired(handler: (() => void) | null) {
  sessionExpiredHandler = handler;
}

export async function loadStoredToken(): Promise<string | null> {
  if (tokenCache) return tokenCache;
  try {
    tokenCache = await AsyncStorage.getItem(TOKEN_KEY);
  } catch {
    tokenCache = null;
  }
  return tokenCache;
}

export async function storeToken(token: string): Promise<void> {
  tokenCache = token;
  try {
    await AsyncStorage.setItem(TOKEN_KEY, token);
  } catch {
    // The in-memory token still keeps this session signed in.
  }
}

export async function clearStoredToken(): Promise<void> {
  tokenCache = null;
  try {
    await AsyncStorage.removeItem(TOKEN_KEY);
  } catch {
    // Nothing else to clear.
  }
}

type QueryValue = string | number | boolean | undefined | null;

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Record<string, QueryValue>;
  formData?: FormData;
  auth?: boolean;
  signal?: AbortSignal;
}

function buildUrl(path: string, query?: Record<string, QueryValue>): string {
  const url = `${API_BASE_URL}${path}`;
  if (!query) return url;
  const params = Object.entries(query)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  return params.length ? `${url}?${params.join('&')}` : url;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, query, formData, auth = true, signal } = options;
  const headers: Record<string, string> = { Accept: 'application/json' };

  if (auth) {
    const token = await loadStoredToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let response: Response;
  try {
    response = await fetch(buildUrl(path, query), {
      method,
      headers,
      body: formData ?? (body === undefined ? undefined : JSON.stringify(body)),
      signal,
    });
  } catch (err) {
    const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
    throw new ApiError(
      0,
      `Nemo cannot reach the API at ${API_BASE_URL}${detail}. Start the server and try again.`,
      'network_error',
    );
  }

  const raw = await response.text();
  let parsed: unknown = null;
  if (raw) {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const payload = parsed as { error?: { message?: string; code?: string } } | null;
    const message = payload?.error?.message ?? `Request failed (${response.status})`;
    const code = payload?.error?.code ?? 'request_error';
    if (response.status === 401 && auth) {
      await clearStoredToken();
      sessionExpiredHandler?.();
    }
    throw new ApiError(response.status, message, code);
  }

  return (parsed ?? null) as T;
}

export interface UploadFile {
  uri: string;
  name: string;
  mimeType?: string;
  file?: File | null;
}

function readUriAsBase64(uri: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.onload = () => {
      try {
        const bytes = new Uint8Array(xhr.response as ArrayBuffer);
        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
        let out = '';
        for (let i = 0; i < bytes.length; i += 3) {
          const b0 = bytes[i] ?? 0;
          const b1 = bytes[i + 1] ?? 0;
          const b2 = bytes[i + 2] ?? 0;
          const n = (b0 << 16) | (b1 << 8) | b2;
          out += chars[(n >> 18) & 63];
          out += chars[(n >> 12) & 63];
          out += i + 1 < bytes.length ? chars[(n >> 6) & 63] : '=';
          out += i + 2 < bytes.length ? chars[n & 63] : '=';
        }
        resolve(out);
      } catch (error) {
        reject(error);
      }
    };
    xhr.onerror = () => reject(new Error('Could not read selected PDF file'));
    xhr.open('GET', uri, true);
    xhr.responseType = 'arraybuffer';
    xhr.send();
  });
}

async function uploadStatement(file: UploadFile): Promise<{ statement: Statement }> {
  const safeName = file.name && /\.pdf$/i.test(file.name) ? file.name : `${file.name || 'statement'}.pdf`;
  if (Platform.OS === 'web') {
    const formData = new FormData();
    const blob = file.file ?? (await (await fetch(file.uri)).blob());
    formData.append('file', blob, safeName);
    return request<{ statement: Statement }>('/api/statements/upload', {
      method: 'POST',
      formData,
    });
  }

  let dataBase64: string;
  try {
    dataBase64 = await FileSystem.readAsStringAsync(file.uri, { encoding: 'base64' });
  } catch {
    dataBase64 = await readUriAsBase64(file.uri);
  }
  return request<{ statement: Statement }>('/api/statements/upload', {
    method: 'POST',
    body: { filename: safeName, dataBase64 },
  });
}

export const api = {
  auth: {
    register: (input: { name: string; email: string; password: string }) =>
      request<AuthResponse>('/api/auth/register', { method: 'POST', body: input, auth: false }),
    login: (input: { email: string; password: string }) =>
      request<AuthResponse>('/api/auth/login', { method: 'POST', body: input, auth: false }),
    demo: () => request<AuthResponse>('/api/auth/demo', { method: 'POST', auth: false }),
    me: () => request<{ user: User }>('/api/auth/me'),
  },

  onboarding: {
    get: () => request<OnboardingState>('/api/onboarding'),
    save: (patch: ProfilePatch & { step?: number }) =>
      request<OnboardingState>('/api/onboarding/save', { method: 'POST', body: patch }),
    complete: () =>
      request<OnboardingCompleteResponse>('/api/onboarding/complete', { method: 'POST' }),
  },

  finance: {
    dashboard: (period: MonthlyPeriodKey = 'this_month') =>
      request<Dashboard>('/api/finance/dashboard', { query: { period } }),

    incomes: {
      list: () => request<IncomeListResponse>('/api/finance/incomes'),
      create: (input: IncomeInput) =>
        request<{ income: Income }>('/api/finance/incomes', { method: 'POST', body: input }),
      update: (id: string, input: Partial<IncomeInput>) =>
        request<{ income: Income }>(`/api/finance/incomes/${id}`, {
          method: 'PATCH',
          body: input,
        }),
      remove: (id: string) =>
        request<{ deleted: boolean; id: string }>(`/api/finance/incomes/${id}`, {
          method: 'DELETE',
        }),
    },

    transactions: {
      list: (filters: TransactionFilters = {}) =>
        request<TransactionListResponse>('/api/finance/transactions', {
          query: {
            period: filters.period,
            type: filters.type,
            category: filters.category,
            limit: filters.limit,
            offset: filters.offset,
          },
        }),
      create: (input: TransactionInput) =>
        request<{ transaction: Transaction; alerts: unknown }>('/api/finance/transactions', {
          method: 'POST',
          body: input,
        }),
      update: (id: string, input: Partial<TransactionInput>) =>
        request<{ transaction: Transaction; alerts: unknown }>(`/api/finance/transactions/${id}`, {
          method: 'PATCH',
          body: input,
        }),
      remove: (id: string) =>
        request<{ deleted: boolean; id: string }>(`/api/finance/transactions/${id}`, {
          method: 'DELETE',
        }),
    },

    budgets: {
      list: () => request<BudgetListResponse>('/api/finance/budgets'),
      upsert: (category: BudgetCategory, limitAmount: number) =>
        request<{ budget: Budget }>('/api/finance/budgets', {
          method: 'PUT',
          body: { category, limitAmount },
        }),
      remove: (category: BudgetCategory) =>
        request<{ deleted: boolean; category: BudgetCategory }>(
          `/api/finance/budgets/${encodeURIComponent(category)}`,
          { method: 'DELETE' },
        ),
    },

    goals: {
      list: () => request<{ goals: Goal[] }>('/api/finance/goals'),
      create: (input: GoalInput) =>
        request<{ goal: Goal }>('/api/finance/goals', { method: 'POST', body: input }),
      update: (id: string, input: Partial<GoalInput>) =>
        request<{ goal: Goal }>(`/api/finance/goals/${id}`, { method: 'PATCH', body: input }),
      remove: (id: string) =>
        request<{ deleted: boolean; id: string }>(`/api/finance/goals/${id}`, {
          method: 'DELETE',
        }),
    },
  },

  statements: {
    list: () => request<{ statements: StatementListItem[] }>('/api/statements'),
    get: (id: string) => request<{ statement: Statement }>(`/api/statements/${id}`),
    upload: uploadStatement,
    confirm: (id: string, transactions: ReviewTransactionInput[]) =>
      request<StatementConfirmResponse>(`/api/statements/${id}/confirm`, {
        method: 'POST',
        body: { transactions },
      }),
  },

  chat: {
    threads: {
      list: () => request<{ threads: ChatThread[] }>('/api/chat/threads'),
      create: (title?: string) =>
        request<{ thread: ChatThread }>('/api/chat/threads', {
          method: 'POST',
          body: title ? { title } : {},
        }),
      remove: (id: string) =>
        request<{ deleted: boolean; id: string; messagesDeleted: number }>(
          `/api/chat/threads/${id}`,
          { method: 'DELETE' },
        ),
      messages: (id: string) =>
        request<ChatThreadMessagesResponse>(`/api/chat/threads/${id}/messages`),
      send: (id: string, content: string) =>
        request<ChatSendResponse>(`/api/chat/threads/${id}/messages`, {
          method: 'POST',
          body: { content },
        }),
    },
  },

  notifications: {
    list: () => request<NotificationListResponse>('/api/notifications'),
    readAll: () => request<{ unreadCount: number }>('/api/notifications/read-all', { method: 'POST' }),
    read: (id: string) =>
      request<{ notification: NotificationItem }>(`/api/notifications/${id}/read`, {
        method: 'POST',
      }),
    prefs: {
      get: () => request<{ prefs: NotificationPrefs }>('/api/notifications/prefs'),
      update: (prefs: Partial<NotificationPrefs>) =>
        request<{ prefs: NotificationPrefs }>('/api/notifications/prefs', {
          method: 'PUT',
          body: prefs,
        }),
    },
  },

  settings: {
    getProfile: () => request<{ profile: OnboardingState['profile'] }>('/api/settings/profile'),
    updateProfile: (patch: SettingsProfilePatch) =>
      request<{ user: User }>('/api/settings/profile', { method: 'PUT', body: patch }),
    clearHistory: () =>
      request<{ cleared: boolean; threadsDeleted: number; messagesDeleted: number; clearedAt: string }>(
        '/api/settings/clear-history',
        { method: 'POST' },
      ),
  },
};

export type ApiClient = typeof api;
