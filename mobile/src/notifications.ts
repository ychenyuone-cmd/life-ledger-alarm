import { Capacitor, registerPlugin } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { AlarmItem } from './api';

export type AlarmPermissionKey =
  | 'notifications'
  | 'exactAlarm'
  | 'fullScreenIntent'
  | 'batteryOptimization'
  | 'overlay';

export type AlarmPermissionStatus = Record<AlarmPermissionKey, boolean>;

export type RingtoneSettings = {
  uri: string;
  name: string;
  vibrate: boolean;
};

export type ScheduledAlarmGuardInfo = {
  count: number;
  nextTitle?: string;
  nextTriggerAtMs?: number;
  exact?: boolean;
};

export type RingtoneItem = {
  name: string;
  uri: string;
};

export type PendingAlarmAction = {
  alarmId: number;
  action: 'accept' | 'snooze' | 'decline' | '';
  minutes: number;
};

export type WebDavConfig = {
  url: string;
  username: string;
  password: string;
  autoSync: boolean;
  lastSyncAt: string;
};

export type WebDavSyncResult = {
  ok: boolean;
  message: string;
  json?: string;
  lastSyncAt?: string;
};

interface NativeAlarmPluginInterface {
  scheduleNativeAlarm(opts: { id: number; title: string; triggerAtMs: number; taskType?: string }): Promise<{ scheduled?: boolean; exact?: boolean }>;
  cancelNativeAlarm(opts: { id: number }): Promise<void>;
  pruneNativeAlarms?(opts: { keepIds: number[] }): Promise<{ removed?: number }>;
  getCategoryRingtones?(): Promise<{ items: Record<string, { uri: string; name: string }> }>;
  setCategoryRingtone?(opts: { taskType: string; uri: string; name: string }): Promise<{ ok: boolean }>;
  getPermissionStatus?(): Promise<AlarmPermissionStatus>;
  openPermissionSettings?(opts: { type: AlarmPermissionKey }): Promise<void>;
  getRingtoneSettings?(): Promise<RingtoneSettings>;
  pickAlarmRingtone?(): Promise<{ uri: string; name: string }>;
  listSystemRingtones?(): Promise<{ items: RingtoneItem[] }>;
  setAlarmRingtone?(opts: { uri: string; name: string }): Promise<{ uri: string; name: string }>;
  previewRingtone?(opts: { uri: string }): Promise<void>;
  stopPreviewRingtone?(): Promise<void>;
  setAlarmVibrate?(opts: { enabled: boolean }): Promise<{ vibrate: boolean }>;
  getScheduledAlarmsInfo?(): Promise<ScheduledAlarmGuardInfo>;
  consumePendingAlarmAction?(): Promise<PendingAlarmAction>;
  stopActiveAlarm?(): Promise<void>;
  saveNativeVault?(opts: { json: string }): Promise<void>;
  loadNativeVault?(): Promise<{ json: string }>;
  getWebDavConfig?(): Promise<WebDavConfig>;
  saveWebDavConfig?(opts: { url: string; username: string; password: string; autoSync: boolean }): Promise<{ ok: boolean; message?: string }>;
  webDavSync?(opts: { mode: 'test' | 'upload' | 'download'; url?: string; username?: string; password?: string; json?: string }): Promise<WebDavSyncResult>;
  openExternalUrl?(opts: { url: string }): Promise<void>;
  checkRemoteVersion?(opts: { url: string }): Promise<{ ok: boolean; status: number; body?: string; message?: string }>;
  downloadAndInstallApk?(opts: { url: string }): Promise<{ ok: boolean; fallbackBrowser?: boolean; needInstallPerm?: boolean; message: string }>;
  getCachedUpdateApk?(): Promise<{ exists: boolean; sizeBytes: number; updatedAt: string }>;
  installCachedApk?(): Promise<{ ok: boolean; needInstallPerm?: boolean; message: string }>;
  addListener?(
    eventName: 'apkDownloadProgress',
    listenerFunc: (data: { percent: number; downloadedBytes: number; totalBytes: number; status: 'downloading' | 'done' | 'failed' }) => void,
  ): Promise<{ remove: () => Promise<void> }>;
  getLlmConfig?(): Promise<{ endpoint: string; model: string; apiKey: string }>;
  fetchWebPageText?(opts: { url: string }): Promise<{ ok: boolean; title?: string; text?: string; message?: string }>;
  saveLlmConfig?(opts: { endpoint: string; model: string; apiKey: string }): Promise<{ ok: boolean; message?: string }>;
  callLlmAgent?(opts: {
    systemPrompt: string;
    userPrompt: string;
    endpoint?: string;
    model?: string;
    apiKey?: string;
  }): Promise<{ ok: boolean; content?: string; message?: string }>;
}

const NativeAlarm = registerPlugin<NativeAlarmPluginInterface>('NativeAlarm');

let audioCtx: AudioContext | null = null;
let ringTimer: number | null = null;
let previewStopTimer: number | null = null;
let nativeListenerRegistered = false;

/** 使用 Web Audio API 播放循环闹铃音（App 前台到点时响铃）。 */
export function startRingtone(): void {
  stopRingtone();
  const playBeep = () => {
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') {
        void audioCtx.resume();
      }
      const now = audioCtx.currentTime;
      [987.77, 1318.51, 987.77, 1318.51].forEach((freq, idx) => {
        if (!audioCtx) return;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.14);
        gain.gain.setValueAtTime(0.001, now + idx * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.45, now + idx * 0.14 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.12);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + idx * 0.14);
        osc.stop(now + idx * 0.14 + 0.13);
      });
    } catch {
      // 忽略浏览器自动播放策略限制
    }
  };

  playBeep();
  ringTimer = window.setInterval(playBeep, 1500);
}

/** 停止当前响铃（同时停止前端 Web Audio 与原生 Android AlarmSoundService 闹铃服务）。 */
export function stopRingtone(): void {
  if (ringTimer !== null) {
    window.clearInterval(ringTimer);
    ringTimer = null;
  }
  if (Capacitor.isNativePlatform() && NativeAlarm.stopActiveAlarm) {
    try {
      void NativeAlarm.stopActiveAlarm();
    } catch {
      // 忽略旧壳异常
    }
  }
}

/** 主动申请手机通知权限并创建高优先级闹铃通道（省略 sound 以使用系统默认响铃）。 */
export async function requestAlarmPermissions(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) {
    if ('Notification' in window && Notification.permission !== 'granted') {
      const res = await Notification.requestPermission();
      return res === 'granted';
    }
    return true;
  }

  try {
    const perm = await LocalNotifications.requestPermissions();
    if (perm.display !== 'granted') return false;

    await LocalNotifications.registerActionTypes({
      types: [
        {
          id: 'ALARM_ACTIONS',
          actions: [
            { id: 'complete', title: '已完成' },
            { id: 'snooze', title: '推迟 10 分钟' },
          ],
        },
      ],
    });

    await LocalNotifications.createChannel({
      id: 'strong_alarm_v2',
      name: '强提醒闹铃',
      description: '记账与日程高优先级响铃通道',
      importance: 5,
      visibility: 1,
      vibration: true,
    });

    return true;
  } catch {
    return false;
  }
}

/** 初始化 Android 原生通知监听。 */
export async function setupNativeNotifications(
  onAction: (actionId: string, alarmId: number) => Promise<void>,
): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  await requestAlarmPermissions();
  if (nativeListenerRegistered) return;
  nativeListenerRegistered = true;

  await LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
    const alarmId = Number(event.notification.id);
    if (!Number.isNaN(alarmId)) {
      void onAction(event.actionId, alarmId);
    }
  });
}

/** 消费原生闹铃全屏页回传的用户交互状态（接受 / 延迟 / 不接受）。 */
export async function consumePendingAlarmAction(): Promise<PendingAlarmAction | null> {
  if (!Capacitor.isNativePlatform() || !NativeAlarm.consumePendingAlarmAction) {
    return null;
  }
  try {
    const res = await NativeAlarm.consumePendingAlarmAction();
    if (res && res.alarmId > 0 && res.action) {
      return res;
    }
  } catch {
    // 兼容旧壳
  }
  return null;
}

/** 将完整业务数据双写到 Android 原生 SharedPreferences（防 WebView 清缓存或切域名丢数据）。 */
export function saveNativeVaultBackup(json: string): void {
  if (!Capacitor.isNativePlatform() || !NativeAlarm.saveNativeVault) return;
  try {
    void NativeAlarm.saveNativeVault({ json });
  } catch {
    // 兼容旧壳
  }
}

/** 从 Android 原生 SharedPreferences 保险库读取备份数据。 */
export async function loadNativeVaultBackup(): Promise<string> {
  if (!Capacitor.isNativePlatform() || !NativeAlarm.loadNativeVault) return '';
  try {
    const res = await NativeAlarm.loadNativeVault();
    return res?.json || '';
  } catch {
    return '';
  }
}

export async function getWebDavConfig(): Promise<WebDavConfig> {
  const fallback: WebDavConfig = {
    url: 'https://dav.jianguoyun.com/dav/',
    username: '',
    password: '',
    autoSync: true,
    lastSyncAt: '',
  };
  if (!Capacitor.isNativePlatform() || !NativeAlarm.getWebDavConfig) return fallback;
  try {
    const res = await NativeAlarm.getWebDavConfig();
    return {
      url: res?.url || fallback.url,
      username: res?.username || '',
      password: res?.password || '',
      autoSync: res?.autoSync ?? true,
      lastSyncAt: res?.lastSyncAt || '',
    };
  } catch {
    return fallback;
  }
}

export async function saveWebDavConfig(opts: {
  url: string;
  username: string;
  password: string;
  autoSync: boolean;
}): Promise<{ ok: boolean; message?: string }> {
  if (!Capacitor.isNativePlatform() || !NativeAlarm.saveWebDavConfig) {
    return { ok: false, message: '仅安卓客户端支持原生 WebDAV 云同步' };
  }
  try {
    return await NativeAlarm.saveWebDavConfig(opts);
  } catch {
    return { ok: false, message: '保存 WebDAV 配置失败' };
  }
}

export async function runWebDavSync(opts: {
  mode: 'test' | 'upload' | 'download';
  url?: string;
  username?: string;
  password?: string;
  json?: string;
}): Promise<WebDavSyncResult> {
  if (!Capacitor.isNativePlatform() || !NativeAlarm.webDavSync) {
    return { ok: false, message: '当前环境不支持原生 WebDAV，请安装安卓新版客户端' };
  }
  try {
    return await NativeAlarm.webDavSync(opts);
  } catch {
    return { ok: false, message: '云同步调用失败' };
  }
}

/** 使用手机系统默认浏览器打开外部链接（避免 WebView window.open 失效）。 */
export async function openExternalUrl(url: string): Promise<void> {
  if (Capacitor.isNativePlatform() && NativeAlarm.openExternalUrl) {
    try {
      await NativeAlarm.openExternalUrl({ url });
      return;
    } catch {
      // 降级 window.open
    }
  }
  window.open(url, '_blank');
}

/** 原生层拉取远端版本 JSON（绕过 WebView 跨域）。 */
export async function checkRemoteVersionJson(
  url: string,
): Promise<{ ok: boolean; status: number; body?: string; message?: string }> {
  if (Capacitor.isNativePlatform() && NativeAlarm.checkRemoteVersion) {
    try {
      return await NativeAlarm.checkRemoteVersion({ url });
    } catch {
      // 回退 fetch
    }
  }
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return { ok: false, status: res.status, message: `HTTP ${res.status}` };
    return { ok: true, status: res.status, body: await res.text() };
  } catch {
    return { ok: false, status: 0, message: '网络连接失败' };
  }
}

/** App 内下载新版 APK 并自动拉起系统覆盖安装器（私有仓库 404 时自动调起系统浏览器）。 */
export async function downloadAndInstallApk(
  url: string,
): Promise<{ ok: boolean; fallbackBrowser?: boolean; needInstallPerm?: boolean; message: string }> {
  if (Capacitor.isNativePlatform() && NativeAlarm.downloadAndInstallApk) {
    try {
      return await NativeAlarm.downloadAndInstallApk({ url });
    } catch {
      await openExternalUrl(url);
      return { ok: false, fallbackBrowser: true, message: '已打开浏览器下载新版安装包' };
    }
  }
  window.open(url, '_blank');
  return { ok: true, message: '已打开新版安装包下载' };
}

export async function getCachedUpdateApk(): Promise<{ exists: boolean; sizeMB: string; updatedAt: string }> {
  if (!Capacitor.isNativePlatform() || !NativeAlarm.getCachedUpdateApk) {
    return { exists: false, sizeMB: '0', updatedAt: '' };
  }
  try {
    const res = await NativeAlarm.getCachedUpdateApk();
    return {
      exists: Boolean(res?.exists),
      sizeMB: ((res?.sizeBytes || 0) / (1024 * 1024)).toFixed(2),
      updatedAt: res?.updatedAt || '',
    };
  } catch {
    return { exists: false, sizeMB: '0', updatedAt: '' };
  }
}

export async function installCachedApk(): Promise<{ ok: boolean; needInstallPerm?: boolean; message: string }> {
  if (!Capacitor.isNativePlatform() || !NativeAlarm.installCachedApk) {
    return { ok: false, message: '仅安卓客户端支持本地安装' };
  }
  try {
    return await NativeAlarm.installCachedApk();
  } catch {
    return { ok: false, message: '拉起系统安装界面失败' };
  }
}

export function addApkDownloadProgressListener(
  cb: (data: { percent: number; downloadedBytes: number; totalBytes: number; status: 'downloading' | 'done' | 'failed' }) => void,
): () => void {
  if (!Capacitor.isNativePlatform() || !NativeAlarm.addListener) return () => {};
  let handle: { remove: () => Promise<void> } | null = null;
  void NativeAlarm.addListener('apkDownloadProgress', cb).then((h) => {
    handle = h;
  });
  return () => {
    if (handle) void handle.remove();
  };
}

export type LlmConfig = {
  endpoint: string;
  model: string;
  apiKey: string;
};

export async function getLlmConfig(): Promise<LlmConfig> {
  const fallback: LlmConfig = {
    endpoint: 'https://api.deepseek.com/chat/completions',
    model: 'deepseek-chat',
    apiKey: '',
  };
  if (Capacitor.isNativePlatform() && NativeAlarm.getLlmConfig) {
    try {
      const res = await NativeAlarm.getLlmConfig();
      return {
        endpoint: res?.endpoint || fallback.endpoint,
        model: res?.model || fallback.model,
        apiKey: res?.apiKey || '',
      };
    } catch {
      return fallback;
    }
  }
  try {
    const raw = localStorage.getItem('lifeledger_web_llm_cfg');
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LlmConfig>;
      return {
        endpoint: parsed.endpoint || fallback.endpoint,
        model: parsed.model || fallback.model,
        apiKey: parsed.apiKey || '',
      };
    }
  } catch {
    // ignore
  }
  return fallback;
}

export async function saveLlmConfig(opts: LlmConfig): Promise<{ ok: boolean; message?: string }> {
  if (Capacitor.isNativePlatform() && NativeAlarm.saveLlmConfig) {
    try {
      return await NativeAlarm.saveLlmConfig(opts);
    } catch {
      return { ok: false, message: '保存 AI 配置失败' };
    }
  }
  try {
    localStorage.setItem('lifeledger_web_llm_cfg', JSON.stringify(opts));
    return { ok: true };
  } catch {
    return { ok: false, message: '保存 AI 配置失败' };
  }
}

export async function callLlmAgent(opts: {
  systemPrompt: string;
  userPrompt: string;
  endpoint?: string;
  model?: string;
  apiKey?: string;
}): Promise<{ ok: boolean; content?: string; message?: string }> {
  if (Capacitor.isNativePlatform() && NativeAlarm.callLlmAgent) {
    try {
      return await NativeAlarm.callLlmAgent(opts);
    } catch {
      return { ok: false, message: '调用 AI 接口失败' };
    }
  }
  try {
    const cfg = await getLlmConfig();
    const endpoint = (opts.endpoint || cfg.endpoint || '').trim();
    const model = (opts.model || cfg.model || 'deepseek-chat').trim();
    const apiKey = (opts.apiKey ?? cfg.apiKey ?? '').trim();
    if (!apiKey) return { ok: false, message: '请先填写 DeepSeek API Key' };
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [
          { role: 'system', content: opts.systemPrompt },
          { role: 'user', content: opts.userPrompt },
        ],
      }),
    });
    if (!res.ok) return { ok: false, message: `AI 接口错误 HTTP ${res.status}` };
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = data.choices?.[0]?.message?.content || '';
    return content ? { ok: true, content } : { ok: false, message: 'AI 返回内容为空' };
  } catch {
    return { ok: false, message: '网络请求失败（浏览器端如遇跨域请在安卓客户端使用）' };
  }
}

/** 获取已写入系统的原生闹钟数量与下一响铃信息（用于展示退出 App 守护状态）。 */
export async function getScheduledAlarmsInfo(): Promise<ScheduledAlarmGuardInfo> {
  if (!Capacitor.isNativePlatform()) return { count: 0 };
  try {
    if (NativeAlarm.getScheduledAlarmsInfo) {
      return await NativeAlarm.getScheduledAlarmsInfo();
    }
  } catch {
    // 兼容旧壳
  }
  return { count: 0 };
}

export const BUILTIN_WEB_RINGTONES: RingtoneItem[] = [
  { name: '系统默认闹钟铃声', uri: '' },
  { name: '清脆铃铛 (内置)', uri: 'builtin:bell' },
  { name: '柔和晨光 (内置)', uri: 'builtin:morning' },
  { name: '经典滴滴声 (内置)', uri: 'builtin:classic' },
];

/** 枚举手机系统闹钟铃声列表；若当前壳版本较旧则回退内置铃声列表。 */
export async function listAvailableRingtones(): Promise<{ items: RingtoneItem[]; hasNativeList: boolean }> {
  if (Capacitor.isNativePlatform() && NativeAlarm.listSystemRingtones) {
    try {
      const res = await NativeAlarm.listSystemRingtones();
      if (res && Array.isArray(res.items) && res.items.length > 0) {
        return {
          items: [{ name: '系统默认闹钟铃声', uri: '' }, ...res.items],
          hasNativeList: true,
        };
      }
    } catch {
      // 旧版壳不支持时降级
    }
  }
  return { items: BUILTIN_WEB_RINGTONES, hasNativeList: false };
}

/** 试听指定铃声（支持系统 URI 与内置铃声）。 */
export async function previewRingtoneItem(uri: string): Promise<void> {
  stopRingtone();
  if (previewStopTimer !== null) {
    window.clearTimeout(previewStopTimer);
    previewStopTimer = null;
  }
  if (Capacitor.isNativePlatform() && NativeAlarm.previewRingtone && !uri.startsWith('builtin:')) {
    try {
      await NativeAlarm.previewRingtone({ uri });
      return;
    } catch {
      // 忽略并走内置试听
    }
  }
  startRingtone();
  previewStopTimer = window.setTimeout(() => {
    stopRingtone();
    previewStopTimer = null;
  }, 2200);
}

/** 停止铃声试听。 */
export async function stopPreviewRingtone(): Promise<void> {
  stopRingtone();
  if (Capacitor.isNativePlatform() && NativeAlarm.stopPreviewRingtone) {
    try {
      await NativeAlarm.stopPreviewRingtone();
    } catch {
      // 忽略
    }
  }
}

/** 保存所选铃声。 */
export async function saveSelectedRingtone(uri: string, name: string): Promise<{ uri: string; name: string }> {
  localStorage.setItem('lifeledger_ringtone_uri', uri);
  localStorage.setItem('lifeledger_ringtone_name', name);
  if (Capacitor.isNativePlatform() && NativeAlarm.setAlarmRingtone) {
    try {
      return await NativeAlarm.setAlarmRingtone({ uri, name });
    } catch {
      // 旧壳降级
    }
  }
  return { uri, name };
}

/** 读取当前闹钟铃声与震动配置。 */
export async function getRingtoneSettings(): Promise<RingtoneSettings> {
  const localUri = localStorage.getItem('lifeledger_ringtone_uri') || '';
  const localName = localStorage.getItem('lifeledger_ringtone_name') || '系统默认闹钟铃声';
  const fallback: RingtoneSettings = { uri: localUri, name: localName, vibrate: true };
  if (!Capacitor.isNativePlatform()) return fallback;
  try {
    if (NativeAlarm.getRingtoneSettings) {
      return await NativeAlarm.getRingtoneSettings();
    }
  } catch {
    // 兼容旧壳
  }
  return fallback;
}

/** 唤起系统原生铃声选择器挑选闹铃声音。 */
export async function pickAlarmRingtone(): Promise<{ uri: string; name: string } | null> {
  if (!Capacitor.isNativePlatform()) return null;
  try {
    if (NativeAlarm.pickAlarmRingtone) {
      return await NativeAlarm.pickAlarmRingtone();
    }
  } catch {
    // 用户取消或旧版壳不支持
  }
  return null;
}

/** 设置闹铃响起时是否震动。 */
export async function setAlarmVibrate(enabled: boolean): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return enabled;
  try {
    if (NativeAlarm.setAlarmVibrate) {
      const res = await NativeAlarm.setAlarmVibrate({ enabled });
      return res.vibrate;
    }
  } catch {
    // 兼容旧壳
  }
  return enabled;
}

/** 查询 Android 原生闹铃所需的 5 项权限状态（Web 端默认返回全 true）。 */
export async function getAlarmPermissionStatus(): Promise<AlarmPermissionStatus> {
  const fallback: AlarmPermissionStatus = {
    notifications: true,
    exactAlarm: true,
    fullScreenIntent: true,
    batteryOptimization: true,
    overlay: true,
  };
  if (!Capacitor.isNativePlatform()) {
    if ('Notification' in window) {
      fallback.notifications = Notification.permission === 'granted';
    }
    return fallback;
  }
  try {
    if (NativeAlarm.getPermissionStatus) {
      return await NativeAlarm.getPermissionStatus();
    }
  } catch {
    // 兼容旧版原生壳
  }
  return fallback;
}

/** 一键申请或跳转系统对应闹铃权限授权页。 */
export async function requestOrOpenAlarmPermission(type: AlarmPermissionKey): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    await requestAlarmPermissions();
    return;
  }
  if (type === 'notifications') {
    const ok = await requestAlarmPermissions();
    if (ok) return;
  }
  try {
    if (NativeAlarm.openPermissionSettings) {
      await NativeAlarm.openPermissionSettings({ type });
    }
  } catch {
    // 忽略异常
  }
}

/** 将未完成的日程同步到 Android 原生闹钟引擎（提前准备提醒 + 准点开始双闹钟守护）。 */
export async function syncNativeAlarms(alarms: AlarmItem[]): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

  const now = Date.now();
  const keepIds: number[] = [];

  for (const a of alarms) {
    const isActive = (a.status === 'pending' || a.status === 'snoozed') && a.remind_enabled !== false;
    const startMs = new Date(a.remind_at).getTime();
    if (Number.isNaN(startMs)) continue;
    const isWakeUp = a.title.includes('起床');
    const leadMin = a.lead_minutes !== undefined ? a.lead_minutes : isWakeUp ? 0 : 10;
    const prepMs = startMs - leadMin * 60000;
    const safeId = Math.abs(Math.floor(a.id)) % 100000000;
    const mainId = safeId * 2;
    const prepId = safeId * 2 + 1;

    if (isActive && startMs > now) keepIds.push(mainId);
    if (isActive && leadMin > 0 && prepMs > now) keepIds.push(prepId);
  }

  // 先彻底清理所有已删除、已清空、已完成或已不接受的孤儿系统闹钟
  if (NativeAlarm.pruneNativeAlarms) {
    try {
      await NativeAlarm.pruneNativeAlarms({ keepIds });
    } catch {
      // 兼容旧壳
    }
  }

  for (const a of alarms) {
    const isActive = (a.status === 'pending' || a.status === 'snoozed') && a.remind_enabled !== false;
    const startMs = new Date(a.remind_at).getTime();
    if (Number.isNaN(startMs)) continue;
    const isWakeUp = a.title.includes('起床');
    const leadMin = a.lead_minutes !== undefined ? a.lead_minutes : isWakeUp ? 0 : 10;
    const prepMs = startMs - leadMin * 60000;
    const safeId = Math.abs(Math.floor(a.id)) % 100000000;
    const mainId = safeId * 2;
    const prepId = safeId * 2 + 1;

    try {
      // 1. 准点正式开始闹钟（透传任务类型，按场景播放专属铃声）
      if (isActive && startMs > now) {
        await NativeAlarm.scheduleNativeAlarm({
          id: mainId,
          title: a.title,
          triggerAtMs: startMs,
          taskType: a.task_type || 'general',
        });
      } else {
        await NativeAlarm.cancelNativeAlarm({ id: mainId });
      }

      // 2. 提前准备提醒闹钟（如提前 10 分钟提醒出车/备菜/打包）
      if (isActive && leadMin > 0 && prepMs > now) {
        await NativeAlarm.scheduleNativeAlarm({
          id: prepId,
          title: `还有 ${leadMin} 分钟开始 · 请准备：${a.title}`,
          triggerAtMs: prepMs,
          taskType: a.task_type || 'general',
        });
      } else {
        await NativeAlarm.cancelNativeAlarm({ id: prepId });
      }
    } catch {
      // 兼容旧版壳
    }
  }
}

/** 发送一条 5 秒后触发的测试原生闹钟，验证全屏响铃与 ALARM 通道。 */
export async function scheduleTestAlarm5Sec(): Promise<boolean> {
  const ok = await requestAlarmPermissions();
  if (!ok) return false;

  if (Capacitor.isNativePlatform()) {
    try {
      await NativeAlarm.scheduleNativeAlarm({
        id: 999999,
        title: '小满生活 · 原生闹铃通道测试',
        triggerAtMs: Date.now() + 5000,
      });
      return true;
    } catch {
      try {
        await LocalNotifications.schedule({
          notifications: [
            {
              id: 999999,
              title: '⏰ 小满生活闹铃测试',
              body: '如果你看到并听到了这条提醒，说明手机闹铃权限已正常！',
              schedule: { at: new Date(Date.now() + 5000), allowWhileIdle: true },
              channelId: 'strong_alarm_v2',
              actionTypeId: 'ALARM_ACTIONS',
            },
          ],
        });
        return true;
      } catch {
        return false;
      }
    }
  }

  window.setTimeout(() => {
    startRingtone();
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification('⏰ 小满生活闹铃测试', {
        body: '浏览器通知与响铃测试成功！',
      });
    }
  }, 5000);
  return true;
}

export async function getCategoryRingtones(): Promise<Record<string, { uri: string; name: string }>> {
  if (Capacitor.isNativePlatform() && NativeAlarm.getCategoryRingtones) {
    try {
      const res = await NativeAlarm.getCategoryRingtones();
      return res?.items || {};
    } catch {
      return {};
    }
  }
  try {
    const raw = localStorage.getItem('lifeledger_cat_ringtones');
    return raw ? (JSON.parse(raw) as Record<string, { uri: string; name: string }>) : {};
  } catch {
    return {};
  }
}

export async function setCategoryRingtone(taskType: string, uri: string, name: string): Promise<void> {
  if (Capacitor.isNativePlatform() && NativeAlarm.setCategoryRingtone) {
    try {
      await NativeAlarm.setCategoryRingtone({ taskType, uri, name });
    } catch {
      // ignore
    }
    return;
  }
  try {
    const cur = await getCategoryRingtones();
    if (!uri) delete cur[taskType];
    else cur[taskType] = { uri, name };
    localStorage.setItem('lifeledger_cat_ringtones', JSON.stringify(cur));
  } catch {
    // ignore
  }
}

export async function fetchWebPageText(
  url: string,
): Promise<{ ok: boolean; title?: string; text?: string; message?: string }> {
  if (Capacitor.isNativePlatform() && NativeAlarm.fetchWebPageText) {
    try {
      return await NativeAlarm.fetchWebPageText({ url });
    } catch {
      return { ok: false, message: '原生抓取网页失败' };
    }
  }
  try {
    const res = await fetch(url);
    if (!res.ok) return { ok: false, message: `HTTP ${res.status}` };
    const html = await res.text();
    const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = m ? m[1].replace(/\s+/g, ' ').trim() : '';
    const text = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, '\n')
      .replace(/\n{2,}/g, '\n')
      .trim()
      .slice(0, 4500);
    return { ok: true, title, text };
  } catch {
    return { ok: false, message: '浏览器端受跨域限制，请在安卓客户端使用链接解析' };
  }
}
