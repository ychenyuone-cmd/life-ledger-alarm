import { Capacitor } from '@capacitor/core';
import {
  callLlmAgent,
  fetchWebPageText,
  getLlmConfig,
  getWebDavConfig,
  loadNativeVaultBackup,
  runWebDavSync,
  saveNativeVaultBackup,
} from './notifications';
import {
  api,
  getApiBase,
  setApiBase,
  type AlarmItem,
  type AlarmFeedback,
  type LedgerSummary,
  type NutritionToday,
  type PantryItem,
  type SettlementStatus,
  type SubTask,
  type TaskType,
  type Transaction,
  type UserProfile,
} from './api';
import {
  COMMON_COOKWARE,
  COMMON_SEASONINGS,
  estimateNutritionFromIngredients,
  RICH_RECIPES,
  type RichMealOption,
} from './recipes';

export type AppRunMode = 'online_ai' | 'standalone' | 'pc_local';

export interface LearnedRule {
  id: string;
  keyword: string;
  kind: 'tx' | 'alarm';
  tx_type?: 'expense' | 'income';
  category?: string;
  account?: string;
  counterparty?: string;
  task_type?: TaskType;
  hit_count: number;
  updated_at: string;
}

export interface DailyBrief {
  generated_at: string;
  mode: string;
  overdue_count: number;
  expiring_count: number;
  insights: string[];
}

const MODE_KEY = 'lifeledger_run_mode';
const LOCAL_DB_KEY = 'lifeledger_local_store_v1';
const DARK_KEY = 'lifeledger_dark';
const PIN_KEY = 'lifeledger_pin_code';
const CUSTOM_COUNTERPARTIES_KEY = 'lifeledger_custom_counterparties';

export interface AppSettingsSnapshot {
  runMode?: AppRunMode | 'online' | 'local';
  apiBase?: string;
  dark?: boolean;
  pinCode?: string;
  customExpenseCats?: string[];
  customIncomeCats?: string[];
  customAccounts?: string[];
  customCounterparties?: string[];
}

interface LocalStoreState {
  nextId: number;
  transactions: Transaction[];
  alarms: AlarmItem[];
  pantry: PantryItem[];
  seasonings: string[];
  cookware: string[];
  mealLogs: NutritionToday['logs'];
  budgets: Record<string, number>;
  profile: Omit<UserProfile, 'targets'>;
  learnedRules: LearnedRule[];
  customRecipes?: RichMealOption[];
  appSettings?: AppSettingsSnapshot;
}

function defaultLocalState(): LocalStoreState {
  return {
    nextId: 1,
    transactions: [],
    alarms: [],
    pantry: [],
    seasonings: ['盐', '食用油', '生抽', '陈醋', '蒜', '姜', '大葱'],
    cookware: ['炒锅', '炖锅/高压锅', '电饭煲'],
    mealLogs: [],
    budgets: {},
    profile: {
      height_cm: 172,
      weight_kg: 65,
      age: 28,
      gender: 'male',
      goal: 'maintain',
    },
    learnedRules: [],
    customRecipes: [],
  };
}

function loadLocal(): LocalStoreState {
  const base = defaultLocalState();
  try {
    const raw = localStorage.getItem(LOCAL_DB_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<LocalStoreState>;
    const alarms = Array.isArray(parsed.alarms)
      ? parsed.alarms.map((a, idx) => ({
          ...a,
          id: typeof a.id === 'number' ? a.id : idx + 1,
          title: typeof a.title === 'string' ? a.title : '日常事项',
          description: typeof a.description === 'string' ? a.description : '',
          task_type: a.task_type || 'general',
          remind_at: typeof a.remind_at === 'string' ? a.remind_at : '',
          status: a.status || 'pending',
          snooze_minutes: typeof a.snooze_minutes === 'number' ? a.snooze_minutes : 10,
          remind_count: typeof a.remind_count === 'number' ? a.remind_count : 0,
        }))
      : base.alarms;
    const transactions = Array.isArray(parsed.transactions)
      ? parsed.transactions.map((t, idx) => ({
          ...t,
          id: typeof t.id === 'number' ? t.id : idx + 1,
          tx_type: (t.tx_type === 'income' ? 'income' : 'expense') as 'income' | 'expense',
          amount: Number(t.amount) || 0,
          category: typeof t.category === 'string' ? t.category : '其他',
          account: typeof t.account === 'string' ? t.account : '微信',
          note: typeof t.note === 'string' ? t.note : '',
          tx_time: typeof t.tx_time === 'string' ? t.tx_time : '',
          counterparty: typeof t.counterparty === 'string' ? t.counterparty : '',
          settlement_status:
            t.settlement_status === 'receivable' || t.settlement_status === 'payable'
              ? t.settlement_status
              : ('settled' as SettlementStatus),
          related_title: typeof t.related_title === 'string' ? t.related_title : '',
        }))
      : base.transactions;
    const learnedRules = Array.isArray(parsed.learnedRules)
      ? parsed.learnedRules.filter(
          (r): r is LearnedRule => Boolean(r && typeof r.keyword === 'string' && r.keyword.trim()),
        )
      : base.learnedRules;
    return {
      ...base,
      ...parsed,
      alarms,
      transactions,
      pantry: Array.isArray(parsed.pantry) ? parsed.pantry : base.pantry,
      seasonings: Array.isArray(parsed.seasonings) ? parsed.seasonings : base.seasonings,
      cookware: Array.isArray(parsed.cookware) ? parsed.cookware : base.cookware,
      mealLogs: Array.isArray(parsed.mealLogs) ? parsed.mealLogs : base.mealLogs,
      budgets: parsed.budgets && typeof parsed.budgets === 'object' ? parsed.budgets : base.budgets,
      profile: parsed.profile && typeof parsed.profile === 'object' ? { ...base.profile, ...parsed.profile } : base.profile,
      learnedRules,
      customRecipes: Array.isArray(parsed.customRecipes) ? parsed.customRecipes : [],
    };
  } catch {
    return base;
  }
}

let webDavDebounceTimer: number | null = null;
let suppressAutoUpload = false;

function scheduleWebDavAutoUpload(json: string): void {
  if (!Capacitor.isNativePlatform() || suppressAutoUpload) return;
  if (webDavDebounceTimer !== null) {
    window.clearTimeout(webDavDebounceTimer);
  }
  webDavDebounceTimer = window.setTimeout(async () => {
    webDavDebounceTimer = null;
    try {
      const cfg = await getWebDavConfig();
      if (!cfg.username || !cfg.password || !cfg.autoSync) return;
      await runWebDavSync({ mode: 'upload', json });
    } catch {
      // 静默失败，不影响本地正常使用
    }
  }, 3000);
}

function readAppSettingsSnapshot(): AppSettingsSnapshot {
  const readList = (k: string): string[] => {
    try {
      const raw = localStorage.getItem(k);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string' && x.trim()) : [];
    } catch {
      return [];
    }
  };
  return {
    runMode: getRunMode(),
    apiBase: getApiBase(),
    dark: localStorage.getItem(DARK_KEY) === '1',
    pinCode: localStorage.getItem(PIN_KEY) || '',
    customExpenseCats: readList('lifeledger_custom_expense_cats'),
    customIncomeCats: readList('lifeledger_custom_income_cats'),
    customAccounts: readList('lifeledger_custom_accounts'),
    customCounterparties: readList(CUSTOM_COUNTERPARTIES_KEY),
  };
}

function normalizeRunMode(raw?: string | null): AppRunMode {
  if (raw === 'online_ai' || raw === 'online') return 'online_ai';
  if (raw === 'standalone' || raw === 'local') return 'standalone';
  if (raw === 'pc_local') return 'pc_local';
  return 'online_ai';
}

function applyAppSettingsSnapshot(settings?: AppSettingsSnapshot): void {
  if (!settings) return;
  if (settings.runMode) {
    localStorage.setItem(MODE_KEY, normalizeRunMode(settings.runMode));
  }
  if (typeof settings.apiBase === 'string') {
    setApiBase(settings.apiBase);
  }
  if (typeof settings.dark === 'boolean') {
    localStorage.setItem(DARK_KEY, settings.dark ? '1' : '0');
  }
  if (typeof settings.pinCode === 'string') {
    if (settings.pinCode) localStorage.setItem(PIN_KEY, settings.pinCode);
    else localStorage.removeItem(PIN_KEY);
  }
  if (Array.isArray(settings.customExpenseCats)) {
    localStorage.setItem('lifeledger_custom_expense_cats', JSON.stringify(settings.customExpenseCats));
  }
  if (Array.isArray(settings.customIncomeCats)) {
    localStorage.setItem('lifeledger_custom_income_cats', JSON.stringify(settings.customIncomeCats));
  }
  if (Array.isArray(settings.customAccounts)) {
    localStorage.setItem('lifeledger_custom_accounts', JSON.stringify(settings.customAccounts));
  }
  if (Array.isArray(settings.customCounterparties)) {
    localStorage.setItem(CUSTOM_COUNTERPARTIES_KEY, JSON.stringify(settings.customCounterparties));
  }
}

function saveLocal(state: LocalStoreState): void {
  try {
    const withSettings: LocalStoreState = {
      ...state,
      appSettings: readAppSettingsSnapshot(),
    };
    const json = JSON.stringify(withSettings);
    localStorage.setItem(LOCAL_DB_KEY, json);
    saveNativeVaultBackup(json);
    scheduleWebDavAutoUpload(json);
  } catch {
    // 忽略浏览器存储配额异常，防止白屏
  }
}

/** 仅设置项变化时（深色模式、隐私锁、运行模式、后端地址）同步写入原生保险箱与云端。 */
export function syncSettingsSnapshot(): void {
  try {
    const current = loadLocal();
    saveLocal(current);
  } catch {
    // 忽略异常
  }
}

function calcTargets(profile: Omit<UserProfile, 'targets'>): UserProfile['targets'] {
  const bmr = Math.round(
    10 * profile.weight_kg +
      6.25 * profile.height_cm -
      5 * profile.age +
      (profile.gender === 'male' ? 5 : -161),
  );
  const actMap: Record<NonNullable<UserProfile['activity_level']>, number> = {
    sedentary: 1.2,
    light: 1.375,
    moderate: 1.55,
    active: 1.725,
  };
  const mult = actMap[profile.activity_level || 'moderate'] || 1.55;
  const tdee = bmr * mult;
  const calories =
    profile.goal === 'lose'
      ? Math.max(1300, Math.round(tdee - 380))
      : profile.goal === 'gain'
        ? Math.round(tdee + 320)
        : Math.round(tdee);
  const protein_g = Number(
    (profile.weight_kg * (profile.goal === 'lose' ? 1.6 : profile.goal === 'gain' ? 1.8 : 1.3)).toFixed(1),
  );
  const fat_g = Number(((calories * 0.25) / 9).toFixed(1));
  const carbs_g = Math.max(100, Number(((calories - protein_g * 4 - fat_g * 9) / 4).toFixed(1)));
  const hM = Math.max(1, profile.height_cm / 100);
  const bmi = Number((profile.weight_kg / (hM * hM)).toFixed(1));
  const water_ml = Math.round(profile.weight_kg * 33);
  return { calories, protein_g, carbs_g, fat_g, veggies_g: 400, water_ml, bmi, bmr };
}

export function getRunMode(): AppRunMode {
  return normalizeRunMode(localStorage.getItem(MODE_KEY));
}

function isCustomBackend(): boolean {
  return Boolean(getApiBase());
}

function isPcLocalActive(): boolean {
  return getRunMode() === 'pc_local' && isCustomBackend();
}

export function setRunMode(mode: AppRunMode): void {
  localStorage.setItem(MODE_KEY, mode);
  syncSettingsSnapshot();
}

/** 规范化默认往来对象（当用户未显式填写时按分类自动推断关联对象）。 */
export function inferCounterparty(category: string, note = ''): string {
  const combined = `${category} ${note}`;
  if (/(跑单|骑手|外卖单|美团众包|蜂鸟|充电|加油|换电)/.test(combined)) return '跑单平台';
  if (/(厂家|进货|一件代发|快递|打包)/.test(combined)) return '特产厂家';
  if (/(代销|特产|客户|卖给|收款)/.test(combined)) return '特产客户';
  if (/(买菜|菜市场|超市|生鲜|果蔬)/.test(combined)) return '菜市场/超市';
  if (/(外卖|沙县|拉面|黄焖鸡|煎饼|麻辣烫|肉夹馍|餐饮|饭)/.test(combined)) return '外卖平台';
  if (/(家人|朋友|借给|代付|红包|还款)/.test(combined)) return '家人/朋友';
  return '';
}

const RULE_STOPWORDS = new Set([
  '花费', '支出', '收入', '今天', '昨天', '明天', '刚刚', '微信', '支付宝', '银行卡', '信用卡',
  '花了', '赚了', '付了', '收了', '一块', '元钱', '记账', '一笔', '一下', '帮我', '记录',
]);

function extractRuleKeyword(raw: string): string {
  const tokens = raw
    .replace(/[\d.,¥￥元块:：;；/\\\-—()（）\[\]【】@]/g, ' ')
    .split(/\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2 && s.length <= 10 && !RULE_STOPWORDS.has(s));
  return tokens[0] || '';
}

/** 从记账行为中自动沉淀一条本地个人习惯规则（供后期纯单机版零 API 精准匹配）。 */
function learnRuleFromTransaction(db: LocalStoreState, tx: Transaction): void {
  const candidate = (tx.counterparty || '').trim() || extractRuleKeyword(tx.note || '');
  if (!candidate || candidate.length < 2 || candidate.length > 10 || RULE_STOPWORDS.has(candidate)) {
    return;
  }
  if (!Array.isArray(db.learnedRules)) db.learnedRules = [];
  const lower = candidate.toLowerCase();
  const existing = db.learnedRules.find((r) => r.kind === 'tx' && r.keyword.toLowerCase() === lower);
  const ts = nowIso();
  if (existing) {
    existing.tx_type = tx.tx_type;
    existing.category = tx.category;
    existing.account = tx.account;
    if (tx.counterparty) existing.counterparty = tx.counterparty;
    existing.hit_count = (existing.hit_count || 0) + 1;
    existing.updated_at = ts;
  } else {
    db.learnedRules.push({
      id: `rule_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      keyword: candidate,
      kind: 'tx',
      tx_type: tx.tx_type,
      category: tx.category,
      account: tx.account,
      counterparty: tx.counterparty || undefined,
      hit_count: 1,
      updated_at: ts,
    });
  }
  db.learnedRules = db.learnedRules
    .sort((a, b) => (b.hit_count || 0) - (a.hit_count || 0) || b.updated_at.localeCompare(a.updated_at))
    .slice(0, 120);
}

function matchLearnedTxRule(rules: LearnedRule[], text: string): LearnedRule | null {
  const q = text.trim().toLowerCase();
  if (!q) return null;
  const sorted = [...rules]
    .filter((r) => r.kind === 'tx' && r.keyword.trim().length >= 2)
    .sort((a, b) => (b.hit_count || 0) - (a.hit_count || 0) || b.keyword.length - a.keyword.length);
  for (const r of sorted) {
    if (q.includes(r.keyword.trim().toLowerCase())) {
      return r;
    }
  }
  return null;
}

function normalizePcBase(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '');
}

/** 检测电脑本地版 FastAPI 服务连通性。 */
export async function testPcConnection(
  baseUrl: string,
): Promise<{ ok: boolean; message: string; lanIps?: string[] }> {
  const clean = normalizePcBase(baseUrl);
  if (!clean) return { ok: false, message: '请先填写电脑服务地址（如 http://127.0.0.1:8000）' };
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    const res = await fetch(`${clean}/api/health`, { signal: controller.signal, cache: 'no-store' });
    window.clearTimeout(timer);
    if (!res.ok) return { ok: false, message: `连接失败（HTTP ${res.status}）` };
    const data = (await res.json()) as { status?: string; version?: string; lan_ips?: string[] };
    const ver = data.version ? ` v${data.version}` : '';
    return {
      ok: true,
      message: `电脑本地版连接成功${ver}`,
      lanIps: Array.isArray(data.lan_ips) ? data.lan_ips : [],
    };
  } catch {
    return {
      ok: false,
      message: '无法连接电脑服务：请确认电脑已运行 start_pc_local.bat（USB 连接需先执行 adb reverse tcp:8000 tcp:8000）',
    };
  }
}

/** 将手机完整本地数据与沉淀习惯推送到电脑本地版 SQLite 快照。 */
export async function pushSnapshotToPc(baseUrl: string): Promise<{ ok: boolean; message: string }> {
  const clean = normalizePcBase(baseUrl);
  if (!clean) return { ok: false, message: '请先填写电脑服务地址' };
  try {
    const payload_json = exportLocalBackup();
    const res = await fetch(`${clean}/api/sync/snapshot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payload_json }),
    });
    if (!res.ok) return { ok: false, message: `上传失败（HTTP ${res.status}）` };
    const data = (await res.json()) as { ok?: boolean; updated_at?: string; message?: string };
    return {
      ok: Boolean(data.ok),
      message: data.ok ? `已上传完整快照至电脑（${(data.updated_at || '').slice(11, 19)}）` : data.message || '上传失败',
    };
  } catch {
    return { ok: false, message: '上传失败，请检查电脑服务连接状态' };
  }
}

/** 从电脑本地版拉取最新快照并安全恢复到本地（不触发 WebDAV 回传死循环）。 */
export async function pullSnapshotFromPc(baseUrl: string): Promise<{ ok: boolean; message: string }> {
  const clean = normalizePcBase(baseUrl);
  if (!clean) return { ok: false, message: '请先填写电脑服务地址' };
  try {
    const res = await fetch(`${clean}/api/sync/snapshot`, { cache: 'no-store' });
    if (!res.ok) return { ok: false, message: `拉取失败（HTTP ${res.status}）` };
    const data = (await res.json()) as { ok?: boolean; payload_json?: string; message?: string };
    if (!data.ok || !data.payload_json) {
      return { ok: false, message: data.message || '电脑端暂无同步快照，请先从手机上传一次' };
    }
    suppressAutoUpload = true;
    const imported = importLocalBackup(data.payload_json);
    suppressAutoUpload = false;
    return imported;
  } catch {
    suppressAutoUpload = false;
    return { ok: false, message: '拉取失败，请检查电脑服务连接状态' };
  }
}

export function exportLocalBackup(): string {
  return JSON.stringify(
    {
      ...loadLocal(),
      appSettings: readAppSettingsSnapshot(),
    },
    null,
    2,
  );
}

export async function restoreFromNativeVaultIfEmpty(): Promise<boolean> {
  try {
    const hasLocalStore = Boolean(localStorage.getItem(LOCAL_DB_KEY));
    const current = loadLocal();
    const isEmpty =
      current.alarms.length === 0 &&
      current.transactions.length === 0 &&
      current.pantry.length === 0;
    if (hasLocalStore && !isEmpty) {
      // 当前已有数据，同步完整业务数据 + 历史设置到原生保险库
      saveNativeVaultBackup(
        JSON.stringify({
          ...current,
          appSettings: readAppSettingsSnapshot(),
        }),
      );
      return false;
    }
    if (hasLocalStore && isEmpty) {
      // 用户已有本地库记录（可能只是刚设置完参数或主动清空），仅当本地无任何保险库以外的设置时才尝试恢复
      const vaultJson = await loadNativeVaultBackup();
      if (!vaultJson) return false;
      const parsed = JSON.parse(vaultJson) as Partial<LocalStoreState>;
      const vaultHasData =
        (Array.isArray(parsed.alarms) && parsed.alarms.length > 0) ||
        (Array.isArray(parsed.transactions) && parsed.transactions.length > 0) ||
        (Array.isArray(parsed.pantry) && parsed.pantry.length > 0);
      if (!vaultHasData) return false;
    }
    const vaultJson = await loadNativeVaultBackup();
    if (vaultJson) {
      suppressAutoUpload = true;
      const res = importLocalBackup(vaultJson);
      suppressAutoUpload = false;
      if (res.ok) return true;
    }
    // 若本地与原生保险库均为空，且已绑定坚果云 WebDAV，自动尝试从云端拉取恢复
    if (Capacitor.isNativePlatform()) {
      const cfg = await getWebDavConfig();
      if (cfg.username && cfg.password) {
        const cloud = await runWebDavSync({ mode: 'download' });
        if (cloud.ok && cloud.json) {
          suppressAutoUpload = true;
          const res = importLocalBackup(cloud.json);
          suppressAutoUpload = false;
          return res.ok;
        }
      }
    }
    return false;
  } catch {
    suppressAutoUpload = false;
    return false;
  }
}

export function importLocalBackup(rawJson: string): { ok: boolean; message: string } {
  try {
    const parsed = JSON.parse(rawJson) as Partial<LocalStoreState>;
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, message: '备份文件格式无效' };
    }
    const base = defaultLocalState();
    const merged: LocalStoreState = {
      nextId: typeof parsed.nextId === 'number' ? parsed.nextId : base.nextId,
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : base.transactions,
      alarms: Array.isArray(parsed.alarms) ? parsed.alarms : base.alarms,
      pantry: Array.isArray(parsed.pantry) ? parsed.pantry : base.pantry,
      seasonings: Array.isArray(parsed.seasonings) ? parsed.seasonings : base.seasonings,
      cookware: Array.isArray(parsed.cookware) ? parsed.cookware : base.cookware,
      mealLogs: Array.isArray(parsed.mealLogs) ? parsed.mealLogs : base.mealLogs,
      budgets: parsed.budgets && typeof parsed.budgets === 'object' ? parsed.budgets : base.budgets,
      profile: parsed.profile && typeof parsed.profile === 'object' ? parsed.profile : base.profile,
      learnedRules: Array.isArray(parsed.learnedRules)
        ? parsed.learnedRules.filter(
            (r): r is LearnedRule => Boolean(r && typeof r.keyword === 'string' && r.keyword.trim()),
          )
        : base.learnedRules,
      customRecipes: Array.isArray(parsed.customRecipes) ? parsed.customRecipes : [],
    };
    if (parsed.appSettings && typeof parsed.appSettings === 'object') {
      applyAppSettingsSnapshot(parsed.appSettings);
    }
    saveLocal(merged);
    return {
      ok: true,
      message: `恢复成功：${merged.alarms.length} 条日程、${merged.transactions.length} 笔账单、${merged.pantry.length} 项库存`,
    };
  } catch {
    return { ok: false, message: '无法解析备份文件，请确认内容为小满生活导出的 JSON 备份' };
  }
}

const nowIso = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
};

/** 统一双模式数据网关：根据设置自动路由到本地离线存储或在线后端服务。 */
export interface AchievementBadge {
  id: string;
  icon: string;
  title: string;
  desc: string;
  unlocked: boolean;
  progressText: string;
}

export interface AchievementStats {
  todayTotal: number;
  todayDone: number;
  todayCompletionPct: number;
  todayAvgRating: number;
  todayIncome: number;
  todayFeedbackList: AlarmItem[];
  totalDoneCount: number;
  wakeupCount: number;
  sleepCount: number;
  deliveryCount: number;
  deliveryIncome: number;
  resaleCount: number;
  resaleIncome: number;
  mealCount: number;
  choresCount: number;
  badges: AchievementBadge[];
}

export function inferTaskTypeFromText(text: string): TaskType {
  if (/起床|晨起|叫醒/.test(text)) return 'wakeup';
  if (/睡觉|晚安|入睡|早点睡|准备休息/.test(text)) return 'sleep';
  if (/早饭|早餐|喝牛奶/.test(text)) return 'breakfast';
  if (/早午饭|午饭|午餐|中午饭/.test(text)) return 'lunch';
  if (/晚饭|晚餐|夜宵/.test(text)) return 'dinner';
  if (/吃饭|做饭|用餐/.test(text)) return 'meal';
  if (/跑单|接单|外卖单|冲单/.test(text)) return 'delivery';
  if (/代销|特产|发圈|发厂家|寄出|一件代发/.test(text)) return 'resale';
  if (/买菜|采购|超市|菜市场/.test(text)) return 'grocery';
  if (/打扫|洗衣|晒衣|晾衣|收衣|拖地|扫地|洗碗|清理厨房|家务/.test(text)) return 'chores';
  if (/还款|账单|交费|水电|房租/.test(text)) return 'bill';
  return 'general';
}

export const store = {
  async listLearnedRules(): Promise<LearnedRule[]> {
    const db = loadLocal();
    return [...(db.learnedRules || [])].sort(
      (a, b) => (b.hit_count || 0) - (a.hit_count || 0) || b.updated_at.localeCompare(a.updated_at),
    );
  },

  addLearnedRule(rule: {
    keyword: string;
    tx_type: 'expense' | 'income';
    category: string;
    account?: string;
    counterparty?: string;
  }): void {
    const kw = rule.keyword.trim();
    if (!kw) return;
    const db = loadLocal();
    if (!Array.isArray(db.learnedRules)) db.learnedRules = [];
    const lower = kw.toLowerCase();
    const existing = db.learnedRules.find((r) => r.kind === 'tx' && r.keyword.toLowerCase() === lower);
    const ts = nowIso();
    if (existing) {
      existing.tx_type = rule.tx_type;
      existing.category = rule.category.trim() || existing.category;
      existing.account = rule.account || existing.account || '微信';
      existing.counterparty = rule.counterparty?.trim() || existing.counterparty;
      existing.hit_count = (existing.hit_count || 0) + 1;
      existing.updated_at = ts;
    } else {
      db.learnedRules.unshift({
        id: `rule_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        keyword: kw,
        kind: 'tx',
        tx_type: rule.tx_type,
        category: rule.category.trim() || '其他',
        account: rule.account || '微信',
        counterparty: rule.counterparty?.trim() || undefined,
        hit_count: 1,
        updated_at: ts,
      });
    }
    saveLocal(db);
  },

  deleteLearnedRule(id: string): void {
    const db = loadLocal();
    db.learnedRules = (db.learnedRules || []).filter((r) => r.id !== id);
    saveLocal(db);
  },

  getAchievementStats(): AchievementStats {
    const db = loadLocal();
    const pad = (n: number) => String(n).padStart(2, '0');
    const now = new Date();
    const todayPrefix = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

    const todayAlarms = db.alarms.filter((a) => a.remind_at.startsWith(todayPrefix));
    const todayDoneAlarms = todayAlarms.filter((a) => a.status === 'done');
    const todayTotal = todayAlarms.filter((a) => a.status !== 'skipped').length;
    const todayDone = todayDoneAlarms.length;
    const todayCompletionPct = todayTotal > 0 ? Math.min(100, Math.round((todayDone / todayTotal) * 100)) : 0;

    const ratings = todayDoneAlarms.map((a) => a.feedback?.rating || 0).filter((r) => r > 0);
    const todayAvgRating =
      ratings.length > 0 ? Number((ratings.reduce((s, r) => s + r, 0) / ratings.length).toFixed(1)) : 0;

    const todayIncome = db.transactions
      .filter((t) => t.tx_type === 'income' && t.tx_time.startsWith(todayPrefix))
      .reduce((s, t) => s + t.amount, 0);

    const allDone = db.alarms.filter((a) => a.status === 'done');
    const effType = (a: AlarmItem): TaskType => {
      if (a.task_type && a.task_type !== 'general' && a.task_type !== 'meal' && a.task_type !== 'bill') {
        return a.task_type;
      }
      return inferTaskTypeFromText(a.title);
    };

    const wakeupCount = allDone.filter((a) => effType(a) === 'wakeup').length;
    const sleepCount = allDone.filter((a) => effType(a) === 'sleep').length;
    const deliveryCount = allDone.filter((a) => effType(a) === 'delivery').length;
    const resaleCount = allDone.filter((a) => effType(a) === 'resale').length;
    const mealCount = allDone.filter((a) =>
      ['breakfast', 'lunch', 'dinner', 'meal'].includes(effType(a)),
    ).length;
    const choresCount = allDone.filter((a) => ['chores', 'grocery'].includes(effType(a))).length;

    const deliveryIncome = db.transactions
      .filter((t) => t.tx_type === 'income' && t.category.includes('跑单'))
      .reduce((s, t) => s + t.amount, 0);
    const resaleIncome = db.transactions
      .filter((t) => t.tx_type === 'income' && /(代销|特产)/.test(t.category))
      .reduce((s, t) => s + t.amount, 0);

    const totalDoneCount = allDone.length;

    const badges: AchievementBadge[] = [
      {
        id: 'wakeup',
        icon: '🌅',
        title: '早起达人',
        desc: '完成起床闹铃并打卡反馈',
        unlocked: wakeupCount >= 1,
        progressText: `${wakeupCount}/1 次`,
      },
      {
        id: 'sleep',
        icon: '🌙',
        title: '规律好眠',
        desc: '按时执行睡觉闹铃复盘',
        unlocked: sleepCount >= 1,
        progressText: `${sleepCount}/1 次`,
      },
      {
        id: 'delivery',
        icon: '🛵',
        title: '跑单冲锋手',
        desc: '累计完成跑单提醒或创收达 ¥500',
        unlocked: deliveryCount >= 2 || deliveryIncome >= 500,
        progressText: `${deliveryCount} 单期 · ¥${Math.round(deliveryIncome)}`,
      },
      {
        id: 'resale',
        icon: '📦',
        title: '代销掌柜',
        desc: '完成特产代销任务或累计创收 ¥300',
        unlocked: resaleCount >= 1 || resaleIncome >= 300,
        progressText: `${resaleCount} 次 · ¥${Math.round(resaleIncome)}`,
      },
      {
        id: 'meal',
        icon: '🍱',
        title: '三餐守时星',
        desc: '累计按时完成早/午/晚饭打卡 3 次',
        unlocked: mealCount >= 3,
        progressText: `${mealCount}/3 餐`,
      },
      {
        id: 'chores',
        icon: '🧹',
        title: '居家整洁家',
        desc: '累计完成家务/洗衣/买菜 2 次',
        unlocked: choresCount >= 2,
        progressText: `${choresCount}/2 次`,
      },
      {
        id: 'master',
        icon: '🏆',
        title: '行动满贯王',
        desc: '累计完成 10 项带结果反馈的日程',
        unlocked: totalDoneCount >= 10,
        progressText: `${totalDoneCount}/10 项`,
      },
    ];

    const todayFeedbackList = [...todayDoneAlarms].sort((a, b) =>
      (b.completed_at || b.remind_at).localeCompare(a.completed_at || a.remind_at),
    );

    return {
      todayTotal,
      todayDone,
      todayCompletionPct,
      todayAvgRating,
      todayIncome: Number(todayIncome.toFixed(2)),
      todayFeedbackList,
      totalDoneCount,
      wakeupCount,
      sleepCount,
      deliveryCount,
      deliveryIncome: Number(deliveryIncome.toFixed(2)),
      resaleCount,
      resaleIncome: Number(resaleIncome.toFixed(2)),
      mealCount,
      choresCount,
      badges,
    };
  },

  getGlobalUnsettledSummary(): { receivable: number; payable: number; count: number } {
    const db = loadLocal();
    let receivable = 0;
    let payable = 0;
    let count = 0;
    for (const t of db.transactions) {
      if (t.settlement_status === 'receivable') {
        receivable += t.amount;
        count += 1;
      } else if (t.settlement_status === 'payable') {
        payable += t.amount;
        count += 1;
      }
    }
    return {
      receivable: Number(receivable.toFixed(2)),
      payable: Number(payable.toFixed(2)),
      count,
    };
  },

  async getSummary(month: string): Promise<LedgerSummary> {
    if (isPcLocalActive()) return api.getSummary(month);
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
    if (isPcLocalActive()) {
      await api.setBudget(limit_amount, month);
      return;
    }
    const db = loadLocal();
    db.budgets[month] = limit_amount;
    saveLocal(db);
  },

  async listTransactions(month: string): Promise<Transaction[]> {
    if (isPcLocalActive()) return api.listTransactions(month);
    const db = loadLocal();
    return db.transactions.filter((t) => t.tx_time.startsWith(month));
  },

  async createTransaction(data: {
    tx_type: 'expense' | 'income';
    amount: number;
    category: string;
    account?: string;
    note?: string;
    counterparty?: string;
    settlement_status?: SettlementStatus;
    related_title?: string;
  }): Promise<Transaction> {
    if (isPcLocalActive()) return api.createTransaction(data);
    const db = loadLocal();
    const counterparty = (data.counterparty ?? '').trim() || inferCounterparty(data.category, data.note || '');
    const tx: Transaction = {
      id: db.nextId++,
      tx_type: data.tx_type,
      amount: Number(data.amount.toFixed(2)),
      category: data.category,
      account: data.account || '微信',
      note: data.note || '',
      tx_time: nowIso(),
      linked_alarm_id: null,
      counterparty,
      settlement_status: data.settlement_status || 'settled',
      related_title: (data.related_title || '').trim(),
    };
    db.transactions.unshift(tx);
    if (tx.note.trim() || tx.counterparty) {
      learnRuleFromTransaction(db, tx);
    }
    saveLocal(db);
    return tx;
  },

  async updateTransaction(
    id: number,
    patch: Partial<
      Pick<
        Transaction,
        'tx_type' | 'amount' | 'category' | 'account' | 'note' | 'counterparty' | 'settlement_status' | 'related_title'
      >
    >,
  ): Promise<void> {
    if (isPcLocalActive()) {
      await api.updateTransaction(id, patch);
      return;
    }
    const db = loadLocal();
    const tx = db.transactions.find((t) => t.id === id);
    if (!tx) return;
    if (patch.tx_type) tx.tx_type = patch.tx_type;
    if (patch.amount !== undefined && patch.amount > 0) tx.amount = Number(patch.amount.toFixed(2));
    if (patch.category !== undefined) tx.category = patch.category.trim() || tx.category;
    if (patch.account !== undefined) tx.account = patch.account;
    if (patch.note !== undefined) tx.note = patch.note.trim();
    if (patch.counterparty !== undefined) tx.counterparty = patch.counterparty.trim();
    if (patch.settlement_status !== undefined) tx.settlement_status = patch.settlement_status;
    if (patch.related_title !== undefined) tx.related_title = patch.related_title.trim();
    if (patch.category !== undefined || patch.counterparty !== undefined) {
      learnRuleFromTransaction(db, tx);
    }
    saveLocal(db);
  },

  async quickTransaction(text: string): Promise<Transaction> {
    if (isPcLocalActive()) return api.quickTransaction(text);
    const db = loadLocal();
    const match = text.match(/(\d+(?:\.\d{1,2})?)/);
    if (!match) throw new Error('未能识别金额，例如：跑单赚了180');
    const amount = Number(match[1]);
    const matchedRule = matchLearnedTxRule(db.learnedRules || [], text);
    const isIncome = matchedRule?.tx_type
      ? matchedRule.tx_type === 'income'
      : /(工资|收入|报销|赚了|收款|奖金|跑单|代销|代发|利润|佣金)/.test(text) &&
        !/(加油|充电|花了|支出|成本|买)/.test(text);
    const account = text.includes('支付宝')
      ? '支付宝'
      : text.includes('信用卡')
        ? '信用卡'
        : text.includes('银行卡')
          ? '银行卡'
          : matchedRule?.account || '微信';
    const category =
      matchedRule?.category ||
      (isIncome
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
                : '其他');
    const settlement_status: SettlementStatus = /(欠我|待收|赊账|垫付)/.test(text)
      ? 'receivable'
      : /(我欠|待付|赊购|未付)/.test(text)
        ? 'payable'
        : 'settled';
    const counterparty = matchedRule?.counterparty || inferCounterparty(category, text);
    return this.createTransaction({
      tx_type: isIncome ? 'income' : 'expense',
      amount,
      category,
      account,
      note: text,
      counterparty,
      settlement_status,
    });
  },

  async autoIngestTransaction(data: {
    raw_text: string;
    source?: string;
    auto_complete_task?: boolean;
  }): Promise<{ transaction: Transaction; matched_alarm: AlarmItem | null }> {
    if (isPcLocalActive()) return api.autoIngestTransaction(data);
    const tx = await this.quickTransaction(data.raw_text);
    return { transaction: tx, matched_alarm: null };
  },

  async deleteTransaction(id: number): Promise<void> {
    if (isPcLocalActive()) {
      await api.deleteTransaction(id);
      return;
    }
    const db = loadLocal();
    db.transactions = db.transactions.filter((t) => t.id !== id);
    saveLocal(db);
  },

  async listAlarms(): Promise<AlarmItem[]> {
    if (isPcLocalActive()) return api.listAlarms();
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
    priority?: 'high' | 'medium' | 'low';
    subtasks?: SubTask[];
    remind_enabled?: boolean;
    lead_minutes?: number;
    remind_at: string;
    end_at?: string;
    snooze_minutes?: number;
    amount?: number;
    tx_type?: 'expense' | 'income';
    category?: string;
  }): Promise<AlarmItem> {
    if (isPcLocalActive()) return api.createAlarm(data);
    const db = loadLocal();
    const startIso = data.remind_at.replace(' ', 'T');
    // 防止重复创建完全相同时间与标题的未完成日程
    const duplicate = db.alarms.find(
      (a) =>
        (a.status === 'pending' || a.status === 'snoozed') &&
        a.title === data.title &&
        a.remind_at.slice(0, 16) === startIso.slice(0, 16),
    );
    if (duplicate) return duplicate;
    const pad = (n: number) => String(n).padStart(2, '0');
    let endIso = data.end_at ? data.end_at.replace(' ', 'T') : '';
    if (!endIso) {
      const endD = new Date(new Date(startIso).getTime() + 30 * 60000);
      endIso = `${endD.getFullYear()}-${pad(endD.getMonth() + 1)}-${pad(endD.getDate())}T${pad(endD.getHours())}:${pad(endD.getMinutes())}:00`;
    }
    const alarm: AlarmItem = {
      id: db.nextId++,
      title: data.title,
      description: data.description || '',
      task_type: data.task_type,
      priority: data.priority || (data.task_type === 'bill' ? 'high' : 'medium'),
      subtasks: data.subtasks || [],
      remind_enabled: data.remind_enabled ?? true,
      lead_minutes: data.lead_minutes ?? (data.title.includes('起床') ? 0 : 10),
      remind_at: startIso,
      end_at: endIso,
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
    if (isPcLocalActive()) {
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
      const cat = payload?.category || alarm.category || '日常';
      const note = payload?.note || alarm.title;
      const newTx: Transaction = {
        id: db.nextId++,
        tx_type: alarm.tx_type || 'expense',
        amount: finalAmt,
        category: cat,
        account: payload?.account || '微信',
        note,
        tx_time: nowIso(),
        linked_alarm_id: alarm.id,
        counterparty: inferCounterparty(cat, note),
        settlement_status: 'settled',
        related_title: alarm.title,
      };
      db.transactions.unshift(newTx);
      learnRuleFromTransaction(db, newTx);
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
    const autoSummary = payload?.feedback?.summary
      ? payload.feedback.summary
      : payload?.dish_name
        ? `已用餐：${payload.dish_name}${finalAmt ? `（¥${finalAmt}）` : ''}`
        : payload?.grocery_items && payload.grocery_items.length > 0
          ? `已采购入库 ${payload.grocery_items.length} 样：${payload.grocery_items.slice(0, 3).join('、')}${finalAmt ? `（¥${finalAmt}）` : ''}`
          : finalAmt && finalAmt > 0
            ? `已结算入账 ${alarm.tx_type === 'income' ? '+' : '-'}¥${finalAmt}`
            : payload?.note?.trim() || `已完成：${alarm.title}`;
    const startMs = new Date(alarm.remind_at).getTime();
    const endMs = alarm.end_at ? new Date(alarm.end_at).getTime() : startMs + 30 * 60000;
    const onTime = payload?.feedback?.finished_on_time ?? (Number.isNaN(endMs) ? true : Date.now() <= endMs + 20 * 60000);
    alarm.feedback = {
      rating: payload?.feedback?.rating ?? (onTime ? 5 : 4),
      summary: autoSummary,
      tags: payload?.feedback?.tags || (onTime ? ['按时完成'] : ['已补完成']),
      finished_on_time: onTime,
      recorded_at: nowIso(),
    } as AlarmFeedback;
    saveLocal(db);
  },

  async snoozeAlarm(id: number, minutes?: number): Promise<{ shiftedCount: number }> {
    if (isPcLocalActive()) {
      await api.snoozeAlarm(id, minutes);
      return { shiftedCount: 0 };
    }
    const db = loadLocal();
    const alarm = db.alarms.find((a) => a.id === id);
    if (!alarm) return { shiftedCount: 0 };

    const toIso = (ms: number) => {
      const dt = new Date(ms);
      return new Date(dt.getTime() - dt.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
    };

    const delay = minutes ?? alarm.snooze_minutes ?? 10;
    const oldStart = new Date(alarm.remind_at).getTime();
    const oldEnd = alarm.end_at ? new Date(alarm.end_at).getTime() : oldStart + 30 * 60000;
    const durationMs = !Number.isNaN(oldStart) && !Number.isNaN(oldEnd) && oldEnd > oldStart
      ? oldEnd - oldStart
      : 30 * 60000;

    const newStartMs = Date.now() + delay * 60000;
    const newEndMs = newStartMs + durationMs;

    alarm.status = 'snoozed';
    alarm.remind_count += 1;
    alarm.lead_minutes = 0; // 延迟小睡期间不再减去提前量，确保严格在 delay 分钟后再响
    alarm.remind_at = toIso(newStartMs);
    alarm.end_at = toIso(newEndMs);

    // 若延迟后与紧接着的后续任务时段连锁重叠，依次向后顺延直到无冲突
    let shiftedCount = 0;
    let cursorEndMs = newEndMs;
    const nextCandidates = db.alarms
      .filter((other) => other.id !== id && (other.status === 'pending' || other.status === 'snoozed'))
      .sort((a, b) => a.remind_at.localeCompare(b.remind_at));

    for (const nextItem of nextCandidates) {
      const sB = new Date(nextItem.remind_at).getTime();
      const eB = nextItem.end_at ? new Date(nextItem.end_at).getTime() : sB + 30 * 60000;
      if (Number.isNaN(sB) || Number.isNaN(eB)) continue;
      if (sB < cursorEndMs && eB > newStartMs) {
        const durB = eB > sB ? eB - sB : 30 * 60000;
        nextItem.remind_at = toIso(cursorEndMs);
        cursorEndMs = cursorEndMs + durB;
        nextItem.end_at = toIso(cursorEndMs);
        shiftedCount += 1;
      }
    }

    saveLocal(db);
    return { shiftedCount };
  },

  async deleteAlarm(id: number): Promise<void> {
    if (isPcLocalActive()) {
      await api.deleteAlarm(id);
      return;
    }
    const db = loadLocal();
    db.alarms = db.alarms.filter((a) => a.id !== id);
    saveLocal(db);
  },

  async skipAlarm(id: number): Promise<void> {
    if (isPcLocalActive()) {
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

  findConflicts(excludeId: number | null, startIso: string, endIso: string): AlarmItem[] {
    if (!startIso || !endIso) return [];
    const sA = new Date(startIso).getTime();
    const eA = new Date(endIso).getTime();
    if (Number.isNaN(sA) || Number.isNaN(eA) || eA <= sA) return [];
    const db = loadLocal();
    return db.alarms
      .filter((other) => {
        if (excludeId !== null && other.id === excludeId) return false;
        if (other.status !== 'pending' && other.status !== 'snoozed') return false;
        const sB = new Date(other.remind_at).getTime();
        const eB = other.end_at ? new Date(other.end_at).getTime() : sB + 30 * 60000;
        return sA < eB && eA > sB;
      })
      .sort((a, b) => a.remind_at.localeCompare(b.remind_at));
  },

  async updateAlarm(
    id: number,
    patch: {
      title?: string;
      description?: string;
      remind_at?: string;
      end_at?: string;
      status?: AlarmItem['status'];
      priority?: 'high' | 'medium' | 'low';
      subtasks?: SubTask[];
      remind_enabled?: boolean;
      lead_minutes?: number;
      conflict_action?: 'keep' | 'shift_conflict' | 'cancel_conflict';
    },
  ): Promise<void> {
    const db = loadLocal();
    const alarm = db.alarms.find((a) => a.id === id);
    if (!alarm) return;

    if (patch.title !== undefined) alarm.title = patch.title.trim() || alarm.title;
    if (patch.description !== undefined) alarm.description = patch.description.trim();
    if (patch.remind_at !== undefined) alarm.remind_at = patch.remind_at.replace(' ', 'T');
    if (patch.end_at !== undefined) alarm.end_at = patch.end_at.replace(' ', 'T');
    if (patch.status !== undefined) alarm.status = patch.status;
    if (patch.priority !== undefined) alarm.priority = patch.priority;
    if (patch.subtasks !== undefined) alarm.subtasks = patch.subtasks;
    if (patch.remind_enabled !== undefined) alarm.remind_enabled = patch.remind_enabled;
    if (patch.lead_minutes !== undefined) alarm.lead_minutes = patch.lead_minutes;

    // 仅对时间真正重叠冲突的任务做对应处理（默认保留不乱动其他任务）
    if (patch.conflict_action && patch.conflict_action !== 'keep') {
      const sA = new Date(alarm.remind_at).getTime();
      const eA = alarm.end_at ? new Date(alarm.end_at).getTime() : sA + 30 * 60000;
      const pad = (n: number) => String(n).padStart(2, '0');
      const fmtIso = (ms: number) => {
        const d = new Date(ms);
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
      };

      const conflicts = db.alarms.filter((other) => {
        if (other.id === id) return false;
        if (other.status !== 'pending' && other.status !== 'snoozed') return false;
        const sB = new Date(other.remind_at).getTime();
        const eB = other.end_at ? new Date(other.end_at).getTime() : sB + 30 * 60000;
        return sA < eB && eA > sB;
      });

      if (patch.conflict_action === 'cancel_conflict') {
        conflicts.forEach((c) => {
          c.status = 'skipped';
          c.completed_at = nowIso();
        });
      } else if (patch.conflict_action === 'shift_conflict') {
        let cursorMs = eA;
        conflicts
          .sort((a, b) => a.remind_at.localeCompare(b.remind_at))
          .forEach((c) => {
            const cStart = new Date(c.remind_at).getTime();
            const cEnd = c.end_at ? new Date(c.end_at).getTime() : cStart + 30 * 60000;
            const duration = Math.max(15 * 60000, cEnd - cStart);
            c.remind_at = fmtIso(cursorMs);
            c.end_at = fmtIso(cursorMs + duration);
            cursorMs += duration;
          });
      }
    }
    saveLocal(db);
  },

  async toggleSubtask(alarmId: number, subtaskId: string): Promise<void> {
    const db = loadLocal();
    const alarm = db.alarms.find((a) => a.id === alarmId);
    if (!alarm || !alarm.subtasks) return;
    alarm.subtasks = alarm.subtasks.map((st) =>
      st.id === subtaskId ? { ...st, done: !st.done } : st,
    );
    saveLocal(db);
  },

  async addSubtask(alarmId: number, title: string): Promise<void> {
    const clean = title.trim();
    if (!clean) return;
    const db = loadLocal();
    const alarm = db.alarms.find((a) => a.id === alarmId);
    if (!alarm) return;
    const existing = alarm.subtasks || [];
    alarm.subtasks = [
      ...existing,
      { id: `${alarmId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, title: clean, done: false },
    ];
    saveLocal(db);
  },

  async removeSubtask(alarmId: number, subtaskId: string): Promise<void> {
    const db = loadLocal();
    const alarm = db.alarms.find((a) => a.id === alarmId);
    if (!alarm || !alarm.subtasks) return;
    alarm.subtasks = alarm.subtasks.filter((st) => st.id !== subtaskId);
    saveLocal(db);
  },

  async clearAlarms(): Promise<void> {
    if (isPcLocalActive()) return;
    const db = loadLocal();
    db.alarms = [];
    saveLocal(db);
  },

  async listPantry(): Promise<PantryItem[]> {
    if (isPcLocalActive()) return api.listPantry();
    return loadLocal().pantry;
  },

  async addPantry(name: string): Promise<void> {
    if (isPcLocalActive()) {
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
    if (isPcLocalActive()) {
      await api.consumePantry(id);
      return;
    }
    const db = loadLocal();
    db.pantry = db.pantry.filter((p) => p.id !== id);
    saveLocal(db);
  },

  listWeightLogs(): Array<{ date: string; weight_kg: number }> {
    try {
      const raw = localStorage.getItem('lifeledger_weight_logs');
      const arr = raw ? (JSON.parse(raw) as Array<{ date: string; weight_kg: number }>) : [];
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  },

  logWeight(weight_kg: number): void {
    const val = Number(weight_kg.toFixed(1));
    if (!val || val < 20 || val > 300) return;
    const today = nowIso().slice(0, 10);
    const logs = this.listWeightLogs().filter((x) => x.date !== today);
    logs.push({ date: today, weight_kg: val });
    logs.sort((a, b) => a.date.localeCompare(b.date));
    try {
      localStorage.setItem('lifeledger_weight_logs', JSON.stringify(logs.slice(-14)));
    } catch {
      // 忽略配额异常
    }
    const db = loadLocal();
    db.profile = { ...db.profile, weight_kg: val };
    saveLocal(db);
  },

  async getProfile(): Promise<UserProfile> {
    if (isPcLocalActive()) return api.getProfile();
    const p = loadLocal().profile;
    return { ...p, targets: calcTargets(p) };
  },

  async updateProfile(data: Omit<UserProfile, 'targets'>): Promise<UserProfile> {
    if (isPcLocalActive()) return api.updateProfile(data);
    const db = loadLocal();
    db.profile = data;
    saveLocal(db);
    return { ...data, targets: calcTargets(data) };
  },

  getWaterToday(): number {
    const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const raw = localStorage.getItem(`lifeledger_water_${today}`);
    return raw ? Math.max(0, Number(raw) || 0) : 0;
  },

  addWater(ml: number): number {
    const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const next = Math.max(0, this.getWaterToday() + ml);
    localStorage.setItem(`lifeledger_water_${today}`, String(next));
    return next;
  },

  async getNutritionToday(): Promise<NutritionToday> {
    if (isPcLocalActive()) return api.getNutritionToday();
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
    const pantryText = db.pantry.map((p) => p.name).join(' ');
    const mySeasonings = db.seasonings || [];
    const myCookware = db.cookware || [];
    const allRecipes = [...(db.customRecipes || []), ...RICH_RECIPES];
    const enriched = allRecipes.map((r) => {
      const mainItems = r.ingredients_detail.filter((i) => i.group === '主料');
      const matched_pantry = mainItems
        .filter((i) => db.pantry.some((p) => i.name.includes(p.name) || p.name.includes(i.name)))
        .map((i) => i.name);
      const to_buy = mainItems
        .filter((i) => !matched_pantry.includes(i.name))
        .map((i) => `${i.name} ${i.amount}`);
      const missing_seasonings = r.ingredients_detail
        .filter((i) => i.group === '调料' && !mySeasonings.some((s) => i.name.includes(s)))
        .map((i) => `${i.name} ${i.amount}`);
      const missing_cookware =
        r.mode === 'home'
          ? r.cookware.filter((cw) => !myCookware.includes(cw))
          : [];
      return { ...r, matched_pantry, to_buy, missing_seasonings, missing_cookware };
    });
    const homeAll = enriched.filter((r) => r.mode === 'home');
    // 只有冰箱里有匹配到至少 1 种主料的菜，才算“当前家里能凑出来做”，按匹配数从高到低排
    const cookableHome = homeAll
      .filter((r) => (r.matched_pantry?.length || 0) > 0)
      .sort((a, b) => (b.matched_pantry?.length || 0) - (a.matched_pantry?.length || 0));
    const needBuyHome = homeAll.filter((r) => (r.matched_pantry?.length || 0) === 0);

    const hour = new Date().getHours();
    const meal_slot = hour < 10 ? '早餐' : hour < 14 ? '午餐' : hour < 17 ? '加餐' : '晚餐';
    const pRatio = totals.protein_g / Math.max(1, targets.protein_g);
    const vRatio = totals.veggies_g / Math.max(1, targets.veggies_g);
    const calLeft = Math.max(0, Math.round(targets.calories - totals.calories));
    const proteinLeft = Math.max(0, Math.round(targets.protein_g - totals.protein_g));
    const veggiesLeft = Math.max(0, Math.round(targets.veggies_g - totals.veggies_g));

    let advice = '';
    if (totals.calories === 0) {
      advice = `今日身体能量尚未补充，建议${meal_slot}摄入约 ${Math.round(targets.calories * 0.35)} kcal（蛋白约 ${Math.round(targets.protein_g * 0.35)}g + 蔬菜），并注意分次饮水。`;
    } else if (pRatio < vRatio && pRatio < 0.7) {
      advice = `今日优质蛋白还差 ${proteinLeft}g（达标 ${Math.round(pRatio * 100)}%），建议优先补充瘦牛羊肉、鸡蛋、牛奶或豆制品以维持肌肉与代谢。`;
    } else if (vRatio < 0.7) {
      advice = `今日蔬菜与膳食纤维还差 ${veggiesLeft}g，建议增加菠菜、大白菜、黄瓜或番茄，促进肠道消化与维生素吸收。`;
    } else if (calLeft > 300) {
      advice = `今日蛋白与纤维比例不错，距离每日目标热量还余 ${calLeft} kcal，可按需搭配主食与坚果。`;
    } else {
      advice = '今日热量与三大营养素摄入均衡，继续保持适量饮水与规律作息！';
    }

    return {
      date: today,
      totals,
      targets,
      logs: todayLogs,
      pantry_count: db.pantry.length,
      recommendations: {
        meal_slot,
        advice,
        calories_remaining: Math.max(0, targets.calories - totals.calories),
        home_options: [...cookableHome, ...needBuyHome],
        takeout_options: enriched.filter((r) => r.mode === 'takeout'),
      },
    };
  },

  async logMeal(data: Parameters<typeof api.logMeal>[0]): Promise<void> {
    if (isPcLocalActive()) {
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
    if (data.mode === 'home') {
      db.pantry = db.pantry.filter(
        (p) => !data.dish_name.includes(p.name) && !p.name.includes(data.dish_name),
      );
    }
    if (data.cost > 0) {
      const mealTx: Transaction = {
        id: db.nextId++,
        tx_type: 'expense',
        amount: data.cost,
        category: '餐饮',
        account: '微信',
        note: `${data.meal_slot}: ${data.dish_name}`,
        tx_time: nowIso(),
        linked_alarm_id: null,
        counterparty: '外卖平台',
        settlement_status: 'settled',
        related_title: data.dish_name,
      };
      db.transactions.unshift(mealTx);
      learnRuleFromTransaction(db, mealTx);
    }
    saveLocal(db);
  },

  async getDailyBrief(): Promise<DailyBrief> {
    if (isPcLocalActive()) return api.getDailyBrief();
    const db = loadLocal();
    const nowStr = nowIso();
    const overdueCount = db.alarms.filter((a) => a.status !== 'done' && a.status !== 'skipped' && a.remind_at <= nowStr).length;
    const expiringCount = db.pantry.filter((p) => p.days_left !== null && p.days_left !== undefined && p.days_left <= 3).length;
    const mode = getRunMode();
    const ruleCount = (db.learnedRules || []).length;
    const insights: string[] = [];
    if (mode === 'online_ai') {
      insights.push(`前期在线智能累积模式：已沉淀 ${ruleCount} 条本地习惯规则。`);
    } else if (mode === 'standalone') {
      insights.push(`后期纯单机模式：零外网调用，使用本地 ${ruleCount} 条习惯规则秒级响应。`);
    } else {
      insights.push('电脑本地版模式：与本机 SQLite 主机联动中。');
    }
    if (overdueCount > 0) insights.push(`有 ${overdueCount} 项待结算日程等待补充记录。`);
    if (expiringCount > 0) insights.push(`冰箱有 ${expiringCount} 项食材临期，建议优先消耗。`);
    return {
      generated_at: nowStr,
      mode,
      overdue_count: overdueCount,
      expiring_count: expiringCount,
      insights,
    };
  },

  getKitchenSetup(): {
    seasonings: string[];
    cookware: string[];
    allSeasonings: string[];
    allCookware: string[];
  } {
    const db = loadLocal();
    return {
      seasonings: db.seasonings || [],
      cookware: db.cookware || [],
      allSeasonings: COMMON_SEASONINGS,
      allCookware: COMMON_COOKWARE,
    };
  },

  toggleKitchenItem(kind: 'seasoning' | 'cookware', name: string): void {
    const db = loadLocal();
    const list = kind === 'seasoning' ? db.seasonings || [] : db.cookware || [];
    const next = list.includes(name) ? list.filter((x) => x !== name) : [...list, name];
    if (kind === 'seasoning') db.seasonings = next;
    else db.cookware = next;
    saveLocal(db);
  },

  getSmartGroceryRecommendation(): {
    pantrySummary: string[];
    seasoningSummary: string[];
    targetDishes: string[];
    buyMain: string[];
    buySeasonings: string[];
    dailyBuy: string[];
    bulkBuy: string[];
    checklist: string[];
    reason: string;
  } {
    const db = loadLocal();
    const pantryNames = db.pantry.map((p) => p.name);
    const mySeasonings = db.seasonings || [];
    const allRecipes = [...(db.customRecipes || []), ...RICH_RECIPES];
    const homeRecipes = allRecipes.filter((r) => r.mode === 'home');

    const analyzed = homeRecipes.map((r) => {
      const mainItems = r.ingredients_detail.filter((i) => i.group === '主料');
      const matched = mainItems.filter((i) =>
        pantryNames.some((p) => i.name.includes(p) || p.includes(i.name)),
      );
      const missingMain = mainItems
        .filter((i) => !matched.includes(i))
        .map((i) => `${i.name} ${i.amount}`);
      const missingSeas = r.ingredients_detail
        .filter((i) => i.group === '调料' && !mySeasonings.some((s) => i.name.includes(s)))
        .map((i) => `${i.name} ${i.amount}`);
      return {
        recipe: r,
        matchedCount: matched.length,
        matchedNames: matched.map((m) => m.name),
        missingMain,
        missingSeas,
      };
    });

    const withStock = analyzed
      .filter((x) => x.matchedCount > 0 && x.missingMain.length > 0)
      .sort((a, b) => a.missingMain.length - b.missingMain.length || a.missingSeas.length - b.missingSeas.length);
    const emptyFallback = analyzed
      .filter((x) => x.missingMain.length > 0)
      .sort((a, b) => a.missingSeas.length - b.missingSeas.length || a.missingMain.length - b.missingMain.length);

    const picked = withStock.length > 0 ? withStock.slice(0, 2) : emptyFallback.slice(0, 1);

    const buyMainSet = new Set<string>();
    const buySeasSet = new Set<string>();
    const targetDishes: string[] = [];
    for (const p of picked) {
      targetDishes.push(p.recipe.dish_name.split('配')[0]);
      p.missingMain.forEach((m) => buyMainSet.add(m));
      p.missingSeas.forEach((s) => buySeasSet.add(s));
    }

    const buyMain = Array.from(buyMainSet);
    const buySeasonings = Array.from(buySeasSet);
    const checklist = [...buyMain, ...buySeasonings.map((s) => `调料:${s}`)];

    // 按保鲜期分类：耐放 root/干货/冷冻肉/鸡蛋/调料 -> 超市统采；短保绿叶菜/鲜蔬/鲜肉 -> 零星日常采购
    const isLongShelf = (name: string) =>
      /(土豆|洋葱|胡萝卜|大葱|姜|蒜|鸡蛋|莜面|面粉|大米|羊|牛|肉|粉条|木耳|干|油|盐|酱|醋|料酒|调料)/.test(name);
    const dailyBuy = buyMain.filter((m) => !isLongShelf(m));
    const bulkBuy = [
      ...buyMain.filter((m) => isLongShelf(m)),
      ...buySeasonings.map((s) => `调料:${s}`),
    ];

    let reason = '';
    if (picked.length > 0 && picked[0].matchedCount > 0) {
      reason = `冰箱已有「${picked[0].matchedNames.join('、')}」，补齐缺口即可做「${targetDishes.join('、')}」`;
    } else if (pantryNames.length === 0) {
      reason = `当前库存为空，结合现有 ${mySeasonings.length} 种调料，建议按保鲜期分批采购做「${targetDishes.join('、')}」`;
    } else {
      reason = `现有库存充足，可按需零星补充绿叶菜或水果`;
    }

    return {
      pantrySummary: pantryNames,
      seasoningSummary: mySeasonings,
      targetDishes,
      buyMain,
      buySeasonings,
      dailyBuy,
      bulkBuy,
      checklist,
      reason,
    };
  },

  addCustomRecipe(recipe: RichMealOption): void {
    const db = loadLocal();
    const list = db.customRecipes || [];
    const next = [recipe, ...list.filter((r) => r.dish_name !== recipe.dish_name)];
    db.customRecipes = next;
    saveLocal(db);
  },

  deleteCustomRecipe(dishName: string): void {
    const db = loadLocal();
    db.customRecipes = (db.customRecipes || []).filter((r) => r.dish_name !== dishName);
    saveLocal(db);
  },

  async planTomorrowAlarms(): Promise<{ action: string; message: string }> {
    return this.runAiCommand('安排明日日常');
  },

  async runAiCommand(rawText: string): Promise<{ action: string; message: string }> {
    const text = rawText.trim();
    if (!text) return { action: 'noop', message: '请输入具体指令或问题' };
    if (isPcLocalActive()) {
      return api.aiCommand(text);
    }

    const db = loadLocal();
    const pad = (n: number) => String(n).padStart(2, '0');
    const now = new Date();
    const todayPrefix = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

    // 0. 仅在「前期·在线智能」模式且已配置 API Key 时调用 DeepSeek Agent
    if (getRunMode() === 'online_ai') {
      try {
        const llmCfg = await getLlmConfig();
        if (llmCfg.apiKey) {
          const todayAlarms = db.alarms
            .filter((a) => a.remind_at.startsWith(todayPrefix))
            .map((a) => ({
              id: a.id,
              title: a.title,
              type: a.task_type,
              start: a.remind_at,
              end: a.end_at || '',
              status: a.status,
            }));
          const todayTx = db.transactions.filter((t) => t.tx_time.startsWith(todayPrefix));
          const pantrySummary = db.pantry.map((p) => `${p.name}(${p.quantity})`).join('、') || '空';
          const systemPrompt =
            '你是「小满生活」App 的个人智能 Agent。你必须只输出严格合法的 JSON（不要 markdown 代码块）。\n' +
            '可用 action：\n' +
            '1) {"action":"reply","message":"简明准确的中文回答"} —— 当用户在提问、查询、核对、或已有同类日程时使用；\n' +
            '2) {"action":"delete_alarms","ids":[数字id],"message":"已为你清理..."} —— 当用户要求删除/去重多余日程时使用；\n' +
            '3) {"action":"create_alarm","alarm":{"title":"","description":"","task_type":"general|meal|grocery|bill","remind_at":"YYYY-MM-DDTHH:mm:00","end_at":"YYYY-MM-DDTHH:mm:00"},"message":"..."} —— 绝不安排与现有未完成日程冲突或同餐次重复的日程；\n' +
            '4) {"action":"transaction","transaction":{"tx_type":"expense|income","amount":数字,"category":"餐饮|买菜|跑单收入|跑单成本|特产代销|其他","account":"微信|支付宝|信用卡|银行卡","note":""},"message":"..."} —— 当用户在记账时使用；\n' +
            '5) {"action":"plan_day","message":"..."} —— 仅当用户明确要求规划/安排全天或剩余日程时使用。';
          const userPrompt =
            `当前时间：${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}\n` +
            `今日日程(${todayAlarms.length}项)：${JSON.stringify(todayAlarms)}\n` +
            `今日收支(${todayTx.length}笔)：${JSON.stringify(todayTx.map((t) => ({ type: t.tx_type, amount: t.amount, cat: t.category, note: t.note })))}\n` +
            `冰箱库存：${pantrySummary}\n` +
            `用户输入：${text}`;

          const aiRes = await callLlmAgent({ systemPrompt, userPrompt });
          if (aiRes.ok && aiRes.content) {
            const rawJson = aiRes.content
              .trim()
              .replace(/^```(?:json)?/i, '')
              .replace(/```$/i, '')
              .trim();
            const parsed = JSON.parse(rawJson) as {
              action?: string;
              message?: string;
              ids?: number[];
              alarm?: {
                title: string;
                description?: string;
                task_type?: TaskType;
                remind_at: string;
                end_at?: string;
              };
              transaction?: {
                tx_type: 'expense' | 'income';
                amount: number;
                category: string;
                account?: string;
                note?: string;
              };
            };
            if (parsed.action === 'reply' && parsed.message) {
              return { action: 'query', message: parsed.message };
            }
            if (parsed.action === 'delete_alarms' && Array.isArray(parsed.ids) && parsed.ids.length > 0) {
              const idSet = new Set(parsed.ids.map((n) => Number(n)));
              db.alarms = db.alarms.filter((a) => !idSet.has(a.id));
              saveLocal(db);
              return { action: 'query', message: parsed.message || `已清理 ${idSet.size} 项多余日程` };
            }
            if (parsed.action === 'create_alarm' && parsed.alarm?.title && parsed.alarm?.remind_at) {
              const conflicts = this.findConflicts(null, parsed.alarm.remind_at, parsed.alarm.end_at || '');
              if (conflicts.length > 0) {
                return {
                  action: 'query',
                  message: `AI 建议时间与「${conflicts[0].title}」冲突，已自动拦截避免叠加。`,
                };
              }
              await this.createAlarm({
                title: parsed.alarm.title,
                description: parsed.alarm.description || '由 DeepSeek Agent 创建',
                task_type: parsed.alarm.task_type || 'general',
                remind_at: parsed.alarm.remind_at,
                end_at: parsed.alarm.end_at,
              });
              return { action: 'create_alarm', message: parsed.message || `已创建：${parsed.alarm.title}` };
            }
            if (parsed.action === 'transaction' && parsed.transaction && parsed.transaction.amount > 0) {
              const tx = await this.createTransaction({
                tx_type: parsed.transaction.tx_type || 'expense',
                amount: Number(parsed.transaction.amount),
                category: parsed.transaction.category || '其他',
                account: parsed.transaction.account || '微信',
                note: parsed.transaction.note || text,
              });
              return {
                action: 'transaction',
                message: parsed.message || `已记账：${tx.category} ¥${tx.amount}`,
              };
            }
            // 若 AI 返回 plan_day，继续往下走带防重过滤的本地排程器
          }
        }
      } catch {
        // AI 解析异常或超时，平滑降级到本地防重引擎
      }
    }

    const detectMealSlot = (title: string, remindAt: string): 'breakfast' | 'lunch' | 'dinner' | '' => {
      if (/(早午饭|午饭|午餐|中午饭)/.test(title)) return 'lunch';
      if (/(晚饭|晚餐|夜宵)/.test(title)) return 'dinner';
      if (/(早饭|早餐)/.test(title)) return 'breakfast';
      if (/(吃饭|做饭|用餐)/.test(title)) {
        const hh = Number((remindAt || '').slice(11, 13));
        if (!Number.isNaN(hh)) {
          if (hh < 10) return 'breakfast';
          if (hh < 16) return 'lunch';
          return 'dinner';
        }
      }
      return '';
    };

    const detectRoutineKey = (title: string): string => {
      const mealSlot = detectMealSlot(title, '');
      if (mealSlot) return `meal:${mealSlot}`;
      if (/起床/.test(title)) return 'wakeup';
      if (/打扫|洗衣/.test(title)) return 'clean';
      if (/发圈|选品/.test(title)) return 'promote';
      if (/午高峰跑单/.test(title)) return 'run_noon';
      if (/晚高峰跑单/.test(title)) return 'run_evening';
      if (/核对订单|发厂家/.test(title)) return 'ship';
      if (/买菜/.test(title)) return 'grocery';
      if (/收衣服|收支核对/.test(title)) return 'wrapup';
      if (/洗漱.*休息|睡觉/.test(title)) return 'sleep';
      return '';
    };

    // 1. 优先识别“去重/清理重复”指令
    if (/(去重|清理重复|合并重复)/.test(text)) {
      const seen = new Set<string>();
      const kept: AlarmItem[] = [];
      let removed = 0;
      for (const a of db.alarms) {
        if (a.status === 'done' || a.status === 'skipped' || !a.remind_at.startsWith(todayPrefix)) {
          kept.push(a);
          continue;
        }
        const key = detectRoutineKey(a.title) || `title:${a.title.trim()}`;
        if (seen.has(key)) {
          removed += 1;
          continue;
        }
        seen.add(key);
        kept.push(a);
      }
      if (removed > 0) {
        db.alarms = kept;
        saveLocal(db);
      }
      return {
        action: 'query',
        message: removed > 0 ? `已为你清理今日 ${removed} 条重复日程，保留唯一项` : '今日暂无重复日程',
      };
    }

    // 2. 优先识别“提问 / 查询 / 核对”语句，绝不误触发新增
    const isQuestion =
      /[?？]$/.test(text) ||
      /(吗[？?]?$|几[次个笔点顿]|多少|有什么|有啥|查一下|看看|统计|核对一下|是不是)/.test(text);
    if (isQuestion && !/(提醒我|帮我记|记一笔)/.test(text)) {
      const todayAlarms = db.alarms.filter((a) => a.remind_at.startsWith(todayPrefix));
      if (/(吃饭|餐|早饭|午饭|晚饭|吃法)/.test(text)) {
        const mealAlarms = todayAlarms.filter(
          (a) =>
            ['meal', 'breakfast', 'lunch', 'dinner'].includes(a.task_type) ||
            Boolean(detectMealSlot(a.title, a.remind_at)),
        );
        if (mealAlarms.length === 0) {
          return { action: 'query', message: '今天目前还没有安排吃饭/做饭日程。' };
        }
        const detail = mealAlarms
          .map((a) => `${a.remind_at.slice(11, 16)} ${a.title.replace(/^开始(做)?/, '')}`)
          .join('、');
        const extra = mealAlarms.length >= 3 ? '（如有多余重复项，可输入“清理重复”一键去重）' : '';
        return {
          action: 'query',
          message: `今天共安排了 ${mealAlarms.length} 次饮食日程：${detail}${extra}`,
        };
      }
      if (/(花|赚|收入|支出|账|结余|钱)/.test(text)) {
        const todayTx = db.transactions.filter((t) => t.tx_time.startsWith(todayPrefix));
        const inc = todayTx.filter((t) => t.tx_type === 'income').reduce((s, t) => s + t.amount, 0);
        const exp = todayTx.filter((t) => t.tx_type === 'expense').reduce((s, t) => s + t.amount, 0);
        return {
          action: 'query',
          message: `今日已记 ${todayTx.length} 笔：收入 ¥${inc.toFixed(0)}，支出 ¥${exp.toFixed(0)}，结余 ¥${(inc - exp).toFixed(0)}。`,
        };
      }
      const pendingToday = todayAlarms.filter((a) => a.status === 'pending' || a.status === 'snoozed');
      let conflictCount = 0;
      for (const a of pendingToday) {
        if (this.findConflicts(a.id, a.remind_at, a.end_at || '').length > 0) conflictCount += 1;
      }
      return {
        action: 'query',
        message: `今日共 ${todayAlarms.length} 项日程（待办 ${pendingToday.length} 项${conflictCount > 0 ? `，其中 ${conflictCount} 项存在时间重叠` : '，无时间冲突'}）。`,
      };
    }

    // 3. 一键智能规划（只排尚未过点、且今日尚未排过的同类项，并严格避开冲突）
    if (/(安排|规划|一天|日常|计划)/.test(text) && !/花了?\d+/.test(text)) {
      const toIso = (d: Date) =>
        `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;

      const template: Array<[number, number, number, number, string, string, TaskType, 'income' | undefined, string | undefined]> = [
        [8, 0, 8, 30, '起床洗漱 + 喝温水', '拉开窗帘通风，开启元气一天', 'wakeup', undefined, undefined],
        [8, 30, 9, 0, '吃早饭 / 喝牛奶补能量', '简单高蛋白早餐，稳稳开启上午状态', 'breakfast', undefined, undefined],
        [9, 0, 9, 45, '打扫卫生 + 启动洗衣机', '整理卧室桌面、扫地拖地，顺手把衣服丢进洗衣机', 'chores', undefined, undefined],
        [9, 45, 10, 25, '开始：特产代销选品发圈 + 晾衣服', '发1-2款高转化特产图文，顺手把洗好的衣服晾起来', 'resale', undefined, undefined],
        [10, 30, 11, 10, '开始做午饭 + 吃饭', '错峰吃好优质蛋白+主食，避免午高峰低血糖', 'lunch', undefined, undefined],
        [11, 15, 14, 0, '开始：午高峰跑单', '专注接单，结束后直接填本时段跑单收入', 'delivery', 'income', '跑单收入'],
        [14, 0, 14, 45, '开始：特产代销核对订单发厂家', '提交一件代发订单，完成后填代销利润', 'resale', 'income', '特产代销'],
        [16, 40, 17, 20, '开始：晚高峰前顺路买菜', '按采购核对单买菜，结束后填花费并入库', 'grocery', undefined, undefined],
        [17, 30, 20, 30, '开始：晚高峰跑单', '专注晚高峰冲单，20:30 完成后填跑单收入', 'delivery', 'income', '跑单收入'],
        [20, 30, 21, 20, '开始做晚饭 + 吃饭', '结合冰箱食材15分钟做顿热饭，注意补蔬菜', 'dinner', undefined, undefined],
        [21, 30, 22, 10, '收衣服 / 清理厨房 + 全天收支核对', '洗碗擦灶台、收晾干的衣服，复盘全天成就与收支', 'chores', undefined, undefined],
        [22, 30, 23, 0, '洗漱准备睡觉休息', '放下手机早点睡，明天精神饱满', 'sleep', undefined, undefined],
      ];

      const upcomingToday = template.filter(([h, m]) => {
        const t = new Date(now);
        t.setHours(h, m, 0, 0);
        return t.getTime() > now.getTime();
      });

      const baseDate = new Date(now);
      const useTomorrow = upcomingToday.length === 0 || now.getHours() >= 21 || /(明日|明天)/.test(text);
      if (useTomorrow) baseDate.setDate(baseDate.getDate() + 1);
      const targetDayPrefix = `${baseDate.getFullYear()}-${pad(baseDate.getMonth() + 1)}-${pad(baseDate.getDate())}`;
      const picked = useTomorrow ? template : upcomingToday;

      // 统计目标日期已有的餐次与日常类别，防止同餐次/同日常重复排入
      const existingKeys = new Set<string>();
      for (const a of db.alarms) {
        if (a.remind_at.startsWith(targetDayPrefix) && a.status !== 'skipped') {
          const rk = detectRoutineKey(a.title) || detectMealSlot(a.title, a.remind_at);
          if (rk) existingKeys.add(rk.startsWith('meal:') || !rk.includes(':') ? rk : rk);
          const ms = detectMealSlot(a.title, a.remind_at);
          if (ms) existingKeys.add(`meal:${ms}`);
        }
      }

      const rec = this.getSmartGroceryRecommendation();
      const groceryChecklist = rec.checklist;
      const groceryDesc =
        groceryChecklist.length > 0 ? rec.reason : '冰箱食材与调料已齐，可顺路补充水果或鸡蛋';

      let addedCount = 0;
      let skippedCount = 0;
      for (const [h, m, eh, em, title, description, task_type, tx_type, category] of picked) {
        const rk = detectRoutineKey(title);
        if (rk && existingKeys.has(rk)) {
          skippedCount += 1;
          continue;
        }
        const t = new Date(baseDate);
        t.setHours(h, m, 0, 0);
        const et = new Date(baseDate);
        et.setHours(eh, em, 0, 0);
        const startIso = toIso(t);
        const endIso = toIso(et);

        if (this.findConflicts(null, startIso, endIso).length > 0) {
          skippedCount += 1;
          continue;
        }

        const finalDesc = task_type === 'grocery' ? groceryDesc : description;
        const subtasks: SubTask[] =
          task_type === 'grocery'
            ? groceryChecklist.map((item, idx) => ({
                id: `buy_${idx}`,
                title: item,
                done: false,
              }))
            : title.includes('核对订单发厂家')
              ? [
                  { id: 'st1', title: '导出今日客户订单与收货地址', done: false },
                  { id: 'st2', title: '发给厂家对接人确认一件代发', done: false },
                  { id: 'st3', title: '回填快递单号并记入代销利润', done: false },
                ]
              : title.includes('跑单')
                ? [
                    { id: 'st1', title: '核对本时段跑单总流水', done: false },
                    { id: 'st2', title: '记入账本并检查电瓶/油量', done: false },
                  ]
                : [];
        await this.createAlarm({
          title,
          description: finalDesc,
          task_type,
          priority: task_type === 'delivery' || task_type === 'resale' || task_type === 'bill' ? 'high' : 'medium',
          subtasks,
          remind_at: startIso,
          end_at: endIso,
          tx_type,
          category,
        });
        if (rk) existingKeys.add(rk);
        addedCount += 1;
      }
      if (addedCount === 0) {
        return {
          action: 'plan_day',
          message: `当前时段已有同类安排或存在时间冲突（已自动过滤 ${skippedCount} 项），未重复新增`,
        };
      }
      return {
        action: 'plan_day',
        message: useTomorrow
          ? `今日时段已过，已为你排好明日 ${addedCount} 项日常！`
          : skippedCount > 0
            ? `已智能补全 ${addedCount} 项空闲时段（自动跳过 ${skippedCount} 项重复或冲突）`
            : `已为你排好今日剩余 ${addedCount} 项完整起居与工作日常！`,
      };
    }

    // 4. 单条日程指令（细分 10 大任务类型并按餐次与时间冲突防重）
    if (/(提醒|闹铃|闹钟|起床|睡觉|休息|晚安|买菜|吃饭|早饭|午饭|晚饭|早餐|午餐|晚餐|跑单|代销|打扫|洗衣|还款)/.test(text) && !/(花了|消费|支出|付了)/.test(text)) {
      const task_type: TaskType = inferTaskTypeFromText(text);
      const target = new Date(Date.now() + 30 * 60000);
      const m = text.match(/(\d{1,2})[点:：](\d{1,2})?/);
      if (m) {
        target.setHours(Math.min(23, Number(m[1])), m[2] ? Math.min(59, Number(m[2])) : 0, 0, 0);
        if (target.getTime() <= Date.now()) target.setDate(target.getDate() + 1);
      }
      const remindAt = new Date(target.getTime() - target.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 19);
      const dayKey = remindAt.slice(0, 10);
      const newSlot = detectMealSlot(text, remindAt);
      if (newSlot) {
        const dup = db.alarms.find(
          (a) =>
            a.remind_at.startsWith(dayKey) &&
            a.status !== 'skipped' &&
            detectMealSlot(a.title, a.remind_at) === newSlot,
        );
        if (dup) {
          return {
            action: 'query',
            message: `当天 ${dup.remind_at.slice(11, 16)} 已有「${dup.title}」，已为你跳过重复添加。`,
          };
        }
      }
      const conflicts = this.findConflicts(null, remindAt, '');
      if (conflicts.length > 0) {
        return {
          action: 'query',
          message: `该时间与「${conflicts[0].title}」(${conflicts[0].remind_at.slice(11, 16)}) 冲突，请换个时间或点击「+ 新增日程」调整。`,
        };
      }
      await this.createAlarm({ title: text, description: '由智能指令创建', task_type, remind_at: remindAt });
      return { action: 'create_alarm', message: `已添加日程：${text}` };
    }

    const tx = await this.quickTransaction(text);
    return { action: 'transaction', message: `已记账：${tx.category} ¥${tx.amount}（${tx.account}）` };
  },
};

export interface AiProposalAlarm {
  selected: boolean;
  title: string;
  description: string;
  task_type: TaskType;
  remind_at: string;
  end_at: string;
  conflictTitle?: string;
}

export interface AiProposalTx {
  selected: boolean;
  tx_type: 'expense' | 'income';
  amount: number;
  category: string;
  account: string;
  note: string;
  counterparty?: string;
  settlement_status?: SettlementStatus;
  related_title?: string;
}

export interface AiProposalDelete {
  selected: boolean;
  id: number;
  title: string;
  remind_at: string;
}

export interface AiProposal {
  kind: 'reply' | 'actions';
  source: 'deepseek' | 'local';
  summary: string;
  alarms: AiProposalAlarm[];
  transactions: AiProposalTx[];
  deletes: AiProposalDelete[];
}

export async function previewAiCommand(
  rawText: string,
  history: Array<{ role: 'user' | 'assistant'; text: string }> = [],
): Promise<AiProposal> {
  const text = rawText.trim();
  if (!text) {
    return { kind: 'reply', source: 'local', summary: '请输入指令或问题', alarms: [], transactions: [], deletes: [] };
  }

  const db = loadLocal();
  const pad = (n: number) => String(n).padStart(2, '0');
  const now = new Date();
  const todayPrefix = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

  // 1. 仅在「前期·在线智能」模式尝试 DeepSeek / 大模型 Agent（同时带入已沉淀习惯库）
  if (getRunMode() === 'online_ai') {
    try {
      const llmCfg = await getLlmConfig();
      if (llmCfg.apiKey) {
        const todayAlarms = db.alarms
          .filter((a) => a.remind_at.startsWith(todayPrefix))
          .map((a) => ({
            id: a.id,
            title: a.title,
            type: a.task_type,
            start: a.remind_at,
            end: a.end_at || '',
            status: a.status,
          }));
        const todayTx = db.transactions.filter((t) => t.tx_time.startsWith(todayPrefix));
        const pantrySummary = db.pantry.map((p) => `${p.name}(${p.quantity})`).join('、') || '空';
        const nutToday = await store.getNutritionToday();
        const waterMl = store.getWaterToday();
        const mealLogsSummary = nutToday.logs.map((l) => `${l.meal_slot}:${l.dish_name}(${l.calories}kcal)`).join('、') || '今日暂无饮食记录';
        const recentHistory = history
          .slice(-6)
          .map((m) => `${m.role === 'user' ? '用户' : '助手'}: ${m.text}`)
          .join('\n');
        const topRules = (db.learnedRules || []).slice(0, 20).map((r) => ({
          kw: r.keyword,
          type: r.tx_type,
          cat: r.category,
          acc: r.account,
          cp: r.counterparty || '',
        }));
        const systemPrompt =
          '你是「小满生活」App 的个人智能 Agent。只输出严格合法的 JSON（不要 markdown 代码块）。\n' +
          'JSON 结构：\n' +
          '{\n' +
          '  "kind": "reply" 或 "actions",\n' +
          '  "summary": "简明中文说明（如回答问题或概括即将执行的操作）",\n' +
          '  "alarms": [{"title":"","description":"","task_type":"wakeup|sleep|breakfast|lunch|dinner|delivery|resale|grocery|chores|general","remind_at":"YYYY-MM-DDTHH:mm:00","end_at":"YYYY-MM-DDTHH:mm:00"}],\n' +
          '  "transactions": [{"tx_type":"expense|income","amount":数字,"category":"餐饮|买菜|跑单收入|跑单成本|特产代销|其他","account":"微信|支付宝|信用卡|银行卡","note":"","counterparty":"往来对象如跑单平台/特产客户/特产厂家/菜市场/超市/外卖平台/家人/朋友","settlement_status":"settled|receivable|payable","related_title":"关联日程名可选"}],\n' +
          '  "deleteIds": [数字id]\n' +
          '}\n' +
          '规则：\n' +
          '- 若用户在提问、核对、查询或要求推荐菜单（如“吃什么/推荐菜单”），kind 设为 "reply"，结合今日饮食记录、营养目标缺口和冰箱库存直接给出具体回答，alarms/transactions/deleteIds 留空。\n' +
          '- 若用户在安排任务或记账，kind 设为 "actions"，拆解出对应的 alarms / transactions / deleteIds 供用户弹窗确认；尽量避开已有未完成日程时间冲突与同餐次重复。\n' +
          '- 记账时优先参考用户已沉淀的个人习惯规则（keyword -> cat/acc/counterparty）。';
        const userPrompt =
          `当前时间：${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}\n` +
          `今日日程(${todayAlarms.length}项)：${JSON.stringify(todayAlarms)}\n` +
          `今日收支(${todayTx.length}笔)：${JSON.stringify(todayTx.map((t) => ({ type: t.tx_type, amount: t.amount, cat: t.category, cp: t.counterparty || '', status: t.settlement_status || 'settled', note: t.note })))}\n` +
          `健康目标与今日营养：目标热量 ${nutToday.targets.calories}kcal(已吃${nutToday.totals.calories}kcal/剩${nutToday.recommendations.calories_remaining}kcal)，蛋白 ${nutToday.totals.protein_g}/${nutToday.targets.protein_g}g，蔬菜 ${nutToday.totals.veggies_g}/${nutToday.targets.veggies_g}g，饮水 ${waterMl}ml\n` +
          `今日饮食记录：${mealLogsSummary}\n` +
          `已沉淀个人习惯规则(${topRules.length}条)：${JSON.stringify(topRules)}\n` +
          `冰箱库存：${pantrySummary}\n` +
          (recentHistory ? `最近对话上下文：\n${recentHistory}\n` : '') +
          `用户输入：${text}`;

        const aiRes = await callLlmAgent({ systemPrompt, userPrompt });
        if (aiRes.ok && aiRes.content) {
          const rawJson = aiRes.content
            .trim()
            .replace(/^```(?:json)?/i, '')
            .replace(/```$/i, '')
            .trim();
          const parsed = JSON.parse(rawJson) as {
            kind?: 'reply' | 'actions';
            summary?: string;
            alarms?: Array<{
              title: string;
              description?: string;
              task_type?: TaskType;
              remind_at: string;
              end_at?: string;
            }>;
            transactions?: Array<{
              tx_type?: 'expense' | 'income';
              amount: number;
              category?: string;
              account?: string;
              note?: string;
              counterparty?: string;
              settlement_status?: SettlementStatus;
              related_title?: string;
            }>;
            deleteIds?: number[];
          };

          const alarms: AiProposalAlarm[] = Array.isArray(parsed.alarms)
            ? parsed.alarms
                .filter((a) => a && a.title && a.remind_at)
                .map((a) => {
                  const endAt =
                    a.end_at ||
                    (() => {
                      const d = new Date(a.remind_at);
                      if (Number.isNaN(d.getTime())) return a.remind_at;
                      const e = new Date(d.getTime() + 30 * 60000);
                      return `${e.getFullYear()}-${pad(e.getMonth() + 1)}-${pad(e.getDate())}T${pad(e.getHours())}:${pad(e.getMinutes())}:00`;
                    })();
                  const conflicts = store.findConflicts(null, a.remind_at, endAt);
                  return {
                    selected: true,
                    title: a.title,
                    description: a.description || '由 DeepSeek Agent 规划',
                    task_type: a.task_type || 'general',
                    remind_at: a.remind_at,
                    end_at: endAt,
                    conflictTitle: conflicts[0]?.title,
                  };
                })
            : [];

          const transactions: AiProposalTx[] = Array.isArray(parsed.transactions)
            ? parsed.transactions
                .filter((t) => t && Number(t.amount) > 0)
                .map((t) => {
                  const cat = t.category || '其他';
                  const noteStr = t.note || text;
                  return {
                    selected: true,
                    tx_type: t.tx_type === 'income' ? 'income' : 'expense',
                    amount: Number(t.amount),
                    category: cat,
                    account: t.account || '微信',
                    note: noteStr,
                    counterparty: t.counterparty || inferCounterparty(cat, noteStr),
                    settlement_status:
                      t.settlement_status === 'receivable' || t.settlement_status === 'payable'
                        ? t.settlement_status
                        : 'settled',
                    related_title: t.related_title || '',
                  };
                })
            : [];

          const deleteSet = new Set((parsed.deleteIds || []).map((n) => Number(n)));
          const deletes: AiProposalDelete[] = db.alarms
            .filter((a) => deleteSet.has(a.id))
            .map((a) => ({
              selected: true,
              id: a.id,
              title: a.title,
              remind_at: a.remind_at,
            }));

          if (parsed.kind === 'reply' && alarms.length === 0 && transactions.length === 0 && deletes.length === 0) {
            return {
              kind: 'reply',
              source: 'deepseek',
              summary: parsed.summary || '已完成查询',
              alarms: [],
              transactions: [],
              deletes: [],
            };
          }

          if (alarms.length > 0 || transactions.length > 0 || deletes.length > 0) {
            return {
              kind: 'actions',
              source: 'deepseek',
              summary: parsed.summary || `DeepSeek Agent 为你整理了以下待确认操作：`,
              alarms,
              transactions,
              deletes,
            };
          }
        }
      }
    } catch {
      // DeepSeek 超时或解析失败时平滑回退本地预览
    }
  }

  // 2. 本地智能引擎预览（问句直接回答，操作生成待确认提案）
  if (/(推荐菜单|吃什么|吃啥|做啥菜|点什么外卖)/.test(text)) {
    const nut = await store.getNutritionToday();
    const eaten = nut.logs.length > 0 ? nut.logs.map((l) => `${l.meal_slot}吃了${l.dish_name}`).join('、') : '今日尚未记录饮食';
    const homeTop = nut.recommendations.home_options[0];
    const takeoutTop = nut.recommendations.takeout_options[0];
    const recPart = homeTop
      ? `冰箱可做「${homeTop.dish_name}」`
      : takeoutTop
        ? `冰箱暂无主料，推荐性价比外卖「${takeoutTop.dish_name}」(约¥${takeoutTop.est_cost})`
        : '建议去「我的冰箱」看看菜谱';
    return {
      kind: 'reply',
      source: 'local',
      summary: `${eaten}（今日已摄入 ${nut.totals.calories} kcal，剩余空间 ${nut.recommendations.calories_remaining} kcal）。${recPart}。`,
      alarms: [],
      transactions: [],
      deletes: [],
    };
  }

  const isQuestion =
    /[?？]$/.test(text) ||
    /(吗[？?]?$|几[次个笔点顿]|多少|有什么|有啥|查一下|看看|统计|核对一下|是不是)/.test(text);
  if (isQuestion || /(去重|清理重复|合并重复)/.test(text)) {
    const res = await store.runAiCommand(text);
    return { kind: 'reply', source: 'local', summary: res.message, alarms: [], transactions: [], deletes: [] };
  }

  // 尝试匹配单个/多个带时间或“提醒/买菜/吃饭/跑单/代销/打扫/起床”等本地提案
  if (/(安排|规划|一天|日常|计划)/.test(text) && !/花了?\d+/.test(text)) {
    const res = await store.runAiCommand(text);
    return { kind: 'reply', source: 'local', summary: res.message, alarms: [], transactions: [], deletes: [] };
  }

  const isExpenseOrIncome =
    /(花了|消费|支出|付了|赚了|收入|入账|收款|买菜花了|欠我|我欠|待收|待付|垫付)/.test(text) ||
    (/^\D*\d+(?:\.\d{1,2})?\D*$/.test(text) && !/(点|分|提醒|闹钟|闹铃|吃饭|买菜|跑单|开会|起床)/.test(text));
  if (isExpenseOrIncome) {
    const match = text.match(/(\d+(?:\.\d{1,2})?)/);
    if (match) {
      const amount = Number(match[1]);
      const matchedRule = matchLearnedTxRule(db.learnedRules || [], text);
      const isIncome = matchedRule?.tx_type
        ? matchedRule.tx_type === 'income'
        : /(工资|收入|报销|赚了|收款|奖金|跑单|代销|代发|利润|佣金|欠我|待收)/.test(text) &&
          !/(加油|充电|花了|支出|成本|买|我欠|待付)/.test(text);
      const account = text.includes('支付宝')
        ? '支付宝'
        : text.includes('信用卡')
          ? '信用卡'
          : text.includes('银行卡')
            ? '银行卡'
            : matchedRule?.account || '微信';
      const category =
        matchedRule?.category ||
        (isIncome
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
                  : '其他');
      const settlement_status: SettlementStatus = /(欠我|待收|赊账|垫付)/.test(text)
        ? 'receivable'
        : /(我欠|待付|赊购|未付)/.test(text)
          ? 'payable'
          : 'settled';
      const counterparty = matchedRule?.counterparty || inferCounterparty(category, text);
      return {
        kind: 'actions',
        source: 'local',
        summary: matchedRule
          ? `已命中本地沉淀习惯「${matchedRule.keyword}」（纯离线零费用），请核对后确认：`
          : '识别到一笔记账操作，请核对后确认记入账本：',
        alarms: [],
        transactions: [
          {
            selected: true,
            tx_type: isIncome ? 'income' : 'expense',
            amount,
            category,
            account,
            note: text,
            counterparty,
            settlement_status,
          },
        ],
        deletes: [],
      };
    }
  }

  // 通用单条日程提案（支持 “16点半买菜”、“明天9点半发圈”、“提醒我洗衣服” 等，精确匹配细分类型）
  const task_type: TaskType = inferTaskTypeFromText(text);
  const target = new Date(Date.now() + 30 * 60000);
  const m = text.match(/(\d{1,2})\s*[点:：]\s*(\d{1,2}|半)?/);
  if (m) {
    let hh = Math.min(23, Number(m[1]));
    if (/(下午|晚上|傍晚)/.test(text) && hh < 12) hh += 12;
    const mm = m[2] === '半' ? 30 : m[2] ? Math.min(59, Number(m[2])) : 0;
    target.setHours(hh, mm, 0, 0);
    if (target.getTime() <= Date.now() || text.includes('明天')) {
      target.setDate(target.getDate() + 1);
    }
  }
  const endD = new Date(target.getTime() + 45 * 60000);
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
  const remindAt = fmt(target);
  const endAt = fmt(endD);
  const conflicts = store.findConflicts(null, remindAt, endAt);
  return {
    kind: 'actions',
    source: 'local',
    summary: '已根据你的描述生成日程提案，确认后将写入时间轴并设置闹钟：',
    alarms: [
      {
        selected: true,
        title: text.replace(/^(提醒我|帮我加个?|新增|安排)\s*/, '').trim() || text,
        description: '由智能助手根据指令创建',
        task_type,
        remind_at: remindAt,
        end_at: endAt,
        conflictTitle: conflicts[0]?.title,
      },
    ],
    transactions: [],
    deletes: [],
  };
}

export async function applyAiProposal(proposal: AiProposal): Promise<string> {
  let addedAlarms = 0;
  let addedTx = 0;
  let deleted = 0;

  const delIds = proposal.deletes.filter((d) => d.selected).map((d) => d.id);
  if (delIds.length > 0) {
    const db = loadLocal();
    const delSet = new Set(delIds);
    db.alarms = db.alarms.filter((a) => !delSet.has(a.id));
    saveLocal(db);
    deleted = delIds.length;
  }

  for (const a of proposal.alarms) {
    if (!a.selected || !a.title.trim()) continue;
    await store.createAlarm({
      title: a.title.trim(),
      description: a.description,
      task_type: a.task_type,
      remind_at: a.remind_at,
      end_at: a.end_at,
    });
    addedAlarms += 1;
  }

  for (const t of proposal.transactions) {
    if (!t.selected || !t.amount || t.amount <= 0) continue;
    await store.createTransaction({
      tx_type: t.tx_type,
      amount: t.amount,
      category: t.category,
      account: t.account,
      note: t.note,
      counterparty: t.counterparty,
      settlement_status: t.settlement_status,
      related_title: t.related_title,
    });
    addedTx += 1;
  }

  const parts: string[] = [];
  if (addedAlarms > 0) parts.push(`新增 ${addedAlarms} 项日程`);
  if (addedTx > 0) parts.push(`记入 ${addedTx} 笔账单`);
  if (deleted > 0) parts.push(`清理 ${deleted} 项日程`);
  return parts.length > 0 ? `已确认执行：${parts.join('、')}` : '未勾选任何操作';
}

/**
 * 解析豆果美食或任意菜谱网页链接，自动提取菜名、食材配比、步骤并预估营养成分。
 */
export async function analyzeRecipeUrl(
  url: string,
): Promise<{ ok: boolean; recipe?: RichMealOption; message: string }> {
  const page = await fetchWebPageText(url.trim());
  if (!page.ok || !page.text) {
    return { ok: false, message: page.message || '未能读取该菜谱页面内容' };
  }

  const pageTitle = (page.title || '').replace(/[_|\-—].*$/, '').trim() || '自定义导入菜谱';

  // 若处于「前期·在线智能」且已配 DeepSeek Key，优先由大模型精准结构化提取
  if (getRunMode() === 'online_ai') {
    try {
      const cfg = await getLlmConfig();
      if (cfg.apiKey) {
        const systemPrompt =
          '你是专业营养与菜谱解析助手。请根据提供的菜谱网页文本，输出严格合法的 JSON（不要 markdown 代码块）：\n' +
          '{"dish_name":"","cook_minutes":20,"cookware":["炒锅"],"tips":"","ingredients_detail":[{"name":"","amount":"150g","group":"主料|调料"}],"rich_steps":[{"title":"步骤1","detail":""}],"calories":500,"protein_g":25,"carbs_g":45,"fat_g":18,"veggies_g":150,"est_cost":15}';
        const aiRes = await callLlmAgent({
          systemPrompt,
          userPrompt: `网页标题：${pageTitle}\n网页正文摘要：\n${page.text.slice(0, 3200)}`,
        });
        if (aiRes.ok && aiRes.content) {
          const clean = aiRes.content.trim().replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
          const p = JSON.parse(clean) as Partial<RichMealOption>;
          if (p.dish_name && Array.isArray(p.ingredients_detail) && p.ingredients_detail.length > 0) {
            return {
              ok: true,
              message: '已通过 DeepSeek 精准解析豆果菜谱与营养预估',
              recipe: {
                dish_name: p.dish_name,
                mode: 'home',
                focus: 'balanced',
                difficulty: '豆果导入',
                cook_minutes: Number(p.cook_minutes) || 20,
                cookware: Array.isArray(p.cookware) && p.cookware.length > 0 ? p.cookware : ['炒锅'],
                reason: `来自菜谱链接导入`,
                tips: p.tips || '按个人口味微调咸淡与油量',
                ingredients_detail: p.ingredients_detail,
                rich_steps:
                  Array.isArray(p.rich_steps) && p.rich_steps.length > 0
                    ? p.rich_steps
                    : [{ title: '制作步骤', detail: page.text.slice(0, 220) }],
                calories: Math.round(Number(p.calories) || 480),
                protein_g: Number(p.protein_g) || 22,
                carbs_g: Number(p.carbs_g) || 40,
                fat_g: Number(p.fat_g) || 16,
                veggies_g: Math.round(Number(p.veggies_g) || 150),
                est_cost: Math.round(Number(p.est_cost) || 15),
                isCustom: true,
              },
            };
          }
        }
      }
    } catch {
      // 回退本地正则解析
    }
  }

  // 单机/无 Key 兜底：本地正则提取配料克数与步骤并估算营养
  const ingList: Array<{ name: string; amount: string; group: '主料' | '调料' }> = [];
  const ingForEst: Array<{ name: string; grams: number }> = [];
  const reg = /([\u4e00-\u9fa5]{1,8})\s*[:：]?\s*(\d{1,4})\s*(g|克|ml|毫升|个|根|勺)/gi;
  const seen = new Set<string>();
  for (const m of page.text.matchAll(reg)) {
    const name = m[1].trim();
    const num = Number(m[2]);
    const unit = m[3];
    if (seen.has(name) || /(步骤|分钟|收藏|点赞|浏览|评论)/.test(name)) continue;
    seen.add(name);
    const isSeas = /(盐|油|生抽|老抽|醋|糖|料酒|蒜|姜|葱|胡椒|鸡精)/.test(name);
    ingList.push({ name, amount: `${num}${unit}`, group: isSeas ? '调料' : '主料' });
    const grams = unit === '个' ? num * 55 : unit === '根' ? num * 80 : unit === '勺' ? num * 12 : num;
    ingForEst.push({ name, grams });
    if (ingList.length >= 12) break;
  }

  const est = estimateNutritionFromIngredients(
    ingForEst.length > 0 ? ingForEst : [{ name: pageTitle, grams: 250 }],
  );

  return {
    ok: true,
    message: '已抓取网页并按配料估算营养，请核对后保存',
    recipe: {
      dish_name: pageTitle,
      mode: 'home',
      focus: 'balanced',
      difficulty: '链接导入',
      cook_minutes: 20,
      cookware: ['炒锅'],
      reason: '从外部菜谱链接导入',
      tips: '可在下方自由调整食材克数，系统会自动重算营养',
      ingredients_detail:
        ingList.length > 0 ? ingList : [{ name: pageTitle, amount: '250g', group: '主料' }],
      rich_steps: [{ title: '参考做法摘要', detail: page.text.slice(0, 360) }],
      calories: est.calories || 420,
      protein_g: est.protein_g || 18,
      carbs_g: est.carbs_g || 38,
      fat_g: est.fat_g || 15,
      veggies_g: est.veggies_g || 120,
      est_cost: 15,
      isCustom: true,
    },
  };
}

/**
 * 智能解析任务结束补填的一句话（支持同时拆出收入与支出，例如："跑了18单赚了165，充电花了12"）。
 */
export function parseWrapUpSmartText(
  raw: string,
  defaultType: 'income' | 'expense' = 'expense',
): { income: number; expense: number; orders?: number; note: string } {
  const text = raw.trim();
  if (!text) return { income: 0, expense: 0, note: '' };

  let income = 0;
  let expense = 0;

  // 匹配收入关键词后的金额
  const incMatches = text.matchAll(/(?:赚了?|收了?|收入|入账|卖了?|跑单得|代销收)\s*[¥￥]?\s*(\d+(?:\.\d+)?)/g);
  for (const m of incMatches) {
    income += Number(m[1] || 0);
  }

  // 匹配支出关键词后的金额
  const expMatches = text.matchAll(/(?:花了?|支出?|付了?|成本|电费|油费|快递|买水|吃饭|扣款)\s*[¥￥]?\s*(\d+(?:\.\d+)?)/g);
  for (const m of expMatches) {
    expense += Number(m[1] || 0);
  }

  // 若只输了一个纯数字且未匹配关键词，按任务默认方向归类
  if (income === 0 && expense === 0) {
    const pureNum = text.match(/(\d+(?:\.\d+)?)/);
    if (pureNum) {
      const val = Number(pureNum[1]);
      if (defaultType === 'income') income = val;
      else expense = val;
    }
  }

  const orderMatch = text.match(/(\d+)\s*单/);
  const orders = orderMatch ? Number(orderMatch[1]) : undefined;

  return { income, expense, orders, note: text };
}
