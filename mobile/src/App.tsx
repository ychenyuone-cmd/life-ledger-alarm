import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  Apple,
  BellRing,
  CalendarClock,
  CheckCircle2,
  ChefHat,
  Moon,
  PieChart,
  Plus,
  Receipt,
  Send,
  Settings,
  ShoppingBasket,
  Sparkles,
  Sun,
  Trash2,
  Utensils,
  Wallet,
} from 'lucide-react';
import {
  getApiBase,
  setApiBase,
  type AlarmFeedback,
  type AlarmItem,
  type LedgerSummary,
  type MealOption,
  type NutritionToday,
  type PantryItem,
  type SettlementStatus,
  type TaskType,
  type Transaction,
  type UserProfile,
} from './api';
import {
  analyzeRecipeUrl,
  applyAiProposal,
  exportLocalBackup,
  getRunMode,
  importLocalBackup,
  inferTaskTypeFromText,
  parseWrapUpSmartText,
  previewAiCommand,
  pullSnapshotFromPc,
  pushSnapshotToPc,
  restoreFromNativeVaultIfEmpty,
  setRunMode,
  store,
  syncSettingsSnapshot,
  testPcConnection,
  type AchievementStats,
  type AiProposal,
  type AppRunMode,
  type DailyBrief,
  type LearnedRule,
} from './storage';
import { COMMON_FOOD_NUTRITION, estimateNutritionFromIngredients } from './recipes';
import {
  addApkDownloadProgressListener,
  callLlmAgent,
  checkRemoteVersionJson,
  consumePendingAlarmAction,
  downloadAndInstallApk,
  getAlarmPermissionStatus,
  getCachedUpdateApk,
  getCategoryRingtones,
  getLlmConfig,
  getRingtoneSettings,
  getScheduledAlarmsInfo,
  getWebDavConfig,
  installCachedApk,
  listAvailableRingtones,
  openExternalUrl,
  pickAlarmRingtone,
  previewRingtoneItem,
  requestAlarmPermissions,
  requestOrOpenAlarmPermission,
  runWebDavSync,
  saveLlmConfig,
  saveSelectedRingtone,
  saveWebDavConfig,
  scheduleTestAlarm5Sec,
  setAlarmVibrate,
  setCategoryRingtone,
  setupNativeNotifications,
  startRingtone,
  stopPreviewRingtone,
  stopRingtone,
  syncNativeAlarms,
  type AlarmPermissionKey,
  type AlarmPermissionStatus,
  type RingtoneItem,
  type ScheduledAlarmGuardInfo,
} from './notifications';

const COMMON_GROCERIES = ['羊腿肉', '牛腩', '土豆', '番茄', '大葱', '大白菜', '洋葱', '青椒', '鸡蛋', '黄瓜', '莜面'];
const EXPENSE_CATEGORIES = ['买菜', '餐饮', '跑单成本', '交通', '购物', '住房', '还款'];
const INCOME_CATEGORIES = ['跑单收入', '特产代销', '工资', '奖金', '报销', '其他'];
const ACCOUNTS = ['微信', '支付宝', '信用卡', '银行卡'];
const DEFAULT_COUNTERPARTIES = ['跑单平台', '特产客户', '特产厂家', '菜市场/超市', '外卖平台', '家人/朋友'];
const CHART_COLORS = ['#2563eb', '#059669', '#ea580c', '#8b5cf6', '#ec4899', '#64748b'];
const APP_VERSION = 'v2.6.0';
const APK_DIRECT_URL =
  'https://github.com/ychenyuone-cmd/life-ledger-alarm/releases/download/latest/life-ledger-latest.apk';

type TabKey = 'timeline' | 'nutrition' | 'ledger' | 'settings';
type TimelineFilter = 'today' | 'tomorrow' | 'all';

const SCENE_META: Record<TaskType, { label: string; cls: string }> = {
  wakeup: { label: '🌅 起床闹铃', cls: 'tag-wakeup' },
  sleep: { label: '🌙 睡觉闹铃', cls: 'tag-sleep' },
  breakfast: { label: '🥣 早饭提醒', cls: 'tag-breakfast' },
  lunch: { label: '🍱 午饭提醒', cls: 'tag-lunch' },
  dinner: { label: '🍲 晚饭提醒', cls: 'tag-dinner' },
  delivery: { label: '🛵 跑单提醒', cls: 'tag-delivery' },
  resale: { label: '📦 代销提醒', cls: 'tag-resale' },
  grocery: { label: '🥬 买菜采购', cls: 'tag-grocery' },
  chores: { label: '🧹 家务打理', cls: 'tag-chores' },
  meal: { label: '🍽️ 膳食提醒', cls: 'tag-meal' },
  bill: { label: '💰 收支账单', cls: 'tag-bill' },
  general: { label: '📌 日常安排', cls: 'tag-general' },
};

const FINE_TASK_TYPES: Array<[TaskType, string, string]> = [
  ['wakeup', '起床闹铃', '🌅'],
  ['sleep', '睡觉闹铃', '🌙'],
  ['breakfast', '早饭提醒', '🥣'],
  ['lunch', '午饭提醒', '🍱'],
  ['dinner', '晚饭提醒', '🍲'],
  ['delivery', '跑单提醒', '🛵'],
  ['resale', '特产代销', '📦'],
  ['grocery', '买菜采购', '🥬'],
  ['chores', '家务洗衣', '🧹'],
  ['general', '日常事项', '📌'],
];

const FEEDBACK_TAGS_BY_TYPE: Record<string, string[]> = {
  wakeup: ['准时起床', '精神饱满', '有点赖床', '先喝了温水'],
  sleep: ['按时入睡', '放下手机', '今天充实', '略微熬夜'],
  chores: ['干净整洁', '按时完成', '顺手收纳', '明天继续'],
  general: ['顺利完成', '效率很高', '比预期快', '待继续跟进'],
};

interface AppDialogState {
  mode: 'confirm' | 'prompt';
  title: string;
  message?: string;
  placeholder?: string;
  defaultValue?: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
  inputType?: 'text' | 'number' | 'password';
  onConfirm: (val: string) => void;
}

function offsetLocalIso(minutesLater: number): string {
  const d = new Date(Date.now() + minutesLater * 60000);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function targetHourIso(hour: number, minute = 0): string {
  const d = new Date();
  d.setHours(hour, minute, 0, 0);
  if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export default function App() {
  const [tab, setTab] = useState<TabKey>('timeline');
  const [timelineFilter, setTimelineFilter] = useState<TimelineFilter>('today');
  const [showFinished, setShowFinished] = useState(false);
  const [showAdvancedConn, setShowAdvancedConn] = useState(false);
  const [defaultSnooze, setDefaultSnooze] = useState<number>(() =>
    Number(localStorage.getItem('lifeledger_default_snooze') || 10),
  );
  const [runMode, setRunModeState] = useState<AppRunMode>(getRunMode());
  const [dark, setDark] = useState<boolean>(() => localStorage.getItem('lifeledger_dark') === '1');
  const [summary, setSummary] = useState<LedgerSummary | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [alarms, setAlarms] = useState<AlarmItem[]>([]);
  const [nutrition, setNutrition] = useState<NutritionToday | null>(null);
  const [pantry, setPantry] = useState<PantryItem[]>([]);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [dailyBrief, setDailyBrief] = useState<DailyBrief | null>(null);
  const [ringingAlarm, setRingingAlarm] = useState<AlarmItem | null>(null);
  const [dismissedIds, setDismissedIds] = useState<number[]>([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [toastMsg, setToastMsg] = useState('');
  const [permStatus, setPermStatus] = useState<AlarmPermissionStatus | null>(null);
  const [ringtoneName, setRingtoneName] = useState('系统默认闹钟铃声');
  const [ringtoneUri, setRingtoneUri] = useState('');
  const [ringtoneVibrate, setRingtoneVibrate] = useState(true);
  const [showRingtoneModal, setShowRingtoneModal] = useState(false);
  const [ringtoneList, setRingtoneList] = useState<RingtoneItem[]>([]);
  const [ringtoneHasNative, setRingtoneHasNative] = useState(true);
  const [catRingtones, setCatRingtones] = useState<Record<string, { uri: string; name: string }>>({});
  const [showCatRingtoneList, setShowCatRingtoneList] = useState(false);
  const [ringtoneTargetType, setRingtoneTargetType] = useState<string>('');
  const [appDialog, setAppDialog] = useState<AppDialogState | null>(null);
  const [appDialogInput, setAppDialogInput] = useState('');
  const [feedbackModalAlarm, setFeedbackModalAlarm] = useState<AlarmItem | null>(null);
  const [feedbackRating, setFeedbackRating] = useState<number>(5);
  const [feedbackTags, setFeedbackTags] = useState<string[]>([]);
  const [feedbackNote, setFeedbackNote] = useState('');
  const [wrapUpRating, setWrapUpRating] = useState<number>(5);
  const [showAchievementModal, setShowAchievementModal] = useState(false);
  const [guardInfo, setGuardInfo] = useState<ScheduledAlarmGuardInfo>({ count: 0 });
  const [waterMl, setWaterMl] = useState(() => store.getWaterToday());
  const [weightLogs, setWeightLogs] = useState(() => store.listWeightLogs());
  const [timelineCategory, setTimelineCategory] = useState<'all' | 'routine' | 'work' | 'food'>('all');
  const [healthSubTab, setHealthSubTab] = useState<'body' | 'fridge'>('body');
  const [txFilterType, setTxFilterType] = useState<'all' | 'income' | 'expense'>('all');
  const [txFilterCat, setTxFilterCat] = useState<string>('all');
  const [txFilterCounterparty, setTxFilterCounterparty] = useState<string>('all');
  const [txFilterSettlement, setTxFilterSettlement] = useState<'all' | 'unsettled'>('all');
  const [txSearch, setTxSearch] = useState('');
  const [chartMode, setChartMode] = useState<'expense' | 'income'>('expense');
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [editTxType, setEditTxType] = useState<'expense' | 'income'>('expense');
  const [editTxAmount, setEditTxAmount] = useState('');
  const [editTxCategory, setEditTxCategory] = useState('');
  const [editTxAccount, setEditTxAccount] = useState('微信');
  const [editTxNote, setEditTxNote] = useState('');
  const [editTxCounterparty, setEditTxCounterparty] = useState('');
  const [editTxSettlement, setEditTxSettlement] = useState<SettlementStatus>('settled');
  const [editTxRelatedTitle, setEditTxRelatedTitle] = useState('');
  const [learnedRules, setLearnedRules] = useState<LearnedRule[]>([]);
  const [showRulesList, setShowRulesList] = useState(false);
  const [pcSyncBusy, setPcSyncBusy] = useState(false);
  const [pinCode, setPinCode] = useState<string>(() => localStorage.getItem('lifeledger_pin_code') || '');
  const [pinLocked, setPinLocked] = useState<boolean>(() => Boolean(localStorage.getItem('lifeledger_pin_code')));
  const [pinInput, setPinInput] = useState('');
  const [updateState, setUpdateState] = useState<'idle' | 'checking' | 'available' | 'latest' | 'error'>('idle');
  const [remoteVer, setRemoteVer] = useState<{
    webVersion: string;
    apkVersion: string;
    apkUrl: string;
    notes: string;
  } | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<{
    active: boolean;
    percent: number;
    downloadedMB: string;
    totalMB: string;
  } | null>(null);
  const [cachedApk, setCachedApk] = useState<{
    exists: boolean;
    sizeMB: string;
    updatedAt: string;
  } | null>(null);

  const [quickText, setQuickText] = useState('');
  const [expandedRecipe, setExpandedRecipe] = useState<string | null>(null);

  const [showAddAlarm, setShowAddAlarm] = useState(false);
  const [showAddTx, setShowAddTx] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [groceryModalAlarm, setGroceryModalAlarm] = useState<AlarmItem | null>(null);
  const [mealModalAlarm, setMealModalAlarm] = useState<AlarmItem | null>(null);
  const [adjustModalAlarm, setAdjustModalAlarm] = useState<AlarmItem | null>(null);
  const [adjustTitle, setAdjustTitle] = useState('');
  const [adjustDesc, setAdjustDesc] = useState('');
  const [adjustTime, setAdjustTime] = useState('');
  const [adjustEndTime, setAdjustEndTime] = useState('');
  const [adjustRemind, setAdjustRemind] = useState(true);
  const [wrapUpModalAlarm, setWrapUpModalAlarm] = useState<AlarmItem | null>(null);
  const [wrapUpSmartInput, setWrapUpSmartInput] = useState('');
  const [wrapUpIncome, setWrapUpIncome] = useState('');
  const [wrapUpExpense, setWrapUpExpense] = useState('');
  const [wrapUpNote, setWrapUpNote] = useState('');
  const [adjustLead, setAdjustLead] = useState(0);
  const [conflictAction, setConflictAction] = useState<'shift_conflict' | 'cancel_conflict'>('shift_conflict');
  const [newSubtaskInput, setNewSubtaskInput] = useState('');

  const [groceryPicked, setGroceryPicked] = useState<string[]>(['番茄', '鸡蛋']);
  const [groceryCustom, setGroceryCustom] = useState('');
  const [groceryCost, setGroceryCost] = useState('');

  const [mealModeTab, setMealModeTab] = useState<'home' | 'takeout'>('home');
  const [selectedMeal, setSelectedMeal] = useState<MealOption | null>(null);
  const [mealCostInput, setMealCostInput] = useState('');

  const [alarmTitle, setAlarmTitle] = useState('');
  const [alarmDesc, setAlarmDesc] = useState('');
  const [alarmType, setAlarmType] = useState<TaskType>('general');
  const [alarmPriority, setAlarmPriority] = useState<'high' | 'medium' | 'low'>('medium');
  const [alarmTime, setAlarmTime] = useState(() => offsetLocalIso(30));
  const [alarmEndTime, setAlarmEndTime] = useState(() => offsetLocalIso(60));
  const [alarmSnooze, setAlarmSnooze] = useState(10);
  const [alarmRemind, setAlarmRemind] = useState(true);
  const [alarmLead, setAlarmLead] = useState(10);
  const [alarmAmount, setAlarmAmount] = useState('');
  const [alarmSubtasks, setAlarmSubtasks] = useState<Array<{ id: string; title: string; done: boolean }>>([]);

  // 上一任务结果填写状态（下一日程开始时承接）
  const [prevResultAmount, setPrevResultAmount] = useState('');
  const [prevResultNote, setPrevResultNote] = useState('');
  // 烹饪/专注倒计时器状态
  const [timerLabel, setTimerLabel] = useState('');
  const [timerSeconds, setTimerSeconds] = useState(0);

  const [txType, setTxType] = useState<'expense' | 'income'>('expense');
  const [txAmount, setTxAmount] = useState('');
  const [txCategory, setTxCategory] = useState('餐饮');
  const [txAccount, setTxAccount] = useState('微信');
  const [txNote, setTxNote] = useState('');
  const [txCounterparty, setTxCounterparty] = useState('');
  const [txSettlement, setTxSettlement] = useState<SettlementStatus>('settled');
  const [txRelatedTitle, setTxRelatedTitle] = useState('');
  const [customCounterparties, setCustomCounterparties] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('lifeledger_custom_counterparties');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [customExpenseCats, setCustomExpenseCats] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('lifeledger_custom_expense_cats');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [customIncomeCats, setCustomIncomeCats] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('lifeledger_custom_income_cats');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [customAccounts, setCustomAccounts] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('lifeledger_custom_accounts');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [profHeight, setProfHeight] = useState(172);
  const [profWeight, setProfWeight] = useState(65);
  const [profTargetWeight, setProfTargetWeight] = useState(65);
  const [profAge, setProfAge] = useState(28);
  const [profGender, setProfGender] = useState<'male' | 'female'>('male');
  const [profGoal, setProfGoal] = useState<'lose' | 'maintain' | 'gain'>('maintain');
  const [profActivity, setProfActivity] = useState<'sedentary' | 'light' | 'moderate' | 'active'>('moderate');
  const [profDietaryNotes, setProfDietaryNotes] = useState('');

  const [newPantryName, setNewPantryName] = useState('');
  const [serverInput, setServerInput] = useState(getApiBase());
  const [webDavUrl, setWebDavUrl] = useState('https://dav.jianguoyun.com/dav/');
  const [webDavUser, setWebDavUser] = useState('');
  const [webDavPass, setWebDavPass] = useState('');
  const [webDavAuto, setWebDavAuto] = useState(true);
  const [webDavLastSync, setWebDavLastSync] = useState('');
  const [webDavBusy, setWebDavBusy] = useState(false);
  const [llmEndpoint, setLlmEndpoint] = useState('https://api.deepseek.com/chat/completions');
  const [llmModel, setLlmModel] = useState('deepseek-chat');
  const [llmApiKey, setLlmApiKey] = useState('');
  const [llmBusy, setLlmBusy] = useState(false);
  const [pendingAiProposal, setPendingAiProposal] = useState<AiProposal | null>(null);
  const [aiThinking, setAiThinking] = useState(false);
  const [showAgentChat, setShowAgentChat] = useState(false);
  const [agentInput, setAgentInput] = useState('');
  const [showMealBuilder, setShowMealBuilder] = useState(false);
  const [builderFoods, setBuilderFoods] = useState<Array<{ name: string; grams: number }>>([
    { name: '米饭', grams: 200 },
    { name: '羊腿肉', grams: 150 },
    { name: '大白菜', grams: 200 },
  ]);
  const [showAddRecipe, setShowAddRecipe] = useState(false);
  const [recipeUrlInput, setRecipeUrlInput] = useState('');
  const [recipeImportBusy, setRecipeImportBusy] = useState(false);
  const [newRecipeName, setNewRecipeName] = useState('');
  const [newRecipeIngText, setNewRecipeIngText] = useState('羊腿肉 150\n土豆 150\n大葱 30');
  const [newRecipeStepsText, setNewRecipeStepsText] = useState('1. 食材洗净切块焯水\n2. 少油翻炒加开水炖煮20分钟即可');
  const [newRecipeMinutes, setNewRecipeMinutes] = useState('20');
  const [agentMessages, setAgentMessages] = useState<
    Array<{ id: string; role: 'user' | 'assistant' | 'system'; text: string; source?: 'deepseek' | 'local'; time: string }>
  >(() => {
    try {
      const raw = localStorage.getItem('lifeledger_agent_chat_v1');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const agentChatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('lifeledger_agent_chat_v1', JSON.stringify(agentMessages.slice(-40)));
    } catch {
      // ignore
    }
    if (showAgentChat) {
      window.setTimeout(() => agentChatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    }
  }, [agentMessages, showAgentChat]);

  const sendAgentMessage = async (customText?: string) => {
    const raw = (customText ?? agentInput).trim();
    if (!raw || aiThinking) return;
    const nowTime = new Date().toTimeString().slice(0, 5);
    const userMsg = { id: `u_${Date.now()}`, role: 'user' as const, text: raw, time: nowTime };
    setAgentMessages((prev) => [...prev, userMsg]);
    if (!customText) setAgentInput('');
    setAiThinking(true);
    try {
      const recentHistory = agentMessages
        .filter((m): m is { id: string; role: 'user' | 'assistant'; text: string; time: string } => m.role === 'user' || m.role === 'assistant')
        .slice(-6)
        .map((m) => ({ role: m.role, text: m.text }));
      const proposal = await previewAiCommand(raw, recentHistory);
      const replyTime = new Date().toTimeString().slice(0, 5);
      setAgentMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: proposal.summary,
          source: proposal.source,
          time: replyTime,
        },
      ]);
      if (proposal.kind === 'actions') {
        setPendingAiProposal(proposal);
      }
    } catch (err) {
      setAgentMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: 'system',
          text: err instanceof Error ? err.message : '指令解析失败，请稍后重试',
          time: new Date().toTimeString().slice(0, 5),
        },
      ]);
    } finally {
      setAiThinking(false);
    }
  };

  const toastTimerRef = useRef<number | null>(null);
  const [currentMonth, setCurrentMonth] = useState<string>(() => {
    const d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 7);
  });
  const shiftMonth = (delta: number) => {
    const [y, m] = currentMonth.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    const next = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    setCurrentMonth(next);
  };

  const refreshPermissions = useCallback(async () => {
    const [st, rt, guard, dav, llm, cached, catRt] = await Promise.all([
      getAlarmPermissionStatus(),
      getRingtoneSettings(),
      getScheduledAlarmsInfo(),
      getWebDavConfig(),
      getLlmConfig(),
      getCachedUpdateApk(),
      getCategoryRingtones(),
    ]);
    setPermStatus(st);
    setCachedApk(cached.exists ? cached : null);
    setRingtoneName(rt.name || '系统默认闹钟铃声');
    setRingtoneUri(rt.uri || '');
    setRingtoneVibrate(rt.vibrate);
    setCatRingtones(catRt);
    setGuardInfo(guard);
    setWebDavUrl(dav.url || 'https://dav.jianguoyun.com/dav/');
    setWebDavUser(dav.username || '');
    setWebDavPass(dav.password || '');
    setWebDavAuto(dav.autoSync);
    setWebDavLastSync(dav.lastSyncAt || '');
    setLlmEndpoint(llm.endpoint || 'https://api.deepseek.com/chat/completions');
    setLlmModel(llm.model || 'deepseek-chat');
    setLlmApiKey(llm.apiKey || '');

    const pendingAction = await consumePendingAlarmAction();
    if (pendingAction) {
      stopRingtone();
      setRingingAlarm(null);
      const list = await store.listAlarms();
      const target = list.find(
        (a) =>
          a.id === pendingAction.alarmId ||
          Math.abs(Math.floor(a.id)) % 100000000 === Math.floor(pendingAction.alarmId / 2),
      );
      if (target) {
        if (pendingAction.action === 'accept') {
          if (target.title.includes('起床')) {
            await store.completeAlarm(target.id, { note: '已按时起床' });
            showToast('已确认起床，今日日程已就绪');
          } else {
            setDismissedIds((prev) => (prev.includes(target.id) ? prev : [...prev, target.id]));
            await store.updateAlarm(target.id, { remind_enabled: false });
            showToast(`✓ 已接受「${target.title}」，开始执行中`);
          }
          await refreshAll();
        } else if (pendingAction.action === 'snooze') {
          const res = await store.snoozeAlarm(target.id, pendingAction.minutes || 10);
          showToast(
            res.shiftedCount > 0
              ? `已延迟 ${pendingAction.minutes || 10} 分钟，并自动顺延了冲突的下一项`
              : `已延迟 ${pendingAction.minutes || 10} 分钟`,
          );
          await refreshAll();
        } else if (pendingAction.action === 'decline') {
          const firstPendingSub = (target.subtasks || []).find((st) => !st.done);
          await store.skipAlarm(target.id);
          openNewAlarmFromParent(target, firstPendingSub?.title);
          showToast(
            firstPendingSub
              ? `不接受原任务，已将子任务「${firstPendingSub.title}」转为新任务`
              : '已拒绝原任务，请填写该时段新任务',
          );
          await refreshAll();
        }
      }
    }
  }, []);

  useEffect(() => {
    void refreshPermissions();
    const unsubProgress = addApkDownloadProgressListener((p) => {
      if (p.status === 'downloading') {
        setDownloadProgress({
          active: true,
          percent: p.percent,
          downloadedMB: (p.downloadedBytes / (1024 * 1024)).toFixed(2),
          totalMB: p.totalBytes > 0 ? (p.totalBytes / (1024 * 1024)).toFixed(2) : '',
        });
      } else if (p.status === 'done') {
        setDownloadProgress(null);
        void getCachedUpdateApk().then((c) => setCachedApk(c.exists ? c : null));
      } else {
        setDownloadProgress(null);
      }
    });
    const onFocus = () => {
      void refreshPermissions();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refreshPermissions();
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      unsubProgress();
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [refreshPermissions]);

  useEffect(() => {
    if (tab === 'settings') {
      void refreshPermissions();
    }
  }, [tab, refreshPermissions]);

  const darkMountedRef = useRef(false);
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    if (!darkMountedRef.current) {
      darkMountedRef.current = true;
      return;
    }
    localStorage.setItem('lifeledger_dark', dark ? '1' : '0');
    syncSettingsSnapshot();
  }, [dark]);

  useEffect(() => {
    const onBack = (ev: Event) => {
      if (appDialog) {
        ev.preventDefault();
        setAppDialog(null);
        return;
      }
      if (pendingAiProposal) {
        ev.preventDefault();
        setPendingAiProposal(null);
        return;
      }
      if (showAgentChat) {
        ev.preventDefault();
        setShowAgentChat(false);
        return;
      }
      if (showAchievementModal) {
        ev.preventDefault();
        setShowAchievementModal(false);
        return;
      }
      if (feedbackModalAlarm) {
        ev.preventDefault();
        setFeedbackModalAlarm(null);
        return;
      }
      if (showMealBuilder) {
        ev.preventDefault();
        setShowMealBuilder(false);
        return;
      }
      if (showAddRecipe) {
        ev.preventDefault();
        setShowAddRecipe(false);
        return;
      }
      if (showRingtoneModal) {
        ev.preventDefault();
        void stopPreviewRingtone();
        setShowRingtoneModal(false);
        setRingtoneTargetType('');
        return;
      }
      if (showAddAlarm) {
        ev.preventDefault();
        setShowAddAlarm(false);
        return;
      }
      if (showAddTx) {
        ev.preventDefault();
        setShowAddTx(false);
        return;
      }
      if (editingTx) {
        ev.preventDefault();
        setEditingTx(null);
        return;
      }
      if (adjustModalAlarm) {
        ev.preventDefault();
        setAdjustModalAlarm(null);
        return;
      }
      if (wrapUpModalAlarm) {
        ev.preventDefault();
        setWrapUpModalAlarm(null);
        return;
      }
      if (groceryModalAlarm) {
        ev.preventDefault();
        setGroceryModalAlarm(null);
        return;
      }
      if (mealModalAlarm) {
        ev.preventDefault();
        setMealModalAlarm(null);
        return;
      }
      if (showProfileModal) {
        ev.preventDefault();
        setShowProfileModal(false);
        return;
      }
      if (tab !== 'timeline') {
        ev.preventDefault();
        setTab('timeline');
      }
    };
    window.addEventListener('androidBackPress', onBack);
    return () => window.removeEventListener('androidBackPress', onBack);
  }, [
    appDialog,
    pendingAiProposal,
    showAgentChat,
    showAchievementModal,
    feedbackModalAlarm,
    showMealBuilder,
    showAddRecipe,
    showRingtoneModal,
    showAddAlarm,
    showAddTx,
    editingTx,
    adjustModalAlarm,
    wrapUpModalAlarm,
    groceryModalAlarm,
    mealModalAlarm,
    showProfileModal,
    tab,
  ]);

  const openNativeConfirm = (opts: {
    title: string;
    message?: string;
    confirmText?: string;
    cancelText?: string;
    danger?: boolean;
    onConfirm: () => void;
  }) => {
    setAppDialogInput('');
    setAppDialog({
      mode: 'confirm',
      title: opts.title,
      message: opts.message,
      confirmText: opts.confirmText ?? '确定',
      cancelText: opts.cancelText ?? '取消',
      danger: opts.danger,
      onConfirm: () => opts.onConfirm(),
    });
  };

  const openNativePrompt = (opts: {
    title: string;
    message?: string;
    placeholder?: string;
    defaultValue?: string;
    confirmText?: string;
    cancelText?: string;
    inputType?: 'text' | 'number' | 'password';
    onConfirm: (val: string) => void;
  }) => {
    setAppDialogInput(opts.defaultValue ?? '');
    setAppDialog({
      mode: 'prompt',
      title: opts.title,
      message: opts.message,
      placeholder: opts.placeholder,
      defaultValue: opts.defaultValue,
      confirmText: opts.confirmText ?? '确定',
      cancelText: opts.cancelText ?? '取消',
      inputType: opts.inputType ?? 'text',
      onConfirm: opts.onConfirm,
    });
  };

  const showToast = (msg: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToastMsg(msg);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg('');
      toastTimerRef.current = null;
    }, 2500);
  };

  /** 将原任务（或其子任务）转为新任务时，自动引用原任务的类目、优先级与来源备注。 */
  const openNewAlarmFromParent = (parent: AlarmItem, subtaskTitle?: string) => {
    const slotStart = (parent.remind_at || '').slice(0, 16);
    const slotEnd = (parent.end_at || '').slice(0, 16);
    if (slotStart) setAlarmTime(slotStart);
    if (slotEnd) setAlarmEndTime(slotEnd);
    const cleanTitle = (subtaskTitle || '').trim();
    setAlarmTitle(cleanTitle);
    const inferredType: TaskType = cleanTitle
      ? inferTaskTypeFromText(cleanTitle) !== 'general'
        ? inferTaskTypeFromText(cleanTitle)
        : parent.task_type
      : parent.task_type;
    setAlarmType(inferredType);
    setAlarmPriority(parent.priority || 'medium');
    setAlarmDesc(cleanTitle ? `源自「${parent.title}」的子任务` : `改排自「${parent.title}」`);
    setShowAddAlarm(true);
  };

  /** 同步关闭全屏响铃弹窗，并做乐观状态更新，彻底杜绝异步回弹重响（点两次才关闭）。 */
  const dismissRingingOptimistic = (id: number, nextStatus?: AlarmItem['status']) => {
    stopRingtone();
    setDismissedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    if (nextStatus) {
      setAlarms((prev) => prev.map((a) => (a.id === id ? { ...a, status: nextStatus } : a)));
    }
    setRingingAlarm(null);
  };

  useEffect(() => {
    if (timerSeconds <= 0) return;
    const t = window.setInterval(() => {
      setTimerSeconds((prev) => {
        if (prev <= 1) {
          startRingtone();
          showToast(`⏰ 计时结束：${timerLabel || '可以关火/进入下一步啦'}！`);
          window.setTimeout(stopRingtone, 4000);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(t);
  }, [timerSeconds, timerLabel]);

  const checkForAppUpdates = async () => {
    setUpdateState('checking');
    try {
      const candidates = Capacitor.isNativePlatform()
        ? [
            `https://gh-proxy.com/https://raw.githubusercontent.com/ychenyuone-cmd/life-ledger-alarm/main/mobile/public/version.json?t=${Date.now()}`,
            `https://mirror.ghproxy.com/https://raw.githubusercontent.com/ychenyuone-cmd/life-ledger-alarm/main/mobile/public/version.json?t=${Date.now()}`,
            `https://raw.githubusercontent.com/ychenyuone-cmd/life-ledger-alarm/main/mobile/public/version.json?t=${Date.now()}`,
          ]
        : [`/version.json?t=${Date.now()}`];

      let parsed: {
        webVersion?: string;
        apkVersion?: string;
        apkUrl?: string;
        notes?: string;
        releaseNotes?: string;
      } | null = null;
      let saw404 = false;

      for (const url of candidates) {
        const res = await checkRemoteVersionJson(url);
        if (res.status === 404) saw404 = true;
        if (res.ok && res.body) {
          try {
            parsed = JSON.parse(res.body);
            if (parsed && (parsed.apkVersion || parsed.webVersion)) break;
          } catch {
            // 非 JSON 则继续尝试下一个源
          }
        }
      }

      if (!parsed) {
        setUpdateState('error');
        if (saw404) {
          showToast('仓库目前为私有无法自动检测版本，请直接点下方“下载安卓安装包”');
        } else {
          showToast('检查更新失败，请检查网络连接');
        }
        return;
      }

      const normalized = {
        webVersion: parsed.webVersion || `v${parsed.apkVersion || '2.1.4'}`,
        apkVersion: parsed.apkVersion || (parsed.webVersion || '2.1.4').replace(/^v/, ''),
        apkUrl: parsed.apkUrl || APK_DIRECT_URL,
        notes: parsed.notes || parsed.releaseNotes || '',
      };
      setRemoteVer(normalized);
      const targetVer = Capacitor.isNativePlatform() ? `v${normalized.apkVersion}` : normalized.webVersion;
      if (targetVer && targetVer !== APP_VERSION) {
        setUpdateState('available');
        showToast(`发现新版本 ${targetVer}`);
      } else {
        setUpdateState('latest');
        showToast(`当前已是最新版本 (${APP_VERSION})`);
      }
    } catch {
      setUpdateState('error');
      showToast('检查更新失败，请检查网络连接');
    }
  };

  const applyHotUpdate = async () => {
    const targetUrl = remoteVer?.apkUrl || APK_DIRECT_URL;
    if (Capacitor.isNativePlatform()) {
      showToast('正在下载新版安装包，请稍候…');
      const res = await downloadAndInstallApk(targetUrl);
      showToast(res.message);
      return;
    }
    showToast('正在获取最新版本并应用…');
    const sep = window.location.href.includes('?') ? '&' : '?';
    window.setTimeout(() => {
      window.location.replace(`${window.location.pathname}${sep}v=${Date.now()}`);
    }, 350);
  };

  const startCookTimer = (label: string, minutes: number) => {
    setTimerLabel(label);
    setTimerSeconds(Math.max(1, Math.round(minutes * 60)));
    showToast(`已启动「${label}」${minutes}分钟倒计时`);
  };

  const refreshAll = useCallback(async () => {
    try {
      const restored = await restoreFromNativeVaultIfEmpty();
      if (restored) {
        setDark(localStorage.getItem('lifeledger_dark') === '1');
        setPinCode(localStorage.getItem('lifeledger_pin_code') || '');
        setRunModeState(getRunMode());
        setServerInput(getApiBase());
        try {
          setCustomExpenseCats(JSON.parse(localStorage.getItem('lifeledger_custom_expense_cats') || '[]'));
          setCustomIncomeCats(JSON.parse(localStorage.getItem('lifeledger_custom_income_cats') || '[]'));
          setCustomAccounts(JSON.parse(localStorage.getItem('lifeledger_custom_accounts') || '[]'));
          setCustomCounterparties(JSON.parse(localStorage.getItem('lifeledger_custom_counterparties') || '[]'));
        } catch {
          // ignore
        }
      }
      const [sumData, txData, alarmData, nutData, pantryData, profData, briefData, rulesData] = await Promise.all([
        store.getSummary(currentMonth),
        store.listTransactions(currentMonth),
        store.listAlarms(),
        store.getNutritionToday(),
        store.listPantry(),
        store.getProfile(),
        store.getDailyBrief(),
        store.listLearnedRules(),
      ]);
      setSummary(sumData);
      setTransactions(txData);
      setAlarms(alarmData);
      setNutrition(nutData);
      setPantry(pantryData);
      setProfile(profData);
      setDailyBrief(briefData);
      setLearnedRules(rulesData);
      setProfHeight(profData.height_cm);
      setProfWeight(profData.weight_kg);
      setProfTargetWeight(profData.target_weight_kg ?? profData.weight_kg);
      setProfAge(profData.age);
      setProfGender(profData.gender);
      setProfGoal(profData.goal);
      setProfActivity(profData.activity_level ?? 'moderate');
      setProfDietaryNotes(profData.dietary_notes ?? '');
      setErrorMsg('');
      void syncNativeAlarms(alarmData).then(() => {
        void getScheduledAlarmsInfo().then(setGuardInfo);
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '无法连接后端服务');
    }
  }, [currentMonth]);

  const toggleRunMode = () => {
    const order: AppRunMode[] = ['online_ai', 'standalone', 'pc_local'];
    const next = order[(order.indexOf(runMode) + 1) % order.length];
    setRunMode(next);
    setRunModeState(next);
    const labelMap: Record<AppRunMode, string> = {
      online_ai: '前期·在线智能（自动沉淀习惯）',
      standalone: '后期·纯单机版（零外网）',
      pc_local: '电脑本地版（主机同步）',
    };
    showToast(`已切换：${labelMap[next]}`);
    void refreshAll();
  };

  useEffect(() => {
    void refreshAll();
    void setupNativeNotifications(async (actionId, alarmId) => {
      if (actionId === 'complete') await store.completeAlarm(alarmId);
      else if (actionId === 'snooze') await store.snoozeAlarm(alarmId);
      await refreshAll();
    });
  }, [refreshAll]);

  useEffect(() => {
    // 原生 Android 端由 AlarmManager + AlarmRingingActivity 全权接管响铃，禁止前端轮询再弹第二层响铃框导致要点两次才能取消
    if (Capacitor.isNativePlatform()) return;

    const checkDue = () => {
      const nowMs = Date.now();
      const due = alarms.find(
        (a) =>
          (a.status === 'pending' || a.status === 'snoozed') &&
          a.remind_enabled !== false &&
          !dismissedIds.includes(a.id) &&
          new Date(a.remind_at).getTime() - (a.lead_minutes || 0) * 60000 <= nowMs,
      );
      if (due && (!ringingAlarm || ringingAlarm.id !== due.id)) {
        setRingingAlarm(due);
        startRingtone();
      }
    };
    checkDue();
    const timer = window.setInterval(checkDue, 5000);
    return () => window.clearInterval(timer);
  }, [alarms, dismissedIds, ringingAlarm]);

  const openAdjustModal = (alarm: AlarmItem) => {
    stopRingtone();
    setRingingAlarm(null);
    setAdjustTitle(alarm.title);
    setAdjustDesc(alarm.description || '');
    setAdjustTime(alarm.remind_at.slice(0, 16));
    if (alarm.end_at) {
      setAdjustEndTime(alarm.end_at.slice(0, 16));
    } else {
      const d = new Date(new Date(alarm.remind_at).getTime() + 30 * 60000);
      setAdjustEndTime(new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16));
    }
    setAdjustRemind(alarm.remind_enabled !== false);
    setAdjustLead(alarm.lead_minutes || 0);
    setConflictAction('shift_conflict');
    setNewSubtaskInput('');
    setAdjustModalAlarm(alarm);
  };

  const detectedConflicts = useMemo(() => {
    if (!adjustModalAlarm) return [];
    return store.findConflicts(adjustModalAlarm.id, adjustTime, adjustEndTime);
  }, [adjustModalAlarm, adjustTime, adjustEndTime]);

  const newAlarmConflicts = useMemo(() => {
    if (!showAddAlarm) return [];
    return store.findConflicts(null, alarmTime, alarmEndTime);
  }, [showAddAlarm, alarmTime, alarmEndTime]);

  const openWrapUpModal = (alarm: AlarmItem) => {
    setWrapUpSmartInput('');
    setWrapUpIncome(alarm.tx_type === 'income' && alarm.amount ? String(alarm.amount) : '');
    setWrapUpExpense(alarm.tx_type !== 'income' && alarm.amount ? String(alarm.amount) : '');
    setWrapUpNote('');
    setWrapUpRating(5);
    setWrapUpModalAlarm(alarm);
  };

  const handleConfirmWrapUp = async () => {
    if (!wrapUpModalAlarm) return;
    const inc = Number(wrapUpIncome) || 0;
    const exp = Number(wrapUpExpense) || 0;
    const note = wrapUpNote.trim() || wrapUpSmartInput.trim() || `${wrapUpModalAlarm.title} 已结算`;
    const summaryParts: string[] = [];
    if (inc > 0) summaryParts.push(`收入+¥${inc}`);
    if (exp > 0) summaryParts.push(`支出-¥${exp}`);
    if (wrapUpNote.trim()) summaryParts.push(wrapUpNote.trim());
    const feedback: AlarmFeedback = {
      rating: wrapUpRating,
      summary: summaryParts.length > 0 ? summaryParts.join(' · ') : '已按时结项',
      tags: inc > 0 ? ['有进账'] : ['已完成'],
      finished_on_time: true,
      recorded_at: new Date().toISOString(),
    };

    if (inc > 0) {
      await store.completeAlarm(wrapUpModalAlarm.id, {
        amount: inc,
        category: wrapUpModalAlarm.category || (wrapUpModalAlarm.task_type === 'resale' ? '特产代销' : '跑单收入'),
        note,
        feedback,
      });
      if (exp > 0) {
        await store.createTransaction({
          tx_type: 'expense',
          amount: exp,
          category: '跑单成本',
          account: '微信',
          note: `${wrapUpModalAlarm.title} 成本支出：${note}`,
        });
      }
    } else if (exp > 0) {
      await store.completeAlarm(wrapUpModalAlarm.id, {
        amount: exp,
        category: wrapUpModalAlarm.category || '日常支出',
        note,
        feedback,
      });
    } else {
      await store.completeAlarm(wrapUpModalAlarm.id, { note, feedback });
    }

    setWrapUpModalAlarm(null);
    showToast(
      inc > 0 || exp > 0
        ? `已结项并入账：${inc > 0 ? `收入 +¥${inc} ` : ''}${exp > 0 ? `支出 -¥${exp}` : ''}`
        : `已记录反馈（${wrapUpRating}星）`,
    );
    await refreshAll();
  };

  const openFeedbackModal = (alarm: AlarmItem) => {
    setFeedbackModalAlarm(alarm);
    setFeedbackRating(5);
    setFeedbackTags([]);
    setFeedbackNote('');
  };

  const handleConfirmFeedback = async () => {
    if (!feedbackModalAlarm) return;
    const summaryText =
      feedbackNote.trim() ||
      (feedbackTags.length > 0 ? feedbackTags.join('、') : `已按时完成（${feedbackRating}星）`);
    const feedback: AlarmFeedback = {
      rating: feedbackRating,
      summary: summaryText,
      tags: feedbackTags,
      finished_on_time: true,
      recorded_at: new Date().toISOString(),
    };
    await store.completeAlarm(feedbackModalAlarm.id, { note: summaryText, feedback });
    setFeedbackModalAlarm(null);
    showToast(`✓ 已完成并记入成就战报（${feedbackRating}星）`);
    await refreshAll();
  };

  const openSmartComplete = (alarm: AlarmItem) => {
    stopRingtone();
    setRingingAlarm(null);
    if (alarm.task_type === 'grocery') {
      setGroceryPicked(['番茄', '鸡蛋', '西兰花']);
      setGroceryCost(alarm.amount ? String(alarm.amount) : '');
      setGroceryModalAlarm(alarm);
      return;
    }
    if (
      alarm.task_type === 'meal' ||
      alarm.task_type === 'breakfast' ||
      alarm.task_type === 'lunch' ||
      alarm.task_type === 'dinner'
    ) {
      const firstCookable = nutrition?.recommendations.home_options.find(
        (o) => (o.matched_pantry?.length || 0) > 0,
      );
      const firstTakeout = nutrition?.recommendations.takeout_options[0] ?? null;
      const defaultTab = firstCookable ? 'home' : 'takeout';
      const defaultOption = firstCookable ?? firstTakeout;
      setMealModeTab(defaultTab);
      setSelectedMeal(defaultOption);
      setMealCostInput(defaultOption ? String(defaultOption.est_cost) : '');
      setMealModalAlarm(alarm);
      return;
    }
    if (
      alarm.task_type === 'delivery' ||
      alarm.task_type === 'resale' ||
      alarm.task_type === 'bill' ||
      /跑单|代销|收入|账单/.test(alarm.title)
    ) {
      openWrapUpModal(alarm);
      return;
    }
    openFeedbackModal(alarm);
  };

  const handleQuickSubmit = async () => {
    const raw = quickText.trim();
    if (!raw || aiThinking) return;
    setAiThinking(true);
    try {
      const recentHistory = agentMessages
        .filter((m): m is { id: string; role: 'user' | 'assistant'; text: string; time: string } => m.role === 'user' || m.role === 'assistant')
        .slice(-6)
        .map((m) => ({ role: m.role, text: m.text }));
      const proposal = await previewAiCommand(raw, recentHistory);
      if (proposal.kind === 'reply') {
        setQuickText('');
        showToast(proposal.summary);
      } else {
        setPendingAiProposal(proposal);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '指令识别失败');
    } finally {
      setAiThinking(false);
    }
  };

  const handleConfirmGrocery = async () => {
    if (!groceryModalAlarm) return;
    const extras = groceryCustom
      .split(/[,，\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const items = Array.from(new Set([...groceryPicked, ...extras]));
    const cost = Number(groceryCost);
    await store.completeAlarm(groceryModalAlarm.id, {
      amount: cost > 0 ? cost : undefined,
      category: '买菜',
      grocery_items: items,
      note: items.length ? `买菜: ${items.join('、')}` : '日常买菜',
    });
    setGroceryModalAlarm(null);
    setGroceryCustom('');
    setGroceryCost('');
    showToast(`买菜完成！已入库 ${items.length} 种食材`);
    await refreshAll();
  };

  const handleConfirmMeal = async () => {
    if (!mealModalAlarm || !selectedMeal) return;
    const cost = Number(mealCostInput);
    await store.completeAlarm(mealModalAlarm.id, {
      amount: cost > 0 ? cost : undefined,
      category: '餐饮',
      meal_slot: nutrition?.recommendations.meal_slot || '正餐',
      meal_mode: selectedMeal.mode,
      dish_name: selectedMeal.dish_name,
      calories: selectedMeal.calories,
      protein_g: selectedMeal.protein_g,
      carbs_g: selectedMeal.carbs_g,
      fat_g: selectedMeal.fat_g,
      veggies_g: selectedMeal.veggies_g,
      note: `${selectedMeal.mode === 'home' ? '自己做' : '外卖'}: ${selectedMeal.dish_name}`,
    });
    setMealModalAlarm(null);
    showToast('饮食营养已记录并同步账本');
    await refreshAll();
  };

  const handleAddMissingToGrocery = async (
    dishName: string,
    missingMain: string[],
    missingSeasonings: string[] = [],
  ) => {
    const allItems = [...missingMain, ...missingSeasonings.map((s) => `调料:${s}`)];
    if (allItems.length === 0) {
      showToast('家里食材与调料都齐全，直接开火做吧！');
      return;
    }
    await store.createAlarm({
      title: `采购：${dishName.split(' + ')[0]}`,
      description: `需买 ${allItems.join('、')}`,
      task_type: 'grocery',
      priority: 'medium',
      subtasks: allItems.map((label, idx) => ({
        id: `buy_${Date.now()}_${idx}`,
        title: label,
        done: false,
      })),
      remind_at: targetHourIso(16, 40),
    });
    showToast(`已生成 ${allItems.length} 项精确采购核对单！`);
    await refreshAll();
  };

  const expiringItems = useMemo(
    () => pantry.filter((p) => p.days_left !== null && p.days_left !== undefined && p.days_left <= 3),
    [pantry],
  );

  const chartCategories = useMemo(
    () => (summary?.categories || []).filter((c) => c.tx_type === chartMode),
    [summary, chartMode],
  );

  // SVG 环形图分段计算（支持切换支出/收入构成）
  const donutSegments = useMemo(() => {
    const total =
      chartMode === 'expense' ? summary?.total_expense || 0 : summary?.total_income || 0;
    if (total <= 0) return [];
    const radius = 36;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;
    return chartCategories.map((cat, idx) => {
      const ratio = cat.total / total;
      const dash = ratio * circumference;
      const seg = {
        ...cat,
        pct: Math.round(ratio * 100),
        color: CHART_COLORS[idx % CHART_COLORS.length],
        dasharray: `${dash} ${circumference - dash}`,
        dashoffset: -offset,
      };
      offset += dash;
      return seg;
    });
  }, [chartCategories, chartMode, summary?.total_expense, summary?.total_income]);

  const calPct = useMemo(() => {
    const target = nutrition?.targets.calories || 2000;
    const val = nutrition?.totals.calories || 0;
    return Math.min(100, Math.round((val / target) * 100));
  }, [nutrition]);

  const doneCount = alarms.filter((a) => a.status === 'done').length;

  const { activeAlarms, finishedAlarms } = useMemo(() => {
    const pad = (n: number) => String(n).padStart(2, '0');
    const todayD = new Date();
    const todayStr = `${todayD.getFullYear()}-${pad(todayD.getMonth() + 1)}-${pad(todayD.getDate())}`;
    const tomD = new Date(todayD);
    tomD.setDate(tomD.getDate() + 1);
    const tomStr = `${tomD.getFullYear()}-${pad(tomD.getMonth() + 1)}-${pad(tomD.getDate())}`;

    const filtered = alarms.filter((a) => {
      const d = a.remind_at.slice(0, 10);
      if (timelineFilter === 'today' && d !== todayStr) return false;
      if (timelineFilter === 'tomorrow' && d !== tomStr) return false;
      if (timelineCategory === 'work') {
        return (
          a.task_type === 'delivery' ||
          a.task_type === 'resale' ||
          a.task_type === 'bill' ||
          /跑单|代销|特产|发货/.test(a.title)
        );
      }
      if (timelineCategory === 'food') {
        return (
          a.task_type === 'grocery' ||
          a.task_type === 'meal' ||
          a.task_type === 'breakfast' ||
          a.task_type === 'lunch' ||
          a.task_type === 'dinner' ||
          /买菜|吃饭|做饭|早饭|午饭|晚饭/.test(a.title)
        );
      }
      if (timelineCategory === 'routine') {
        return (
          a.task_type === 'wakeup' ||
          a.task_type === 'sleep' ||
          a.task_type === 'chores' ||
          (a.task_type === 'general' && !/跑单|代销|特产|发货|买菜|吃饭|做饭/.test(a.title))
        );
      }
      return true;
    });
    return {
      activeAlarms: filtered.filter((a) => a.status === 'pending' || a.status === 'snoozed'),
      finishedAlarms: filtered.filter((a) => a.status === 'done' || a.status === 'skipped'),
    };
  }, [alarms, timelineFilter, timelineCategory]);

  // 找出时间排在当前最前、且已经开始过但还没填结果的上一项任务
  const previousUnfilledAlarm = useMemo(() => {
    const nowMs = Date.now();
    const pendingSorted = alarms
      .filter((a) => a.status === 'pending' || a.status === 'snoozed')
      .sort((a, b) => a.remind_at.localeCompare(b.remind_at));
    if (pendingSorted.length === 0) return null;
    const first = pendingSorted[0];
    if (ringingAlarm && first.id !== ringingAlarm.id && new Date(first.remind_at).getTime() <= nowMs) {
      return first;
    }
    if (
      pendingSorted.length >= 2 &&
      new Date(pendingSorted[0].remind_at).getTime() <= nowMs &&
      new Date(pendingSorted[1].remind_at).getTime() <= nowMs
    ) {
      return first;
    }
    return null;
  }, [alarms, ringingAlarm]);

  const handleSavePrevResult = async (prevAlarm: AlarmItem) => {
    const amt = Number(prevResultAmount);
    await store.completeAlarm(prevAlarm.id, {
      amount: amt > 0 ? amt : undefined,
      category: prevAlarm.category || (prevAlarm.tx_type === 'income' ? '跑单收入' : '日常'),
      note: prevResultNote.trim() || `${prevAlarm.title} 结果已填`,
    });
    setPrevResultAmount('');
    setPrevResultNote('');
    showToast(`已记录「${prevAlarm.title}」结果`);
    await refreshAll();
  };
  const budgetPct = useMemo(() => {
    if (!summary?.budget_limit || summary.budget_limit <= 0) return 0;
    return Math.min(100, Math.round((summary.total_expense / summary.budget_limit) * 100));
  }, [summary]);

  return (
    <div className="app-shell">
      {pinLocked && pinCode ? (
        <div
          style={{
            minHeight: '80vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: 38, marginBottom: 8 }}>🔒</div>
          <h2 style={{ margin: '0 0 6px' }}>小满生活隐私锁</h2>
          <div style={{ fontSize: 12.5, color: 'var(--muted)', marginBottom: 16 }}>
            请输入 4 位隐私密码解锁个人日程与账本
          </div>
          <input
            className="input"
            type="password"
            inputMode="numeric"
            maxLength={4}
            placeholder="输入 4 位数字密码"
            value={pinInput}
            onChange={(e) => {
              const v = e.target.value.replace(/\D/g, '').slice(0, 4);
              setPinInput(v);
              if (v === pinCode) {
                setPinLocked(false);
                setPinInput('');
              }
            }}
            style={{ maxWidth: 200, textAlign: 'center', fontSize: 20, letterSpacing: 6 }}
          />
          <button
            className="btn btn-primary"
            style={{ marginTop: 12, width: 200 }}
            onClick={() => {
              if (pinInput === pinCode) {
                setPinLocked(false);
                setPinInput('');
              } else {
                showToast('密码不正确，请重试');
              }
            }}
          >
            解锁进入
          </button>
        </div>
      ) : (
        <>
      {toastMsg ? <div className="toast-pill">{toastMsg}</div> : null}

      {timerSeconds > 0 && (
        <div
          className="timeline-card row-between"
          style={{
            marginBottom: 12,
            background: 'var(--orange-soft)',
            borderColor: 'var(--orange)',
            padding: '10px 14px',
          }}
        >
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--orange)' }}>
            ⏱️ {timerLabel} · {Math.floor(timerSeconds / 60)}:
            {String(timerSeconds % 60).padStart(2, '0')}
          </span>
          <button
            className="btn btn-soft"
            style={{ padding: '4px 10px', fontSize: 12 }}
            onClick={() => {
              stopRingtone();
              setTimerSeconds(0);
            }}
          >
            取消计时
          </button>
        </div>
      )}

      {/* 顶部栏（按当前 Tab 专属展示标题与主动作） */}
      <div className="header-bar">
        <div>
          <div className="header-title">
            {tab === 'timeline'
              ? '小满生活'
              : tab === 'nutrition'
                ? '个人健康'
                : tab === 'ledger'
                  ? '收支账本'
                  : '应用设置'}
          </div>
          <div className="header-sub">
            {tab === 'timeline'
              ? new Date().toLocaleDateString('zh-CN', {
                  month: 'long',
                  day: 'numeric',
                  weekday: 'long',
                })
              : tab === 'nutrition'
                ? '体态指标 · 饮水与科学膳食'
                : tab === 'ledger'
                  ? '月度汇总 · 账户与分类明细'
                  : '闹铃守护 · 隐私与备份'}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <button
            className="btn"
            style={{
              padding: '6px 10px',
              fontSize: 11,
              background:
                runMode === 'online_ai'
                  ? 'var(--primary-soft)'
                  : runMode === 'standalone'
                    ? 'var(--green-soft)'
                    : 'rgba(139, 92, 246, 0.14)',
              color:
                runMode === 'online_ai'
                  ? 'var(--primary)'
                  : runMode === 'standalone'
                    ? 'var(--green)'
                    : '#7c3aed',
            }}
            onClick={toggleRunMode}
          >
            {runMode === 'online_ai' ? '在线智能' : runMode === 'standalone' ? '纯单机版' : '电脑本地'}
          </button>
          <button className="btn btn-soft" style={{ padding: 9 }} onClick={() => setDark((d) => !d)}>
            {dark ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          {tab === 'timeline' && (
            <button className="btn btn-primary" onClick={() => setShowAddAlarm(true)}>
              <Plus size={16} /> 新建
            </button>
          )}
          {tab === 'nutrition' && (
            <button className="btn btn-soft" style={{ fontSize: 12, padding: '8px 11px' }} onClick={() => setShowProfileModal(true)}>
              健康档案
            </button>
          )}
          {tab === 'ledger' && (
            <button className="btn btn-primary" onClick={() => setShowAddTx(true)}>
              <Plus size={16} /> 记一笔
            </button>
          )}
        </div>
      </div>

      {errorMsg ? (
        <div className="timeline-card" style={{ marginBottom: 14, color: 'var(--red)', fontSize: 13 }}>
          {errorMsg}
        </div>
      ) : null}

      {permStatus &&
      (!permStatus.notifications ||
        (!permStatus.fullScreenIntent && !permStatus.overlay) ||
        !permStatus.exactAlarm ||
        !permStatus.batteryOptimization) &&
      tab === 'timeline' ? (
        <div
          className="timeline-card"
          style={{
            marginBottom: 14,
            border: '1px solid rgba(234, 88, 12, 0.35)',
            background: 'rgba(234, 88, 12, 0.08)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <div style={{ fontSize: 12.5, lineHeight: 1.45 }}>
            <strong style={{ color: 'var(--orange)' }}>闹铃权限未齐</strong>：缺{' '}
            {
              [
                !permStatus.notifications && '通知',
                !permStatus.fullScreenIntent && !permStatus.overlay && '锁屏弹屏/悬浮窗',
                !permStatus.exactAlarm && '精确闹钟',
                !permStatus.batteryOptimization && '后台保活',
              ]
                .filter(Boolean)
                .join('、')
            }
            ，锁屏可能无法全屏响铃
          </div>
          <button
            className="btn btn-orange"
            style={{ padding: '6px 12px', fontSize: 12, whiteSpace: 'nowrap' }}
            onClick={() => setTab('settings')}
          >
            去开启
          </button>
        </div>
      ) : null}

      {/* Tab 1: 日程与时间轴（专属首页模块，不串入其他 Tab） */}
      {tab === 'timeline' && (
        <div>
          {/* 现代主视觉概览卡片 */}
          <div className="dashboard-hero">
            <div className="row-between" style={{ alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontSize: 12, opacity: 0.82, fontWeight: 500 }}>今日日程进度</div>
                <div style={{ fontSize: 22, fontWeight: 800, marginTop: 2, letterSpacing: '-0.3px' }}>
                  {alarms.length > 0 ? `已完成 ${doneCount} / ${alarms.length} 项` : '今日暂无日程'}
                </div>
              </div>
              <span
                style={{
                  fontSize: 11.5,
                  fontWeight: 700,
                  padding: '4px 10px',
                  borderRadius: 999,
                  background: 'rgba(255,255,255,0.18)',
                }}
              >
                {alarms.length > 0 ? `${Math.round((doneCount / alarms.length) * 100)}%` : '待规划'}
              </span>
            </div>

            <div
              style={{
                height: 6,
                borderRadius: 999,
                background: 'rgba(255,255,255,0.2)',
                marginTop: 10,
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${alarms.length > 0 ? Math.round((doneCount / alarms.length) * 100) : 0}%`,
                  height: '100%',
                  borderRadius: 999,
                  background: '#ffffff',
                  transition: 'width 0.3s ease',
                }}
              />
            </div>

            {(() => {
              const nextPending = alarms.find((a) => a.status === 'pending' || a.status === 'snoozed');
              return (
                <div style={{ fontSize: 12, opacity: 0.9, marginTop: 10 }}>
                  {nextPending
                    ? `⏭ 下一项：${(nextPending.remind_at || '').slice(11, 16)} · ${nextPending.title}`
                    : alarms.length > 0
                      ? '今日全部日程已完成'
                      : '点击右上角「新建」或下方输入指令快速规划今日日程'}
                </div>
              );
            })()}

            <div className="hero-metrics">
              <div className="hero-metric-pill" onClick={() => setTab('timeline')}>
                <div style={{ fontSize: 10.5, opacity: 0.8 }}>待办日程</div>
                <div className="num-tabular" style={{ fontSize: 16, fontWeight: 800, marginTop: 3 }}>
                  {alarms.filter((a) => a.status === 'pending' || a.status === 'snoozed').length} 项
                </div>
              </div>
              <div className="hero-metric-pill" onClick={() => setTab('nutrition')}>
                <div style={{ fontSize: 10.5, opacity: 0.8 }}>今日热量</div>
                <div className="num-tabular" style={{ fontSize: 16, fontWeight: 800, marginTop: 3 }}>
                  {nutrition?.totals.calories ?? 0}
                  <span style={{ fontSize: 10, fontWeight: 500, opacity: 0.8 }}> kcal</span>
                </div>
              </div>
              <div className="hero-metric-pill" onClick={() => setTab('ledger')}>
                <div style={{ fontSize: 10.5, opacity: 0.8 }}>本月结余</div>
                <div className="num-tabular" style={{ fontSize: 16, fontWeight: 800, marginTop: 3 }}>
                  ¥{summary ? Math.round(summary.balance) : 0}
                </div>
              </div>
            </div>
          </div>

          {/* 打开 App 主动提醒补填已结束但未结算的任务结果 */}
          {(() => {
            const nowMs = Date.now();
            const endedPending = alarms
              .filter((a) => {
                if (a.status !== 'pending' && a.status !== 'snoozed') return false;
                const endMs = a.end_at
                  ? new Date(a.end_at).getTime()
                  : new Date(a.remind_at).getTime() + 30 * 60000;
                return endMs <= nowMs;
              })
              .sort((a, b) => a.remind_at.localeCompare(b.remind_at));
            if (endedPending.length === 0) return null;
            const firstEnded = endedPending[0];
            return (
              <div
                className="timeline-card"
                style={{
                  marginBottom: 14,
                  border: '1.5px solid rgba(37, 99, 235, 0.38)',
                  background: 'var(--primary-soft)',
                }}
              >
                <div className="row-between">
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--primary)' }}>
                      待结算日程（{endedPending.length} 项）
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 700, marginTop: 3 }}>{firstEnded.title}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
                      结束于 {(firstEnded.end_at || firstEnded.remind_at).slice(11, 16)} · 请补充执行结果与收支记录
                    </div>
                  </div>
                  <button
                    className="btn btn-primary"
                    style={{ padding: '8px 13px', fontSize: 12.5, whiteSpace: 'nowrap' }}
                    onClick={() =>
                      firstEnded.task_type === 'grocery' || firstEnded.task_type === 'meal'
                        ? openSmartComplete(firstEnded)
                        : openWrapUpModal(firstEnded)
                    }
                  >
                    补充记录
                  </button>
                </div>
              </div>
            );
          })()}

          {/* 智能指令 / 快记栏 */}
          <div className="quick-bar">
            <input
              placeholder="输入日程或收支，如“规划今日日程”或“收入180”"
              value={quickText}
              onChange={(e) => setQuickText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleQuickSubmit();
              }}
            />
            <button className="btn btn-primary" style={{ padding: '8px 12px', borderRadius: 12 }} onClick={() => void handleQuickSubmit()}>
              <Send size={14} />
            </button>
          </div>
          {dailyBrief && dailyBrief.insights.length > 0 && (
            <div
              className="timeline-card"
              style={{
                marginBottom: 12,
                background: 'var(--primary-soft)',
                borderColor: 'rgba(37, 99, 235, 0.25)',
                fontSize: 12.5,
                lineHeight: 1.6,
              }}
            >
              <div style={{ fontWeight: 700, marginBottom: 4, color: 'var(--primary)' }}>
                今日生活管家贴士
              </div>
              {dailyBrief.insights.map((line, i) => (
                <div key={i}>• {line}</div>
              ))}
            </div>
          )}

          {previousUnfilledAlarm && (
            <div
              className="timeline-card"
              style={{
                marginBottom: 12,
                background: 'var(--primary-soft)',
                borderColor: 'rgba(37, 99, 235, 0.3)',
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--primary)' }}>
                上一日程待填结果：{previousUnfilledAlarm.title}
              </div>
              <div className="row-between" style={{ marginTop: 8 }}>
                <input
                  className="input"
                  style={{ marginTop: 0, width: 120 }}
                  type="number"
                  placeholder="金额(可选)"
                  value={prevResultAmount}
                  onChange={(e) => setPrevResultAmount(e.target.value)}
                />
                <input
                  className="input"
                  style={{ marginTop: 0, flex: 1 }}
                  placeholder="填写上一任务结果…"
                  value={prevResultNote}
                  onChange={(e) => setPrevResultNote(e.target.value)}
                />
              </div>
              <div className="btn-row">
                <button
                  className="btn btn-primary"
                  style={{ flex: 1, padding: '8px 10px' }}
                  onClick={() => void handleSavePrevResult(previousUnfilledAlarm)}
                >
                  提交上一项结果
                </button>
              </div>
            </div>
          )}

          {expiringItems.length > 0 && (
            <div
              className="timeline-card"
              style={{
                marginBottom: 12,
                background: 'var(--orange-soft)',
                borderColor: 'rgba(234, 88, 12, 0.3)',
                fontSize: 12.5,
              }}
              onClick={() => setTab('nutrition')}
            >
              <strong>冰箱临期提醒：</strong>
              {expiringItems.map((i) => `${i.name}(剩${i.days_left}天)`).join('、')}，建议今天优先做掉！
            </div>
          )}

          <div className="section-header">
            <span className="section-title">
              <CalendarClock size={18} color="var(--primary)" /> 生活时间轴
            </span>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              {(new Date().getHours() >= 21 || timelineFilter === 'tomorrow') && (
                <button
                  className="btn btn-green"
                  style={{ fontSize: 12, padding: '6px 10px' }}
                  onClick={() =>
                    void store.planTomorrowAlarms().then((r) => {
                      setTimelineFilter('tomorrow');
                      showToast(r.message);
                      void refreshAll();
                    })
                  }
                >
                  🌙 一键明日日程
                </button>
              )}
              <button
                className="btn btn-primary"
                style={{ fontSize: 12, padding: '6px 11px' }}
                onClick={() => setShowAddAlarm(true)}
              >
                <Plus size={14} /> 新增日程
              </button>
              {alarms.length === 0 ? (
                <button
                  className="btn btn-soft"
                  style={{ fontSize: 12, padding: '6px 10px' }}
                  onClick={() =>
                    void store.runAiCommand('安排今天日常').then((r) => {
                      showToast(r.message);
                      void refreshAll();
                    })
                  }
                >
                  <Sparkles size={14} color="var(--primary)" /> 智能规划
                </button>
              ) : (
                <button
                  className="btn btn-soft"
                  style={{ fontSize: 11.5, padding: '6px 10px', color: 'var(--muted)' }}
                  onClick={() =>
                    void store.clearAlarms().then(() => {
                      showToast('已清空当前日程');
                      void refreshAll();
                    })
                  }
                >
                  清空日程
                </button>
              )}
            </div>
          </div>

          <div className="chip-group" style={{ marginTop: 0, marginBottom: 6 }}>
            {(
              [
                ['today', '今日'],
                ['tomorrow', '明日'],
                ['all', '全部'],
              ] as Array<[TimelineFilter, string]>
            ).map(([k, label]) => (
              <button
                key={k}
                className={`chip ${timelineFilter === k ? 'selected' : ''}`}
                onClick={() => setTimelineFilter(k)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="chip-group" style={{ marginTop: 0, marginBottom: 12 }}>
            {(
              [
                ['all', '全部分类'],
                ['routine', '起居作息'],
                ['work', '跑单副业'],
                ['food', '膳食采购'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                className={`chip ${timelineCategory === k ? 'selected' : ''}`}
                style={{ fontSize: 11.5, padding: '4px 10px' }}
                onClick={() => setTimelineCategory(k)}
              >
                {label}
              </button>
            ))}
          </div>

          {(() => {
            const ach = store.getAchievementStats();
            const unlockedCount = ach.badges.filter((b) => b.unlocked).length;
            return (
              <div
                className="timeline-card"
                style={{
                  marginBottom: 12,
                  padding: '11px 14px',
                  cursor: 'pointer',
                  background: 'linear-gradient(135deg, rgba(37,99,235,0.08) 0%, rgba(16,185,129,0.08) 100%)',
                  borderColor: 'rgba(37,99,235,0.18)',
                }}
                onClick={() => setShowAchievementModal(true)}
              >
                <div className="row-between" style={{ marginBottom: 6 }}>
                  <span style={{ fontSize: 12.5, fontWeight: 800 }}>
                    🏆 今日成就与反馈战报
                  </span>
                  <span style={{ fontSize: 11, color: 'var(--primary)', fontWeight: 700 }}>
                    查看殿堂 ({unlockedCount}/{ach.badges.length}) ›
                  </span>
                </div>
                <div style={{ height: 6, borderRadius: 99, background: 'var(--surface-soft)', overflow: 'hidden', marginBottom: 6 }}>
                  <div
                    style={{
                      width: `${ach.todayCompletionPct}%`,
                      height: '100%',
                      borderRadius: 99,
                      background: 'linear-gradient(90deg, #2563eb 0%, #10b981 100%)',
                      transition: 'width 0.25s ease',
                    }}
                  />
                </div>
                <div className="row-between" style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                  <span>
                    完成 <strong style={{ color: 'var(--text)' }}>{ach.todayDone}/{ach.todayTotal}</strong>（{ach.todayCompletionPct}%）
                    {ach.todayAvgRating > 0 ? ` · 均分 ${ach.todayAvgRating}★` : ''}
                  </span>
                  <span style={{ color: 'var(--green)', fontWeight: 700 }}>
                    今日进账 +¥{ach.todayIncome.toFixed(0)}
                  </span>
                </div>
              </div>
            );
          })()}

          {activeAlarms.length > 0 && (() => {
            const nowMs = Date.now();
            const focusAlarm =
              activeAlarms.find((a) => {
                const s = new Date(a.remind_at).getTime();
                const e = a.end_at ? new Date(a.end_at).getTime() : s + 30 * 60000;
                return nowMs >= s && nowMs <= e;
              }) || activeAlarms[0];
            const sMs = new Date(focusAlarm.remind_at).getTime();
            const eMs = focusAlarm.end_at ? new Date(focusAlarm.end_at).getTime() : sMs + 30 * 60000;
            const isRunning = nowMs >= sMs && nowMs <= eMs;
            const isLate = nowMs > eMs;
            const diffMin = Math.max(1, Math.round((sMs - nowMs) / 60000));
            const leftMin = Math.max(1, Math.round((eMs - nowMs) / 60000));
            const countdownLabel =
              diffMin >= 1440
                ? `${Math.floor(diffMin / 1440)}天后`
                : diffMin >= 60
                  ? `${Math.floor(diffMin / 60)}小时${diffMin % 60 > 0 ? `${diffMin % 60}分` : ''}后`
                  : `${diffMin}分钟后`;
            return (
              <div className={`focus-now-card ${isLate ? 'overdue' : ''}`}>
                <div className="row-between" style={{ marginBottom: 6 }}>
                  <span
                    style={{
                      fontSize: 11.5,
                      fontWeight: 800,
                      color: isLate ? 'var(--red)' : 'var(--primary)',
                    }}
                  >
                    {isRunning
                      ? `🎯 任务进行中 · 还剩 ${leftMin} 分钟`
                      : isLate
                        ? '⏰ 当前重点 · 已到点待处理'
                        : `⏭ 即将开始 · ${countdownLabel}`}
                  </span>
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--muted)' }}>
                    {focusAlarm.remind_at.slice(11, 16)}
                    {focusAlarm.end_at ? ` - ${focusAlarm.end_at.slice(11, 16)}` : ''}
                  </span>
                </div>
                <div style={{ fontSize: 17, fontWeight: 800, lineHeight: 1.35 }}>{focusAlarm.title}</div>
                {focusAlarm.description ? (
                  <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 4, lineHeight: 1.45 }}>
                    {focusAlarm.description}
                  </div>
                ) : null}
                <div className="btn-row" style={{ marginTop: 10 }}>
                  <button
                    className="btn btn-primary"
                    style={{ flex: 1, padding: '8px 12px', fontSize: 13 }}
                    onClick={() => openSmartComplete(focusAlarm)}
                  >
                    <CheckCircle2 size={15} /> 完成本项
                  </button>
                  <button
                    className="btn btn-soft"
                    style={{ padding: '8px 12px', fontSize: 13 }}
                    onClick={() => openAdjustModal(focusAlarm)}
                  >
                    延迟 / 不接受
                  </button>
                </div>
              </div>
            );
          })()}

          {activeAlarms.length === 0 && finishedAlarms.length === 0 ? (
            <div className="timeline-card" style={{ textAlign: 'center', color: 'var(--muted)', padding: 28 }}>
              暂无日程安排<br />
              点击右上角 <strong>新建</strong> 添加事项，或使用 <strong>智能规划</strong> 生成今日时间表
            </div>
          ) : (
            <div className="timeline-wrapper">
              {(() => {
                const nowMs = Date.now();
                const timelineAlarms = activeAlarms;

                const getSceneLabel = (a: AlarmItem, base: { label: string; cls: string }) => {
                  if (a.task_type && a.task_type !== 'general' && SCENE_META[a.task_type]) {
                    return SCENE_META[a.task_type];
                  }
                  const inferred = inferTaskTypeFromText(a.title);
                  if (inferred !== 'general' && SCENE_META[inferred]) {
                    return SCENE_META[inferred];
                  }
                  return base;
                };

                return timelineAlarms.map((alarm, idx) => {
                  const isOverdue = new Date(alarm.remind_at).getTime() <= Date.now();
                  const baseScene = SCENE_META[alarm.task_type] || SCENE_META.general;
                  const scene = getSceneLabel(alarm, baseScene);
                  const timeStr = alarm.remind_at.replace('T', ' ').slice(11, 16);
                  const endTimeStr = alarm.end_at ? alarm.end_at.slice(11, 16) : '';
                  const datePart = alarm.remind_at.slice(0, 10);
                  const todayIso = new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
                    .toISOString()
                    .slice(0, 10);
                  const dayLabel = datePart === todayIso ? '今天' : datePart.slice(5);
                  const startMs = new Date(alarm.remind_at).getTime();
                  const endMs = alarm.end_at ? new Date(alarm.end_at).getTime() : startMs + 30 * 60000;
                  const isNowFocus = nowMs >= startMs && nowMs <= endMs;
                  return (
                    <div key={alarm.id} className="tl-center-item">
                      {idx > 0 && <div className="tl-center-stem" />}
                      <div className={`tl-center-pill ${isNowFocus ? 'now' : isOverdue ? 'overdue' : ''}`}>
                        <span>{alarm.remind_enabled === false ? '🔕' : '⏰'}</span>
                        <span>
                          {timelineFilter === 'all' ? `${dayLabel} ` : ''}
                          {timeStr}
                          {endTimeStr ? ` - ${endTimeStr}` : ''}
                        </span>
                        {isNowFocus && <span>· 进行中</span>}
                        {!isNowFocus && alarm.status === 'snoozed' && <span>· 已延迟</span>}
                        {!isNowFocus && alarm.status !== 'snoozed' && isOverdue && <span>· 已到点</span>}
                      </div>

                      <div className="tl-center-card-wrap">
                        <div
                          className={`timeline-card ${isNowFocus ? 'now-focus' : isOverdue ? 'overdue' : ''}`}
                          style={{ padding: '12px 14px' }}
                        >
                          <div className="row-between" style={{ alignItems: 'flex-start' }}>
                            <div style={{ flex: 1, cursor: 'pointer' }} onClick={() => openAdjustModal(alarm)}>
                              <div className="row-between" style={{ marginBottom: 4 }}>
                                <span className={`scene-tag ${scene.cls}`} style={{ padding: '2px 8px', fontSize: 10.5 }}>
                                  {scene.label}
                                </span>
                                <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                                  {alarm.remind_enabled === false
                                    ? '🔕 静音'
                                    : (alarm.lead_minutes ?? (alarm.title.includes('起床') ? 0 : 10)) > 0
                                      ? `🔔 提前${alarm.lead_minutes ?? 10}分+准点`
                                      : '🔔 准点响'}
                                </span>
                              </div>
                              <div style={{ fontSize: 15.5, fontWeight: 700, lineHeight: 1.35 }}>
                                {alarm.title}
                              </div>
                              {alarm.description ? (
                                <div
                                  style={{
                                    fontSize: 12,
                                    color: 'var(--muted)',
                                    marginTop: 3,
                                    lineHeight: 1.4,
                                    display: '-webkit-box',
                                    WebkitLineClamp: 2,
                                    WebkitBoxOrient: 'vertical',
                                    overflow: 'hidden',
                                  }}
                                >
                                  {alarm.description}
                                </div>
                              ) : null}
                            </div>
                          </div>

                          {alarm.subtasks && alarm.subtasks.length > 0 && (
                            <div
                              style={{
                                marginTop: 8,
                                padding: '7px 10px',
                                borderRadius: 11,
                                background: 'var(--surface-soft)',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 5,
                              }}
                            >
                              {alarm.subtasks.map((st) => (
                                <div
                                  key={st.id}
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: 8,
                                  }}
                                >
                                  <label
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: 7,
                                      fontSize: 12,
                                      cursor: 'pointer',
                                      flex: 1,
                                      textDecoration: st.done ? 'line-through' : 'none',
                                      color: st.done ? 'var(--muted)' : 'var(--text)',
                                    }}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={st.done}
                                      onChange={() => void store.toggleSubtask(alarm.id, st.id).then(refreshAll)}
                                    />
                                    <span>{st.title}</span>
                                  </label>
                                  {!st.done && (
                                    <button
                                      className="btn btn-soft"
                                      style={{ padding: '2px 7px', fontSize: 10 }}
                                      onClick={() => {
                                        void store.removeSubtask(alarm.id, st.id).then(() => {
                                          openNewAlarmFromParent(alarm, st.title);
                                          showToast(`已将子任务「${st.title}」转为新任务（已引用类目）`);
                                          void refreshAll();
                                        });
                                      }}
                                    >
                                      转新任务
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}

                          <div className="btn-row" style={{ marginTop: 10, gap: 6 }}>
                            <button
                              className={`btn ${
                                alarm.task_type === 'meal' ||
                                alarm.task_type === 'breakfast' ||
                                alarm.task_type === 'lunch' ||
                                alarm.task_type === 'dinner'
                                  ? 'btn-orange'
                                  : alarm.task_type === 'grocery' || alarm.task_type === 'delivery'
                                    ? 'btn-green'
                                    : 'btn-primary'
                              }`}
                              style={{ flex: 1, padding: '7px 12px', fontSize: 12.5, borderRadius: 12 }}
                              onClick={() => openSmartComplete(alarm)}
                            >
                              <CheckCircle2 size={14} />
                              {alarm.task_type === 'grocery'
                                ? '去买菜核对'
                                : alarm.task_type === 'meal' ||
                                    alarm.task_type === 'breakfast' ||
                                    alarm.task_type === 'lunch' ||
                                    alarm.task_type === 'dinner'
                                  ? '选菜看做法'
                                  : alarm.task_type === 'delivery' ||
                                      alarm.task_type === 'resale' ||
                                      alarm.task_type === 'bill'
                                    ? '结算收益'
                                    : '完成反馈'}
                            </button>
                            <button
                              className="btn btn-soft"
                              style={{ padding: '7px 12px', fontSize: 12.5, borderRadius: 12 }}
                              onClick={() => openAdjustModal(alarm)}
                            >
                              调整 / 不接受
                            </button>
                            <button
                              className="btn btn-danger-soft"
                              style={{ padding: '7px 10px', fontSize: 12, borderRadius: 12 }}
                              onClick={() => {
                                openNativeConfirm({
                                  title: '删除日程',
                                  message: `确定删除日程「${alarm.title}」吗？相关系统闹铃会同步取消。`,
                                  confirmText: '确认删除',
                                  danger: true,
                                  onConfirm: () => {
                                    void store.deleteAlarm(alarm.id).then(() => {
                                      showToast('已删除该日程');
                                      void refreshAll();
                                    });
                                  },
                                });
                              }}
                            >
                              <Trash2 size={13} /> 删除
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                });
              })()}

              {finishedAlarms.length > 0 && (
                <div>
                  <button
                    className="btn btn-soft"
                    style={{ width: '100%', fontSize: 12.5, color: 'var(--muted)' }}
                    onClick={() => setShowFinished((s) => !s)}
                  >
                    {showFinished ? '收起已处理日程' : `查看已处理日程 (${finishedAlarms.length})`}
                  </button>
                  {showFinished && (
                    <div className="timeline-wrapper" style={{ marginTop: 10 }}>
                      {finishedAlarms.map((alarm) => (
                        <div key={alarm.id} className="timeline-card done row-between">
                          <div>
                            <div
                              style={{
                                fontSize: 14,
                                fontWeight: 600,
                                textDecoration: alarm.status === 'skipped' ? 'line-through' : 'none',
                              }}
                            >
                              {alarm.title}
                            </div>
                            <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
                              {alarm.remind_at.replace('T', ' ').slice(5, 16)} ·{' '}
                              {alarm.status === 'done' ? '已完成' : '已不接受'}
                              {alarm.feedback?.rating ? ` · ${'★'.repeat(alarm.feedback.rating)}` : ''}
                            </div>
                            {alarm.feedback?.summary ? (
                              <div style={{ fontSize: 11.5, color: 'var(--primary)', marginTop: 3 }}>
                                反馈：{alarm.feedback.summary}
                              </div>
                            ) : null}
                          </div>
                          <button
                            className="btn btn-danger-soft"
                            style={{ padding: 7 }}
                            onClick={() => void store.deleteAlarm(alarm.id).then(refreshAll)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: 个人健康（身体需求/小知识） vs 我的冰箱（食材存放/采购） */}
      {tab === 'nutrition' && (
        <div>
          <div className="chip-group" style={{ marginTop: 0, marginBottom: 12 }}>
            <button
              className={`chip ${healthSubTab === 'body' ? 'selected' : ''}`}
              style={{ flex: 1, textAlign: 'center', fontWeight: 700 }}
              onClick={() => setHealthSubTab('body')}
            >
              ❤️ 身体需求与小知识
            </button>
            <button
              className={`chip ${healthSubTab === 'fridge' ? 'selected' : ''}`}
              style={{ flex: 1, textAlign: 'center', fontWeight: 700 }}
              onClick={() => setHealthSubTab('fridge')}
            >
              🧊 我的冰箱 ({pantry.length})
            </button>
          </div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <button
              className="btn btn-primary"
              style={{ flex: 1, fontSize: 12, padding: '8px 10px' }}
              onClick={() => setShowMealBuilder(true)}
            >
              🍱 自由搭餐估算营养
            </button>
            <button
              className="btn btn-soft"
              style={{ flex: 1, fontSize: 12, padding: '8px 10px' }}
              onClick={() => setShowAddRecipe(true)}
            >
              ➕ 新增菜谱 / 豆果导入
            </button>
          </div>

          {healthSubTab === 'body' && (
            <>
          <div className="hero-card">
            <div className="row-between">
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 12, color: '#94a3b8' }}>
                  个人健康 · {profile?.goal === 'lose' ? '减脂管理' : profile?.goal === 'gain' ? '增肌管理' : '均衡维持'}
                </div>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: '#e2e8f0', marginTop: 4 }}>
                  体重 {profile?.weight_kg ?? 65}kg
                  {profile?.target_weight_kg ? ` → 目标 ${profile.target_weight_kg}kg` : ''}
                  {profile?.targets?.bmi ? ` · BMI ${profile.targets.bmi}` : ''}
                </div>
                <div style={{ fontSize: 12.5, color: '#cbd5e1', marginTop: 6, lineHeight: 1.45 }}>
                  {nutrition?.recommendations.advice}
                </div>
                <button
                  className="btn"
                  style={{
                    marginTop: 10,
                    background: 'rgba(255,255,255,0.14)',
                    color: '#fff',
                    padding: '5px 11px',
                    fontSize: 11.5,
                  }}
                  onClick={() => setShowProfileModal(true)}
                >
                  健康档案设置
                </button>
              </div>
              {/* 热量圆环 */}
              <div style={{ position: 'relative', width: 84, height: 84, flexShrink: 0 }}>
                <svg width="84" height="84" viewBox="0 0 84 84">
                  <circle cx="42" cy="42" r="34" fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="8" />
                  <circle
                    cx="42"
                    cy="42"
                    r="34"
                    fill="none"
                    stroke="#fb923c"
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={`${(calPct / 100) * 213.6} 213.6`}
                    transform="rotate(-90 42 42)"
                  />
                </svg>
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <strong style={{ fontSize: 15 }}>{calPct}%</strong>
                  <span style={{ fontSize: 10, color: '#cbd5e1' }}>热量</span>
                </div>
              </div>
            </div>
          </div>

          {/* 今日饮水打卡 */}
          {(() => {
            const waterTarget = profile?.targets?.water_ml ?? 2000;
            const waterPct = Math.min(100, Math.round((waterMl / Math.max(1, waterTarget)) * 100));
            return (
              <div className="timeline-card" style={{ marginBottom: 14 }}>
                <div className="row-between">
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 700 }}>💧 今日饮水记录</div>
                    <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                      已饮 {waterMl} ml / 建议 {waterTarget} ml ({waterPct}%)
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      className="btn btn-soft"
                      style={{ padding: '6px 10px', fontSize: 12 }}
                      onClick={() => {
                        const next = store.addWater(250);
                        setWaterMl(next);
                        showToast(`饮水 +250ml（今日累计 ${next}ml）`);
                      }}
                    >
                      +250ml
                    </button>
                    <button
                      className="btn btn-primary"
                      style={{ padding: '6px 10px', fontSize: 12 }}
                      onClick={() => {
                        const next = store.addWater(500);
                        setWaterMl(next);
                        showToast(`饮水 +500ml（今日累计 ${next}ml）`);
                      }}
                    >
                      +500ml
                    </button>
                  </div>
                </div>
                <div
                  style={{
                    height: 6,
                    borderRadius: 999,
                    background: 'var(--surface-soft)',
                    marginTop: 10,
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${waterPct}%`,
                      height: '100%',
                      borderRadius: 999,
                      background: 'var(--primary)',
                      transition: 'width 0.25s ease',
                    }}
                  />
                </div>
              </div>
            );
          })()}

          {/* 体重与健康指标 */}
          {(() => {
            const hM = Math.max(1, (profile?.height_cm || 172) / 100);
            const minIdeal = (18.5 * hM * hM).toFixed(1);
            const maxIdeal = (23.9 * hM * hM).toFixed(1);
            const curW = profile?.weight_kg ?? 65;
            const targetW = profile?.target_weight_kg ?? curW;
            const diffW = Number((curW - targetW).toFixed(1));
            const bmi = profile?.targets?.bmi ?? Number((curW / (hM * hM)).toFixed(1));
            const bmiDesc = bmi < 18.5 ? '偏瘦' : bmi < 24 ? '标准' : bmi < 28 ? '超重' : '肥胖';
            return (
              <div className="timeline-card" style={{ marginBottom: 14 }}>
                <div className="row-between" style={{ marginBottom: 8 }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14.5 }}>⚖️ 体重与健康指标</div>
                    <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
                      标准体重范围 {minIdeal}~{maxIdeal}kg · 距目标 {diffW === 0 ? '已达标' : diffW > 0 ? `减 ${diffW}kg` : `增 ${Math.abs(diffW)}kg`}
                    </div>
                  </div>
                  <button
                    className="btn btn-soft"
                    style={{ padding: '6px 10px', fontSize: 12 }}
                    onClick={() => {
                      openNativePrompt({
                        title: '记录今日体重',
                        message: '请输入当前体重（单位：kg）',
                        defaultValue: String(curW),
                        inputType: 'number',
                        confirmText: '保存',
                        onConfirm: (raw) => {
                          const num = Number(raw);
                          if (!raw || Number.isNaN(num) || num < 20 || num > 300) {
                            showToast('请输入有效体重数字');
                            return;
                          }
                          store.logWeight(num);
                          setWeightLogs(store.listWeightLogs());
                          showToast(`已记录今日体重 ${num.toFixed(1)}kg`);
                          void refreshAll();
                        },
                      });
                    }}
                  >
                    记体重
                  </button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, textAlign: 'center', background: 'var(--surface-soft)', borderRadius: 12, padding: '8px 6px' }}>
                  <div>
                    <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>当前体重</div>
                    <div style={{ fontSize: 15, fontWeight: 800 }}>{curW}kg</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>BMI ({bmiDesc})</div>
                    <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--primary)' }}>{bmi}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>基础代谢</div>
                    <div style={{ fontSize: 15, fontWeight: 800 }}>{profile?.targets?.bmr ?? 1550}</div>
                  </div>
                </div>
                {weightLogs.length > 0 && (
                  <div style={{ marginTop: 8, fontSize: 11.5, color: 'var(--muted)' }}>
                    最近记录：{weightLogs.slice(-4).map((w) => `${w.date.slice(5)}(${w.weight_kg}kg)`).join(' → ')}
                  </div>
                )}
              </div>
            );
          })()}

          <div className="timeline-card" style={{ marginBottom: 14 }}>
            <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 10 }}>今日营养达标度</div>
            {[
              { label: '蛋白质', val: nutrition?.totals.protein_g ?? 0, target: nutrition?.targets.protein_g ?? 75, unit: 'g', color: '#2563eb' },
              { label: '蔬菜膳食纤维', val: nutrition?.totals.veggies_g ?? 0, target: nutrition?.targets.veggies_g ?? 400, unit: 'g', color: '#059669' },
              { label: '碳水化合物', val: nutrition?.totals.carbs_g ?? 0, target: nutrition?.targets.carbs_g ?? 230, unit: 'g', color: '#ea580c' },
            ].map((bar) => {
              const pct = Math.min(100, Math.round((bar.val / Math.max(1, bar.target)) * 100));
              return (
                <div key={bar.label} style={{ marginBottom: 10 }}>
                  <div className="row-between" style={{ fontSize: 12 }}>
                    <span>{bar.label}</span>
                    <span style={{ color: 'var(--muted)' }}>
                      {bar.val} / {bar.target} {bar.unit} ({pct}%)
                    </span>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${pct}%`, background: bar.color }} />
                  </div>
                </div>
              );
            })}
          </div>

          {/* 身体需求与健康小知识 */}
          <div className="timeline-card" style={{ marginBottom: 14, background: 'var(--primary-soft)', borderColor: 'rgba(37, 99, 235, 0.22)' }}>
            <div style={{ fontWeight: 700, fontSize: 14.5, color: 'var(--primary)', marginBottom: 8 }}>
              💡 今日身体需求与健康小知识
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text)', lineHeight: 1.6, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div>
                • <strong>当前身体需求</strong>：今日还需补充约{' '}
                {Math.max(0, (nutrition?.targets.calories ?? 2000) - (nutrition?.totals.calories ?? 0))} kcal 热量、
                {Math.max(0, Math.round((nutrition?.targets.protein_g ?? 75) - (nutrition?.totals.protein_g ?? 0)))}g 优质蛋白、
                {Math.max(0, (profile?.targets?.water_ml ?? 2000) - waterMl)}ml 饮水。
              </div>
              <div>
                • <strong>外勤跑单护膝补水</strong>：跑单途中每小时饮水 150~200ml，避免长时间憋尿或空腹饮用冰水；晚间收工后可拉伸小腿与腰背 5 分钟。
              </div>
              <div>
                • <strong>{profile?.goal === 'lose' ? '减脂饮食贴士' : profile?.goal === 'gain' ? '增肌饮食贴士' : '均衡作息贴士'}</strong>：
                {profile?.goal === 'lose'
                  ? '晚餐减少精制主食，优先清瘦牛羊肉、鸡蛋与绿叶蔬菜，睡前 3 小时不再进食。'
                  : profile?.goal === 'gain'
                    ? '运动或重体力时段后 1 小时内补充足量蛋白质（鸡蛋/牛肉/牛奶）与碳水，助力肌肉恢复。'
                    : '保持三餐规律进食，少油少盐，每天蔬菜摄入不少于 400g，维持稳定代谢节律。'}
              </div>
            </div>
          </div>
            </>
          )}

          {healthSubTab === 'fridge' && (
            <>
          <div className="section-header" style={{ marginTop: 0 }}>
            <span className="section-title">
              <ChefHat size={17} color="var(--orange)" /> 关联冰箱推荐菜谱
            </span>
          </div>
          <div className="timeline-wrapper">
            {[
              ...(nutrition?.recommendations.home_options || []),
              ...(nutrition?.recommendations.takeout_options || []),
            ].map((opt) => {
              const isOpen = expandedRecipe === opt.dish_name;
              return (
                <div key={opt.dish_name} className="timeline-card">
                  <div className="row-between">
                    <span className={`scene-tag ${opt.mode === 'home' ? 'tag-grocery' : 'tag-meal'}`}>
                      {opt.mode === 'home'
                        ? `${opt.difficulty} · 约${opt.cook_minutes}分钟`
                        : '外卖优选'}
                    </span>
                    <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                      {opt.calories} kcal · 蛋白 {opt.protein_g}g · ¥{opt.est_cost}
                    </span>
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 15.5, marginTop: 8 }}>{opt.dish_name}</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>{opt.reason}</div>
                  {opt.cookware && opt.cookware.length > 0 && (
                    <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 5 }}>
                      需用锅具：{opt.cookware.join('、')}
                      {opt.missing_cookware && opt.missing_cookware.length > 0 ? (
                        <span style={{ color: 'var(--red)', marginLeft: 6 }}>
                          （缺：{opt.missing_cookware.join('、')}）
                        </span>
                      ) : null}
                    </div>
                  )}

                  {opt.matched_pantry && opt.matched_pantry.length > 0 && (
                    <div style={{ fontSize: 12, color: 'var(--green)', marginTop: 6 }}>
                      冰箱已有（做完自动扣减）：{opt.matched_pantry.join('、')}
                    </div>
                  )}
                  {((opt.to_buy && opt.to_buy.length > 0) ||
                    (opt.missing_seasonings && opt.missing_seasonings.length > 0)) && (
                    <div
                      style={{
                        marginTop: 8,
                        padding: '8px 10px',
                        borderRadius: 10,
                        background: 'var(--orange-soft)',
                        fontSize: 12,
                      }}
                    >
                      {opt.to_buy && opt.to_buy.length > 0 && (
                        <div style={{ color: 'var(--orange)' }}>
                          <strong>需买主料：</strong>
                          {opt.to_buy.join('、')}
                        </div>
                      )}
                      {opt.missing_seasonings && opt.missing_seasonings.length > 0 && (
                        <div style={{ color: 'var(--red)', marginTop: 3 }}>
                          <strong>缺调料：</strong>
                          {opt.missing_seasonings.join('、')}
                        </div>
                      )}
                      <button
                        className="btn btn-soft"
                        style={{ marginTop: 6, padding: '5px 10px', fontSize: 11.5, width: '100%' }}
                        onClick={() =>
                          void handleAddMissingToGrocery(
                            opt.dish_name,
                            opt.to_buy || [],
                            opt.missing_seasonings || [],
                          )
                        }
                      >
                        + 生成采购核对清单
                      </button>
                    </div>
                  )}

                  {isOpen && (
                    <div
                      style={{
                        marginTop: 12,
                        padding: 12,
                        borderRadius: 14,
                        background: 'var(--surface-soft)',
                        fontSize: 12.5,
                        lineHeight: 1.6,
                      }}
                    >
                      <div style={{ fontWeight: 700, marginBottom: 6 }}>用料清单</div>
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '1fr 1fr',
                          gap: '4px 10px',
                          marginBottom: 10,
                          fontSize: 12,
                        }}
                      >
                        {opt.ingredients_detail.map((ing) => (
                          <div key={ing.name} className="row-between" style={{ borderBottom: '1px dashed var(--border)', paddingBottom: 3 }}>
                            <span>{ing.name}</span>
                            <span style={{ color: 'var(--muted)' }}>{ing.amount}</span>
                          </div>
                        ))}
                      </div>

                      <div style={{ fontWeight: 700, marginBottom: 6 }}>
                        {opt.mode === 'home' ? '烹饪步骤（可一键计时）' : '健康点单指南'}
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {opt.rich_steps.map((st, idx) => (
                          <div key={idx} style={{ background: 'var(--surface)', padding: '8px 10px', borderRadius: 10 }}>
                            <div className="row-between">
                              <strong style={{ fontSize: 12.5 }}>
                                {idx + 1}. {st.title}
                                {st.heat ? (
                                  <span style={{ fontWeight: 500, color: 'var(--orange)', marginLeft: 6 }}>
                                    [{st.heat}]
                                  </span>
                                ) : null}
                              </strong>
                              {st.timerMinutes ? (
                                <button
                                  className="btn btn-soft"
                                  style={{ padding: '3px 8px', fontSize: 11, color: 'var(--orange)' }}
                                  onClick={() => startCookTimer(st.title, st.timerMinutes!)}
                                >
                                  ⏱️ 计时{st.timerMinutes}m
                                </button>
                              ) : null}
                            </div>
                            <div style={{ color: 'var(--muted)', marginTop: 3, fontSize: 12 }}>{st.detail}</div>
                          </div>
                        ))}
                      </div>

                      <div
                        style={{
                          marginTop: 10,
                          padding: '7px 10px',
                          borderRadius: 10,
                          background: 'var(--orange-soft)',
                          color: 'var(--orange)',
                          fontSize: 11.5,
                        }}
                      >
                        <strong>小贴士：</strong>
                        {opt.tips}
                      </div>
                    </div>
                  )}

                  <div className="btn-row">
                    <button
                      className="btn btn-soft"
                      onClick={() => setExpandedRecipe(isOpen ? null : opt.dish_name)}
                    >
                      {isOpen ? '收起菜谱' : '看详细菜谱'}
                    </button>
                    <button
                      className="btn btn-orange"
                      style={{ flex: 1 }}
                      onClick={() =>
                        void store
                          .logMeal({
                            meal_slot: nutrition?.recommendations.meal_slot || '正餐',
                            mode: opt.mode,
                            dish_name: opt.dish_name,
                            calories: opt.calories,
                            protein_g: opt.protein_g,
                            carbs_g: opt.carbs_g,
                            fat_g: opt.fat_g,
                            veggies_g: opt.veggies_g,
                            cost: opt.est_cost,
                          })
                          .then(() => {
                            showToast('已记录营养与餐费');
                            void refreshAll();
                          })
                      }
                    >
                      吃了这顿（同步记账）
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="section-header">
            <span className="section-title">
              <ShoppingBasket size={17} color="var(--green)" /> 食材库存管理
            </span>
          </div>
          <div className="timeline-card">
            <div className="row-between">
              <input
                className="input"
                style={{ marginTop: 0 }}
                placeholder="手动补充食材（如：鸡蛋、牛肉）"
                value={newPantryName}
                onChange={(e) => setNewPantryName(e.target.value)}
              />
              <button
                className="btn btn-green"
                onClick={() => {
                  if (!newPantryName.trim()) return;
                  void store.addPantry(newPantryName).then(() => {
                    setNewPantryName('');
                    void refreshAll();
                  });
                }}
              >
                入库
              </button>
            </div>
            <div className="chip-group">
              {pantry.length === 0 ? (
                <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                  暂无库存食材，完成采购后将自动入库并计算保质期
                </span>
              ) : (
                pantry.map((item) => (
                  <button
                    key={item.id}
                    className="chip selected"
                    onClick={() => void store.consumePantry(item.id).then(refreshAll)}
                  >
                    {item.name}
                    {item.days_left !== null && item.days_left !== undefined ? `(${item.days_left}天)` : ''} ×
                  </button>
                ))
              )}
            </div>

            {(() => {
              const kitchen = store.getKitchenSetup();
              return (
                <div style={{ marginTop: 14, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>
                    常备调料（已选中表示库存充足）
                  </div>
                  <div className="chip-group" style={{ marginTop: 0 }}>
                    {kitchen.allSeasonings.map((s) => (
                      <button
                        key={s}
                        className={`chip ${kitchen.seasonings.includes(s) ? 'selected' : ''}`}
                        onClick={() => {
                          store.toggleKitchenItem('seasoning', s);
                          void refreshAll();
                        }}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                  <div style={{ fontSize: 12.5, fontWeight: 700, margin: '12px 0 6px' }}>
                    家里现有锅具
                  </div>
                  <div className="chip-group" style={{ marginTop: 0 }}>
                    {kitchen.allCookware.map((cw) => (
                      <button
                        key={cw}
                        className={`chip ${kitchen.cookware.includes(cw) ? 'selected' : ''}`}
                        onClick={() => {
                          store.toggleKitchenItem('cookware', cw);
                          void refreshAll();
                        }}
                      >
                        {cw}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>

          {(() => {
            const rec = store.getSmartGroceryRecommendation();
            return (
              <div className="timeline-card" style={{ marginTop: 12, borderColor: 'rgba(5, 150, 105, 0.28)' }}>
                <div className="row-between" style={{ marginBottom: 6 }}>
                  <span style={{ fontWeight: 700, fontSize: 14 }}>采购建议（按保鲜期分类）</span>
                  <span style={{ fontSize: 11, color: 'var(--green)', fontWeight: 600 }}>
                    库存 {rec.pantrySummary.length}样 · 调料 {rec.seasoningSummary.length}种
                  </span>
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.5 }}>{rec.reason}</div>

                {rec.dailyBuy.length > 0 && (
                  <div
                    style={{
                      marginTop: 8,
                      padding: '8px 10px',
                      borderRadius: 10,
                      background: 'var(--green-soft)',
                      fontSize: 12,
                    }}
                  >
                    <div style={{ fontWeight: 700, color: 'var(--green)' }}>🥬 零星日常采购（短保 1~4 天 · 顺路买）</div>
                    <div style={{ marginTop: 3 }}>{rec.dailyBuy.join('、')}</div>
                  </div>
                )}

                {rec.bulkBuy.length > 0 && (
                  <div
                    style={{
                      marginTop: 8,
                      padding: '8px 10px',
                      borderRadius: 10,
                      background: 'var(--primary-soft)',
                      fontSize: 12,
                    }}
                  >
                    <div style={{ fontWeight: 700, color: 'var(--primary)' }}>🛒 超市统采（耐放 ≥7 天 / 调料 · 集中买）</div>
                    <div style={{ marginTop: 3 }}>{rec.bulkBuy.join('、')}</div>
                  </div>
                )}

                <div className="btn-row" style={{ marginTop: 10 }}>
                  {rec.dailyBuy.length > 0 && (
                    <button
                      className="btn btn-green"
                      style={{ flex: 1, fontSize: 12 }}
                      onClick={() =>
                        void handleAddMissingToGrocery(
                          `日常零星采购(${rec.targetDishes.join('、') || '生鲜'})`,
                          rec.dailyBuy,
                          [],
                        )
                      }
                    >
                      生成日常采购
                    </button>
                  )}
                  {rec.bulkBuy.length > 0 && (
                    <button
                      className="btn btn-primary"
                      style={{ flex: 1, fontSize: 12 }}
                      onClick={() =>
                        void handleAddMissingToGrocery(
                          `超市统采(${rec.targetDishes.join('、') || '耐放/调料'})`,
                          rec.bulkBuy.filter((x) => !x.startsWith('调料:')),
                          rec.buySeasonings,
                        )
                      }
                    >
                      生成超市统采
                    </button>
                  )}
                  {rec.dailyBuy.length === 0 && rec.bulkBuy.length === 0 && (
                    <button
                      className="btn btn-green"
                      style={{ flex: 1, fontSize: 12 }}
                      onClick={() => void handleAddMissingToGrocery('日常生鲜补充', ['时令绿叶菜 300g', '水果 500g'], [])}
                    >
                      生成补充采购日程
                    </button>
                  )}
                </div>
              </div>
            );
          })()}
            </>
          )}
        </div>
      )}

      {/* Tab 3: 全功能专业账本 */}
      {tab === 'ledger' && (
        <div>
          <div className="hero-card">
            <div className="row-between">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  className="btn"
                  style={{ background: 'rgba(255,255,255,0.14)', color: '#fff', padding: '4px 9px', fontSize: 12 }}
                  onClick={() => shiftMonth(-1)}
                >
                  ◀
                </button>
                <span style={{ fontSize: 13.5, fontWeight: 700, color: '#fff' }}>{currentMonth} 账本</span>
                <button
                  className="btn"
                  style={{ background: 'rgba(255,255,255,0.14)', color: '#fff', padding: '4px 9px', fontSize: 12 }}
                  onClick={() => shiftMonth(1)}
                >
                  ▶
                </button>
              </div>
              <button
                className="btn"
                style={{ background: 'rgba(255,255,255,0.16)', color: '#fff', padding: '5px 10px', fontSize: 12 }}
                onClick={() => {
                  openNativePrompt({
                    title: '设置本月支出预算',
                    message: '输入金额（元），超过时会自动提醒',
                    defaultValue: String(summary?.budget_limit ?? 3000),
                    inputType: 'number',
                    confirmText: '保存预算',
                    onConfirm: (raw) => {
                      if (raw && !Number.isNaN(Number(raw))) {
                        void store.setBudget(Number(raw), currentMonth).then(refreshAll);
                      }
                    },
                  });
                }}
              >
                {summary?.budget_limit ? `预算 ¥${summary.budget_limit}` : '设置预算'}
              </button>
            </div>
            <div style={{ fontSize: 30, fontWeight: 800, margin: '8px 0' }}>
              ¥ {summary ? summary.balance.toFixed(2) : '0.00'}
            </div>
            <div className="row-between" style={{ fontSize: 12.5, color: '#cbd5e1' }}>
              <span>总收入 +¥{summary?.total_income.toFixed(2) ?? '0.00'}</span>
              <span>总支出 -¥{summary?.total_expense.toFixed(2) ?? '0.00'}</span>
            </div>
            {summary?.budget_limit ? (
              <div style={{ marginTop: 10 }}>
                <div className="row-between" style={{ fontSize: 11, color: '#cbd5e1', marginBottom: 4 }}>
                  <span>预算已用 {budgetPct}%</span>
                  <span>剩余 ¥{Math.max(0, summary.budget_limit - summary.total_expense).toFixed(0)}</span>
                </div>
                <div className="progress-track" style={{ background: 'rgba(255,255,255,0.18)', marginTop: 0 }}>
                  <div
                    className="progress-fill"
                    style={{
                      width: `${budgetPct}%`,
                      background: budgetPct > 90 ? '#f87171' : '#34d399',
                    }}
                  />
                </div>
              </div>
            ) : null}
          </div>

          {/* 账本相互信息：业务交叉净利、往来对象与应收应付 */}
          {transactions.length > 0 && (() => {
            const runInc = transactions
              .filter((t) => t.tx_type === 'income' && t.category.includes('跑单'))
              .reduce((s, t) => s + t.amount, 0);
            const runCost = transactions
              .filter((t) => t.tx_type === 'expense' && (t.category.includes('跑单') || /(充电|加油|换电)/.test(t.note || '')))
              .reduce((s, t) => s + t.amount, 0);
            const agentInc = transactions
              .filter((t) => t.tx_type === 'income' && /(代销|特产)/.test(t.category))
              .reduce((s, t) => s + t.amount, 0);
            const agentCost = transactions
              .filter((t) => t.tx_type === 'expense' && /(代销|特产|厂家|快递|打包)/.test(`${t.category} ${t.note || ''}`))
              .reduce((s, t) => s + t.amount, 0);
            const foodCost = transactions
              .filter((t) => t.tx_type === 'expense' && /(买菜|餐饮)/.test(t.category))
              .reduce((s, t) => s + t.amount, 0);

            const globalUnsettled = store.getGlobalUnsettledSummary();
            const receivable = globalUnsettled.receivable;
            const payable = globalUnsettled.payable;

            const cpMap = new Map<
              string,
              { name: string; inc: number; exp: number; count: number; unsettled: number }
            >();
            transactions.forEach((t) => {
              const name = (t.counterparty || '').trim();
              if (!name) return;
              const prev = cpMap.get(name) || { name, inc: 0, exp: 0, count: 0, unsettled: 0 };
              if (t.tx_type === 'income') prev.inc += t.amount;
              else prev.exp += t.amount;
              prev.count += 1;
              if (t.settlement_status === 'receivable' || t.settlement_status === 'payable') prev.unsettled += 1;
              cpMap.set(name, prev);
            });
            const cpList = Array.from(cpMap.values()).sort((a, b) => b.count - a.count);

            return (
              <div className="timeline-card" style={{ marginBottom: 14 }}>
                <div className="row-between" style={{ marginBottom: 8 }}>
                  <span style={{ fontWeight: 700, fontSize: 14 }}>🤝 往来关系与业务净利</span>
                  <span style={{ fontSize: 11, color: 'var(--muted)' }}>收支联动 · 相互信息</span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, marginBottom: 10 }}>
                  <div style={{ background: 'var(--surface-soft)', borderRadius: 12, padding: '8px 10px' }}>
                    <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>跑单净利</div>
                    <div
                      className="num-tabular"
                      style={{
                        fontSize: 14,
                        fontWeight: 800,
                        marginTop: 2,
                        color: runInc - runCost >= 0 ? 'var(--green)' : 'var(--red)',
                      }}
                    >
                      ¥{(runInc - runCost).toFixed(0)}
                    </div>
                    <div style={{ fontSize: 9.5, color: 'var(--muted)' }}>
                      收{runInc.toFixed(0)}/本{runCost.toFixed(0)}
                    </div>
                  </div>
                  <div style={{ background: 'var(--surface-soft)', borderRadius: 12, padding: '8px 10px' }}>
                    <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>特产代销</div>
                    <div
                      className="num-tabular"
                      style={{
                        fontSize: 14,
                        fontWeight: 800,
                        marginTop: 2,
                        color: agentInc - agentCost >= 0 ? 'var(--green)' : 'var(--red)',
                      }}
                    >
                      ¥{(agentInc - agentCost).toFixed(0)}
                    </div>
                    <div style={{ fontSize: 9.5, color: 'var(--muted)' }}>
                      收{agentInc.toFixed(0)}/本{agentCost.toFixed(0)}
                    </div>
                  </div>
                  <div style={{ background: 'var(--surface-soft)', borderRadius: 12, padding: '8px 10px' }}>
                    <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>买菜餐饮</div>
                    <div className="num-tabular" style={{ fontSize: 14, fontWeight: 800, marginTop: 2, color: 'var(--text)' }}>
                      ¥{foodCost.toFixed(0)}
                    </div>
                    <div style={{ fontSize: 9.5, color: 'var(--muted)' }}>本月食费</div>
                  </div>
                </div>

                {(receivable > 0 || payable > 0) && (
                  <div
                    className="row-between"
                    style={{
                      background: 'rgba(234, 88, 12, 0.08)',
                      border: '1px solid rgba(234, 88, 12, 0.25)',
                      borderRadius: 10,
                      padding: '8px 10px',
                      marginBottom: cpList.length > 0 ? 10 : 0,
                      fontSize: 12,
                      cursor: 'pointer',
                    }}
                    onClick={() =>
                      setTxFilterSettlement((prev) => (prev === 'unsettled' ? 'all' : 'unsettled'))
                    }
                  >
                    <span>
                      {receivable > 0 ? `待收(欠我) ¥${receivable.toFixed(0)} ` : ''}
                      {payable > 0 ? `· 待付(我欠) ¥${payable.toFixed(0)}` : ''}
                    </span>
                    <strong style={{ color: 'var(--orange)', fontSize: 11.5 }}>
                      {txFilterSettlement === 'unsettled' ? '显示全部' : '只看待结清'}
                    </strong>
                  </div>
                )}

                {cpList.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {cpList.map((cp) => {
                      const active = txFilterCounterparty === cp.name;
                      const net = cp.inc - cp.exp;
                      return (
                        <button
                          key={cp.name}
                          className={`chip ${active ? 'selected' : ''}`}
                          style={{ fontSize: 11, padding: '5px 10px' }}
                          onClick={() =>
                            setTxFilterCounterparty((prev) => (prev === cp.name ? 'all' : cp.name))
                          }
                        >
                          @{cp.name} · {net >= 0 ? `+¥${net.toFixed(0)}` : `-¥${Math.abs(net).toFixed(0)}`}
                          {cp.unsettled > 0 ? ` (${cp.unsettled}笔待结)` : ''}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {/* 账户收支分布 */}
          {transactions.length > 0 && (() => {
            const accStats = Array.from(new Set([...ACCOUNTS, ...customAccounts])).map((acc) => {
              const list = transactions.filter((t) => t.account === acc);
              const inc = list.filter((t) => t.tx_type === 'income').reduce((s, t) => s + t.amount, 0);
              const exp = list.filter((t) => t.tx_type === 'expense').reduce((s, t) => s + t.amount, 0);
              return { acc, inc, exp, net: inc - exp, count: list.length };
            }).filter((x) => x.count > 0);
            if (accStats.length === 0) return null;
            return (
              <div className="timeline-card" style={{ marginBottom: 14 }}>
                <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 8 }}>账户收支统计</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
                  {accStats.map((a) => {
                    const dotColor =
                      a.acc === '微信'
                        ? '#10b981'
                        : a.acc === '支付宝'
                          ? '#3b82f6'
                          : a.acc === '信用卡'
                            ? '#f97316'
                            : '#8b5cf6';
                    return (
                    <div
                      key={a.acc}
                      style={{
                        background: 'var(--surface-soft)',
                        borderRadius: 14,
                        padding: '10px 12px',
                        fontSize: 12,
                      }}
                    >
                      <div className="row-between">
                        <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <span className="acc-dot" style={{ background: dotColor }} />
                          {a.acc}
                        </strong>
                        <span style={{ fontSize: 10.5, color: 'var(--muted)' }}>{a.count}笔</span>
                      </div>
                      <div className="num-tabular" style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 5 }}>
                        收 ¥{a.inc.toFixed(0)} · 支 ¥{a.exp.toFixed(0)}
                      </div>
                    </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {(summary?.total_expense || 0) > 0 || (summary?.total_income || 0) > 0 ? (
            <div className="timeline-card" style={{ marginBottom: 14 }}>
              <div className="row-between" style={{ marginBottom: 12 }}>
                <span className="section-title" style={{ fontSize: 15 }}>
                  <PieChart size={16} color="var(--primary)" /> {chartMode === 'expense' ? '支出' : '收入'}构成
                </span>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button
                    className={`chip ${chartMode === 'expense' ? 'selected' : ''}`}
                    style={{ padding: '4px 10px', fontSize: 11.5 }}
                    onClick={() => setChartMode('expense')}
                  >
                    支出
                  </button>
                  <button
                    className={`chip ${chartMode === 'income' ? 'selected' : ''}`}
                    style={{ padding: '4px 10px', fontSize: 11.5 }}
                    onClick={() => setChartMode('income')}
                  >
                    收入
                  </button>
                </div>
              </div>
              {donutSegments.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--muted)', textAlign: 'center', padding: 12 }}>
                  本月暂无{chartMode === 'expense' ? '支出' : '收入'}记录
                </div>
              ) : (
                <div className="row-between" style={{ alignItems: 'center', gap: 16 }}>
                  <svg width="96" height="96" viewBox="0 0 96 96" style={{ flexShrink: 0 }}>
                    {donutSegments.map((seg) => (
                      <circle
                        key={seg.category}
                        cx="48"
                        cy="48"
                        r="36"
                        fill="none"
                        stroke={seg.color}
                        strokeWidth="12"
                        strokeDasharray={seg.dasharray}
                        strokeDashoffset={seg.dashoffset}
                        transform="rotate(-90 48 48)"
                      />
                    ))}
                  </svg>
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {donutSegments.map((seg) => (
                      <div key={seg.category} className="row-between" style={{ fontSize: 12 }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: '50%',
                              background: seg.color,
                              display: 'inline-block',
                            }}
                          />
                          {seg.category}
                        </span>
                        <strong>
                          ¥{seg.total} ({seg.pct}%)
                        </strong>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : null}

          <div className="section-header">
            <span className="section-title">
              <Wallet size={17} color="var(--green)" /> 收支流水
            </span>
            <button className="btn btn-primary" onClick={() => setShowAddTx(true)}>
              <Plus size={16} /> 记一笔
            </button>
          </div>

          {(() => {
            const cats = Array.from(new Set(transactions.map((t) => t.category)));
            const q = txSearch.trim().toLowerCase();
            const filteredTx = transactions.filter((t) => {
              if (txFilterType !== 'all' && t.tx_type !== txFilterType) return false;
              if (txFilterCat !== 'all' && t.category !== txFilterCat) return false;
              if (txFilterCounterparty !== 'all' && (t.counterparty || '') !== txFilterCounterparty) return false;
              if (
                txFilterSettlement === 'unsettled' &&
                t.settlement_status !== 'receivable' &&
                t.settlement_status !== 'payable'
              )
                return false;
              if (
                q &&
                !`${t.category} ${t.note} ${t.account} ${t.counterparty || ''} ${t.related_title || ''}`
                  .toLowerCase()
                  .includes(q)
              )
                return false;
              return true;
            });
            const filteredSum = filteredTx.reduce(
              (acc, t) => acc + (t.tx_type === 'income' ? t.amount : -t.amount),
              0,
            );

            // 按日期分组
            const groups = new Map<string, Transaction[]>();
            for (const t of filteredTx) {
              const dKey = t.tx_time.slice(0, 10);
              const list = groups.get(dKey) || [];
              list.push(t);
              groups.set(dKey, list);
            }

            return (
              <>
                <input
                  className="input"
                  style={{ marginTop: 0, marginBottom: 8 }}
                  placeholder="搜索账单（分类、备注、账户、往来对象或关联日程）"
                  value={txSearch}
                  onChange={(e) => setTxSearch(e.target.value)}
                />
                <div className="chip-group" style={{ marginTop: 0, marginBottom: 6 }}>
                  {(
                    [
                      ['all', '全部'],
                      ['income', '收入'],
                      ['expense', '支出'],
                    ] as const
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      className={`chip ${txFilterType === k ? 'selected' : ''}`}
                      onClick={() => setTxFilterType(k)}
                    >
                      {label}
                    </button>
                  ))}
                  <button
                    className={`chip ${txFilterSettlement === 'unsettled' ? 'selected' : ''}`}
                    style={{ fontSize: 11.5 }}
                    onClick={() =>
                      setTxFilterSettlement((prev) => (prev === 'unsettled' ? 'all' : 'unsettled'))
                    }
                  >
                    待结清
                  </button>
                  {txFilterCounterparty !== 'all' && (
                    <button
                      className="chip selected"
                      style={{ fontSize: 11.5 }}
                      onClick={() => setTxFilterCounterparty('all')}
                    >
                      @{txFilterCounterparty} ×
                    </button>
                  )}
                  {cats.map((c) => (
                    <button
                      key={c}
                      className={`chip ${txFilterCat === c ? 'selected' : ''}`}
                      style={{ fontSize: 11.5 }}
                      onClick={() => setTxFilterCat((prev) => (prev === c ? 'all' : c))}
                    >
                      {c}
                    </button>
                  ))}
                </div>
                {filteredTx.length > 0 && (
                  <div style={{ fontSize: 11.5, color: 'var(--muted)', marginBottom: 8 }}>
                    共 {filteredTx.length} 笔 · 净额 {filteredSum >= 0 ? `+¥${filteredSum.toFixed(2)}` : `-¥${Math.abs(filteredSum).toFixed(2)}`}（点击任意条目可编辑）
                  </div>
                )}
                <div className="timeline-wrapper">
                  {filteredTx.length === 0 ? (
                    <div className="timeline-card" style={{ textAlign: 'center', color: 'var(--muted)' }}>
                      当前筛选暂无记账记录
                    </div>
                  ) : (
                    Array.from(groups.entries()).map(([dateStr, items]) => {
                      const dayInc = items.filter((i) => i.tx_type === 'income').reduce((s, i) => s + i.amount, 0);
                      const dayExp = items.filter((i) => i.tx_type === 'expense').reduce((s, i) => s + i.amount, 0);
                      return (
                        <div key={dateStr} style={{ width: '100%', marginBottom: 10 }}>
                          <div className="row-between" style={{ fontSize: 11.5, color: 'var(--muted)', marginBottom: 5, padding: '0 4px' }}>
                            <strong>{dateStr}</strong>
                            <span>
                              {dayInc > 0 ? `收 +¥${dayInc.toFixed(0)} ` : ''}
                              {dayExp > 0 ? `支 -¥${dayExp.toFixed(0)}` : ''}
                            </span>
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            {items.map((tx) => (
                              <div
                                key={tx.id}
                                className="timeline-card row-between"
                                style={{ cursor: 'pointer', padding: '11px 13px' }}
                                onClick={() => {
                                  setEditingTx(tx);
                                  setEditTxType(tx.tx_type);
                                  setEditTxAmount(String(tx.amount));
                                  setEditTxCategory(tx.category);
                                  setEditTxAccount(tx.account || '微信');
                                  setEditTxNote(tx.note || '');
                                  setEditTxCounterparty(tx.counterparty || '');
                                  setEditTxSettlement(tx.settlement_status || 'settled');
                                  setEditTxRelatedTitle(tx.related_title || '');
                                }}
                              >
                                <div style={{ flex: 1, paddingRight: 8 }}>
                                  <div style={{ fontWeight: 600, fontSize: 14.5, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 5 }}>
                                    <span>{tx.category}</span>
                                    <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                                      [{tx.account}]
                                    </span>
                                    {tx.counterparty && (
                                      <span
                                        style={{
                                          fontSize: 10.5,
                                          padding: '1px 6px',
                                          borderRadius: 999,
                                          background: 'var(--primary-soft)',
                                          color: 'var(--primary)',
                                        }}
                                      >
                                        @{tx.counterparty}
                                      </span>
                                    )}
                                    {tx.settlement_status === 'receivable' && (
                                      <span
                                        style={{
                                          fontSize: 10.5,
                                          padding: '1px 6px',
                                          borderRadius: 999,
                                          background: 'rgba(16, 185, 129, 0.14)',
                                          color: 'var(--green)',
                                        }}
                                      >
                                        待收
                                      </span>
                                    )}
                                    {tx.settlement_status === 'payable' && (
                                      <span
                                        style={{
                                          fontSize: 10.5,
                                          padding: '1px 6px',
                                          borderRadius: 999,
                                          background: 'rgba(234, 88, 12, 0.14)',
                                          color: 'var(--orange)',
                                        }}
                                      >
                                        待付
                                      </span>
                                    )}
                                  </div>
                                  <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 3 }}>
                                    {tx.tx_time.slice(11, 16)}
                                    {tx.related_title ? ` · 🔗 ${tx.related_title}` : ''}
                                    {tx.note ? ` · ${tx.note}` : ''}
                                  </div>
                                </div>
                                <div className="row-between" style={{ gap: 6 }} onClick={(e) => e.stopPropagation()}>
                                  <strong
                                    style={{
                                      fontSize: 15.5,
                                      color: tx.tx_type === 'expense' ? 'var(--red)' : 'var(--green)',
                                    }}
                                  >
                                    {tx.tx_type === 'expense' ? '-' : '+'}¥{tx.amount.toFixed(2)}
                                  </strong>
                                  {(tx.settlement_status === 'receivable' || tx.settlement_status === 'payable') && (
                                    <button
                                      className="btn btn-green"
                                      style={{ padding: '4px 8px', fontSize: 11 }}
                                      onClick={() =>
                                        void store
                                          .updateTransaction(tx.id, { settlement_status: 'settled' })
                                          .then(() => {
                                            showToast('已标记为结清');
                                            void refreshAll();
                                          })
                                      }
                                    >
                                      结清
                                    </button>
                                  )}
                                  <button
                                    className="btn btn-soft"
                                    style={{ padding: 6 }}
                                    onClick={() => {
                                      openNativeConfirm({
                                        title: '删除账单',
                                        message: `确定删除这笔「${tx.category} ¥${tx.amount}」吗？`,
                                        confirmText: '删除',
                                        danger: true,
                                        onConfirm: () => {
                                          void store.deleteTransaction(tx.id).then(() => {
                                            showToast('已删除账单');
                                            void refreshAll();
                                          });
                                        },
                                      });
                                    }}
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            );
          })()}
        </div>
      )}

      {/* Tab 4: 真正的 App 设置页 */}
      {tab === 'settings' && (
        <div>
          <div className="section-header">
            <span className="section-title">设置</span>
            <span className="status-pill">{APP_VERSION}</span>
          </div>

          <div className="timeline-card" style={{ marginBottom: 12 }}>
            <div className="row-between" style={{ marginBottom: 8 }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14.5 }}>闹铃与系统权限</div>
                <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
                  系统级独立闹铃引擎，支持锁屏与后台准时提醒
                </div>
              </div>
              <button
                className="btn btn-orange"
                style={{ padding: '7px 12px', fontSize: 12 }}
                onClick={() =>
                  void scheduleTestAlarm5Sec().then((ok) => {
                    void getScheduledAlarmsInfo().then(setGuardInfo);
                    showToast(ok ? '已预约 5 秒后测试响铃，可锁屏或退至后台验证' : '请先开启下方通知权限');
                  })
                }
              >
                测试响铃 (5秒)
              </button>
            </div>

            <div
              style={{
                background: 'var(--green-soft)',
                border: '1px solid rgba(5, 150, 105, 0.25)',
                borderRadius: 12,
                padding: '8px 10px',
                fontSize: 12,
                marginBottom: 10,
                color: 'var(--green)',
                lineHeight: 1.45,
              }}
            >
              🛡️ <strong>闹铃守护状态：</strong>
              {guardInfo.count > 0 && guardInfo.nextTriggerAtMs
                ? `已注册 ${guardInfo.count} 个系统闹铃（下一响铃 ${new Date(guardInfo.nextTriggerAtMs).toTimeString().slice(0, 5)} · ${guardInfo.nextTitle || '日程'}），退至后台、锁屏或重启后均正常响铃。`
                : '当前暂无待响日程，创建日程后将自动注册至系统闹钟服务。'}
            </div>

            {(
              [
                {
                  key: 'notifications' as AlarmPermissionKey,
                  title: '通知权限',
                  desc: '闹铃到点触发与状态栏提醒必需',
                  required: true,
                },
                {
                  key: 'fullScreenIntent' as AlarmPermissionKey,
                  title: '锁屏全屏弹屏权限',
                  desc:
                    permStatus?.overlay && !permStatus?.fullScreenIntent
                      ? 'Android 14 升级后可能回收此项，当前已由「悬浮窗权限」自动代偿锁屏弹屏'
                      : '锁屏时像系统闹钟一样直接弹出全屏界面',
                  required: !permStatus?.overlay,
                },
                {
                  key: 'exactAlarm' as AlarmPermissionKey,
                  title: '精确闹钟权限',
                  desc: '保证准点唤醒不延迟',
                  required: true,
                },
                {
                  key: 'batteryOptimization' as AlarmPermissionKey,
                  title: '忽略电池优化（后台保活）',
                  desc: '防止三星系统锁屏后杀后台导致不响',
                  required: true,
                },
                {
                  key: 'overlay' as AlarmPermissionKey,
                  title: '悬浮窗权限（亮屏弹窗）',
                  desc: '正在刷手机时直接弹出全屏闹钟（推荐）',
                  required: false,
                },
              ] as const
            ).map((item, idx, arr) => {
              const granted = permStatus ? permStatus[item.key] : true;
              return (
                <div
                  key={item.key}
                  className="row-between"
                  style={{
                    padding: '9px 0',
                    borderBottom: idx < arr.length - 1 ? '1px solid var(--border)' : 'none',
                    gap: 10,
                  }}
                >
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>
                      {item.title}{' '}
                      {!item.required && (
                        <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 400 }}>(推荐)</span>
                      )}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>{item.desc}</div>
                  </div>
                  {granted ? (
                    <span
                      style={{
                        fontSize: 11.5,
                        fontWeight: 600,
                        color: 'var(--green)',
                        background: 'rgba(5, 150, 105, 0.12)',
                        padding: '4px 10px',
                        borderRadius: 999,
                      }}
                    >
                      已开启
                    </span>
                  ) : (
                    <button
                      className="btn btn-orange"
                      style={{ padding: '6px 12px', fontSize: 12, whiteSpace: 'nowrap' }}
                      onClick={() => {
                        void requestOrOpenAlarmPermission(item.key).then(() => {
                          window.setTimeout(() => void refreshPermissions(), 800);
                        });
                      }}
                    >
                      去授权
                    </button>
                  )}
                </div>
              );
            })}

            <div style={{ borderTop: '1px solid var(--border)', marginTop: 10, paddingTop: 10 }}>
              <div className="row-between" style={{ paddingBottom: 8 }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>闹铃铃声</div>
                  <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>{ringtoneName}</div>
                </div>
                <button
                  className="btn btn-soft"
                  style={{ padding: '6px 12px', fontSize: 12 }}
                  onClick={() =>
                    void listAvailableRingtones().then(({ items, hasNativeList }) => {
                      setRingtoneTargetType('');
                      setRingtoneList(items);
                      setRingtoneHasNative(hasNativeList);
                      setShowRingtoneModal(true);
                    })
                  }
                >
                  更换默认
                </button>
              </div>
              <div style={{ marginBottom: 8 }}>
                <button
                  className="btn btn-soft"
                  style={{ width: '100%', justifyContent: 'space-between', padding: '7px 11px', fontSize: 12 }}
                  onClick={() => setShowCatRingtoneList((s) => !s)}
                >
                  <span>🎵 分任务类型专属铃声（起床/睡觉/三餐/跑单等）</span>
                  <span style={{ color: 'var(--primary)' }}>{showCatRingtoneList ? '收起' : `展开 (${Object.keys(catRingtones).length})`}</span>
                </button>
                {showCatRingtoneList && (
                  <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 5 }}>
                    {FINE_TASK_TYPES.map(([tKey, tLabel, tIcon]) => {
                      const custom = catRingtones[tKey];
                      return (
                        <div
                          key={tKey}
                          className="row-between"
                          style={{
                            background: 'var(--surface-soft)',
                            borderRadius: 10,
                            padding: '6px 10px',
                            fontSize: 12,
                          }}
                        >
                          <div>
                            <div style={{ fontWeight: 600 }}>
                              {tIcon} {tLabel}
                            </div>
                            <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>
                              {custom ? custom.name : `跟随默认（${ringtoneName}）`}
                            </div>
                          </div>
                          <button
                            className="btn btn-soft"
                            style={{ padding: '4px 9px', fontSize: 11 }}
                            onClick={() =>
                              void listAvailableRingtones().then(({ items, hasNativeList }) => {
                                setRingtoneTargetType(tKey);
                                setRingtoneList(items);
                                setRingtoneHasNative(hasNativeList);
                                setShowRingtoneModal(true);
                              })
                            }
                          >
                            {custom ? '更换' : '选铃声'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
              <div className="row-between" style={{ paddingBottom: 4 }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>响铃时震动</div>
                  <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>配合闹钟铃声同步强力震动</div>
                </div>
                <button
                  className={`btn ${ringtoneVibrate ? 'btn-green' : 'btn-soft'}`}
                  style={{ padding: '6px 12px', fontSize: 12 }}
                  onClick={() =>
                    void setAlarmVibrate(!ringtoneVibrate).then((v) => {
                      setRingtoneVibrate(v);
                      showToast(v ? '已开启闹铃震动' : '已关闭闹铃震动');
                    })
                  }
                >
                  {ringtoneVibrate ? '已开启' : '已关闭'}
                </button>
              </div>
            </div>

            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 12 }}>默认推迟时间</div>
            <div className="chip-group" style={{ marginTop: 6 }}>
              {[5, 10, 15, 30, 60, 120].map((m) => (
                <button
                  key={m}
                  className={`chip ${defaultSnooze === m ? 'selected' : ''}`}
                  onClick={() => {
                    setDefaultSnooze(m);
                    setAlarmSnooze(m);
                    localStorage.setItem('lifeledger_default_snooze', String(m));
                    showToast(`默认推迟已设为 ${m >= 60 ? `${m / 60} 小时` : `${m} 分钟`}`);
                  }}
                >
                  {m >= 60 ? `${m / 60} 小时` : `${m} 分钟`}
                </button>
              ))}
            </div>
          </div>

          <div className="timeline-card" style={{ marginBottom: 12 }}>
            <div style={{ fontWeight: 700, fontSize: 14.5, marginBottom: 8 }}>个人档案与偏好</div>
            <div className="row-between" style={{ padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 600 }}>身体档案与每日营养目标</div>
                <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                  {profile?.height_cm}cm · {profile?.weight_kg}kg · BMI {profile?.targets?.bmi ?? '-'} · 目标 {nutrition?.targets.calories ?? 2000} kcal · 饮水 {profile?.targets?.water_ml ?? 2000}ml
                </div>
              </div>
              <button className="btn btn-soft" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => setShowProfileModal(true)}>
                修改
              </button>
            </div>
            <div className="row-between" style={{ padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 600 }}>本月支出预算</div>
                <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                  {summary?.budget_limit ? `¥${summary.budget_limit}` : '未设置'}
                </div>
              </div>
              <button
                className="btn btn-soft"
                style={{ padding: '6px 12px', fontSize: 12 }}
                onClick={() => {
                  openNativePrompt({
                    title: '设置本月支出预算',
                    message: '输入金额（元）',
                    defaultValue: String(summary?.budget_limit ?? 3000),
                    inputType: 'number',
                    confirmText: '保存',
                    onConfirm: (raw) => {
                      if (raw && !Number.isNaN(Number(raw))) {
                        void store.setBudget(Number(raw), currentMonth).then(() => {
                          showToast('预算已更新');
                          void refreshAll();
                        });
                      }
                    },
                  });
                }}
              >
                设置
              </button>
            </div>
            <div className="row-between" style={{ paddingTop: 10 }}>
              <div style={{ fontSize: 13.5, fontWeight: 600 }}>夜间深色外观</div>
              <button className="btn btn-soft" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => setDark((d) => !d)}>
                {dark ? '已开启（切浅色）' : '已关闭（切深色）'}
              </button>
            </div>
          </div>

          <div className="timeline-card" style={{ marginBottom: 12 }}>
            <div className="row-between" style={{ marginBottom: 4 }}>
              <div style={{ fontWeight: 700, fontSize: 14.5 }}>AI 智能 Agent（DeepSeek / 大模型）</div>
              <span className={`pill ${llmApiKey ? 'pill-green' : 'pill-muted'}`} style={{ fontSize: 11 }}>
                {llmApiKey ? '已接入 Agent' : '未配置'}
              </span>
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--muted)', marginBottom: 10, lineHeight: 1.5 }}>
              填入 DeepSeek API Key 后，顶部输入框将升级为具备日程/冰箱/账本上下文记忆的智能 Agent，精准识别提问、清理重复、避冲突排程与记账（Key 仅存手机本地沙盒）。
            </div>
            <div className="field-row" style={{ marginBottom: 8 }}>
              <label style={{ fontSize: 11.5 }}>API 接口地址（兼容 OpenAI 格式）</label>
              <input
                value={llmEndpoint}
                onChange={(e) => setLlmEndpoint(e.target.value)}
                placeholder="https://api.deepseek.com/chat/completions"
              />
            </div>
            <div className="field-row" style={{ marginBottom: 8 }}>
              <label style={{ fontSize: 11.5 }}>模型名称</label>
              <input
                value={llmModel}
                onChange={(e) => setLlmModel(e.target.value)}
                placeholder="deepseek-chat"
              />
            </div>
            <div className="field-row" style={{ marginBottom: 10 }}>
              <label style={{ fontSize: 11.5 }}>DeepSeek API Key</label>
              <input
                type="password"
                value={llmApiKey}
                onChange={(e) => setLlmApiKey(e.target.value)}
                placeholder="sk-..."
              />
            </div>
            <div className="btn-row" style={{ marginTop: 0 }}>
              <button
                className="btn btn-primary"
                style={{ flex: 1 }}
                disabled={llmBusy}
                onClick={async () => {
                  setLlmBusy(true);
                  const testRes = await callLlmAgent({
                    endpoint: llmEndpoint,
                    model: llmModel,
                    apiKey: llmApiKey,
                    systemPrompt: '只回复两个字：正常',
                    userPrompt: '连接测试',
                  });
                  if (testRes.ok) {
                    await saveLlmConfig({
                      endpoint: llmEndpoint,
                      model: llmModel,
                      apiKey: llmApiKey,
                    });
                    showToast('DeepSeek Agent 连接成功并已保存！');
                  } else {
                    showToast(testRes.message || '连接失败，请检查 API Key');
                  }
                  setLlmBusy(false);
                }}
              >
                {llmBusy ? '测试连接中…' : '测试并启用 Agent'}
              </button>
              {llmApiKey && (
                <button
                  className="btn btn-soft"
                  style={{ fontSize: 12, color: 'var(--danger)' }}
                  disabled={llmBusy}
                  onClick={async () => {
                    await saveLlmConfig({
                      endpoint: llmEndpoint,
                      model: llmModel,
                      apiKey: '',
                    });
                    setLlmApiKey('');
                    showToast('已清除 API Key（将使用本地防重智能引擎）');
                  }}
                >
                  清除 Key
                </button>
              )}
            </div>
          </div>

          <div className="timeline-card" style={{ marginBottom: 12 }}>
            <div className="row-between" style={{ marginBottom: 10 }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14.5 }}>软件更新</div>
                <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
                  当前版本 {APP_VERSION}
                  {updateState === 'latest' && ' · 已是最新版本'}
                  {updateState === 'available' && remoteVer ? ` · 发现新版 ${remoteVer.webVersion}` : ''}
                </div>
              </div>
              {updateState === 'available' ? (
                <button className="btn btn-green" style={{ padding: '7px 14px', fontSize: 12.5 }} onClick={() => void applyHotUpdate()}>
                  立即下载安装
                </button>
              ) : (
                <button
                  className="btn btn-primary"
                  style={{ padding: '7px 14px', fontSize: 12.5 }}
                  disabled={updateState === 'checking'}
                  onClick={() => void checkForAppUpdates()}
                >
                  {updateState === 'checking' ? '检查中…' : '检查更新'}
                </button>
              )}
            </div>

            {updateState === 'available' && remoteVer?.notes ? (
              <div
                style={{
                  fontSize: 12,
                  color: 'var(--text)',
                  background: 'var(--primary-soft)',
                  padding: '8px 10px',
                  borderRadius: 10,
                  marginBottom: 10,
                  lineHeight: 1.45,
                }}
              >
                新版本内容：{remoteVer.notes}
              </div>
            ) : null}

            {downloadProgress?.active && (
              <div
                style={{
                  background: 'var(--primary-soft)',
                  padding: '8px 10px',
                  borderRadius: 10,
                  marginBottom: 10,
                }}
              >
                <div className="row-between" style={{ fontSize: 12, fontWeight: 700, color: 'var(--primary)', marginBottom: 6 }}>
                  <span>正在下载更新安装包…</span>
                  <span>
                    {downloadProgress.percent}% ({downloadProgress.downloadedMB}
                    {downloadProgress.totalMB ? ` / ${downloadProgress.totalMB}` : ''} MB)
                  </span>
                </div>
                <div style={{ height: 6, borderRadius: 999, background: 'rgba(37, 99, 235, 0.16)', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${Math.max(4, downloadProgress.percent)}%`,
                      height: '100%',
                      background: 'var(--primary)',
                      transition: 'width 0.2s ease',
                    }}
                  />
                </div>
              </div>
            )}

            {cachedApk?.exists && !downloadProgress?.active && (
              <button
                className="btn btn-green"
                style={{ width: '100%', marginBottom: 10, fontSize: 12.5 }}
                onClick={async () => {
                  const res = await installCachedApk();
                  showToast(res.message);
                }}
              >
                📦 安装已下载的安装包（{cachedApk.sizeMB} MB · {cachedApk.updatedAt}）
              </button>
            )}

            <div className="row-between" style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>安卓原生安装包</div>
                <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                  直接覆盖安装可保留数据；卸载重装前请先备份
                </div>
              </div>
              <button
                className="btn btn-soft"
                style={{ padding: '6px 12px', fontSize: 12 }}
                onClick={() => void openExternalUrl(remoteVer?.apkUrl || APK_DIRECT_URL)}
              >
                下载安卓安装包
              </button>
            </div>
          </div>

          <div className="timeline-card" style={{ marginBottom: 12 }}>
            <div className="row-between" style={{ marginBottom: 4 }}>
              <div style={{ fontWeight: 700, fontSize: 14.5 }}>云端账号同步（坚果云 / WebDAV）</div>
              <span
                className={`pill ${webDavUser && webDavPass ? 'pill-green' : 'pill-muted'}`}
                style={{ fontSize: 11 }}
              >
                {webDavUser && webDavPass ? '已绑定云账号' : '未绑定'}
              </span>
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--muted)', marginBottom: 10, lineHeight: 1.5 }}>
              免费个人版即可使用，国内直连无需代理。绑定后修改数据自动静默备份到你的私人网盘，换手机或卸载重装随时一键恢复。
              {webDavLastSync ? `（上次同步：${webDavLastSync}）` : ''}
            </div>

            <div className="field-row" style={{ marginBottom: 8 }}>
              <label style={{ fontSize: 11.5 }}>WebDAV 服务器地址（坚果云默认即可）</label>
              <input
                value={webDavUrl}
                onChange={(e) => setWebDavUrl(e.target.value)}
                placeholder="https://dav.jianguoyun.com/dav/"
              />
            </div>
            <div className="field-row" style={{ marginBottom: 8 }}>
              <label style={{ fontSize: 11.5 }}>坚果云账号（邮箱）</label>
              <input
                value={webDavUser}
                onChange={(e) => setWebDavUser(e.target.value)}
                placeholder="例如：yourname@qq.com"
              />
            </div>
            <div className="field-row" style={{ marginBottom: 8 }}>
              <label style={{ fontSize: 11.5 }}>第三方应用密码（非登录密码）</label>
              <input
                type="password"
                value={webDavPass}
                onChange={(e) => setWebDavPass(e.target.value)}
                placeholder="在坚果云网页版「安全选项 -> 第三方应用管理」生成"
              />
            </div>

            <label
              className="row-between"
              style={{
                padding: '8px 10px',
                borderRadius: 10,
                background: 'var(--surface-soft)',
                marginBottom: 10,
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              <span>修改日程/账本后自动静默同步</span>
              <input
                type="checkbox"
                checked={webDavAuto}
                onChange={async (e) => {
                  const next = e.target.checked;
                  setWebDavAuto(next);
                  await saveWebDavConfig({
                    url: webDavUrl,
                    username: webDavUser,
                    password: webDavPass,
                    autoSync: next,
                  });
                  showToast(next ? '已开启自动云同步' : '已暂停自动云同步');
                }}
              />
            </label>

            <div className="btn-row" style={{ marginTop: 0 }}>
              <button
                className="btn btn-primary"
                style={{ flex: 1 }}
                disabled={webDavBusy}
                onClick={async () => {
                  setWebDavBusy(true);
                  const res = await runWebDavSync({
                    mode: 'test',
                    url: webDavUrl,
                    username: webDavUser,
                    password: webDavPass,
                  });
                  if (res.ok) {
                    await saveWebDavConfig({
                      url: webDavUrl,
                      username: webDavUser,
                      password: webDavPass,
                      autoSync: webDavAuto,
                    });
                  }
                  setWebDavBusy(false);
                  showToast(res.message);
                }}
              >
                {webDavBusy ? '连接中…' : '绑定并测试'}
              </button>
              <button
                className="btn btn-green"
                style={{ flex: 1 }}
                disabled={webDavBusy}
                onClick={async () => {
                  setWebDavBusy(true);
                  const json = exportLocalBackup();
                  const res = await runWebDavSync({
                    mode: 'upload',
                    url: webDavUrl,
                    username: webDavUser,
                    password: webDavPass,
                    json,
                  });
                  if (res.ok && res.lastSyncAt) setWebDavLastSync(res.lastSyncAt);
                  setWebDavBusy(false);
                  showToast(res.message);
                }}
              >
                立即备份到云端
              </button>
            </div>

            <div className="btn-row" style={{ marginTop: 8 }}>
              <button
                className="btn btn-soft"
                style={{ flex: 1, fontSize: 12 }}
                disabled={webDavBusy}
                onClick={async () => {
                  setWebDavBusy(true);
                  const res = await runWebDavSync({
                    mode: 'download',
                    url: webDavUrl,
                    username: webDavUser,
                    password: webDavPass,
                  });
                  if (res.ok && res.json) {
                    const imported = importLocalBackup(res.json);
                    if (res.lastSyncAt) setWebDavLastSync(res.lastSyncAt);
                    showToast(imported.message);
                    if (imported.ok) void refreshAll();
                  } else {
                    showToast(res.message);
                  }
                  setWebDavBusy(false);
                }}
              >
                从云端恢复数据
              </button>
              {webDavUser && (
                <button
                  className="btn btn-soft"
                  style={{ fontSize: 12, color: 'var(--danger)' }}
                  disabled={webDavBusy}
                  onClick={async () => {
                    await saveWebDavConfig({
                      url: 'https://dav.jianguoyun.com/dav/',
                      username: '',
                      password: '',
                      autoSync: true,
                    });
                    setWebDavUser('');
                    setWebDavPass('');
                    setWebDavLastSync('');
                    showToast('已解绑云同步账号（本地数据保留）');
                  }}
                >
                  解绑
                </button>
              )}
            </div>
          </div>

          <div className="timeline-card" style={{ marginBottom: 12 }}>
            <div style={{ fontWeight: 700, fontSize: 14.5, marginBottom: 4 }}>数据备份与恢复</div>
            <div style={{ fontSize: 11.5, color: 'var(--muted)', marginBottom: 10 }}>
              包含全部日程、账本流水、健康档案、食材与调料库存，重装前导出保存即可随时还原
            </div>
            <div className="btn-row" style={{ marginTop: 0 }}>
              <button
                className="btn btn-primary"
                style={{ flex: 1 }}
                onClick={() => {
                  const json = exportLocalBackup();
                  const blob = new Blob([json], { type: 'application/json' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `xiaoman-backup-${new Date().toISOString().slice(0, 10)}.json`;
                  a.click();
                  URL.revokeObjectURL(url);
                  if (navigator.clipboard?.writeText) {
                    void navigator.clipboard.writeText(json).catch(() => {});
                  }
                  showToast('已导出备份文件并复制到剪贴板');
                }}
              >
                导出备份文件
              </button>
              <label className="btn btn-soft" style={{ flex: 1, justifyContent: 'center', cursor: 'pointer' }}>
                从文件恢复
                <input
                  type="file"
                  accept=".json,application/json"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      const res = importLocalBackup(String(reader.result || ''));
                      showToast(res.message);
                      if (res.ok) void refreshAll();
                    };
                    reader.readAsText(file);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
            <button
              className="btn btn-soft"
              style={{ width: '100%', marginTop: 8, fontSize: 12 }}
              onClick={() => {
                openNativePrompt({
                  title: '粘贴备份文本恢复',
                  message: '请粘贴之前导出的 JSON 备份内容',
                  placeholder: '{"version": ...}',
                  confirmText: '立即恢复',
                  onConfirm: (raw) => {
                    if (!raw.trim()) return;
                    const res = importLocalBackup(raw);
                    showToast(res.message);
                    if (res.ok) void refreshAll();
                  },
                });
              }}
            >
              粘贴备份文本恢复
            </button>
          </div>

          <div className="timeline-card" style={{ marginBottom: 12 }}>
            <div className="row-between" style={{ marginBottom: 6 }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14.5 }}>安全与隐私保护</div>
                <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
                  已禁用 ADB 备份与明文传输，数据仅存手机本地沙盒
                </div>
              </div>
              <button
                className={`btn ${pinCode ? 'btn-green' : 'btn-soft'}`}
                style={{ padding: '6px 12px', fontSize: 12 }}
                onClick={() => {
                  if (pinCode) {
                    localStorage.removeItem('lifeledger_pin_code');
                    setPinCode('');
                    syncSettingsSnapshot();
                    showToast('已关闭应用隐私锁');
                  } else {
                    openNativePrompt({
                      title: '设置 4 位隐私锁',
                      message: '输入 4 位纯数字密码，下次打开应用需验证',
                      placeholder: '如：1234',
                      inputType: 'password',
                      confirmText: '开启隐私锁',
                      onConfirm: (p) => {
                        if (p && /^\d{4}$/.test(p)) {
                          localStorage.setItem('lifeledger_pin_code', p);
                          setPinCode(p);
                          syncSettingsSnapshot();
                          showToast('已开启 4 位隐私锁，下次打开需验证密码');
                        } else {
                          showToast('请输入 4 位纯数字密码');
                        }
                      },
                    });
                  }
                }}
              >
                {pinCode ? '隐私锁已开启' : '设 4 位隐私锁'}
              </button>
            </div>
          </div>

          <div className="timeline-card">
            <div className="row-between" style={{ marginBottom: 4 }}>
              <span style={{ fontSize: 14.5, fontWeight: 700 }}>
                运行阶段与架构演进
              </span>
              <span className="pill pill-muted" style={{ fontSize: 11 }}>
                {runMode === 'online_ai' ? '前期调试累积' : runMode === 'standalone' ? '纯单机离线' : '电脑本地联动'}
              </span>
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--muted)', marginBottom: 10, lineHeight: 1.5 }}>
              前期用「在线智能」配合 DeepSeek 不断把你的记账分类和往来关系沉淀为本地习惯；后期一键切到「纯单机版」或「电脑本地版」，零费用离线稳定运行。
            </div>
            <div className="chip-group" style={{ marginTop: 0, marginBottom: 10 }}>
              {(
                [
                  ['online_ai', '前期·在线智能'],
                  ['standalone', '后期·纯单机版'],
                  ['pc_local', '电脑本地版'],
                ] as Array<[AppRunMode, string]>
              ).map(([modeKey, label]) => (
                <button
                  key={modeKey}
                  className={`chip ${runMode === modeKey ? 'selected' : ''}`}
                  onClick={() => {
                    setRunMode(modeKey);
                    setRunModeState(modeKey);
                    showToast(`已切换为「${label}」`);
                    void refreshAll();
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            <div
              style={{
                background: 'var(--surface-soft)',
                borderRadius: 12,
                padding: '10px 12px',
                marginBottom: 10,
              }}
            >
              <div className="row-between">
                <div style={{ fontSize: 12.5, fontWeight: 700 }}>
                  🧠 已沉淀个人习惯库 ({learnedRules.length} 条)
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    className="btn btn-soft"
                    style={{ padding: '4px 9px', fontSize: 11 }}
                    onClick={() => {
                      openNativePrompt({
                        title: '教助手一条习惯（1/3）',
                        message: '输入常出现的关键词（如：换电 / 羊腿肉 / 张三）',
                        placeholder: '关键词',
                        confirmText: '下一步',
                        onConfirm: (kwRaw) => {
                          const kw = kwRaw.trim();
                          if (!kw) return;
                          openNativePrompt({
                            title: '教助手一条习惯（2/3）',
                            message: `关键词「${kw}」默认归入哪个分类？`,
                            defaultValue: '跑单成本',
                            confirmText: '下一步',
                            onConfirm: (catRaw) => {
                              const cat = catRaw.trim() || '其他';
                              openNativePrompt({
                                title: '教助手一条习惯（3/3）',
                                message: '关联往来对象（可留空，如：跑单平台 / 特产客户）',
                                placeholder: '可留空',
                                confirmText: '下一步',
                                onConfirm: (cpRaw) => {
                                  const cp = cpRaw.trim();
                                  openNativeConfirm({
                                    title: '选择收支方向',
                                    message: `「${kw} → ${cat}」是收入规则吗？`,
                                    confirmText: '按收入保存',
                                    cancelText: '按支出保存',
                                    onConfirm: () => {
                                      store.addLearnedRule({
                                        keyword: kw,
                                        tx_type: 'income',
                                        category: cat,
                                        counterparty: cp || undefined,
                                      });
                                      showToast(`已添加本地习惯「${kw} → ${cat}」`);
                                      void refreshAll();
                                    },
                                  });
                                },
                              });
                            },
                          });
                        },
                      });
                    }}
                  >
                    + 教一条
                  </button>
                  <button
                    className="btn btn-soft"
                    style={{ padding: '4px 9px', fontSize: 11 }}
                    onClick={() => setShowRulesList((s) => !s)}
                  >
                    {showRulesList ? '收起' : '查看'}
                  </button>
                </div>
              </div>
              {showRulesList && (
                <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {learnedRules.length === 0 ? (
                    <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                      平时记账或使用在线智能确认后，系统会自动沉淀你的专属分类与往来习惯。
                    </div>
                  ) : (
                    learnedRules.map((r) => (
                      <div key={r.id} className="row-between" style={{ fontSize: 11.5, padding: '4px 0', borderTop: '1px solid var(--border)' }}>
                        <span>
                          <strong>{r.keyword}</strong> → {r.tx_type === 'income' ? '收' : '支'}·{r.category}
                          {r.counterparty ? ` @${r.counterparty}` : ''}
                          <span style={{ color: 'var(--muted)' }}> (命中{r.hit_count}次)</span>
                        </span>
                        <button
                          className="btn btn-soft"
                          style={{ padding: '2px 7px', fontSize: 10.5, color: 'var(--danger)' }}
                          onClick={() => {
                            store.deleteLearnedRule(r.id);
                            void refreshAll();
                          }}
                        >
                          删除
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            <div
              className="row-between"
              style={{ cursor: 'pointer', paddingTop: 4 }}
              onClick={() => setShowAdvancedConn((s) => !s)}
            >
              <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--muted)' }}>
                💻 电脑本地版连接与双向快照同步
              </span>
              <span style={{ fontSize: 12, color: 'var(--primary)' }}>
                {showAdvancedConn || runMode === 'pc_local' ? '收起' : '展开'}
              </span>
            </div>
            {(showAdvancedConn || runMode === 'pc_local') && (
              <div style={{ marginTop: 10 }}>
                <div style={{ fontSize: 11.5, color: 'var(--muted)', lineHeight: 1.5, marginBottom: 8 }}>
                  在电脑双击项目根目录的「start_pc_local.bat」即可启动电脑版（地址：127.0.0.1:8000）。手机 USB 连接并执行端口转发后填入下方地址即可零暴露极速互传。
                </div>
                <input
                  className="input"
                  style={{ marginTop: 0 }}
                  placeholder="http://127.0.0.1:8000 或 HTTPS 隧道地址"
                  value={serverInput}
                  onChange={(e) => setServerInput(e.target.value)}
                />
                <div className="btn-row" style={{ marginTop: 8 }}>
                  <button
                    className="btn btn-soft"
                    style={{ flex: 1, fontSize: 12 }}
                    disabled={pcSyncBusy}
                    onClick={async () => {
                      const target = serverInput.trim() || 'http://127.0.0.1:8000';
                      setPcSyncBusy(true);
                      setApiBase(target);
                      setServerInput(target);
                      syncSettingsSnapshot();
                      const res = await testPcConnection(target);
                      setPcSyncBusy(false);
                      showToast(res.message);
                    }}
                  >
                    测试连接
                  </button>
                  <button
                    className="btn btn-primary"
                    style={{ flex: 1, fontSize: 12 }}
                    disabled={pcSyncBusy}
                    onClick={async () => {
                      const target = serverInput.trim() || 'http://127.0.0.1:8000';
                      setPcSyncBusy(true);
                      const res = await pushSnapshotToPc(target);
                      setPcSyncBusy(false);
                      showToast(res.message);
                    }}
                  >
                    上传到电脑
                  </button>
                </div>
                <button
                  className="btn btn-green"
                  style={{ width: '100%', marginTop: 8, fontSize: 12 }}
                  disabled={pcSyncBusy}
                  onClick={async () => {
                    const target = serverInput.trim() || 'http://127.0.0.1:8000';
                    setPcSyncBusy(true);
                    const res = await pullSnapshotFromPc(target);
                    setPcSyncBusy(false);
                    showToast(res.message);
                    if (res.ok) void refreshAll();
                  }}
                >
                  从电脑拉取恢复（含历史设置与习惯库）
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 底部磨砂导航 */}
      <nav className="bottom-nav">
        <button className={`nav-item ${tab === 'timeline' ? 'active' : ''}`} onClick={() => setTab('timeline')}>
          <CalendarClock size={20} />
          <span>日程</span>
        </button>
        <button className={`nav-item ${tab === 'nutrition' ? 'active' : ''}`} onClick={() => setTab('nutrition')}>
          <Apple size={20} />
          <span>健康</span>
        </button>
        <button className={`nav-item ${tab === 'ledger' ? 'active' : ''}`} onClick={() => setTab('ledger')}>
          <Wallet size={20} />
          <span>账本</span>
        </button>
        <button className={`nav-item ${tab === 'settings' ? 'active' : ''}`} onClick={() => setTab('settings')}>
          <Settings size={20} />
          <span>设置</span>
        </button>
      </nav>

      {/* 到点开始提示全屏弹窗（明确询问：接受 / 延迟[起床对应赖床顺延] / 不接受） */}
      {ringingAlarm && (() => {
        const isWakeUp = ringingAlarm.title.includes('起床');
        const handleSnoozeChoice = (mins: number) => {
          stopRingtone();
          const id = ringingAlarm.id;
          // 立即先将该 ID 加入临时屏蔽并清零提前量，防止异步保存前 checkDue 瞬间再次拉起响铃
          setDismissedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
          setAlarms((prev) =>
            prev.map((a) =>
              a.id === id
                ? {
                    ...a,
                    status: 'snoozed',
                    lead_minutes: 0,
                    remind_at: new Date(Date.now() + mins * 60000 - new Date().getTimezoneOffset() * 60000)
                      .toISOString()
                      .slice(0, 19),
                  }
                : a,
            ),
          );
          setRingingAlarm(null);
          void store.snoozeAlarm(id, mins).then((res) => {
            // 新时间已是 mins 分钟后，允许到点后再次响铃
            setDismissedIds((prev) => prev.filter((x) => x !== id));
            showToast(
              res.shiftedCount > 0
                ? `${isWakeUp ? '已延迟起床' : '已延迟'} ${mins} 分钟，并自动顺延了冲突的下一项`
                : `${isWakeUp ? '已延迟起床' : '已延迟'} ${mins} 分钟再响`,
            );
            void refreshAll();
          });
        };
        return (
        <div className="alarm-ring-overlay">
          <BellRing size={52} color={isWakeUp ? '#ea580c' : '#2563eb'} />
          <div style={{ fontSize: 12.5, fontWeight: 700, color: isWakeUp ? 'var(--orange)' : 'var(--primary)', marginTop: 10 }}>
            {isWakeUp ? '☀️ 起床闹铃 · 准备起床吗？' : '⏰ 日程到点 · 是否接受开始？'}
          </div>
          <h2 style={{ margin: '6px 0 8px', fontSize: 23 }}>{ringingAlarm.title}</h2>
          <p style={{ color: 'var(--muted)', margin: '0 0 18px', fontSize: 13.5 }}>
            {ringingAlarm.description || (isWakeUp ? '新的一天开始了，点击下方选择起床或再睡一会儿' : '请确认是否现在接受并开始本项日程')}
          </p>

          {previousUnfilledAlarm && (
            <div
              className="timeline-card"
              style={{
                width: '100%',
                maxWidth: 330,
                marginBottom: 16,
                textAlign: 'left',
                borderColor: 'var(--primary)',
              }}
            >
              <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--primary)' }}>
                补充上一日程记录：{previousUnfilledAlarm.title}
              </div>
              <div className="row-between" style={{ marginTop: 8 }}>
                <input
                  className="input"
                  style={{ marginTop: 0, width: 105 }}
                  type="number"
                  placeholder="赚/花多少"
                  value={prevResultAmount}
                  onChange={(e) => setPrevResultAmount(e.target.value)}
                />
                <input
                  className="input"
                  style={{ marginTop: 0, flex: 1 }}
                  placeholder="结果备注…"
                  value={prevResultNote}
                  onChange={(e) => setPrevResultNote(e.target.value)}
                />
              </div>
              <button
                className="btn btn-primary"
                style={{ width: '100%', marginTop: 8, padding: 9 }}
                onClick={() => void handleSavePrevResult(previousUnfilledAlarm)}
              >
                保存上一项结果并继续
              </button>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: '100%', maxWidth: 320 }}>
            <button
              className="btn btn-green"
              style={{ padding: 14, fontSize: 16 }}
              onClick={() => {
                if (isWakeUp) {
                  const id = ringingAlarm.id;
                  dismissRingingOptimistic(id, 'done');
                  void store.completeAlarm(id, { note: '已按时起床' }).then(() => {
                    showToast('已确认起床，今日日程已就绪');
                    void refreshAll();
                  });
                } else if (
                  ringingAlarm.task_type === 'grocery' ||
                  ringingAlarm.task_type === 'meal' ||
                  ringingAlarm.task_type === 'breakfast' ||
                  ringingAlarm.task_type === 'lunch' ||
                  ringingAlarm.task_type === 'dinner'
                ) {
                  dismissRingingOptimistic(ringingAlarm.id);
                  openSmartComplete(ringingAlarm);
                } else {
                  const id = ringingAlarm.id;
                  const title = ringingAlarm.title;
                  dismissRingingOptimistic(id);
                  void store.updateAlarm(id, { remind_enabled: false }).then(() => {
                    showToast(`已接受「${title}」，开始执行中`);
                    void refreshAll();
                  });
                }
              }}
            >
              <CheckCircle2 size={18} />
              {isWakeUp ? '接受：已起床，开启今日' : '接受，开始执行'}
            </button>

            <button
              className="btn btn-orange"
              style={{ padding: 13, fontSize: 15.5 }}
              onClick={() => handleSnoozeChoice(defaultSnooze)}
            >
              {isWakeUp ? `😴 再睡 ${defaultSnooze} 分钟（延迟起床）` : `⏳ 延迟 ${defaultSnooze} 分钟开始`}
            </button>

            <div className="chip-group" style={{ justifyContent: 'center', marginTop: 0, marginBottom: 2 }}>
              {[10, 15, 30, 60, 120].map((m) => (
                <button
                  key={m}
                  className="chip"
                  style={{ fontSize: 12, padding: '5px 10px' }}
                  onClick={() => handleSnoozeChoice(m)}
                >
                  +{m >= 60 ? `${m / 60}小时` : `${m}分`}
                </button>
              ))}
              <button
                className="chip"
                style={{ fontSize: 12, padding: '5px 10px' }}
                onClick={() => {
                  openNativePrompt({
                    title: '自定义延迟时间',
                    message: '输入要延迟的分钟数（例如 45 或 90）',
                    defaultValue: '45',
                    inputType: 'number',
                    confirmText: '延迟提醒',
                    onConfirm: (raw) => {
                      const num = Number(raw);
                      if (raw && !Number.isNaN(num) && num > 0) {
                        handleSnoozeChoice(Math.round(num));
                      }
                    },
                  });
                }}
              >
                自定义
              </button>
            </div>

            <button
              className="btn btn-soft"
              style={{ padding: 12, fontSize: 14.5 }}
              onClick={() => {
                const target = ringingAlarm;
                dismissRingingOptimistic(target.id, 'skipped');
                const firstPendingSub = (target.subtasks || []).find((st) => !st.done);
                void store.skipAlarm(target.id).then(() => {
                  openNewAlarmFromParent(target, firstPendingSub?.title);
                  showToast(
                    firstPendingSub
                      ? `不接受原任务，已将子任务「${firstPendingSub.title}」转为新任务`
                      : '已拒绝当前任务，请安排该时段新任务',
                  );
                  void refreshAll();
                });
              }}
            >
              不接受（改新任务 / 子任务转新任务）
            </button>

            <button
              className="btn btn-soft"
              style={{ fontSize: 13 }}
              onClick={() => openAdjustModal(ringingAlarm)}
            >
              手动修改时间
            </button>
          </div>
        </div>
        );
      })()}

      {/* 任务结束补填结果 & 一句话智能识别收支记账抽屉 */}
      {wrapUpModalAlarm && (
        <div className="modal-backdrop" onClick={() => setWrapUpModalAlarm(null)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <h3 style={{ marginTop: 0, marginBottom: 4 }}>日程结算与记账</h3>
            <div style={{ fontSize: 13, color: 'var(--primary)', fontWeight: 700, marginBottom: 12 }}>
              {wrapUpModalAlarm.title}（{wrapUpModalAlarm.remind_at.slice(11, 16)}
              {wrapUpModalAlarm.end_at ? ` - ${wrapUpModalAlarm.end_at.slice(11, 16)}` : ''}）
            </div>

            <div style={{ fontSize: 12, color: 'var(--muted)' }}>
              一句话智能识别收支（同时支持收入+成本，如“跑了18单赚了165，充电花了12”）
            </div>
            <div className="row-between" style={{ marginTop: 6 }}>
              <input
                className="input"
                style={{ marginTop: 0, flex: 1 }}
                placeholder="如：跑了16单赚了148，买水花了6"
                value={wrapUpSmartInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setWrapUpSmartInput(val);
                  const parsed = parseWrapUpSmartText(
                    val,
                    wrapUpModalAlarm.tx_type === 'income' ? 'income' : 'expense',
                  );
                  if (parsed.income > 0) setWrapUpIncome(String(parsed.income));
                  if (parsed.expense > 0) setWrapUpExpense(String(parsed.expense));
                  if (val.trim()) setWrapUpNote(val.trim());
                }}
              />
            </div>

            <div className="chip-group" style={{ marginTop: 8 }}>
              {[50, 100, 150, 200].map((v) => (
                <button
                  key={v}
                  className="chip"
                  onClick={() => setWrapUpIncome(String(v))}
                >
                  收入 +¥{v}
                </button>
              ))}
              {[10, 20, 50].map((v) => (
                <button
                  key={`exp-${v}`}
                  className="chip"
                  onClick={() => setWrapUpExpense(String(v))}
                >
                  支出 -¥{v}
                </button>
              ))}
            </div>

            <div className="row-between" style={{ marginTop: 10, gap: 8 }}>
              <div style={{ flex: 1 }}>
                <label style={{ fontSize: 11.5, color: 'var(--green)', fontWeight: 600 }}>收入金额 (元)</label>
                <input
                  className="input"
                  type="number"
                  placeholder="0"
                  value={wrapUpIncome}
                  onChange={(e) => setWrapUpIncome(e.target.value)}
                />
              </div>
              <div style={{ flex: 1 }}>
                <label style={{ fontSize: 11.5, color: 'var(--red)', fontWeight: 600 }}>支出/成本 (元)</label>
                <input
                  className="input"
                  type="number"
                  placeholder="0"
                  value={wrapUpExpense}
                  onChange={(e) => setWrapUpExpense(e.target.value)}
                />
              </div>
            </div>

            <input
              className="input"
              placeholder="补充备注（如：单量、渠道或心得）"
              value={wrapUpNote}
              onChange={(e) => setWrapUpNote(e.target.value)}
            />

            <div className="row-between" style={{ marginTop: 10 }}>
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>本次完成评分：</span>
              <div style={{ display: 'flex', gap: 6 }}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    className={`chip ${wrapUpRating >= star ? 'selected' : ''}`}
                    style={{ padding: '4px 9px', fontSize: 13 }}
                    onClick={() => setWrapUpRating(star)}
                  >
                    {wrapUpRating >= star ? '★' : '☆'}
                  </button>
                ))}
              </div>
            </div>

            <div className="btn-row">
              <button className="btn btn-green" style={{ flex: 1 }} onClick={() => void handleConfirmWrapUp()}>
                确认并入账
              </button>
              <button className="btn btn-soft" onClick={() => setWrapUpModalAlarm(null)}>稍后</button>
            </div>
          </div>
        </div>
      )}

      {/* 闹铃铃声选择抽屉（支持全局默认 + 分任务类型专属铃声 + 即时试听） */}
      {showRingtoneModal && (
        <div
          className="modal-backdrop"
          onClick={() => {
            void stopPreviewRingtone();
            setShowRingtoneModal(false);
            setRingtoneTargetType('');
          }}
        >
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="row-between" style={{ marginBottom: 10 }}>
              <h3 style={{ margin: 0 }}>
                {ringtoneTargetType
                  ? `专属铃声 · ${SCENE_META[ringtoneTargetType as TaskType]?.label || ringtoneTargetType}`
                  : '选择默认闹铃铃声'}
              </h3>
              <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>点击即可试听</span>
            </div>
            {ringtoneTargetType && catRingtones[ringtoneTargetType] && (
              <button
                className="btn btn-soft"
                style={{ width: '100%', marginBottom: 8, fontSize: 12 }}
                onClick={() => {
                  void stopPreviewRingtone();
                  void setCategoryRingtone(ringtoneTargetType, '', '').then(() => {
                    setCatRingtones((prev) => {
                      const next = { ...prev };
                      delete next[ringtoneTargetType];
                      return next;
                    });
                    setShowRingtoneModal(false);
                    setRingtoneTargetType('');
                    showToast('已恢复跟随全局默认铃声');
                  });
                }}
              >
                恢复跟随默认铃声（{ringtoneName}）
              </button>
            )}
            {!ringtoneHasNative && (
              <div
                style={{
                  fontSize: 11.5,
                  color: 'var(--orange)',
                  background: 'var(--orange-soft)',
                  padding: '7px 10px',
                  borderRadius: 10,
                  marginBottom: 8,
                }}
              >
                提示：安装最新安卓安装包后，此处会自动读取手机全部系统闹铃声。
              </div>
            )}
            <div style={{ maxHeight: '44vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
              {ringtoneList.map((item) => {
                const currentTarget = ringtoneTargetType ? catRingtones[ringtoneTargetType] : null;
                const active = ringtoneTargetType
                  ? currentTarget?.uri === item.uri && currentTarget?.name === item.name
                  : item.name === ringtoneName && item.uri === ringtoneUri;
                return (
                  <button
                    key={`${item.name}-${item.uri}`}
                    className={`btn ${active ? 'btn-primary' : 'btn-soft'}`}
                    style={{
                      justifyContent: 'space-between',
                      padding: '10px 14px',
                      fontSize: 13.5,
                    }}
                    onClick={() => {
                      void previewRingtoneItem(item.uri);
                      if (ringtoneTargetType) {
                        void setCategoryRingtone(ringtoneTargetType, item.uri, item.name).then(() => {
                          setCatRingtones((prev) => ({
                            ...prev,
                            [ringtoneTargetType]: { uri: item.uri, name: item.name },
                          }));
                          showToast(`正在试听并已设专属铃声：${item.name}`);
                        });
                      } else {
                        setRingtoneUri(item.uri);
                        setRingtoneName(item.name);
                        void saveSelectedRingtone(item.uri, item.name);
                        showToast(`正在试听并已选中：${item.name}`);
                      }
                    }}
                  >
                    <span>🔔 {item.name}</span>
                    <span style={{ fontSize: 11.5, opacity: 0.85 }}>{active ? '✓ 当前' : '试听'}</span>
                  </button>
                );
              })}
            </div>
            <div className="btn-row" style={{ marginTop: 12 }}>
              <button
                className="btn btn-soft"
                onClick={() => {
                  void stopPreviewRingtone();
                  const targetKey = ringtoneTargetType;
                  setShowRingtoneModal(false);
                  setRingtoneTargetType('');
                  void pickAlarmRingtone().then((res) => {
                    if (res) {
                      if (targetKey) {
                        void setCategoryRingtone(targetKey, res.uri || '', res.name || '自定义音频').then(() => {
                          setCatRingtones((prev) => ({
                            ...prev,
                            [targetKey]: { uri: res.uri || '', name: res.name || '自定义音频' },
                          }));
                          showToast(`已设专属本地音乐：${res.name}`);
                        });
                      } else {
                        setRingtoneName(res.name || '自定义音频');
                        setRingtoneUri(res.uri || '');
                        showToast(`已设为本地音乐：${res.name}`);
                      }
                    } else {
                      showToast('未选择本地音乐');
                    }
                  });
                }}
              >
                📁 选本地音乐
              </button>
              <button
                className="btn btn-primary"
                style={{ flex: 1 }}
                onClick={() => {
                  void stopPreviewRingtone();
                  setShowRingtoneModal(false);
                  setRingtoneTargetType('');
                  showToast(ringtoneTargetType ? '专属铃声已保存' : `闹铃铃声已保存：${ringtoneName}`);
                }}
              >
                完成
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 身体档案抽屉（含实时 BMI / BMR / 活动强度 / 目标体重 / 饮水 / 饮食禁忌） */}
      {showProfileModal && (() => {
        const hM = Math.max(1, (profHeight || 170) / 100);
        const liveBmi = Number(((profWeight || 65) / (hM * hM)).toFixed(1));
        const bmiLabel = liveBmi < 18.5 ? '偏瘦' : liveBmi < 24 ? '标准正常' : liveBmi < 28 ? '微超重' : '偏胖';
        const liveBmr = Math.round(
          10 * (profWeight || 65) +
            6.25 * (profHeight || 170) -
            5 * (profAge || 28) +
            (profGender === 'male' ? 5 : -161),
        );
        const actMult: Record<'sedentary' | 'light' | 'moderate' | 'active', number> = {
          sedentary: 1.2,
          light: 1.375,
          moderate: 1.55,
          active: 1.725,
        };
        const liveTdee = liveBmr * actMult[profActivity];
        const liveCalories =
          profGoal === 'lose'
            ? Math.max(1300, Math.round(liveTdee - 380))
            : profGoal === 'gain'
              ? Math.round(liveTdee + 320)
              : Math.round(liveTdee);
        const liveWater = Math.round((profWeight || 65) * 33);

        return (
        <div className="modal-backdrop" onClick={() => setShowProfileModal(false)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <h3 style={{ marginTop: 0, marginBottom: 10 }}>个人身体档案</h3>

            {/* 实时身体评估预览卡片 */}
            <div
              style={{
                background: 'var(--primary-soft)',
                borderRadius: 14,
                padding: '10px 12px',
                marginBottom: 12,
                display: 'grid',
                gridTemplateColumns: 'repeat(4, 1fr)',
                gap: 6,
                textAlign: 'center',
              }}
            >
              <div>
                <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>BMI ({bmiLabel})</div>
                <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--primary)' }}>{liveBmi}</div>
              </div>
              <div>
                <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>基础代谢</div>
                <div style={{ fontSize: 15, fontWeight: 800 }}>{liveBmr}</div>
              </div>
              <div>
                <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>每日热量</div>
                <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--orange)' }}>{liveCalories}</div>
              </div>
              <div>
                <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>建议饮水</div>
                <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--green)' }}>{liveWater}ml</div>
              </div>
            </div>

            <div className="row-between" style={{ gap: 8 }}>
              <div style={{ flex: 1 }}>
                <label style={{ fontSize: 11.5, color: 'var(--muted)' }}>身高 (cm)</label>
                <input className="input" type="number" value={profHeight} onChange={(e) => setProfHeight(Number(e.target.value))} />
              </div>
              <div style={{ flex: 1 }}>
                <label style={{ fontSize: 11.5, color: 'var(--muted)' }}>当前体重 (kg)</label>
                <input className="input" type="number" value={profWeight} onChange={(e) => setProfWeight(Number(e.target.value))} />
              </div>
              <div style={{ flex: 1 }}>
                <label style={{ fontSize: 11.5, color: 'var(--muted)' }}>目标体重 (kg)</label>
                <input className="input" type="number" value={profTargetWeight} onChange={(e) => setProfTargetWeight(Number(e.target.value))} />
              </div>
              <div style={{ flex: 1 }}>
                <label style={{ fontSize: 11.5, color: 'var(--muted)' }}>年龄</label>
                <input className="input" type="number" value={profAge} onChange={(e) => setProfAge(Number(e.target.value))} />
              </div>
            </div>

            <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 10 }}>性别与目标</div>
            <div className="chip-group" style={{ marginTop: 4 }}>
              <button className={`chip ${profGender === 'male' ? 'selected' : ''}`} onClick={() => setProfGender('male')}>男</button>
              <button className={`chip ${profGender === 'female' ? 'selected' : ''}`} onClick={() => setProfGender('female')}>女</button>
              <button className={`chip ${profGoal === 'lose' ? 'selected' : ''}`} onClick={() => setProfGoal('lose')}>减脂</button>
              <button className={`chip ${profGoal === 'maintain' ? 'selected' : ''}`} onClick={() => setProfGoal('maintain')}>均衡维持</button>
              <button className={`chip ${profGoal === 'gain' ? 'selected' : ''}`} onClick={() => setProfGoal('gain')}>增肌</button>
            </div>

            <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 10 }}>日常活动强度（影响消耗计算）</div>
            <div className="chip-group" style={{ marginTop: 4 }}>
              {(
                [
                  ['sedentary', '久坐办公'],
                  ['light', '轻度走动'],
                  ['moderate', '跑单/骑行中等'],
                  ['active', '高强度体力'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  className={`chip ${profActivity === k ? 'selected' : ''}`}
                  onClick={() => setProfActivity(k)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 10 }}>饮食偏好 / 忌口备注</div>
            <div className="chip-group" style={{ marginTop: 4 }}>
              {['清淡少油', '高蛋白', '不吃辣', '不吃香菜', '控糖'].map((tag) => (
                <button
                  key={tag}
                  className={`chip ${profDietaryNotes.includes(tag) ? 'selected' : ''}`}
                  onClick={() =>
                    setProfDietaryNotes((prev) =>
                      prev.includes(tag)
                        ? prev.replace(tag, '').replace(/、+/g, '、').replace(/^、|、$/g, '')
                        : prev
                          ? `${prev}、${tag}`
                          : tag,
                    )
                  }
                >
                  {tag}
                </button>
              ))}
            </div>
            <input
              className="input"
              placeholder="其他过敏或饮食说明（如：少盐、偏好牛羊肉）"
              value={profDietaryNotes}
              onChange={(e) => setProfDietaryNotes(e.target.value)}
            />

            <div className="btn-row">
              <button
                className="btn btn-primary"
                style={{ flex: 1 }}
                onClick={() =>
                  void store
                    .updateProfile({
                      height_cm: profHeight,
                      weight_kg: profWeight,
                      target_weight_kg: profTargetWeight,
                      age: profAge,
                      gender: profGender,
                      goal: profGoal,
                      activity_level: profActivity,
                      dietary_notes: profDietaryNotes.trim(),
                    })
                    .then(() => {
                      setShowProfileModal(false);
                      showToast(`已保存档案：建议每日 ${liveCalories} kcal · 饮水 ${liveWater}ml`);
                      void refreshAll();
                    })
                }
              >
                保存并重算目标
              </button>
            </div>
          </div>
        </div>
        );
      })()}

      {/* 买菜完成 · 采购核对单 & 同步记账入库抽屉 */}
      {groceryModalAlarm && (
        <div className="modal-backdrop" onClick={() => setGroceryModalAlarm(null)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <h3 style={{ marginTop: 0 }}>采购核对与入库</h3>
            {groceryModalAlarm.subtasks && groceryModalAlarm.subtasks.length > 0 && (
              <div
                style={{
                  marginBottom: 12,
                  padding: 10,
                  borderRadius: 12,
                  background: 'var(--green-soft)',
                }}
              >
                <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--green)', marginBottom: 6 }}>
                  本次采购清单：
                </div>
                {groceryModalAlarm.subtasks.map((st) => (
                  <label
                    key={st.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      fontSize: 13,
                      padding: '4px 0',
                      cursor: 'pointer',
                      textDecoration: st.done ? 'line-through' : 'none',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={st.done}
                      onChange={() => {
                        const updated = (groceryModalAlarm.subtasks || []).map((x) =>
                          x.id === st.id ? { ...x, done: !x.done } : x,
                        );
                        setGroceryModalAlarm({ ...groceryModalAlarm, subtasks: updated });
                        void store.toggleSubtask(groceryModalAlarm.id, st.id).then(refreshAll);
                      }}
                    />
                    <span>{st.title}</span>
                  </label>
                ))}
              </div>
            )}
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>选择入库食材：</div>
            <div className="chip-group">
              {COMMON_GROCERIES.map((g) => {
                const picked = groceryPicked.includes(g);
                return (
                  <button
                    key={g}
                    className={`chip ${picked ? 'selected' : ''}`}
                    onClick={() =>
                      setGroceryPicked((prev) =>
                        picked ? prev.filter((x) => x !== g) : [...prev, g],
                      )
                    }
                  >
                    {g}
                  </button>
                );
              })}
            </div>
            <input
              className="input"
              placeholder="其他食材（空格或逗号分隔）"
              value={groceryCustom}
              onChange={(e) => setGroceryCustom(e.target.value)}
            />
            <input
              className="input"
              type="number"
              placeholder="总共花了多少钱（元）"
              value={groceryCost}
              onChange={(e) => setGroceryCost(e.target.value)}
            />
            <div className="btn-row">
              <button className="btn btn-green" style={{ flex: 1 }} onClick={() => void handleConfirmGrocery()}>
                确认完成（同步记账 + 进冰箱）
              </button>
              <button className="btn btn-soft" onClick={() => setGroceryModalAlarm(null)}>取消</button>
            </div>
          </div>
        </div>
      )}

      {/* 吃饭选择抽屉 */}
      {mealModalAlarm && nutrition && (
        <div className="modal-backdrop" onClick={() => setMealModalAlarm(null)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <h3 style={{ marginTop: 0 }}>{nutrition.recommendations.meal_slot}科学营养推荐</h3>
            <div
              style={{
                background: 'var(--orange-soft)',
                color: 'var(--orange)',
                padding: '10px 12px',
                borderRadius: 12,
                fontSize: 12,
                marginBottom: 12,
              }}
            >
              {nutrition.recommendations.advice}
            </div>
            <div className="chip-group" style={{ marginBottom: 10 }}>
              <button
                className={`chip ${mealModeTab === 'home' ? 'selected' : ''}`}
                onClick={() => {
                  setMealModeTab('home');
                  const first = nutrition.recommendations.home_options[0] ?? null;
                  setSelectedMeal(first);
                  setMealCostInput(first ? String(first.est_cost) : '');
                }}
              >
                自己做（用冰箱食材）
              </button>
              <button
                className={`chip ${mealModeTab === 'takeout' ? 'selected' : ''}`}
                onClick={() => {
                  setMealModeTab('takeout');
                  const first = nutrition.recommendations.takeout_options[0] ?? null;
                  setSelectedMeal(first);
                  setMealCostInput(first ? String(first.est_cost) : '');
                }}
              >
                点外卖优选
              </button>
            </div>
            <div className="timeline-wrapper">
              {mealModeTab === 'home' &&
                !nutrition.recommendations.home_options.some((o) => (o.matched_pantry?.length || 0) > 0) && (
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 12,
                      background: 'var(--red-soft)',
                      color: 'var(--red)',
                      fontSize: 12,
                      lineHeight: 1.5,
                    }}
                  >
                    <strong>当前暂无可用食材</strong>，建议先生成采购日程，或切换至「外卖优选」。
                  </div>
                )}
              {(mealModeTab === 'home'
                ? nutrition.recommendations.home_options
                : nutrition.recommendations.takeout_options
              ).map((opt) => {
                const isSel = selectedMeal?.dish_name === opt.dish_name;
                return (
                  <div
                    key={opt.dish_name}
                    className="timeline-card"
                    style={{
                      borderColor: isSel ? 'var(--orange)' : 'var(--border)',
                      background: isSel ? 'var(--orange-soft)' : 'var(--surface)',
                      cursor: 'pointer',
                    }}
                    onClick={() => {
                      setSelectedMeal(opt);
                      setMealCostInput(String(opt.est_cost));
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{opt.dish_name}</div>
                    <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
                      {opt.calories} kcal · 蛋白 {opt.protein_g}g · 蔬菜 {opt.veggies_g}g
                      {opt.cook_minutes ? ` · 约${opt.cook_minutes}分钟` : ''}
                    </div>
                    {opt.mode === 'home' && (opt.to_buy?.length || 0) > 0 && (
                      <div style={{ marginTop: 6 }}>
                        <div style={{ fontSize: 11.5, color: 'var(--red)' }}>
                          缺主料：{opt.to_buy?.join('、')}
                        </div>
                        <button
                          className="btn btn-green"
                          style={{ marginTop: 6, padding: '5px 10px', fontSize: 11.5 }}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleAddMissingToGrocery(
                              opt.dish_name,
                              opt.to_buy || [],
                              opt.missing_seasonings || [],
                            ).then(() => setMealModalAlarm(null));
                          }}
                        >
                          先不做了，生成「去买菜」日程（15分钟后）
                        </button>
                      </div>
                    )}
                    {isSel && (
                      <div
                        style={{
                          marginTop: 8,
                          padding: '9px 10px',
                          borderRadius: 10,
                          background: 'var(--surface)',
                          fontSize: 12,
                          lineHeight: 1.55,
                          color: 'var(--text)',
                        }}
                      >
                        <div style={{ fontWeight: 700, marginBottom: 4, color: 'var(--orange)' }}>
                          用料：{opt.ingredients_detail.map((i) => `${i.name} ${i.amount}`).join(' · ')}
                        </div>
                        {opt.rich_steps.map((st, idx) => (
                          <div key={idx} style={{ marginTop: 4 }}>
                            <strong>{idx + 1}. {st.title}</strong>
                            {st.heat ? ` [${st.heat}]` : ''}：{st.detail}
                          </div>
                        ))}
                        <div style={{ marginTop: 6, color: 'var(--orange)', fontSize: 11.5 }}>
                          小贴士：{opt.tips}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <input
              className="input"
              type="number"
              placeholder="本餐实际花费（元）"
              value={mealCostInput}
              onChange={(e) => setMealCostInput(e.target.value)}
            />
            <div className="btn-row">
              <button className="btn btn-orange" style={{ flex: 1 }} onClick={() => void handleConfirmMeal()}>
                吃好了（记录营养 + 同步记账）
              </button>
              <button className="btn btn-soft" onClick={() => setMealModalAlarm(null)}>取消</button>
            </div>
          </div>
        </div>
      )}

      {/* 编辑 / 调整时间 / 不接受日程抽屉 */}
      {adjustModalAlarm && (
        <div className="modal-backdrop" onClick={() => setAdjustModalAlarm(null)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <h3 style={{ marginTop: 0 }}>编辑日程</h3>

            <label style={{ fontSize: 12, color: 'var(--muted)' }}>日程标题</label>
            <input
              className="input"
              placeholder="输入日程内容"
              value={adjustTitle}
              onChange={(e) => setAdjustTitle(e.target.value)}
            />

            <label style={{ fontSize: 12, color: 'var(--muted)', display: 'block', marginTop: 10 }}>
              任务笔记 / 备注（写下具体要做的事）
            </label>
            <textarea
              className="input"
              rows={2}
              placeholder="例如：正在做 App 开发，完成后再开始下一项…"
              value={adjustDesc}
              onChange={(e) => setAdjustDesc(e.target.value)}
            />

            <div style={{ marginTop: 12 }}>
              <div className="row-between" style={{ marginBottom: 4 }}>
                <span style={{ fontSize: 12, color: 'var(--muted)' }}>时间范围（快捷设时长）</span>
                <div style={{ display: 'flex', gap: 4 }}>
                  {[30, 60, 120].map((durMin) => (
                    <button
                      key={durMin}
                      className="btn btn-soft"
                      style={{ padding: '3px 8px', fontSize: 11 }}
                      onClick={() => {
                        if (!adjustTime) return;
                        const s = new Date(adjustTime);
                        if (Number.isNaN(s.getTime())) return;
                        const e = new Date(s.getTime() + durMin * 60000);
                        const iso = new Date(e.getTime() - e.getTimezoneOffset() * 60000)
                          .toISOString()
                          .slice(0, 16);
                        setAdjustEndTime(iso);
                      }}
                    >
                      +{durMin >= 60 ? `${durMin / 60}小时` : `${durMin}分`}
                    </button>
                  ))}
                </div>
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>开始时间</div>
              <input
                className="input"
                type="datetime-local"
                value={adjustTime}
                onChange={(e) => setAdjustTime(e.target.value)}
              />
              <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 8 }}>结束时间</div>
              <input
                className="input"
                type="datetime-local"
                value={adjustEndTime}
                onChange={(e) => setAdjustEndTime(e.target.value)}
              />
            </div>

            {detectedConflicts.length > 0 && (
              <div
                style={{
                  marginTop: 12,
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: 'var(--red-soft)',
                  border: '1px solid rgba(220, 38, 38, 0.25)',
                }}
              >
                <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--red)' }}>
                  ⚠️ 检测到与以下 {detectedConflicts.length} 项日程时间冲突：
                </div>
                <div style={{ fontSize: 12, color: 'var(--text)', marginTop: 4 }}>
                  {detectedConflicts
                    .map((c) => `${c.remind_at.slice(11, 16)}-${(c.end_at || '').slice(11, 16)} ${c.title}`)
                    .join('；')}
                </div>
                <div className="chip-group" style={{ marginTop: 8 }}>
                  {(
                    [
                      ['shift_conflict', '自动顺延冲突日程'],
                      ['cancel_conflict', '取消冲突日程'],
                    ] as const
                  ).map(([act, label]) => (
                    <button
                      key={act}
                      className={`chip ${conflictAction === act ? 'selected' : ''}`}
                      onClick={() => setConflictAction(act)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 12 }}>响铃提醒设置</div>
            <div className="chip-group" style={{ marginTop: 6 }}>
              <button
                className={`chip ${adjustRemind && adjustLead === 0 ? 'selected' : ''}`}
                onClick={() => {
                  setAdjustRemind(true);
                  setAdjustLead(0);
                }}
              >
                🔔 准点响铃
              </button>
              <button
                className={`chip ${adjustRemind && adjustLead === 10 ? 'selected' : ''}`}
                onClick={() => {
                  setAdjustRemind(true);
                  setAdjustLead(10);
                }}
              >
                🔔 提前10m
              </button>
              <button
                className={`chip ${!adjustRemind ? 'selected' : ''}`}
                onClick={() => setAdjustRemind(false)}
              >
                🔕 静音不响
              </button>
            </div>

            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 12 }}>
              当前任务子步骤（不接受当前任务时，子任务可直接转为新任务）
            </div>
            {adjustModalAlarm.subtasks && adjustModalAlarm.subtasks.length > 0 && (
              <div
                style={{
                  marginTop: 6,
                  marginBottom: 6,
                  padding: '8px 10px',
                  borderRadius: 12,
                  background: 'var(--surface-soft)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                {adjustModalAlarm.subtasks.map((st) => (
                  <div key={st.id} className="row-between" style={{ gap: 8 }}>
                    <span
                      style={{
                        fontSize: 12.5,
                        textDecoration: st.done ? 'line-through' : 'none',
                        color: st.done ? 'var(--muted)' : 'var(--text)',
                        flex: 1,
                      }}
                    >
                      {st.done ? '✓ ' : '• '}
                      {st.title}
                    </span>
                    {!st.done && (
                      <button
                        className="btn btn-soft"
                        style={{ padding: '4px 9px', fontSize: 11 }}
                        onClick={() => {
                          const nextSubs = (adjustModalAlarm.subtasks || []).filter((x) => x.id !== st.id);
                          const parent = adjustModalAlarm;
                          void store.updateAlarm(parent.id, { subtasks: nextSubs }).then(() => {
                            setAdjustModalAlarm(null);
                            openNewAlarmFromParent(parent, st.title);
                            showToast(`已将「${st.title}」转为独立新任务（已引用原类目）`);
                            void refreshAll();
                          });
                        }}
                      >
                        转为新任务
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
            <div className="row-between" style={{ marginTop: 4 }}>
              <input
                className="input"
                style={{ marginTop: 0 }}
                placeholder="输入子步骤后点添加"
                value={newSubtaskInput}
                onChange={(e) => setNewSubtaskInput(e.target.value)}
              />
              <button
                className="btn btn-soft"
                onClick={() => {
                  if (!newSubtaskInput.trim()) return;
                  const nextSubs = [
                    ...(adjustModalAlarm.subtasks || []),
                    { id: `st_${Date.now()}`, title: newSubtaskInput.trim(), done: false },
                  ];
                  void store
                    .updateAlarm(adjustModalAlarm.id, { subtasks: nextSubs })
                    .then(() => {
                      setAdjustModalAlarm({ ...adjustModalAlarm, subtasks: nextSubs });
                      setNewSubtaskInput('');
                      void refreshAll();
                    });
                }}
              >
                添加
              </button>
            </div>

            <div className="btn-row">
              <button
                className="btn btn-primary"
                style={{ flex: 1 }}
                onClick={() =>
                  void store
                    .updateAlarm(adjustModalAlarm.id, {
                      title: adjustTitle,
                      description: adjustDesc,
                      remind_at: adjustTime,
                      end_at: adjustEndTime,
                      remind_enabled: adjustRemind,
                      lead_minutes: adjustLead,
                      conflict_action: detectedConflicts.length > 0 ? conflictAction : 'keep',
                      status: 'pending',
                    })
                    .then(() => {
                      setAdjustModalAlarm(null);
                      showToast(
                        adjustRemind
                          ? `已保存，原生闹钟已自动设好（${adjustTime.replace('T', ' ').slice(5, 16)} 响铃）`
                          : '已保存日程（静音）',
                      );
                      void refreshAll();
                    })
                }
              >
                保存调整
              </button>
              <button
                className="btn btn-soft"
                onClick={() =>
                  void store.skipAlarm(adjustModalAlarm.id).then(() => {
                    setAdjustModalAlarm(null);
                    showToast('已标记为「不接受」，不再提醒');
                    void refreshAll();
                  })
                }
              >
                仅不接受
              </button>
              <button
                className="btn btn-orange"
                onClick={() => {
                  const parent = adjustModalAlarm;
                  const firstPendingSub = (parent.subtasks || []).find((st) => !st.done);
                  void store.skipAlarm(parent.id).then(() => {
                    setAdjustModalAlarm(null);
                    openNewAlarmFromParent(parent, firstPendingSub?.title);
                    showToast(
                      firstPendingSub
                        ? `原任务已不接受，已将子任务「${firstPendingSub.title}」转为新任务`
                        : '已取消原安排，请填写该时段新任务',
                    );
                    void refreshAll();
                  });
                }}
              >
                不接受并改新任务
              </button>
              <button
                className="btn btn-danger-soft"
                onClick={() =>
                  void store.deleteAlarm(adjustModalAlarm.id).then(() => {
                    setAdjustModalAlarm(null);
                    showToast('已删除该日程');
                    void refreshAll();
                  })
                }
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 新建日程抽屉（无网页 select，全原生胶囊点选） */}
      {showAddAlarm && (
        <div className="modal-backdrop" onClick={() => setShowAddAlarm(false)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <h3 style={{ marginTop: 0 }}>新建日程</h3>
            <div className="chip-group">
              {FINE_TASK_TYPES.map(([k, label, icon]) => (
                <button
                  key={k}
                  className={`chip ${alarmType === k ? 'selected' : ''}`}
                  onClick={() => setAlarmType(k)}
                >
                  {icon} {label}
                </button>
              ))}
            </div>
            <input
              className="input"
              placeholder="安排内容（例如：晚高峰收工 / 寄出特产单）"
              value={alarmTitle}
              onChange={(e) => setAlarmTitle(e.target.value)}
            />
            {alarmType === 'grocery' && (() => {
              const rec = store.getSmartGroceryRecommendation();
              return (
                <div
                  style={{
                    marginTop: 10,
                    padding: '10px 12px',
                    borderRadius: 12,
                    background: 'var(--green-soft)',
                    border: '1px solid rgba(5, 150, 105, 0.25)',
                    fontSize: 12,
                  }}
                >
                  <div style={{ fontWeight: 700, color: 'var(--green)', marginBottom: 4 }}>
                    采购建议（库存 {rec.pantrySummary.length} 样 · 调料 {rec.seasoningSummary.length} 种）
                  </div>
                  <div style={{ color: 'var(--text)', lineHeight: 1.45 }}>{rec.reason}</div>
                  {rec.dailyBuy.length > 0 && (
                    <div style={{ color: 'var(--green)', marginTop: 4 }}>
                      🥬 零星日常：{rec.dailyBuy.join('、')}
                    </div>
                  )}
                  {rec.bulkBuy.length > 0 && (
                    <div style={{ color: 'var(--primary)', marginTop: 2 }}>
                      🛒 超市统采：{rec.bulkBuy.join('、')}
                    </div>
                  )}
                  <div className="btn-row" style={{ marginTop: 8 }}>
                    {rec.dailyBuy.length > 0 && (
                      <button
                        className="btn btn-green"
                        style={{ flex: 1, padding: '6px 10px', fontSize: 11.5 }}
                        onClick={() => {
                          setAlarmTitle(`零星采购：${rec.targetDishes.join('、') || '生鲜'}`);
                          setAlarmDesc(`短保生鲜顺路采购：${rec.dailyBuy.join('、')}`);
                          setAlarmSubtasks(
                            rec.dailyBuy.map((item, idx) => ({
                              id: `gd_${Date.now()}_${idx}`,
                              title: item,
                              done: false,
                            })),
                          );
                          showToast('已填入零星日常采购清单');
                        }}
                      >
                        填入零星采购
                      </button>
                    )}
                    {rec.bulkBuy.length > 0 && (
                      <button
                        className="btn btn-primary"
                        style={{ flex: 1, padding: '6px 10px', fontSize: 11.5 }}
                        onClick={() => {
                          setAlarmTitle(`超市统采：${rec.targetDishes.join('、') || '耐放/调料'}`);
                          setAlarmDesc(`长保食材及调料集中采购：${rec.bulkBuy.join('、')}`);
                          setAlarmSubtasks(
                            rec.bulkBuy.map((item, idx) => ({
                              id: `gb_${Date.now()}_${idx}`,
                              title: item,
                              done: false,
                            })),
                          );
                          showToast('已填入超市统采清单');
                        }}
                      >
                        填入超市统采
                      </button>
                    )}
                    {rec.dailyBuy.length === 0 && rec.bulkBuy.length === 0 && (
                      <button
                        className="btn btn-green"
                        style={{ flex: 1, padding: '6px 10px', fontSize: 12 }}
                        onClick={() => {
                          setAlarmTitle('日常生鲜补充');
                          setAlarmDesc(rec.reason);
                          showToast('已填入补充采购建议');
                        }}
                      >
                        应用推荐采购清单
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}
            <textarea
              className="input"
              rows={2}
              placeholder="详细备注或笔记（可选）"
              value={alarmDesc}
              onChange={(e) => setAlarmDesc(e.target.value)}
            />
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 12 }}>闹铃与提前准备提醒</div>
            <div className="chip-group" style={{ marginTop: 6 }}>
              <button
                className={`chip ${alarmRemind && alarmLead === 10 ? 'selected' : ''}`}
                onClick={() => {
                  setAlarmRemind(true);
                  setAlarmLead(10);
                }}
              >
                🔔 提前10分准备+准点
              </button>
              <button
                className={`chip ${alarmRemind && alarmLead === 15 ? 'selected' : ''}`}
                onClick={() => {
                  setAlarmRemind(true);
                  setAlarmLead(15);
                }}
              >
                🔔 提前15分准备
              </button>
              <button
                className={`chip ${alarmRemind && alarmLead === 0 ? 'selected' : ''}`}
                onClick={() => {
                  setAlarmRemind(true);
                  setAlarmLead(0);
                }}
              >
                🔔 仅准点响铃
              </button>
              <button
                className={`chip ${!alarmRemind ? 'selected' : ''}`}
                onClick={() => setAlarmRemind(false)}
              >
                🔕 静音
              </button>
            </div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 12 }}>优先级</div>
            <div className="chip-group" style={{ marginTop: 6 }}>
              {(
                [
                  ['high', '高优先'],
                  ['medium', '普通'],
                  ['low', '低优先'],
                ] as const
              ).map(([p, label]) => (
                <button
                  key={p}
                  className={`chip ${alarmPriority === p ? 'selected' : ''}`}
                  onClick={() => setAlarmPriority(p)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div style={{ marginTop: 12 }}>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>开始时间</div>
              <input
                className="input"
                type="datetime-local"
                value={alarmTime}
                onChange={(e) => setAlarmTime(e.target.value)}
              />
              <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 10 }}>结束时间</div>
              <input
                className="input"
                type="datetime-local"
                value={alarmEndTime}
                onChange={(e) => setAlarmEndTime(e.target.value)}
              />
            </div>
            <div className="row-between" style={{ marginTop: 10 }}>
              <div className="chip-group" style={{ marginTop: 0 }}>
                {[10, 30, 60, 120].map((m) => (
                  <button
                    key={m}
                    className={`chip ${alarmSnooze === m ? 'selected' : ''}`}
                    onClick={() => setAlarmSnooze(m)}
                  >
                    推迟{m >= 60 ? `${m / 60}h` : `${m}m`}
                  </button>
                ))}
              </div>
              <input
                className="input"
                style={{ width: 130, marginTop: 0 }}
                type="number"
                placeholder="预设金额"
                value={alarmAmount}
                onChange={(e) => setAlarmAmount(e.target.value)}
              />
            </div>
            {newAlarmConflicts.length > 0 && (
              <div
                style={{
                  marginTop: 10,
                  padding: '9px 11px',
                  borderRadius: 12,
                  background: 'var(--red-soft)',
                  color: 'var(--red)',
                  fontSize: 12,
                }}
              >
                ⚠️ 该时段与「{newAlarmConflicts[0].title}」冲突，请换个时间再保存！
              </div>
            )}
            <div className="btn-row">
              <button
                className="btn btn-primary"
                style={{ flex: 1, opacity: newAlarmConflicts.length > 0 ? 0.5 : 1 }}
                disabled={newAlarmConflicts.length > 0}
                onClick={() => {
                  if (!alarmTitle.trim()) return;
                  const parsedAmount = Number(alarmAmount);
                  void store
                    .createAlarm({
                      title: alarmTitle.trim(),
                      description: alarmDesc.trim(),
                      task_type: alarmType,
                      priority: alarmPriority,
                      remind_enabled: alarmRemind,
                      lead_minutes: alarmLead,
                      remind_at: alarmTime,
                      end_at: alarmEndTime,
                      snooze_minutes: alarmSnooze,
                      subtasks: alarmSubtasks.length > 0 ? alarmSubtasks : undefined,
                      amount: parsedAmount > 0 ? parsedAmount : undefined,
                      tx_type: parsedAmount > 0 ? 'expense' : undefined,
                      category: alarmType === 'grocery' ? '买菜' : alarmType === 'meal' ? '餐饮' : '账单',
                    })
                    .then(() => {
                      setAlarmTitle('');
                      setAlarmDesc('');
                      setAlarmAmount('');
                      setAlarmSubtasks([]);
                      setShowAddAlarm(false);
                      showToast('已添加到生活时间轴');
                      void refreshAll();
                    });
                }}
              >
                保存日程
              </button>
              <button className="btn btn-soft" onClick={() => setShowAddAlarm(false)}>取消</button>
            </div>
          </div>
        </div>
      )}

      {/* 极简记一笔抽屉 */}
      {showAddTx && (
        <div className="modal-backdrop" onClick={() => setShowAddTx(false)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="row-between">
              <h3 style={{ margin: 0 }}>记一笔</h3>
              <div className="chip-group" style={{ marginTop: 0 }}>
                <button
                  className={`chip ${txType === 'expense' ? 'selected' : ''}`}
                  onClick={() => {
                    setTxType('expense');
                    setTxCategory('餐饮');
                  }}
                >
                  支出
                </button>
                <button
                  className={`chip ${txType === 'income' ? 'selected' : ''}`}
                  onClick={() => {
                    setTxType('income');
                    setTxCategory('跑单收入');
                  }}
                >
                  收入
                </button>
              </div>
            </div>
            <input
              className="input"
              type="number"
              placeholder="输入金额（元）"
              value={txAmount}
              onChange={(e) => setTxAmount(e.target.value)}
            />
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 10, marginBottom: 2 }}>项目分类</div>
            <div className="chip-group" style={{ marginTop: 4 }}>
              {Array.from(
                new Set([
                  ...(txType === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES),
                  ...(txType === 'expense' ? customExpenseCats : customIncomeCats),
                ]),
              ).map((c) => (
                <button key={c} className={`chip ${txCategory === c ? 'selected' : ''}`} onClick={() => setTxCategory(c)}>
                  {c}
                </button>
              ))}
              <button
                className="chip"
                style={{ borderStyle: 'dashed', color: 'var(--primary)' }}
                onClick={() => {
                  openNativePrompt({
                    title: `新增${txType === 'expense' ? '支出' : '收入'}分类`,
                    placeholder: '输入分类名称',
                    confirmText: '添加',
                    onConfirm: (raw) => {
                      const name = raw.trim();
                      if (!name) return;
                      if (txType === 'expense') {
                        const next = Array.from(new Set([...customExpenseCats, name]));
                        setCustomExpenseCats(next);
                        localStorage.setItem('lifeledger_custom_expense_cats', JSON.stringify(next));
                      } else {
                        const next = Array.from(new Set([...customIncomeCats, name]));
                        setCustomIncomeCats(next);
                        localStorage.setItem('lifeledger_custom_income_cats', JSON.stringify(next));
                      }
                      setTxCategory(name);
                      syncSettingsSnapshot();
                      showToast(`已新增分类「${name}」`);
                    },
                  });
                }}
              >
                + 新增分类
              </button>
            </div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 10, marginBottom: 2 }}>资金账户</div>
            <div className="chip-group" style={{ marginTop: 4 }}>
              {Array.from(new Set([...ACCOUNTS, ...customAccounts])).map((acc) => (
                <button key={acc} className={`chip ${txAccount === acc ? 'selected' : ''}`} onClick={() => setTxAccount(acc)}>
                  {acc}
                </button>
              ))}
              <button
                className="chip"
                style={{ borderStyle: 'dashed', color: 'var(--primary)' }}
                onClick={() => {
                  openNativePrompt({
                    title: '新增资金账户',
                    placeholder: '例如：现金 / 招商银行',
                    confirmText: '添加',
                    onConfirm: (raw) => {
                      const acc = raw.trim();
                      if (!acc) return;
                      const next = Array.from(new Set([...customAccounts, acc]));
                      setCustomAccounts(next);
                      localStorage.setItem('lifeledger_custom_accounts', JSON.stringify(next));
                      setTxAccount(acc);
                      syncSettingsSnapshot();
                      showToast(`已新增账户「${acc}」`);
                    },
                  });
                }}
              >
                + 新增账户
              </button>
            </div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 10, marginBottom: 2 }}>往来对象（相互信息）</div>
            <div className="chip-group" style={{ marginTop: 4 }}>
              <button
                className={`chip ${txCounterparty === '' ? 'selected' : ''}`}
                onClick={() => setTxCounterparty('')}
              >
                自动推断
              </button>
              {Array.from(new Set([...DEFAULT_COUNTERPARTIES, ...customCounterparties])).map((cp) => (
                <button
                  key={cp}
                  className={`chip ${txCounterparty === cp ? 'selected' : ''}`}
                  onClick={() => setTxCounterparty(cp)}
                >
                  {cp}
                </button>
              ))}
              <button
                className="chip"
                style={{ borderStyle: 'dashed', color: 'var(--primary)' }}
                onClick={() => {
                  openNativePrompt({
                    title: '新增往来对象',
                    placeholder: '例如：王老板 / 牧场厂家',
                    confirmText: '添加',
                    onConfirm: (raw) => {
                      const cp = raw.trim();
                      if (!cp) return;
                      const next = Array.from(new Set([...customCounterparties, cp]));
                      setCustomCounterparties(next);
                      localStorage.setItem('lifeledger_custom_counterparties', JSON.stringify(next));
                      setTxCounterparty(cp);
                      syncSettingsSnapshot();
                      showToast(`已新增往来对象「${cp}」`);
                    },
                  });
                }}
              >
                + 新增对象
              </button>
            </div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 10, marginBottom: 2 }}>结算状态</div>
            <div className="chip-group" style={{ marginTop: 4 }}>
              {(
                [
                  ['settled', '已结清'],
                  ['receivable', '待收(欠我)'],
                  ['payable', '待付(我欠)'],
                ] as Array<[SettlementStatus, string]>
              ).map(([st, label]) => (
                <button
                  key={st}
                  className={`chip ${txSettlement === st ? 'selected' : ''}`}
                  onClick={() => setTxSettlement(st)}
                >
                  {label}
                </button>
              ))}
            </div>
            <input
              className="input"
              placeholder="关联日程/项目（可选，如：晚高峰跑单）"
              value={txRelatedTitle}
              onChange={(e) => setTxRelatedTitle(e.target.value)}
            />
            {alarms.length > 0 && (
              <div className="chip-group" style={{ marginTop: 6 }}>
                {alarms.slice(0, 4).map((al) => (
                  <button
                    key={al.id}
                    className={`chip ${txRelatedTitle === al.title ? 'selected' : ''}`}
                    style={{ fontSize: 11, padding: '4px 8px' }}
                    onClick={() => setTxRelatedTitle(al.title)}
                  >
                    {al.title.slice(0, 12)}
                  </button>
                ))}
              </div>
            )}
            <input
              className="input"
              placeholder="备注（可选）"
              value={txNote}
              onChange={(e) => setTxNote(e.target.value)}
            />
            <div className="btn-row">
              <button
                className="btn btn-primary"
                style={{ flex: 1 }}
                onClick={() => {
                  const val = Number(txAmount);
                  if (!val || val <= 0) return;
                  void store
                    .createTransaction({
                      tx_type: txType,
                      amount: val,
                      category: txCategory,
                      account: txAccount,
                      note: txNote,
                      counterparty: txCounterparty,
                      settlement_status: txSettlement,
                      related_title: txRelatedTitle,
                    })
                    .then(() => {
                      setTxAmount('');
                      setTxNote('');
                      setTxCounterparty('');
                      setTxSettlement('settled');
                      setTxRelatedTitle('');
                      setShowAddTx(false);
                      showToast('已记入账本并沉淀习惯');
                      void refreshAll();
                    });
                }}
              >
                保存记账
              </button>
              <button className="btn btn-soft" style={{ width: '100%', marginTop: 8 }} onClick={() => setShowAddTx(false)}>取消</button>
            </div>
          </div>
        </div>
      )}

      {/* 编辑账单抽屉 */}
      {editingTx && (
        <div className="modal-backdrop" onClick={() => setEditingTx(null)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <h3 style={{ marginTop: 0 }}>编辑账单</h3>
            <div className="chip-group">
              <button
                className={`chip ${editTxType === 'expense' ? 'selected' : ''}`}
                onClick={() => setEditTxType('expense')}
              >
                支出
              </button>
              <button
                className={`chip ${editTxType === 'income' ? 'selected' : ''}`}
                onClick={() => setEditTxType('income')}
              >
                收入
              </button>
            </div>
            <input
              className="input"
              type="number"
              placeholder="金额 (元)"
              value={editTxAmount}
              onChange={(e) => setEditTxAmount(e.target.value)}
            />
            <div className="chip-group">
              {Array.from(
                new Set([
                  ...(editTxType === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES),
                  ...(editTxType === 'expense' ? customExpenseCats : customIncomeCats),
                ]),
              ).map((c) => (
                <button
                  key={c}
                  className={`chip ${editTxCategory === c ? 'selected' : ''}`}
                  onClick={() => setEditTxCategory(c)}
                >
                  {c}
                </button>
              ))}
            </div>
            <div className="chip-group">
              {Array.from(new Set([...ACCOUNTS, ...customAccounts])).map((a) => (
                <button
                  key={a}
                  className={`chip ${editTxAccount === a ? 'selected' : ''}`}
                  onClick={() => setEditTxAccount(a)}
                >
                  {a}
                </button>
              ))}
            </div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 8, marginBottom: 2 }}>往来对象与结算状态</div>
            <div className="chip-group" style={{ marginTop: 4 }}>
              {Array.from(new Set([...DEFAULT_COUNTERPARTIES, ...customCounterparties])).map((cp) => (
                <button
                  key={cp}
                  className={`chip ${editTxCounterparty === cp ? 'selected' : ''}`}
                  onClick={() => setEditTxCounterparty(cp)}
                >
                  {cp}
                </button>
              ))}
            </div>
            <div className="chip-group" style={{ marginTop: 4 }}>
              {(
                [
                  ['settled', '已结清'],
                  ['receivable', '待收(欠我)'],
                  ['payable', '待付(我欠)'],
                ] as Array<[SettlementStatus, string]>
              ).map(([st, label]) => (
                <button
                  key={st}
                  className={`chip ${editTxSettlement === st ? 'selected' : ''}`}
                  onClick={() => setEditTxSettlement(st)}
                >
                  {label}
                </button>
              ))}
            </div>
            <input
              className="input"
              placeholder="关联日程/项目（可选）"
              value={editTxRelatedTitle}
              onChange={(e) => setEditTxRelatedTitle(e.target.value)}
            />
            <input
              className="input"
              placeholder="备注"
              value={editTxNote}
              onChange={(e) => setEditTxNote(e.target.value)}
            />
            <div className="btn-row">
              <button
                className="btn btn-primary"
                style={{ flex: 1 }}
                onClick={() => {
                  const val = Number(editTxAmount);
                  if (!val || val <= 0) return;
                  void store
                    .updateTransaction(editingTx.id, {
                      tx_type: editTxType,
                      amount: val,
                      category: editTxCategory,
                      account: editTxAccount,
                      note: editTxNote,
                      counterparty: editTxCounterparty,
                      settlement_status: editTxSettlement,
                      related_title: editTxRelatedTitle,
                    })
                    .then(() => {
                      setEditingTx(null);
                      showToast('账单与往来信息已更新');
                      void refreshAll();
                    });
                }}
              >
                保存修改
              </button>
              <button className="btn btn-soft" onClick={() => setEditingTx(null)}>取消</button>
            </div>
          </div>
        </div>
      )}
      {pendingAiProposal && (
        <div className="modal-backdrop" onClick={() => setPendingAiProposal(null)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()} style={{ maxHeight: '82vh', overflowY: 'auto' }}>
            <div className="sheet-handle" />
            <div className="row-between" style={{ marginBottom: 6 }}>
              <h3 style={{ margin: 0 }}>
                {pendingAiProposal.source === 'deepseek' ? '🤖 DeepSeek Agent 操作确认' : '✨ 智能操作确认'}
              </h3>
              <span className="pill pill-muted" style={{ fontSize: 11 }}>
                需确认后写入
              </span>
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--muted)', marginBottom: 12, lineHeight: 1.5 }}>
              {pendingAiProposal.summary}
            </div>

            {pendingAiProposal.alarms.length > 0 && (
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>拟新增日程 ({pendingAiProposal.alarms.length})</div>
                {pendingAiProposal.alarms.map((item, idx) => (
                  <div
                    key={idx}
                    style={{
                      padding: 10,
                      borderRadius: 12,
                      border: '1px solid var(--border)',
                      background: 'var(--surface-soft)',
                      marginBottom: 8,
                    }}
                  >
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, fontSize: 12.5, fontWeight: 700 }}>
                      <input
                        type="checkbox"
                        checked={item.selected}
                        onChange={(e) => {
                          const next = [...pendingAiProposal.alarms];
                          next[idx] = { ...item, selected: e.target.checked };
                          setPendingAiProposal({ ...pendingAiProposal, alarms: next });
                        }}
                      />
                      <span>启用此项</span>
                      {item.conflictTitle && (
                        <span style={{ color: 'var(--danger)', fontSize: 11, fontWeight: 600 }}>
                          ⚠️ 与「{item.conflictTitle}」冲突
                        </span>
                      )}
                    </label>
                    <input
                      className="input"
                      style={{ marginTop: 0, marginBottom: 6, fontSize: 13 }}
                      value={item.title}
                      onChange={(e) => {
                        const next = [...pendingAiProposal.alarms];
                        next[idx] = { ...item, title: e.target.value };
                        setPendingAiProposal({ ...pendingAiProposal, alarms: next });
                      }}
                    />
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                      <input
                        type="datetime-local"
                        className="input"
                        style={{ marginTop: 0, fontSize: 11.5, padding: '6px 8px' }}
                        value={(item.remind_at || '').slice(0, 16)}
                        onChange={(e) => {
                          const val = e.target.value ? `${e.target.value}:00` : item.remind_at;
                          const next = [...pendingAiProposal.alarms];
                          next[idx] = { ...item, remind_at: val };
                          setPendingAiProposal({ ...pendingAiProposal, alarms: next });
                        }}
                      />
                      <input
                        type="datetime-local"
                        className="input"
                        style={{ marginTop: 0, fontSize: 11.5, padding: '6px 8px' }}
                        value={(item.end_at || '').slice(0, 16)}
                        onChange={(e) => {
                          const val = e.target.value ? `${e.target.value}:00` : item.end_at;
                          const next = [...pendingAiProposal.alarms];
                          next[idx] = { ...item, end_at: val };
                          setPendingAiProposal({ ...pendingAiProposal, alarms: next });
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {pendingAiProposal.transactions.length > 0 && (
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>拟记入账本 ({pendingAiProposal.transactions.length})</div>
                {pendingAiProposal.transactions.map((t, idx) => (
                  <label
                    key={idx}
                    className="row-between"
                    style={{
                      padding: '8px 10px',
                      borderRadius: 10,
                      border: '1px solid var(--border)',
                      background: 'var(--surface-soft)',
                      marginBottom: 6,
                      fontSize: 12.5,
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <input
                        type="checkbox"
                        checked={t.selected}
                        onChange={(e) => {
                          const next = [...pendingAiProposal.transactions];
                          next[idx] = { ...t, selected: e.target.checked };
                          setPendingAiProposal({ ...pendingAiProposal, transactions: next });
                        }}
                      />
                      <span>
                        {t.tx_type === 'income' ? '收入' : '支出'} · {t.category}（{t.account}）
                        {t.counterparty ? ` @${t.counterparty}` : ''}
                        {t.settlement_status === 'receivable'
                          ? ' · 待收'
                          : t.settlement_status === 'payable'
                            ? ' · 待付'
                            : ''}
                      </span>
                    </span>
                    <strong style={{ color: t.tx_type === 'income' ? 'var(--green)' : 'var(--danger)' }}>
                      ¥{t.amount}
                    </strong>
                  </label>
                ))}
              </div>
            )}

            {pendingAiProposal.deletes.length > 0 && (
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6, color: 'var(--danger)' }}>
                  拟清理/删除日程 ({pendingAiProposal.deletes.length})
                </div>
                {pendingAiProposal.deletes.map((d, idx) => (
                  <label
                    key={d.id}
                    className="row-between"
                    style={{
                      padding: '8px 10px',
                      borderRadius: 10,
                      border: '1px solid rgba(220,38,38,0.25)',
                      background: 'rgba(220,38,38,0.06)',
                      marginBottom: 6,
                      fontSize: 12.5,
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <input
                        type="checkbox"
                        checked={d.selected}
                        onChange={(e) => {
                          const next = [...pendingAiProposal.deletes];
                          next[idx] = { ...d, selected: e.target.checked };
                          setPendingAiProposal({ ...pendingAiProposal, deletes: next });
                        }}
                      />
                      <span>{d.title}</span>
                    </span>
                    <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{d.remind_at.slice(11, 16)}</span>
                  </label>
                ))}
              </div>
            )}

            <div className="btn-row">
              <button
                className="btn btn-primary"
                style={{ flex: 1 }}
                onClick={async () => {
                  const msg = await applyAiProposal(pendingAiProposal);
                  setPendingAiProposal(null);
                  setQuickText('');
                  setAgentMessages((prev) => [
                    ...prev,
                    {
                      id: `s_${Date.now()}`,
                      role: 'system',
                      text: `✅ ${msg}`,
                      time: new Date().toTimeString().slice(0, 5),
                    },
                  ]);
                  showToast(msg);
                  await refreshAll();
                }}
              >
                确认执行
              </button>
              <button className="btn btn-soft" onClick={() => setPendingAiProposal(null)}>
                取消
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 全局右下角 AI Agent 悬浮按钮 */}
      <button
        onClick={() => setShowAgentChat(true)}
        style={{
          position: 'fixed',
          right: 16,
          bottom: 78,
          zIndex: 45,
          border: 'none',
          borderRadius: 999,
          padding: '10px 15px',
          background: 'linear-gradient(135deg, #2563eb, #7c3aed)',
          color: '#fff',
          fontWeight: 700,
          fontSize: 13,
          boxShadow: '0 8px 20px rgba(37, 99, 235, 0.35)',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          gap: 5,
        }}
      >
        🤖 AI 助手
      </button>

      {/* AI Agent 专属聊天窗抽屉 */}
      {showAgentChat && (
        <div className="modal-backdrop" onClick={() => setShowAgentChat(false)}>
          <div
            className="modal-sheet"
            onClick={(e) => e.stopPropagation()}
            style={{
              height: '82vh',
              maxHeight: '82vh',
              display: 'flex',
              flexDirection: 'column',
              paddingBottom: 14,
            }}
          >
            <div className="sheet-handle" />
            <div className="row-between" style={{ marginBottom: 8 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 16 }}>🤖 小满 AI Agent</h3>
                <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>
                  {runMode === 'online_ai' && llmApiKey
                    ? `DeepSeek 已接入 (${llmModel}) · 已沉淀 ${learnedRules.length} 条习惯`
                    : runMode === 'online_ai'
                      ? '未填 DeepSeek Key（点右侧去设置，当前使用本地防重引擎）'
                      : `纯单机离线引擎 · 零费用（已加载 ${learnedRules.length} 条习惯）`}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                {!llmApiKey && runMode === 'online_ai' && (
                  <button
                    className="btn btn-soft"
                    style={{ padding: '5px 9px', fontSize: 11 }}
                    onClick={() => {
                      setShowAgentChat(false);
                      setTab('settings');
                    }}
                  >
                    配 Key
                  </button>
                )}
                {agentMessages.length > 0 && (
                  <button
                    className="btn btn-soft"
                    style={{ padding: '5px 9px', fontSize: 11 }}
                    onClick={() => setAgentMessages([])}
                  >
                    清空
                  </button>
                )}
                <button
                  className="btn btn-soft"
                  style={{ padding: '5px 9px', fontSize: 11 }}
                  onClick={() => setShowAgentChat(false)}
                >
                  关闭
                </button>
              </div>
            </div>

            <div className="chip-group" style={{ marginTop: 0, marginBottom: 8, flexShrink: 0 }}>
              {[
                '今天安排了几次吃饭？',
                '今天有没有时间冲突？',
                '今天花了多少钱？',
                '清理重复日程',
                '下午4点半买菜，6点晚高峰跑单',
              ].map((q) => (
                <button
                  key={q}
                  className="chip"
                  style={{ fontSize: 11, padding: '4px 9px' }}
                  onClick={() => void sendAgentMessage(q)}
                >
                  {q}
                </button>
              ))}
            </div>

            <div
              style={{
                flex: 1,
                overflowY: 'auto',
                padding: '8px 4px',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              {agentMessages.length === 0 ? (
                <div style={{ textAlign: 'center', color: 'var(--muted)', fontSize: 12.5, marginTop: 32, lineHeight: 1.7 }}>
                  我是你的生活 Agent，记得你今天的日程、账本往来与冰箱库存。
                  <br />
                  你可以直接提问核对，或让我帮你拆解日程与记账（操作前都会弹窗让你确认）。
                </div>
              ) : (
                agentMessages.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                      maxWidth: '86%',
                      padding: '9px 12px',
                      borderRadius: 14,
                      fontSize: 13,
                      lineHeight: 1.5,
                      background:
                        m.role === 'user'
                          ? 'var(--primary)'
                          : m.role === 'system'
                            ? 'var(--green-soft)'
                            : 'var(--surface-soft)',
                      color: m.role === 'user' ? '#fff' : m.role === 'system' ? 'var(--green)' : 'var(--text)',
                    }}
                  >
                    <div>{m.text}</div>
                    <div style={{ fontSize: 10, opacity: 0.72, marginTop: 3 }}>
                      {m.time}
                      {m.source === 'deepseek' ? ' · DeepSeek Agent' : m.source === 'local' ? ' · 本地习惯引擎' : ''}
                    </div>
                  </div>
                ))
              )}
              <div ref={agentChatEndRef} />
            </div>

            <div style={{ display: 'flex', gap: 8, marginTop: 8, flexShrink: 0 }}>
              <input
                className="input"
                style={{ marginTop: 0, flex: 1 }}
                placeholder={aiThinking ? 'Agent 思考中…' : '输入问题或指令，如“今天安排了几次吃饭？”'}
                value={agentInput}
                disabled={aiThinking}
                onChange={(e) => setAgentInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void sendAgentMessage();
                }}
              />
              <button
                className="btn btn-primary"
                disabled={aiThinking}
                onClick={() => void sendAgentMessage()}
              >
                {aiThinking ? '思考中' : '发送'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* 自由搭餐 & 营养预估弹窗 */}
      {showMealBuilder && (() => {
        const est = estimateNutritionFromIngredients(builderFoods);
        const remCal = Math.max(0, (nutrition?.targets.calories ?? 2000) - (nutrition?.totals.calories ?? 0));
        return (
          <div className="modal-backdrop" onClick={() => setShowMealBuilder(false)}>
            <div className="modal-sheet" onClick={(e) => e.stopPropagation()} style={{ maxHeight: '84vh', overflowY: 'auto' }}>
              <div className="sheet-handle" />
              <div className="row-between" style={{ marginBottom: 8 }}>
                <h3 style={{ margin: 0 }}>🍱 自由搭餐估算营养</h3>
                <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>今日剩 {remCal} kcal</span>
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(5, 1fr)',
                  gap: 6,
                  background: 'var(--primary-soft)',
                  borderRadius: 12,
                  padding: '10px 6px',
                  textAlign: 'center',
                  marginBottom: 12,
                }}
              >
                <div>
                  <div style={{ fontSize: 10, color: 'var(--muted)' }}>热量</div>
                  <strong style={{ fontSize: 13.5, color: 'var(--primary)' }}>{est.calories}</strong>
                </div>
                <div>
                  <div style={{ fontSize: 10, color: 'var(--muted)' }}>蛋白g</div>
                  <strong style={{ fontSize: 13.5 }}>{est.protein_g}</strong>
                </div>
                <div>
                  <div style={{ fontSize: 10, color: 'var(--muted)' }}>碳水g</div>
                  <strong style={{ fontSize: 13.5 }}>{est.carbs_g}</strong>
                </div>
                <div>
                  <div style={{ fontSize: 10, color: 'var(--muted)' }}>脂肪g</div>
                  <strong style={{ fontSize: 13.5 }}>{est.fat_g}</strong>
                </div>
                <div>
                  <div style={{ fontSize: 10, color: 'var(--muted)' }}>蔬菜g</div>
                  <strong style={{ fontSize: 13.5, color: 'var(--green)' }}>{est.veggies_g}</strong>
                </div>
              </div>

              <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>点选常见食物加入搭配</div>
              <div className="chip-group" style={{ marginTop: 0, marginBottom: 10 }}>
                {COMMON_FOOD_NUTRITION.map((f) => {
                  const picked = builderFoods.some((b) => b.name === f.name);
                  return (
                    <button
                      key={f.name}
                      className={`chip ${picked ? 'selected' : ''}`}
                      style={{ fontSize: 11, padding: '4px 9px' }}
                      onClick={() => {
                        if (picked) {
                          setBuilderFoods((prev) => prev.filter((x) => x.name !== f.name));
                        } else {
                          setBuilderFoods((prev) => [...prev, { name: f.name, grams: f.defaultGrams }]);
                        }
                      }}
                    >
                      {f.name}
                    </button>
                  );
                })}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 12 }}>
                {builderFoods.map((item, idx) => (
                  <div key={item.name} className="row-between" style={{ background: 'var(--surface-soft)', borderRadius: 10, padding: '6px 10px' }}>
                    <span style={{ fontSize: 12.5, fontWeight: 600 }}>{item.name}</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <button
                        className="btn btn-soft"
                        style={{ padding: '2px 8px', fontSize: 12 }}
                        onClick={() => {
                          const next = [...builderFoods];
                          next[idx] = { ...item, grams: Math.max(10, item.grams - 50) };
                          setBuilderFoods(next);
                        }}
                      >
                        -50g
                      </button>
                      <strong style={{ fontSize: 12.5, minWidth: 46, textAlign: 'center' }}>{item.grams}g</strong>
                      <button
                        className="btn btn-soft"
                        style={{ padding: '2px 8px', fontSize: 12 }}
                        onClick={() => {
                          const next = [...builderFoods];
                          next[idx] = { ...item, grams: item.grams + 50 };
                          setBuilderFoods(next);
                        }}
                      >
                        +50g
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="btn-row">
                <button
                  className="btn btn-primary"
                  style={{ flex: 1 }}
                  onClick={async () => {
                    if (builderFoods.length === 0) return;
                    const dishName = builderFoods.map((b) => `${b.name}${b.grams}g`).join('+');
                    await store.logMeal({
                      meal_slot: nutrition?.recommendations.meal_slot || '正餐',
                      mode: 'home',
                      dish_name: dishName,
                      calories: est.calories,
                      protein_g: est.protein_g,
                      carbs_g: est.carbs_g,
                      fat_g: est.fat_g,
                      veggies_g: est.veggies_g,
                      cost: 0,
                    });
                    setShowMealBuilder(false);
                    showToast(`已记录搭餐饮食（${est.calories} kcal）`);
                    await refreshAll();
                  }}
                >
                  记入今日饮食
                </button>
                <button
                  className="btn btn-soft"
                  onClick={() => {
                    const dishName = builderFoods.map((b) => b.name).join('配') || '自定义搭配';
                    store.addCustomRecipe({
                      dish_name: dishName,
                      mode: 'home',
                      focus: 'balanced',
                      difficulty: '自配菜单',
                      cook_minutes: 15,
                      cookware: ['炒锅'],
                      reason: '个人自由搭配高营养组合',
                      tips: '可随时在我的冰箱/菜谱中一键选用',
                      ingredients_detail: builderFoods.map((b) => ({
                        name: b.name,
                        amount: `${b.grams}g`,
                        group: '主料' as const,
                      })),
                      rich_steps: [{ title: '制作', detail: '按搭配克数备菜烹制即可' }],
                      calories: est.calories,
                      protein_g: est.protein_g,
                      carbs_g: est.carbs_g,
                      fat_g: est.fat_g,
                      veggies_g: est.veggies_g,
                      est_cost: 15,
                      isCustom: true,
                    });
                    setShowMealBuilder(false);
                    showToast(`已保存为自定义菜单「${dishName}」`);
                    void refreshAll();
                  }}
                >
                  存为菜单
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 豆果式新增菜谱 & 链接导入弹窗 */}
      {showAddRecipe && (() => {
        const parsedLines = newRecipeIngText
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean)
          .map((line) => {
            const m = line.match(/^([^\d\s]+)\s*(\d+(?:\.\d+)?)/);
            return m ? { name: m[1], grams: Number(m[2]), raw: line } : { name: line, grams: 100, raw: line };
          });
        const est = estimateNutritionFromIngredients(parsedLines);
        return (
          <div className="modal-backdrop" onClick={() => setShowAddRecipe(false)}>
            <div className="modal-sheet" onClick={(e) => e.stopPropagation()} style={{ maxHeight: '85vh', overflowY: 'auto' }}>
              <div className="sheet-handle" />
              <h3 style={{ marginTop: 0, marginBottom: 8 }}>➕ 新增菜谱 / 豆果链接分析</h3>
              <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
                <input
                  className="input"
                  style={{ marginTop: 0, flex: 1, fontSize: 12 }}
                  placeholder="粘贴豆果美食或菜谱网页链接 (https://...)"
                  value={recipeUrlInput}
                  onChange={(e) => setRecipeUrlInput(e.target.value)}
                />
                <button
                  className="btn btn-primary"
                  style={{ fontSize: 12, whiteSpace: 'nowrap' }}
                  disabled={recipeImportBusy}
                  onClick={async () => {
                    if (!recipeUrlInput.trim()) return;
                    setRecipeImportBusy(true);
                    const res = await analyzeRecipeUrl(recipeUrlInput.trim());
                    setRecipeImportBusy(false);
                    if (res.ok && res.recipe) {
                      setNewRecipeName(res.recipe.dish_name);
                      setNewRecipeMinutes(String(res.recipe.cook_minutes || 20));
                      setNewRecipeIngText(
                        res.recipe.ingredients_detail
                          .filter((i) => i.group === '主料')
                          .map((i) => `${i.name} ${i.amount.replace(/[^\d.]/g, '') || '100'}`)
                          .join('\n'),
                      );
                      setNewRecipeStepsText(
                        res.recipe.rich_steps.map((s, i) => `${i + 1}. ${s.detail}`).join('\n'),
                      );
                    }
                    showToast(res.message);
                  }}
                >
                  {recipeImportBusy ? '分析中…' : '分析链接'}
                </button>
              </div>

              <input
                className="input"
                placeholder="菜名（例如：西红柿牛腩）"
                value={newRecipeName}
                onChange={(e) => setNewRecipeName(e.target.value)}
              />
              <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 8, marginBottom: 4 }}>
                食材与克数（每行一个，如：羊腿肉 150），预估：<strong>{est.calories} kcal</strong> · 蛋白 {est.protein_g}g · 蔬菜 {est.veggies_g}g
              </div>
              <textarea
                className="input"
                rows={4}
                style={{ marginTop: 0, fontFamily: 'inherit' }}
                value={newRecipeIngText}
                onChange={(e) => setNewRecipeIngText(e.target.value)}
              />
              <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 8, marginBottom: 4 }}>
                分步做法（每行一步）
              </div>
              <textarea
                className="input"
                rows={3}
                style={{ marginTop: 0, fontFamily: 'inherit' }}
                value={newRecipeStepsText}
                onChange={(e) => setNewRecipeStepsText(e.target.value)}
              />
              <div className="btn-row" style={{ marginTop: 10 }}>
                <button
                  className="btn btn-primary"
                  style={{ flex: 1 }}
                  onClick={() => {
                    if (!newRecipeName.trim()) {
                      showToast('请先填写菜名');
                      return;
                    }
                    const steps = newRecipeStepsText
                      .split('\n')
                      .map((s) => s.trim())
                      .filter(Boolean)
                      .map((detail, i) => ({ title: `步骤 ${i + 1}`, detail: detail.replace(/^\d+[.、\s]+/, '') }));
                    store.addCustomRecipe({
                      dish_name: newRecipeName.trim(),
                      mode: 'home',
                      focus: 'balanced',
                      difficulty: '我的菜单',
                      cook_minutes: Number(newRecipeMinutes) || 20,
                      cookware: ['炒锅'],
                      reason: '自定义/链接导入菜谱，已参与冰箱与营养匹配',
                      tips: '支持在自由搭餐或选菜做饭时随时调用',
                      ingredients_detail: parsedLines.map((p) => ({
                        name: p.name,
                        amount: `${p.grams}g`,
                        group: '主料' as const,
                      })),
                      rich_steps: steps.length > 0 ? steps : [{ title: '制作', detail: '按配料下锅烹制即可' }],
                      calories: est.calories,
                      protein_g: est.protein_g,
                      carbs_g: est.carbs_g,
                      fat_g: est.fat_g,
                      veggies_g: est.veggies_g,
                      est_cost: 16,
                      isCustom: true,
                    });
                    setShowAddRecipe(false);
                    setNewRecipeName('');
                    setRecipeUrlInput('');
                    showToast('已保存到我的菜单并参与推荐！');
                    void refreshAll();
                  }}
                >
                  保存到我的菜单
                </button>
                <button className="btn btn-soft" onClick={() => setShowAddRecipe(false)}>
                  取消
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 通用任务完成结果与评分反馈抽屉（起床/睡觉/家务/通用） */}
      {feedbackModalAlarm && (() => {
        const tagOptions = FEEDBACK_TAGS_BY_TYPE[feedbackModalAlarm.task_type] || FEEDBACK_TAGS_BY_TYPE.general;
        const meta = SCENE_META[feedbackModalAlarm.task_type] || SCENE_META.general;
        return (
          <div className="modal-backdrop" onClick={() => setFeedbackModalAlarm(null)}>
            <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
              <div className="sheet-handle" />
              <div className="row-between" style={{ marginBottom: 6 }}>
                <h3 style={{ margin: 0 }}>任务完成反馈</h3>
                <span className={`scene-tag ${meta.cls}`}>{meta.label}</span>
              </div>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--primary)', marginBottom: 10 }}>
                {feedbackModalAlarm.title}
              </div>

              <div style={{ fontSize: 12, color: 'var(--muted)' }}>快捷状态标签（可多选）</div>
              <div className="chip-group" style={{ marginTop: 6 }}>
                {tagOptions.map((tg) => {
                  const active = feedbackTags.includes(tg);
                  return (
                    <button
                      key={tg}
                      className={`chip ${active ? 'selected' : ''}`}
                      onClick={() =>
                        setFeedbackTags((prev) =>
                          prev.includes(tg) ? prev.filter((x) => x !== tg) : [...prev, tg],
                        )
                      }
                    >
                      {tg}
                    </button>
                  );
                })}
              </div>

              <div className="row-between" style={{ marginTop: 12 }}>
                <span style={{ fontSize: 12.5, fontWeight: 600 }}>本次执行满意度：</span>
                <div style={{ display: 'flex', gap: 6 }}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      className={`chip ${feedbackRating >= star ? 'selected' : ''}`}
                      style={{ padding: '4px 9px', fontSize: 14 }}
                      onClick={() => setFeedbackRating(star)}
                    >
                      {feedbackRating >= star ? '★' : '☆'}
                    </button>
                  ))}
                </div>
              </div>

              <input
                className="input"
                placeholder="一句话记录结果或感受（可选，自动记入今日战报）"
                value={feedbackNote}
                onChange={(e) => setFeedbackNote(e.target.value)}
              />

              <div className="btn-row">
                <button className="btn btn-primary" style={{ flex: 1 }} onClick={() => void handleConfirmFeedback()}>
                  确认完成并记入成就
                </button>
                <button className="btn btn-soft" onClick={() => setFeedbackModalAlarm(null)}>
                  取消
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 成就殿堂与今日复盘抽屉 */}
      {showAchievementModal && (() => {
        const ach: AchievementStats = store.getAchievementStats();
        return (
          <div className="modal-backdrop" onClick={() => setShowAchievementModal(false)}>
            <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
              <div className="sheet-handle" />
              <div className="row-between" style={{ marginBottom: 10 }}>
                <h3 style={{ margin: 0 }}>🏆 成就殿堂与今日复盘</h3>
                <span style={{ fontSize: 12, color: 'var(--primary)', fontWeight: 700 }}>
                  累计完成 {ach.totalDoneCount} 项
                </span>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, 1fr)',
                  gap: 8,
                  textAlign: 'center',
                  background: 'var(--surface-soft)',
                  borderRadius: 14,
                  padding: '10px 8px',
                  marginBottom: 12,
                }}
              >
                <div>
                  <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>今日完成率</div>
                  <div style={{ fontSize: 17, fontWeight: 800, color: 'var(--primary)' }}>{ach.todayCompletionPct}%</div>
                </div>
                <div>
                  <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>今日均分</div>
                  <div style={{ fontSize: 17, fontWeight: 800, color: 'var(--orange)' }}>
                    {ach.todayAvgRating > 0 ? `${ach.todayAvgRating}★` : '--'}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>今日进账</div>
                  <div style={{ fontSize: 17, fontWeight: 800, color: 'var(--green)' }}>¥{ach.todayIncome.toFixed(0)}</div>
                </div>
              </div>

              <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>成就勋章墙</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8, marginBottom: 14 }}>
                {ach.badges.map((b) => (
                  <div
                    key={b.id}
                    style={{
                      padding: '10px 10px',
                      borderRadius: 14,
                      border: `1px solid ${b.unlocked ? 'rgba(16,185,129,0.35)' : 'var(--border)'}`,
                      background: b.unlocked ? 'rgba(16,185,129,0.08)' : 'var(--surface-soft)',
                      opacity: b.unlocked ? 1 : 0.72,
                    }}
                  >
                    <div className="row-between" style={{ marginBottom: 3 }}>
                      <span style={{ fontSize: 15 }}>
                        {b.icon} <strong style={{ fontSize: 12.5 }}>{b.title}</strong>
                      </span>
                      <span style={{ fontSize: 10, color: b.unlocked ? 'var(--green)' : 'var(--muted)', fontWeight: 700 }}>
                        {b.unlocked ? '已解锁' : b.progressText}
                      </span>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--muted)', lineHeight: 1.35 }}>{b.desc}</div>
                  </div>
                ))}
              </div>

              <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>
                今日已完成反馈记录 ({ach.todayFeedbackList.length})
              </div>
              {ach.todayFeedbackList.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--muted)', padding: '8px 0' }}>
                  今天还没有完成反馈，去时间轴点“完成”记录你的第一项成果吧！
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: '26vh', overflowY: 'auto' }}>
                  {ach.todayFeedbackList.map((item) => (
                    <div
                      key={item.id}
                      style={{
                        padding: '8px 10px',
                        borderRadius: 11,
                        background: 'var(--surface-soft)',
                        fontSize: 12,
                      }}
                    >
                      <div className="row-between">
                        <strong>{item.title}</strong>
                        <span style={{ color: 'var(--orange)' }}>
                          {item.feedback?.rating ? '★'.repeat(item.feedback.rating) : '已完成'}
                        </span>
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
                        {item.feedback?.summary || '按时完成'}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <button
                className="btn btn-primary"
                style={{ width: '100%', marginTop: 12 }}
                onClick={() => setShowAchievementModal(false)}
              >
                收起
              </button>
            </div>
          </div>
        );
      })()}

      {/* 原生风格确认 / 输入弹窗（替代浏览器 confirm/prompt） */}
      {appDialog && (
        <div className="native-dialog-backdrop" onClick={() => setAppDialog(null)}>
          <div className="native-dialog-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 6 }}>{appDialog.title}</div>
            {appDialog.message && (
              <div style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.5, marginBottom: 10 }}>
                {appDialog.message}
              </div>
            )}
            {appDialog.mode === 'prompt' && (
              <input
                autoFocus
                className="input"
                type={appDialog.inputType || 'text'}
                placeholder={appDialog.placeholder || ''}
                value={appDialogInput}
                onChange={(e) => setAppDialogInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    const cb = appDialog.onConfirm;
                    const val = appDialogInput;
                    setAppDialog(null);
                    cb(val);
                  }
                }}
              />
            )}
            <div className="btn-row" style={{ marginTop: 14 }}>
              <button className="btn btn-soft" style={{ flex: 1 }} onClick={() => setAppDialog(null)}>
                {appDialog.cancelText || '取消'}
              </button>
              <button
                className={`btn ${appDialog.danger ? 'btn-red' : 'btn-primary'}`}
                style={{ flex: 1 }}
                onClick={() => {
                  const cb = appDialog.onConfirm;
                  const val = appDialogInput;
                  setAppDialog(null);
                  cb(val);
                }}
              >
                {appDialog.confirmText || '确定'}
              </button>
            </div>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}
