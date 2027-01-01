export type SettlementStatus = 'settled' | 'receivable' | 'payable';

export interface Transaction {
  id: number;
  tx_type: 'expense' | 'income';
  amount: number;
  category: string;
  account: string;
  note: string;
  tx_time: string;
  linked_alarm_id: number | null;
  counterparty?: string;
  settlement_status?: SettlementStatus;
  related_title?: string;
}

export interface LedgerSummary {
  month: string;
  total_expense: number;
  total_income: number;
  balance: number;
  tx_count: number;
  budget_limit: number | null;
  budget_remaining: number | null;
  categories: Array<{
    category: string;
    tx_type: 'expense' | 'income';
    total: number;
  }>;
  accounts?: Array<{
    account: string;
    expense: number;
    income: number;
  }>;
}

export type TaskType =
  | 'wakeup'
  | 'sleep'
  | 'breakfast'
  | 'lunch'
  | 'dinner'
  | 'delivery'
  | 'resale'
  | 'grocery'
  | 'chores'
  | 'general'
  | 'meal'
  | 'bill';

export interface AlarmFeedback {
  rating?: number;
  summary?: string;
  tags?: string[];
  finished_on_time?: boolean;
  recorded_at?: string;
}

export interface SubTask {
  id: string;
  title: string;
  done: boolean;
}

export interface AlarmItem {
  id: number;
  title: string;
  description: string;
  task_type: TaskType;
  priority?: 'high' | 'medium' | 'low';
  subtasks?: SubTask[];
  remind_enabled?: boolean;
  lead_minutes?: number;
  remind_at: string;
  end_at?: string;
  status: 'pending' | 'snoozed' | 'done' | 'skipped';
  snooze_minutes: number;
  repeat_rule: 'none' | 'daily' | 'weekly' | 'monthly';
  remind_count: number;
  amount: number | null;
  tx_type: 'expense' | 'income' | null;
  category: string | null;
  completed_at: string | null;
  feedback?: AlarmFeedback;
}

export interface PantryItem {
  id: number;
  name: string;
  category: string;
  quantity: string;
  purchased_at: string;
  expires_at?: string;
  days_left?: number | null;
}

import type { RichMealOption } from './recipes';

export type MealOption = RichMealOption;

export interface NutritionToday {
  date: string;
  totals: {
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    veggies_g: number;
    meal_count: number;
  };
  targets: {
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    veggies_g: number;
  };
  logs: Array<{
    id: number;
    meal_slot: string;
    mode: string;
    dish_name: string;
    calories: number;
    protein_g: number;
    veggies_g: number;
    cost: number;
    logged_at: string;
  }>;
  pantry_count: number;
  recommendations: {
    meal_slot: string;
    advice: string;
    calories_remaining: number;
    home_options: MealOption[];
    takeout_options: MealOption[];
  };
}

export interface UserProfile {
  height_cm: number;
  weight_kg: number;
  target_weight_kg?: number;
  age: number;
  gender: 'male' | 'female';
  goal: 'lose' | 'maintain' | 'gain';
  activity_level?: 'sedentary' | 'light' | 'moderate' | 'active';
  dietary_notes?: string;
  targets: {
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    veggies_g: number;
    water_ml?: number;
    bmi?: number;
    bmr?: number;
  };
}

const STORAGE_KEY = 'lifeledger_api_base';

export function getApiBase(): string {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved !== null) return saved.replace(/\/+$/, '');
  return '';
}

export function setApiBase(url: string): void {
  localStorage.setItem(STORAGE_KEY, url.trim().replace(/\/+$/, ''));
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const base = getApiBase();
  const res = await fetch(`${base}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    ...init,
  });
  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `请求失败 (${res.status})`);
  }
  if (!contentType.includes('application/json')) {
    throw new Error('未连接到后端服务，请在设置填写后端地址或切换为「本地离线」');
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => request<{ status: string; time: string }>('/api/health'),
  getSummary: (month?: string) =>
    request<LedgerSummary>(`/api/ledger/summary${month ? `?month=${month}` : ''}`),
  setBudget: (limit_amount: number, month?: string) =>
    request('/api/ledger/budget', {
      method: 'POST',
      body: JSON.stringify({ limit_amount, month }),
    }),
  listTransactions: (month?: string) =>
    request<Transaction[]>(`/api/transactions${month ? `?month=${month}` : ''}`),
  createTransaction: (data: {
    tx_type: 'expense' | 'income';
    amount: number;
    category: string;
    account?: string;
    note?: string;
    tx_time?: string;
    counterparty?: string;
    settlement_status?: SettlementStatus;
    related_title?: string;
  }) =>
    request<Transaction>('/api/transactions', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateTransaction: (
    id: number,
    patch: Partial<
      Pick<
        Transaction,
        'tx_type' | 'amount' | 'category' | 'account' | 'note' | 'counterparty' | 'settlement_status' | 'related_title'
      >
    >,
  ) =>
    request<Transaction>(`/api/transactions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  quickTransaction: (text: string) =>
    request<Transaction>('/api/transactions/quick', {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),
  autoIngestTransaction: (data: {
    raw_text: string;
    source?: string;
    auto_complete_task?: boolean;
  }) =>
    request<{ transaction: Transaction; matched_alarm: AlarmItem | null }>(
      '/api/transactions/auto-ingest',
      {
        method: 'POST',
        body: JSON.stringify(data),
      },
    ),
  deleteTransaction: (id: number) =>
    request(`/api/transactions/${id}`, { method: 'DELETE' }),
  listAlarms: () => request<AlarmItem[]>('/api/alarms'),
  createAlarm: (data: {
    title: string;
    description?: string;
    task_type: TaskType;
    remind_at: string;
    snooze_minutes?: number;
    repeat_rule?: 'none' | 'daily' | 'weekly' | 'monthly';
    amount?: number;
    tx_type?: 'expense' | 'income';
    category?: string;
  }) =>
    request<AlarmItem>('/api/alarms', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  completeAlarm: (
    id: number,
    payload?: {
      amount?: number;
      category?: string;
      account?: string;
      note?: string;
      grocery_items?: string[];
      meal_slot?: string;
      meal_mode?: 'home' | 'takeout' | 'dineout';
      dish_name?: string;
      calories?: number;
      protein_g?: number;
      carbs_g?: number;
      fat_g?: number;
      veggies_g?: number;
      feedback?: AlarmFeedback;
    },
  ) =>
    request(`/api/alarms/${id}/complete`, {
      method: 'POST',
      body: payload ? JSON.stringify(payload) : undefined,
    }),
  snoozeAlarm: (id: number, minutes?: number) =>
    request<AlarmItem>(`/api/alarms/${id}/snooze`, {
      method: 'POST',
      body: JSON.stringify(minutes ? { minutes } : {}),
    }),
  deleteAlarm: (id: number) =>
    request(`/api/alarms/${id}`, { method: 'DELETE' }),
  listPantry: () => request<PantryItem[]>('/api/pantry'),
  addPantry: (name: string) =>
    request<PantryItem>('/api/pantry', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  consumePantry: (id: number) =>
    request(`/api/pantry/${id}`, { method: 'DELETE' }),
  getNutritionToday: () => request<NutritionToday>('/api/nutrition/today'),
  logMeal: (data: {
    meal_slot: string;
    mode: 'home' | 'takeout' | 'dineout';
    dish_name: string;
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    veggies_g: number;
    cost: number;
  }) =>
    request('/api/nutrition/meals', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getProfile: () => request<UserProfile>('/api/profile'),
  updateProfile: (data: Omit<UserProfile, 'targets'>) =>
    request<UserProfile>('/api/profile', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getDailyBrief: () =>
    request<{
      generated_at: string;
      mode: string;
      overdue_count: number;
      expiring_count: number;
      insights: string[];
    }>('/api/ai/daily-brief'),
  aiCommand: (text: string) =>
    request<{ action: string; message: string }>('/api/ai/command', {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),
};
