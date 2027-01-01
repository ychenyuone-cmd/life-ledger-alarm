package com.lifeledger.alarm;

import android.app.Activity;
import android.app.AlarmManager;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 小满生活自建三星级原生闹钟插件：
 * - 独立管理 AlarmManager.setAlarmClock 精确唤醒；
 * - 完整检测通知、精确闹钟、锁屏全屏意图(Android 14+)、电池优化白名单、悬浮窗 5 项权限；
 * - 一键跳转系统对应授权页。
 */
@CapacitorPlugin(name = "NativeAlarm")
public class NativeAlarmPlugin extends Plugin {

    private static final String PREFS_NAME = "LifeLedgerAlarmPrefs";
    private static final String KEY_RINGTONE_URI = "alarm_ringtone_uri";
    private static final String KEY_RINGTONE_NAME = "alarm_ringtone_name";
    private static final String KEY_VIBRATE = "alarm_vibrate";

    private static int pendingFlags() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            return PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.FLAG_UPDATE_CURRENT;
    }

    @PluginMethod
    public void getRingtoneSettings(PluginCall call) {
        try {
            Context ctx = getContext();
            SharedPreferences sp = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String uriStr = sp.getString(KEY_RINGTONE_URI, "");
            String name = sp.getString(KEY_RINGTONE_NAME, "系统默认闹钟铃声");
            boolean vibrate = sp.getBoolean(KEY_VIBRATE, true);

            JSObject ret = new JSObject();
            ret.put("uri", uriStr);
            ret.put("name", name);
            ret.put("vibrate", vibrate);
            call.resolve(ret);
        } catch (Throwable t) {
            JSObject ret = new JSObject();
            ret.put("uri", "");
            ret.put("name", "系统默认闹钟铃声");
            ret.put("vibrate", true);
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void setAlarmVibrate(PluginCall call) {
        try {
            boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", true));
            SharedPreferences sp = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            sp.edit().putBoolean(KEY_VIBRATE, enabled).apply();
            JSObject ret = new JSObject();
            ret.put("vibrate", enabled);
            call.resolve(ret);
        } catch (Throwable t) {
            call.reject("保存震动设置失败");
        }
    }

    @PluginMethod
    public void pickAlarmRingtone(PluginCall call) {
        try {
            Context ctx = getContext();
            SharedPreferences sp = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String currentUriStr = sp.getString(KEY_RINGTONE_URI, "");
            Uri existingUri = (currentUriStr != null && !currentUriStr.isEmpty())
                    ? Uri.parse(currentUriStr)
                    : RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);

            Intent intent = new Intent(RingtoneManager.ACTION_RINGTONE_PICKER);
            intent.putExtra(RingtoneManager.EXTRA_RINGTONE_TYPE, RingtoneManager.TYPE_ALARM);
            intent.putExtra(RingtoneManager.EXTRA_RINGTONE_TITLE, "选择小满生活闹铃声");
            intent.putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_DEFAULT, true);
            intent.putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_SILENT, false);
            intent.putExtra(RingtoneManager.EXTRA_RINGTONE_EXISTING_URI, existingUri);

            startActivityForResult(call, intent, "handleRingtoneResult");
        } catch (Throwable t) {
            call.reject("无法打开系统铃声选择器: " + t.getMessage());
        }
    }

    @ActivityCallback
    private void handleRingtoneResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        try {
            if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
                call.reject("cancelled");
                return;
            }
            Uri uri = result.getData().getParcelableExtra(RingtoneManager.EXTRA_RINGTONE_PICKED_URI);
            Context ctx = getContext();
            SharedPreferences sp = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);

            String uriStr = uri != null ? uri.toString() : "";
            String name = "系统默认闹钟铃声";
            if (uri != null) {
                Ringtone rt = RingtoneManager.getRingtone(ctx, uri);
                if (rt != null) {
                    String title = rt.getTitle(ctx);
                    if (title != null && !title.isEmpty()) {
                        name = title;
                    }
                }
            }
            sp.edit().putString(KEY_RINGTONE_URI, uriStr).putString(KEY_RINGTONE_NAME, name).apply();

            JSObject ret = new JSObject();
            ret.put("uri", uriStr);
            ret.put("name", name);
            call.resolve(ret);
        } catch (Throwable t) {
            call.reject("读取铃声失败: " + t.getMessage());
        }
    }

    @PluginMethod
    public void getPermissionStatus(PluginCall call) {
        try {
            Context ctx = getContext();

            // 1. 通知权限
            boolean notifications = true;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                notifications = ContextCompat.checkSelfPermission(
                        ctx, android.Manifest.permission.POST_NOTIFICATIONS
                ) == PackageManager.PERMISSION_GRANTED;
            } else {
                NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    notifications = nm.areNotificationsEnabled();
                }
            }

            // 2. 精确闹钟权限
            boolean exactAlarm = true;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
                exactAlarm = am != null && am.canScheduleExactAlarms();
            }

            // 3. 锁屏全屏闹铃意图权限 (Android 14 / API 34+)
            boolean fullScreenIntent = true;
            if (Build.VERSION.SDK_INT >= 34) {
                NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
                fullScreenIntent = nm != null && nm.canUseFullScreenIntent();
            }

            // 4. 电池优化白名单（防三星后台杀进程）
            boolean batteryOptimization = true;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
                batteryOptimization = pm != null && pm.isIgnoringBatteryOptimizations(ctx.getPackageName());
            }

            // 5. 悬浮窗权限（亮屏使用其他 App 时直接全屏弹窗）
            boolean overlay = true;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                overlay = Settings.canDrawOverlays(ctx);
            }

            JSObject ret = new JSObject();
            ret.put("notifications", notifications);
            ret.put("exactAlarm", exactAlarm);
            ret.put("fullScreenIntent", fullScreenIntent);
            ret.put("batteryOptimization", batteryOptimization);
            ret.put("overlay", overlay);
            call.resolve(ret);
        } catch (Throwable t) {
            JSObject ret = new JSObject();
            ret.put("notifications", false);
            ret.put("exactAlarm", false);
            ret.put("fullScreenIntent", false);
            ret.put("batteryOptimization", false);
            ret.put("overlay", false);
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void openPermissionSettings(PluginCall call) {
        String type = call.getString("type", "notifications");
        try {
            Context ctx = getContext();
            String pkgUri = "package:" + ctx.getPackageName();
            Intent intent;

            if ("exactAlarm".equals(type) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse(pkgUri));
            } else if ("fullScreenIntent".equals(type) && Build.VERSION.SDK_INT >= 34) {
                intent = new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse(pkgUri));
            } else if ("batteryOptimization".equals(type) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse(pkgUri));
            } else if ("overlay".equals(type) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                intent = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse(pkgUri));
            } else if ("notifications".equals(type) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                intent.putExtra(Settings.EXTRA_APP_PACKAGE, ctx.getPackageName());
            } else {
                intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse(pkgUri));
            }

            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(intent);
            call.resolve();
        } catch (Throwable t) {
            // 兜底跳转应用详情页
            try {
                Context ctx = getContext();
                Intent fallback = new Intent(
                        Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.parse("package:" + ctx.getPackageName())
                );
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(fallback);
                call.resolve();
            } catch (Throwable t2) {
                call.reject("无法打开系统设置: " + t2.getMessage());
            }
        }
    }

    @PluginMethod
    public void scheduleNativeAlarm(PluginCall call) {
        try {
            Integer idObj = call.getInt("id", 1);
            int id = idObj != null ? idObj : 1;
            String title = call.getString("title", "日程提醒");
            Long triggerObj = call.getLong("triggerAtMs", System.currentTimeMillis() + 5000L);
            long triggerAtMs = triggerObj != null ? triggerObj : (System.currentTimeMillis() + 5000L);

            Context ctx = getContext();
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            if (am == null) {
                call.reject("AlarmManager unavailable");
                return;
            }

            Intent intent = new Intent(ctx, AlarmReceiver.class);
            intent.putExtra("alarm_id", id);
            intent.putExtra("alarm_title", title);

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
                } catch (SecurityException se) {
                    usedExact = false;
                }
            }

            if (!usedExact) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
                } else {
                    am.set(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
                }
            }

            JSObject ret = new JSObject();
            ret.put("scheduled", true);
            ret.put("exact", usedExact);
            call.resolve(ret);
        } catch (Throwable t) {
            call.reject("闹钟调度异常: " + t.getMessage());
        }
    }

    @PluginMethod
    public void cancelNativeAlarm(PluginCall call) {
        try {
            Integer idObj = call.getInt("id", 1);
            int id = idObj != null ? idObj : 1;
            Context ctx = getContext();
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            if (am != null) {
                Intent intent = new Intent(ctx, AlarmReceiver.class);
                PendingIntent pi = PendingIntent.getBroadcast(ctx, id, intent, pendingFlags());
                am.cancel(pi);
            }
            call.resolve();
        } catch (Throwable t) {
            call.resolve();
        }
    }
}
