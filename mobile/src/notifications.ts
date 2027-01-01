import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { AlarmItem } from './api';

let audioCtx: AudioContext | null = null;
let ringTimer: number | null = null;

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

/** 停止当前响铃。 */
export function stopRingtone(): void {
  if (ringTimer !== null) {
    window.clearInterval(ringTimer);
    ringTimer = null;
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
}

/** 初始化 Android 原生通知监听。 */
export async function setupNativeNotifications(
  onAction: (actionId: string, alarmId: number) => Promise<void>,
): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  await requestAlarmPermissions();

  await LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
    const alarmId = Number(event.notification.id);
    if (!Number.isNaN(alarmId)) {
      void onAction(event.actionId, alarmId);
    }
  });
}

/** 将未完成的日程同步到 Android 原生本地定时通知队列。 */
export async function syncNativeAlarms(alarms: AlarmItem[]): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

  const pending = await LocalNotifications.getPending();
  if (pending.notifications.length > 0) {
    await LocalNotifications.cancel(pending);
  }

  const now = Date.now();
  const futureNotifications = alarms
    .filter((a) => (a.status === 'pending' || a.status === 'snoozed') && a.remind_enabled !== false)
    .map((a) => {
      const leadMs = (a.lead_minutes || 0) * 60000;
      const targetMs = new Date(a.remind_at).getTime() - leadMs;
      const scheduleAt = targetMs > now ? new Date(targetMs) : new Date(now + 2000);
      return {
        id: a.id,
        title: `⏰ ${a.title}`,
        body: a.description || '点击「已完成」或「推迟 10 分钟」',
        schedule: { at: scheduleAt, allowWhileIdle: true },
        channelId: 'strong_alarm_v2',
        actionTypeId: 'ALARM_ACTIONS',
        ongoing: true,
      };
    });

  if (futureNotifications.length > 0) {
    await LocalNotifications.schedule({ notifications: futureNotifications });
  }
}

/** 发送一条 5 秒后触发的测试通知，验证手机后台/锁屏响铃权限。 */
export async function scheduleTestAlarm5Sec(): Promise<boolean> {
  const ok = await requestAlarmPermissions();
  if (!ok) return false;

  if (Capacitor.isNativePlatform()) {
    await LocalNotifications.schedule({
      notifications: [
        {
          id: 999999,
          title: '⏰ 小满生活闹铃测试',
          body: '如果你看到并听到了这条提醒，说明手机闹铃权限已完全正常！',
          schedule: { at: new Date(Date.now() + 5000), allowWhileIdle: true },
          channelId: 'strong_alarm_v2',
          actionTypeId: 'ALARM_ACTIONS',
        },
      ],
    });
    return true;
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
