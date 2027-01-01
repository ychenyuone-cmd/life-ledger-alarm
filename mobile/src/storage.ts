import { Capacitor } from '@capacitor/core';
import {
  api,
  getApiBase,
  type AlarmItem,
  type LedgerSummary,
  type MealOption,
  type NutritionToday,
  type PantryItem,
  type TaskType,
  type Transaction,
  type UserProfile,
} from './api';

export type AppRunMode = 'online' | 'local';

export interface DailyBrief {
  generated_at: string;
  mode: string;
  overdue_count: number;
  expiring_count: number;
  insights: string[];
}

const MODE_KEY = 'lifeledger_run_mode';
const LOCAL_DB_KEY = 'lifeledger_local_store_v1';

interface LocalStoreState {
  nextId: number;
  transactions: Transaction[];
  alarms: AlarmItem[];
  pantry: PantryItem[];
  mealLogs: NutritionToday['logs'];
  budgets: Record<string, number>;
  profile: Omit<UserProfile, 'targets'>;
}

const LOCAL_RECIPES: MealOption[] = [
  {
    dish_name: '番茄鸡蛋滑牛肉 + 清炒西兰花 + 杂粮饭',
    mode: 'home',
    focus: 'protein',
    cook_minutes: 18,
    reason: '优质动物蛋白 + 维C膳食纤维 + 低GI主食',
    steps: [
      '牛肉切片加生抽淀粉腌 5 分钟，番茄切块，西兰花焯水。',
      '少油滑炒牛肉盛出，炒软番茄出汁后下蛋液与牛肉翻匀。',
      '蒜蓉快炒西兰花出锅，搭配杂粮饭。',
    ],
    calories: 620,
    protein_g: 38,
    carbs_g: 62,
    fat_g: 18,
    veggies_g: 220,
    est_cost: 22,
  },
  {
    dish_name: '香煎鸡腿排 + 蒜蓉油麦菜 + 蒸南瓜',
    mode: 'home',
    focus: 'veggies',
    cook_minutes: 15,
    reason: '高蛋白低脂，搭配深色绿叶菜补足膳食纤维',
    steps: [
      '南瓜蒸 12 分钟，鸡排抹黑胡椒海盐。',
      '小火煎鸡排至两面金黄，余油快炒油麦菜 40 秒。',
    ],
    calories: 540,
    protein_g: 36,
    carbs_g: 52,
    fat_g: 15,
    veggies_g: 250,
    est_cost: 18,
  },
  {
    dish_name: '轻食能量碗（烤鸡腿/牛排 + 双份时蔬 + 藜麦）',
    mode: 'takeout',
    focus: 'protein',
    cook_minutes: 0,
    reason: '外卖优选：酱汁分装，蛋白与蔬菜比例 1:2',
    steps: ['点单备注：黑椒/油醋汁分装，不加沙拉酱。'],
    calories: 580,
    protein_g: 35,
    carbs_g: 55,
    fat_g: 17,
    veggies_g: 220,
    est_cost: 32,
  },
];

function defaultLocalState(): LocalStoreState {
  return {
    nextId: 1,
    transactions: [],
    alarms: [],
    pantry: [],
    mealLogs: [],
    budgets: {},
    profile: {
      height_cm: 172,
      weight_kg: 65,
      age: 28,
      gender: 'male',
      goal: 'maintain',
    },
  };
}

function loadLocal(): LocalStoreState {
  try {
    const raw = localStorage.getItem(LOCAL_DB_KEY);
    if (!raw) return defaultLocalState();
    return { ...defaultLocalState(), ...JSON.parse(raw) };
  } catch {
    return defaultLocalState();
  }
}

function saveLocal(state: LocalStoreState): void {
  localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(state));
}

function calcTargets(profile: Omit<UserProfile, 'targets'>): UserProfile['targets'] {
  const bmr =
    10 * profile.weight_kg +
    6.25 * profile.height_cm -
    5 * profile.age +
    (profile.gender === 'male' ? 5 : -161);
  const tdee = bmr * 1.4;
  const calories =
    profile.goal === 'lose'
      ? Math.max(1300, Math.round(tdee - 350))
      : profile.goal === 'gain'
        ? Math.round(tdee + 300)
        : Math.round(tdee);
  const protein_g = Number(
    (profile.weight_kg * (profile.goal === 'lose' ? 1.5 : profile.goal === 'gain' ? 1.6 : 1.2)).toFixed(1),
  );
  const fat_g = Number(((calories * 0.25) / 9).toFixed(1));
  const carbs_g = Math.max(100, Number(((calories - protein_g * 4 - fat_g * 9) / 4).toFixed(1)));
  return { calories, protein_g, carbs_g, fat_g, veggies_g: 400 };
}

export function getRunMode(): AppRunMode {
  const saved = localStorage.getItem(MODE_KEY);
  if (saved === 'local' || saved === 'online') return saved;
  return 'online';
}

function isCustomBackend(): boolean {
  return Boolean(getApiBase());
}

export function setRunMode(mode: AppRunMode): void {
  localStorage.setItem(MODE_KEY, mode);
}

export function exportLocalBackup(): string {
  return JSON.stringify(loadLocal(), null, 2);
}

const nowIso = () => new Date().toISOString().slice(0, 19);

/** 统一双模式数据网关：根据设置自动路由到本地离线存储或在线后端服务。 */
export const store = {
  async getSummary(month: string): Promise<LedgerSummary> {
    if (getRunMode() === 'online' && isCustomBackend()) return api.getSummary(month);
    const db = loadLocal();
    const txs = db.transactions.filter((t) => t.tx_time.startsWith(month));
    const total_expense = txs.filter((t) => t.tx_type === 'expense').reduce((s, t) => s + t.amount, 0);
    const total_income = txs.filter((t) => t.tx_type === 'income').reduce((s, t) => s + t.amount, 0);
    const catMap = new Map<string, { category: string; tx_type: 'expense' | 'income'; total: number }>();
    txs.forEach((t) => {
      const k = `${t.tx_type}:${t.category}`;
      const prev = catMap.get(k);
      if (prev) prev.total = Number((prev.total + t.amount).toFixed(2));
      else catMap.set(k, { category: t.category, tx_type: t.tx_type, total: t.amount });
    });
    const budget_limit = db.budgets[month] ?? null;
    return {
      month,
      total_expense: Number(total_expense.toFixed(2)),
      total_income: Number(total_income.toFixed(2)),
      balance: Number((total_income - total_expense).toFixed(2)),
      tx_count: txs.length,
      budget_limit,
      budget_remaining: budget_limit !== null ? Number((budget_limit - total_expense).toFixed(2)) : null,
      categories: Array.from(catMap.values()).sort((a, b) => b.total - a.total),
    };
  },

  async setBudget(limit_amount: number, month: string): Promise<void> {
    if (getRunMode() === 'online' && isCustomBackend()) {
      await api.setBudget(limit_amount, month);
      return;
    }
    const db = loadLocal();
    db.budgets[month] = limit_amount;
    saveLocal(db);
  },

  async listTransactions(month: string): Promise<Transaction[]> {
    if (getRunMode() === 'online' && isCustomBackend()) return api.listTransactions(month);
    const db = loadLocal();
    return db.transactions.filter((t) => t.tx_time.startsWith(month));
  },

  async createTransaction(data: {
    tx_type: 'expense' | 'income';
    amount: number;
    category: string;
    account?: string;
    note?: string;
  }): Promise<Transaction> {
    if (getRunMode() === 'online' && isCustomBackend()) return api.createTransaction(data);
    const db = loadLocal();
    const tx: Transaction = {
      id: db.nextId++,
      tx_type: data.tx_type,
      amount: Number(data.amount.toFixed(2)),
      category: data.category,
      account: data.account || '微信',
      note: data.note || '',
      tx_time: nowIso(),
      linked_alarm_id: null,
    };
    db.transactions.unshift(tx);
    saveLocal(db);
    return tx;
  },

  async quickTransaction(text: string): Promise<Transaction> {
    if (getRunMode() === 'online' && isCustomBackend()) return api.quickTransaction(text);
    const match = text.match(/(\d+(?:\.\d{1,2})?)/);
    if (!match) throw new Error('未能识别金额，例如：跑单赚了180');
    const amount = Number(match[1]);
    const isIncome =
      /(工资|收入|报销|赚了|收款|奖金|跑单|代销|代发|利润|佣金)/.test(text) &&
      !/(加油|充电|花了|支出|成本|买)/.test(text);
    const account = text.includes('支付宝')
      ? '支付宝'
      : text.includes('信用卡')
        ? '信用卡'
        : text.includes('银行卡')
          ? '银行卡'
          : '微信';
    const category = isIncome
      ? text.includes('跑单')
        ? '跑单收入'
        : /(代销|特产|代发)/.test(text)
          ? '特产代销'
          : '其他收入'
      : /(加油|充电|保养)/.test(text)
        ? '跑单成本'
        : text.includes('买菜')
          ? '买菜'
          : /(饭|外卖|吃)/.test(text)
            ? '餐饮'
            : text.includes('车')
              ? '交通'
              : '其他';
    return this.createTransaction({
      tx_type: isIncome ? 'income' : 'expense',
      amount,
      category,
      account,
      note: text,
    });
  },

  async autoIngestTransaction(data: {
    raw_text: string;
    source?: string;
    auto_complete_task?: boolean;
  }): Promise<{ transaction: Transaction; matched_alarm: AlarmItem | null }> {
    if (getRunMode() === 'online' && isCustomBackend()) return api.autoIngestTransaction(data);
    const tx = await this.quickTransaction(data.raw_text);
    return { transaction: tx, matched_alarm: null };
  },

  async deleteTransaction(id: number): Promise<void> {
    if (getRunMode() === 'online' && isCustomBackend()) {
      await api.deleteTransaction(id);
      return;
    }
    const db = loadLocal();
    db.transactions = db.transactions.filter((t) => t.id !== id);
    saveLocal(db);
  },

  async listAlarms(): Promise<AlarmItem[]> {
    if (getRunMode() === 'online' && isCustomBackend()) return api.listAlarms();
    const db = loadLocal();
    const rank = (s: AlarmItem['status']) => (s === 'done' || s === 'skipped' ? 1 : 0);
    return [...db.alarms].sort((a, b) => {
      const doneDiff = rank(a.status) - rank(b.status);
      if (doneDiff !== 0) return doneDiff;
      return a.remind_at.localeCompare(b.remind_at);
    });
  },

  async createAlarm(data: {
    title: string;
    description?: string;
    task_type: TaskType;
    remind_at: string;
    snooze_minutes?: number;
    amount?: number;
    tx_type?: 'expense' | 'income';
    category?: string;
  }): Promise<AlarmItem> {
    if (getRunMode() === 'online' && isCustomBackend()) return api.createAlarm(data);
    const db = loadLocal();
    const alarm: AlarmItem = {
      id: db.nextId++,
      title: data.title,
      description: data.description || '',
      task_type: data.task_type,
      remind_at: data.remind_at.replace(' ', 'T'),
      status: 'pending',
      snooze_minutes: data.snooze_minutes ?? 10,
      repeat_rule: 'none',
      remind_count: 0,
      amount: data.amount ?? null,
      tx_type: data.tx_type ?? null,
      category: data.category ?? null,
      completed_at: null,
    };
    db.alarms.push(alarm);
    saveLocal(db);
    return alarm;
  },

  async completeAlarm(
    id: number,
    payload?: Parameters<typeof api.completeAlarm>[1],
  ): Promise<void> {
    if (getRunMode() === 'online' && isCustomBackend()) {
      await api.completeAlarm(id, payload);
      return;
    }
    const db = loadLocal();
    const alarm = db.alarms.find((a) => a.id === id);
    if (!alarm) return;
    alarm.status = 'done';
    alarm.completed_at = nowIso();
    const finalAmt = payload?.amount ?? alarm.amount;
    if (finalAmt && finalAmt > 0) {
      db.transactions.unshift({
        id: db.nextId++,
        tx_type: alarm.tx_type || 'expense',
        amount: finalAmt,
        category: payload?.category || alarm.category || '日常',
        account: payload?.account || '微信',
        note: payload?.note || alarm.title,
        tx_time: nowIso(),
        linked_alarm_id: alarm.id,
      });
    }
    if (payload?.grocery_items) {
      payload.grocery_items.forEach((name) => {
        if (!name.trim()) return;
        db.pantry.unshift({
          id: db.nextId++,
          name: name.trim(),
          category: '买菜入库',
          quantity: '1份',
          purchased_at: nowIso(),
          days_left: 4,
        });
      });
    }
    if (payload?.dish_name) {
      db.mealLogs.unshift({
        id: db.nextId++,
        meal_slot: payload.meal_slot || '正餐',
        mode: payload.meal_mode || 'home',
        dish_name: payload.dish_name,
        calories: payload.calories || 550,
        protein_g: payload.protein_g || 28,
        veggies_g: payload.veggies_g || 200,
        cost: finalAmt || 0,
        logged_at: nowIso(),
      });
    }
    saveLocal(db);
  },

  async snoozeAlarm(id: number, minutes?: number): Promise<void> {
    if (getRunMode() === 'online' && isCustomBackend()) {
      await api.snoozeAlarm(id, minutes);
      return;
    }
    const db = loadLocal();
    const alarm = db.alarms.find((a) => a.id === id);
    if (!alarm) return;
    const delay = minutes ?? alarm.snooze_minutes;
    const d = new Date(Date.now() + delay * 60000);
    alarm.status = 'snoozed';
    alarm.remind_count += 1;
    alarm.remind_at = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
    saveLocal(db);
  },

  async deleteAlarm(id: number): Promise<void> {
    if (getRunMode() === 'online' && isCustomBackend()) {
      await api.deleteAlarm(id);
      return;
    }
    const db = loadLocal();
    db.alarms = db.alarms.filter((a) => a.id !== id);
    saveLocal(db);
  },

  async skipAlarm(id: number): Promise<void> {
    if (getRunMode() === 'online' && isCustomBackend()) {
      await api.deleteAlarm(id);
      return;
    }
    const db = loadLocal();
    const alarm = db.alarms.find((a) => a.id === id);
    if (!alarm) return;
    alarm.status = 'skipped';
    alarm.completed_at = nowIso();
    saveLocal(db);
  },

  async updateAlarm(
    id: number,
    patch: { title?: string; description?: string; remind_at?: string; status?: AlarmItem['status'] },
  ): Promise<void> {
    if (getRunMode() === 'online' && isCustomBackend()) {
      // 若连自定义后端，重新创建或保留本地调整
      await api.snoozeAlarm(id, 30);
      return;
    }
    const db = loadLocal();
    const alarm = db.alarms.find((a) => a.id === id);
    if (!alarm) return;
    if (patch.title !== undefined) alarm.title = patch.title.trim() || alarm.title;
    if (patch.description !== undefined) alarm.description = patch.description.trim();
    if (patch.remind_at !== undefined) alarm.remind_at = patch.remind_at.replace(' ', 'T');
    if (patch.status !== undefined) alarm.status = patch.status;
    saveLocal(db);
  },

  async clearAlarms(): Promise<void> {
    if (getRunMode() === 'online' && isCustomBackend()) return;
    const db = loadLocal();
    db.alarms = [];
    saveLocal(db);
  },

  async listPantry(): Promise<PantryItem[]> {
    if (getRunMode() === 'online' && isCustomBackend()) return api.listPantry();
    return loadLocal().pantry;
  },

  async addPantry(name: string): Promise<void> {
    if (getRunMode() === 'online' && isCustomBackend()) {
      await api.addPantry(name);
      return;
    }
    const db = loadLocal();
    db.pantry.unshift({
      id: db.nextId++,
      name: name.trim(),
      category: '蔬菜',
      quantity: '1份',
      purchased_at: nowIso(),
      days_left: 4,
    });
    saveLocal(db);
  },

  async consumePantry(id: number): Promise<void> {
    if (getRunMode() === 'online' && isCustomBackend()) {
      await api.consumePantry(id);
      return;
    }
    const db = loadLocal();
    db.pantry = db.pantry.filter((p) => p.id !== id);
    saveLocal(db);
  },

  async getProfile(): Promise<UserProfile> {
    if (getRunMode() === 'online' && isCustomBackend()) return api.getProfile();
    const p = loadLocal().profile;
    return { ...p, targets: calcTargets(p) };
  },

  async updateProfile(data: Omit<UserProfile, 'targets'>): Promise<UserProfile> {
    if (getRunMode() === 'online' && isCustomBackend()) return api.updateProfile(data);
    const db = loadLocal();
    db.profile = data;
    saveLocal(db);
    return { ...data, targets: calcTargets(data) };
  },

  async getNutritionToday(): Promise<NutritionToday> {
    if (getRunMode() === 'online' && isCustomBackend()) return api.getNutritionToday();
    const db = loadLocal();
    const today = nowIso().slice(0, 10);
    const todayLogs = db.mealLogs.filter((l) => l.logged_at.startsWith(today));
    const totals = {
      calories: todayLogs.reduce((s, l) => s + l.calories, 0),
      protein_g: todayLogs.reduce((s, l) => s + l.protein_g, 0),
      carbs_g: todayLogs.length * 60,
      fat_g: todayLogs.length * 16,
      veggies_g: todayLogs.reduce((s, l) => s + l.veggies_g, 0),
      meal_count: todayLogs.length,
    };
    const targets = calcTargets(db.profile);
    return {
      date: today,
      totals,
      targets,
      logs: todayLogs,
      pantry_count: db.pantry.length,
      recommendations: {
        meal_slot: '正餐',
        advice: '本地离线营养模式：建议每餐保证优质蛋白与 200g 深色蔬菜。',
        calories_remaining: Math.max(0, targets.calories - totals.calories),
        home_options: LOCAL_RECIPES.filter((r) => r.mode === 'home'),
        takeout_options: LOCAL_RECIPES.filter((r) => r.mode === 'takeout'),
      },
    };
  },

  async logMeal(data: Parameters<typeof api.logMeal>[0]): Promise<void> {
    if (getRunMode() === 'online' && isCustomBackend()) {
      await api.logMeal(data);
      return;
    }
    const db = loadLocal();
    db.mealLogs.unshift({
      id: db.nextId++,
      meal_slot: data.meal_slot,
      mode: data.mode,
      dish_name: data.dish_name,
      calories: data.calories,
      protein_g: data.protein_g,
      veggies_g: data.veggies_g,
      cost: data.cost,
      logged_at: nowIso(),
    });
    if (data.cost > 0) {
      db.transactions.unshift({
        id: db.nextId++,
        tx_type: 'expense',
        amount: data.cost,
        category: '餐饮',
        account: '微信',
        note: `${data.meal_slot}: ${data.dish_name}`,
        tx_time: nowIso(),
        linked_alarm_id: null,
      });
    }
    saveLocal(db);
  },

  async getDailyBrief(): Promise<DailyBrief> {
    if (getRunMode() === 'online') {
      if (isCustomBackend()) return api.getDailyBrief();
      try {
        const db = loadLocal();
        const nowStr = nowIso();
        const overdueCount = db.alarms.filter((a) => a.status !== 'done' && a.remind_at <= nowStr).length;
        const expiringNames = db.pantry
          .filter((p) => p.days_left !== null && p.days_left !== undefined && p.days_left <= 3)
          .map((p) => p.name);
        const month = nowStr.slice(0, 7);
        const totalExpense = db.transactions
          .filter((t) => t.tx_type === 'expense' && t.tx_time.startsWith(month))
          .reduce((s, t) => s + t.amount, 0);
        const targets = calcTargets(db.profile);
        const today = nowStr.slice(0, 10);
        const todayLogs = db.mealLogs.filter((l) => l.logged_at.startsWith(today));
        const proteinRatio = todayLogs.reduce((s, l) => s + l.protein_g, 0) / Math.max(1, targets.protein_g);
        const veggieRatio = todayLogs.reduce((s, l) => s + l.veggies_g, 0) / Math.max(1, targets.veggies_g);

        const res = await fetch('/api/ai/daily-brief', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            overdueCount,
            expiringNames,
            proteinRatio,
            veggieRatio,
            totalExpense,
            budgetLimit: db.budgets[month] ?? null,
          }),
        });
        if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
          return (await res.json()) as DailyBrief;
        }
      } catch {
        // 离线或弱网时无缝降级
      }
    }
    return {
      generated_at: nowIso(),
      mode: 'local-offline',
      overdue_count: 0,
      expiring_count: 0,
      insights: ['当前为本地离线模式，所有数据保存在本机。'],
    };
  },

  async runAiCommand(rawText: string): Promise<{ action: string; message: string }> {
    const text = rawText.trim();
    if (getRunMode() === 'online') {
      if (isCustomBackend()) return api.aiCommand(text);
      try {
        const res = await fetch('/api/ai/command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
        });
        if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
          const data = (await res.json()) as {
            action: string;
            message: string;
            alarms?: Array<{ title: string; description: string; task_type: TaskType; remind_at: string; tx_type?: 'income' | 'expense'; category?: string }>;
            alarm?: { title: string; description: string; task_type: TaskType; remind_at: string };
            transaction?: { tx_type: 'expense' | 'income'; amount: number; category: string; account: string; note: string };
          };
          if (data.action === 'plan_day' && data.alarms) {
            for (const a of data.alarms) await this.createAlarm(a);
          } else if (data.action === 'create_alarm' && data.alarm) {
            await this.createAlarm(data.alarm);
          } else if (data.action === 'transaction' && data.transaction) {
            await this.createTransaction(data.transaction);
          }
          return { action: data.action, message: data.message };
        }
      } catch {
        // 云端不可达时平滑降级到本地解析
      }
    }

    // 本地离线模式同样支持：午晚高峰跑单 + 特产一件代销 + 科学饮食（仅排尚未过点的时段）
    if (/(安排|规划|一天|日常|计划)/.test(text) && !/花了?\d+/.test(text)) {
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      const toIso = (d: Date) =>
        `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;

      const template: Array<[number, number, string, string, TaskType, 'income' | undefined, string | undefined]> = [
        [9, 30, '特产代销：选品发圈/店铺上新', '上午黄金浏览时段，发1-2款高转化特产图文', 'general', undefined, undefined],
        [10, 45, '错峰早午饭（营养备战午高峰）', '吃好优质蛋白+主食，避免午高峰低血糖', 'meal', undefined, undefined],
        [14, 0, '午高峰跑单收工与记账', '11:15-14:00 午高峰冲单结束，记得记录本时段跑单收入', 'bill', 'income', '跑单收入'],
        [14, 40, '特产代销：核对订单发厂家一件代发', '趁下午厂家截单前提交订单并记录代销利润', 'bill', 'income', '特产代销'],
        [16, 40, '晚高峰前顺路买菜', '买菜完成后可一键入库冰箱并记账', 'grocery', undefined, undefined],
        [20, 30, '晚高峰跑单收工与记账', '17:30-20:30 晚高峰结束，记得记录晚高峰跑单收入', 'bill', 'income', '跑单收入'],
        [20, 50, '快手营养晚餐提醒', '结合冰箱食材15分钟做顿热饭，注意补蔬菜', 'meal', undefined, undefined],
        [22, 0, '全天账单与代销售后复盘', '核对跑单/代销总利润、油电成本与明日备货', 'general', undefined, undefined],
      ];

      // 只挑选今天当前时间之后的节点；若今天所有节点都已过（22点后），则排明天全天
      const upcomingToday = template.filter(([h, m]) => {
        const t = new Date(now);
        t.setHours(h, m, 0, 0);
        return t.getTime() > now.getTime();
      });

      const baseDate = new Date(now);
      const useTomorrow = upcomingToday.length === 0;
      if (useTomorrow) baseDate.setDate(baseDate.getDate() + 1);
      const picked = useTomorrow ? template : upcomingToday;

      for (const [h, m, title, description, task_type, tx_type, category] of picked) {
        const t = new Date(baseDate);
        t.setHours(h, m, 0, 0);
        await this.createAlarm({ title, description, task_type, remind_at: toIso(t), tx_type, category });
      }
      return {
        action: 'plan_day',
        message: useTomorrow
          ? `今日时段已过，已为你排好明日全天 ${picked.length} 项日常！`
          : `已为你排好今日剩余 ${picked.length} 项专属日常（已自动跳过过点时段）！`,
      };
    }

    if (/(提醒|闹铃|闹钟|买菜|吃饭|还款)/.test(text) && !/(花了|消费|支出|付了)/.test(text)) {
      const task_type: TaskType = text.includes('买菜')
        ? 'grocery'
        : /(吃饭|午饭|晚饭|早餐)/.test(text)
          ? 'meal'
          : text.includes('还')
            ? 'bill'
            : 'general';
      const target = new Date(Date.now() + 30 * 60000);
      const m = text.match(/(\d{1,2})[点:：](\d{1,2})?/);
      if (m) {
        target.setHours(Math.min(23, Number(m[1])), m[2] ? Math.min(59, Number(m[2])) : 0, 0, 0);
        if (target.getTime() <= Date.now()) target.setDate(target.getDate() + 1);
      }
      const remindAt = new Date(target.getTime() - target.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 19);
      await this.createAlarm({ title: text, description: '由智能指令创建', task_type, remind_at: remindAt });
      return { action: 'create_alarm', message: `已添加日程：${text}` };
    }

    const tx = await this.quickTransaction(text);
    return { action: 'transaction', message: `已记账：${tx.category} ¥${tx.amount}（${tx.account}）` };
  },
};
