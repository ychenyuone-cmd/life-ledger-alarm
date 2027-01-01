package com.lifeledger.alarm;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/**
 * 原生闹钟持久化与守护仓库：
 * - 将所有系统级闹钟持久化到 SharedPreferences，支持手机重启、App 覆盖安装、授权变更后自动恢复；
 * - 维护通知栏「下一闹铃守护」低打扰常驻提示，让用户随时确认退出 App 后仍会准时响铃。
 */
public class AlarmStore {

    private static final String PREFS = "LifeLedgerScheduledAlarms";
    private static final String KEY_ITEMS = "alarms_json";
    private static final String GUARD_CHANNEL_ID = "lifeledger_alarm_guard_v1";
    private static final int GUARD_NOTIF_ID = 39999;

    public static class SavedAlarm {
        public int id;
        public String title;
        public long triggerAtMs;
        public boolean exact;
        public String taskType = "general";
    }

    private static int pendingFlags() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            return PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.FLAG_UPDATE_CURRENT;
    }

    public static synchronized boolean scheduleAndSave(Context ctx, int id, String title, long triggerAtMs) {
        return scheduleAndSave(ctx, id, title, triggerAtMs, "general");
    }

    public static synchronized boolean scheduleAndSave(Context ctx, int id, String title, long triggerAtMs, String taskType) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return false;
        String safeType = (taskType == null || taskType.trim().isEmpty()) ? "general" : taskType.trim();

        Intent intent = new Intent(ctx, AlarmReceiver.class);
        intent.putExtra("alarm_id", id);
        intent.putExtra("alarm_title", title);
        intent.putExtra("alarm_task_type", safeType);
        PendingIntent pi = PendingIntent.getBroadcast(ctx, id, intent, pendingFlags());

        Intent showIntent = new Intent(ctx, MainActivity.class);
        PendingIntent showPi = PendingIntent.getActivity(ctx, id, showIntent, pendingFlags());

        boolean canExact = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            canExact = am.canScheduleExactAlarms();
        }

        boolean usedExact = false;
        if (canExact) {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    AlarmManager.AlarmClockInfo info = new AlarmManager.AlarmClockInfo(triggerAtMs, showPi);
                    am.setAlarmClock(info, pi);
                } else {
                    am.setExact(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
                }
                usedExact = true;
            } catch (Throwable se) {
                usedExact = false;
            }
        }

        if (!usedExact) {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
                } else {
                    am.set(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
                }
            } catch (Throwable ignored) {
            }
        }

        List<SavedAlarm> list = loadAll(ctx);
        long now = System.currentTimeMillis();
        List<SavedAlarm> next = new ArrayList<>();
        for (SavedAlarm item : list) {
            if (item.id != id && item.triggerAtMs > now - 60000L) {
                next.add(item);
            }
        }
        SavedAlarm sa = new SavedAlarm();
        sa.id = id;
        sa.title = title;
        sa.triggerAtMs = triggerAtMs;
        sa.exact = usedExact;
        sa.taskType = safeType;
        next.add(sa);
        saveAll(ctx, next);
        updateGuardNotification(ctx, next);
        return usedExact;
    }

    public static synchronized void cancelAndRemove(Context ctx, int id) {
        try {
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            if (am != null) {
                Intent intent = new Intent(ctx, AlarmReceiver.class);
                PendingIntent pi = PendingIntent.getBroadcast(ctx, id, intent, pendingFlags());
                am.cancel(pi);
            }
        } catch (Throwable ignored) {
        }

        List<SavedAlarm> list = loadAll(ctx);
        List<SavedAlarm> next = new ArrayList<>();
        long now = System.currentTimeMillis();
        for (SavedAlarm item : list) {
            if (item.id != id && item.triggerAtMs > now) {
                next.add(item);
            }
        }
        saveAll(ctx, next);
        updateGuardNotification(ctx, next);
    }

    /** 清理已从日程列表删除、清空或已过期的孤儿系统闹钟，杜绝已删日程继续响铃。 */
    public static synchronized int cancelOrphans(Context ctx, java.util.Set<Integer> keepIds) {
        List<SavedAlarm> list = loadAll(ctx);
        List<SavedAlarm> kept = new ArrayList<>();
        long now = System.currentTimeMillis();
        int removed = 0;
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);

        for (SavedAlarm item : list) {
            boolean keep = (item.id == 999999 || keepIds.contains(item.id)) && item.triggerAtMs > now;
            if (keep) {
                kept.add(item);
            } else {
                removed += 1;
                if (am != null) {
                    try {
                        Intent intent = new Intent(ctx, AlarmReceiver.class);
                        PendingIntent pi = PendingIntent.getBroadcast(ctx, item.id, intent, pendingFlags());
                        am.cancel(pi);
                    } catch (Throwable ignored) {
                    }
                }
            }
        }
        saveAll(ctx, kept);
        updateGuardNotification(ctx, kept);
        return removed;
    }

    public static synchronized void restoreAll(Context ctx) {
        List<SavedAlarm> list = loadAll(ctx);
        long now = System.currentTimeMillis();
        List<SavedAlarm> valid = new ArrayList<>();
        for (SavedAlarm item : list) {
            if (item.triggerAtMs > now) {
                scheduleAndSave(ctx, item.id, item.title, item.triggerAtMs, item.taskType);
                valid.add(item);
            }
        }
        if (valid.isEmpty()) {
            updateGuardNotification(ctx, valid);
        }
    }

    public static synchronized List<SavedAlarm> getActiveAlarms(Context ctx) {
        long now = System.currentTimeMillis();
        List<SavedAlarm> list = loadAll(ctx);
        List<SavedAlarm> active = new ArrayList<>();
        for (SavedAlarm item : list) {
            if (item.triggerAtMs > now) {
                active.add(item);
            }
        }
        Collections.sort(active, Comparator.comparingLong(a -> a.triggerAtMs));
        return active;
    }

    public static void updateGuardNotification(Context ctx, List<SavedAlarm> list) {
        try {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;

            long now = System.currentTimeMillis();
            SavedAlarm nearest = null;
            int count = 0;
            for (SavedAlarm item : list) {
                if (item.triggerAtMs > now) {
                    count++;
                    if (nearest == null || item.triggerAtMs < nearest.triggerAtMs) {
                        nearest = item;
                    }
                }
            }

            if (nearest == null) {
                nm.cancel(GUARD_NOTIF_ID);
                return;
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationChannel ch = new NotificationChannel(
                        GUARD_CHANNEL_ID,
                        "闹铃守护状态",
                        NotificationManager.IMPORTANCE_DEFAULT
                );
                ch.setDescription("在状态栏显示 ⏰ 闹铃图标与下次响铃时间，退出 App 仍有效");
                ch.setSound(null, null);
                ch.enableVibration(false);
                ch.setShowBadge(false);
                nm.createNotificationChannel(ch);
            }

            Intent openApp = new Intent(ctx, MainActivity.class);
            PendingIntent pi = PendingIntent.getActivity(ctx, 39998, openApp, pendingFlags());
            String timeStr = new SimpleDateFormat("HH:mm", Locale.CHINA).format(new Date(nearest.triggerAtMs));

            Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Notification.Builder(ctx, GUARD_CHANNEL_ID)
                    : new Notification.Builder(ctx);

            Notification notif = b
                    .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                    .setContentTitle("⏰ 下一个闹铃 " + timeStr + " · " + nearest.title)
                    .setContentText("已守护 " + count + " 个闹铃（退出 App 或锁屏仍会准时响铃）")
                    .setContentIntent(pi)
                    .setOngoing(true)
                    .setOnlyAlertOnce(true)
                    .build();

            nm.notify(GUARD_NOTIF_ID, notif);
        } catch (Throwable ignored) {
        }
    }

    private static List<SavedAlarm> loadAll(Context ctx) {
        List<SavedAlarm> res = new ArrayList<>();
        try {
            SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            String raw = sp.getString(KEY_ITEMS, "[]");
            JSONArray arr = new JSONArray(raw);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject obj = arr.getJSONObject(i);
                SavedAlarm sa = new SavedAlarm();
                sa.id = obj.optInt("id", 0);
                sa.title = obj.optString("title", "小满生活日程");
                sa.triggerAtMs = obj.optLong("triggerAtMs", 0L);
                sa.exact = obj.optBoolean("exact", false);
                sa.taskType = obj.optString("taskType", "general");
                if (sa.triggerAtMs > 0) res.add(sa);
            }
        } catch (Throwable ignored) {
        }
        return res;
    }

    private static void saveAll(Context ctx, List<SavedAlarm> list) {
        try {
            JSONArray arr = new JSONArray();
            for (SavedAlarm item : list) {
                JSONObject obj = new JSONObject();
                obj.put("id", item.id);
                obj.put("title", item.title);
                obj.put("triggerAtMs", item.triggerAtMs);
                obj.put("exact", item.exact);
                obj.put("taskType", item.taskType != null ? item.taskType : "general");
                arr.put(obj);
            }
            SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            sp.edit().putString(KEY_ITEMS, arr.toString()).apply();
        } catch (Throwable ignored) {
        }
    }
}
