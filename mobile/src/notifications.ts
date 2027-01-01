import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { AlarmItem } from './api';

let audioCtx: AudioContext | null = null;
let ringTimer: number | null = null;

/** 使用 Web Audio API 播放循环闹铃音，不依赖外部音频文件。 */
export function startRingtone(): void {
  stopRingtone();
  const playBeep = () => {
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') {
        void audioCtx.resume();
      }
      const now = audioCtx.currentTime;
      [880, 1174.66, 880, 1174.66].forEach((freq, idx) => {
        if (!audioCtx) return;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.14);
        gain.gain.setValueAtTime(0.001, now + idx * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.25, now + idx * 0.14 + 0.02);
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
  ringTimer = window.setInterval(playBeep, 1800);
}

/** 停止当前响铃。 */
export function stopRingtone(): void {
  if (ringTimer !== null) {
    window.clearInterval(ringTimer);
    ringTimer = null;
  }
}

/** 初始化 Android 原生通知频道与交互按钮（已完成 / 推迟）。 */
export async function setupNativeNotifications(
  onAction: (actionId: string, alarmId: number) => Promise<void>,
): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

  const perm = await LocalNotifications.requestPermissions();
  if (perm.display !== 'granted') return;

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
    id: 'strong_alarm',
    name: '强提醒闹铃',
    description: '记账与日程强提醒通道',
    importance: 5,
    visibility: 1,
    sound: 'default',
    vibration: true,
  });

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
    .filter((a) => a.status !== 'done')
    .map((a) => {
      const targetMs = new Date(a.remind_at).getTime();
      const scheduleAt = targetMs > now ? new Date(targetMs) : new Date(now + 2000);
      return {
        id: a.id,
        title: `⏰ ${a.title}`,
        body: a.amount
          ? `${a.description || '待办提醒'}（关联 ¥${a.amount}，点完成自动记账）`
          : a.description || '请点击“已完成”或“推迟”',
        schedule: { at: scheduleAt, allowWhileIdle: true },
        channelId: 'strong_alarm',
        actionTypeId: 'ALARM_ACTIONS',
        ongoing: true,
      };
    });

  if (futureNotifications.length > 0) {
    await LocalNotifications.schedule({ notifications: futureNotifications });
  }
}
