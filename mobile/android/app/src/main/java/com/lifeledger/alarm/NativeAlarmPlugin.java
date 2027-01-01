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
    private android.media.MediaPlayer previewPlayer;

    @PluginMethod
    public void stopActiveAlarm(PluginCall call) {
        try {
            Context ctx = getContext();
            Intent stopIntent = new Intent(ctx, AlarmSoundService.class);
            stopIntent.setAction("STOP_ALARM");
            ctx.startService(stopIntent);
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.cancelAll();
            }
            call.resolve();
        } catch (Throwable t) {
            call.resolve();
        }
    }

    @PluginMethod
    public void consumePendingAlarmAction(PluginCall call) {
        try {
            SharedPreferences sp = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            int alarmId = sp.getInt("pending_action_alarm_id", 0);
            String action = sp.getString("pending_action_type", "");
            int minutes = sp.getInt("pending_action_minutes", 10);

            if (alarmId > 0 && action != null && !action.isEmpty()) {
                sp.edit()
                        .remove("pending_action_alarm_id")
                        .remove("pending_action_type")
                        .remove("pending_action_minutes")
                        .remove("pending_action_ts")
                        .apply();
            }

            JSObject ret = new JSObject();
            ret.put("alarmId", alarmId);
            ret.put("action", action != null ? action : "");
            ret.put("minutes", minutes);
            call.resolve(ret);
        } catch (Throwable t) {
            JSObject ret = new JSObject();
            ret.put("alarmId", 0);
            ret.put("action", "");
            ret.put("minutes", 10);
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void listSystemRingtones(PluginCall call) {
        try {
            Context ctx = getContext();
            RingtoneManager rm = new RingtoneManager(ctx);
            rm.setType(RingtoneManager.TYPE_ALARM);
            android.database.Cursor cursor = rm.getCursor();
            org.json.JSONArray arr = new org.json.JSONArray();

            if (cursor != null) {
                while (cursor.moveToNext()) {
                    String title = cursor.getString(RingtoneManager.TITLE_COLUMN_INDEX);
                    Uri uri = rm.getRingtoneUri(cursor.getPosition());
                    if (uri != null) {
                        org.json.JSONObject item = new org.json.JSONObject();
                        item.put("name", title != null ? title : "系统闹铃");
                        item.put("uri", uri.toString());
                        arr.put(item);
                    }
                    if (arr.length() >= 30) break;
                }
            }

            // 若 TYPE_ALARM 为空，补充 TYPE_RINGTONE
            if (arr.length() == 0) {
                RingtoneManager rm2 = new RingtoneManager(ctx);
                rm2.setType(RingtoneManager.TYPE_RINGTONE);
                android.database.Cursor c2 = rm2.getCursor();
                if (c2 != null) {
                    while (c2.moveToNext()) {
                        String title = c2.getString(RingtoneManager.TITLE_COLUMN_INDEX);
                        Uri uri = rm2.getRingtoneUri(c2.getPosition());
                        if (uri != null) {
                            org.json.JSONObject item = new org.json.JSONObject();
                            item.put("name", title != null ? title : "系统铃声");
                            item.put("uri", uri.toString());
                            arr.put(item);
                        }
                        if (arr.length() >= 20) break;
                    }
                }
            }

            JSObject ret = new JSObject();
            ret.put("items", new com.getcapacitor.JSArray(arr.toString()));
            call.resolve(ret);
        } catch (Throwable t) {
            JSObject ret = new JSObject();
            ret.put("items", new com.getcapacitor.JSArray());
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void setAlarmRingtone(PluginCall call) {
        try {
            String uriStr = call.getString("uri", "");
            String name = call.getString("name", "系统默认闹钟铃声");
            SharedPreferences sp = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            sp.edit().putString(KEY_RINGTONE_URI, uriStr).putString(KEY_RINGTONE_NAME, name).apply();
            JSObject ret = new JSObject();
            ret.put("uri", uriStr);
            ret.put("name", name);
            call.resolve(ret);
        } catch (Throwable t) {
            call.reject("保存铃声失败");
        }
    }

    @PluginMethod
    public void previewRingtone(PluginCall call) {
        stopPreviewInternal();
        try {
            String uriStr = call.getString("uri", "");
            Context ctx = getContext();
            Uri uri = (uriStr != null && !uriStr.isEmpty())
                    ? Uri.parse(uriStr)
                    : RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
            if (uri == null) uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
            if (uri == null) {
                call.resolve();
                return;
            }
            previewPlayer = new android.media.MediaPlayer();
            previewPlayer.setDataSource(ctx, uri);
            previewPlayer.setAudioAttributes(
                    new android.media.AudioAttributes.Builder()
                            .setUsage(android.media.AudioAttributes.USAGE_ALARM)
                            .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .build()
            );
            previewPlayer.setLooping(false);
            previewPlayer.prepare();
            previewPlayer.start();
            call.resolve();
        } catch (Throwable t) {
            call.resolve();
        }
    }

    @PluginMethod
    public void stopPreviewRingtone(PluginCall call) {
        stopPreviewInternal();
        call.resolve();
    }

    private void stopPreviewInternal() {
        if (previewPlayer != null) {
            try {
                previewPlayer.stop();
                previewPlayer.release();
            } catch (Throwable ignored) {
            }
            previewPlayer = null;
        }
    }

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
    public void getScheduledAlarmsInfo(PluginCall call) {
        try {
            java.util.List<AlarmStore.SavedAlarm> active = AlarmStore.getActiveAlarms(getContext());
            JSObject ret = new JSObject();
            ret.put("count", active.size());
            if (!active.isEmpty()) {
                AlarmStore.SavedAlarm next = active.get(0);
                ret.put("nextTitle", next.title);
                ret.put("nextTriggerAtMs", next.triggerAtMs);
                ret.put("exact", next.exact);
            }
            call.resolve(ret);
        } catch (Throwable t) {
            JSObject ret = new JSObject();
            ret.put("count", 0);
            call.resolve(ret);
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

            boolean usedExact = AlarmStore.scheduleAndSave(getContext(), id, title, triggerAtMs);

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
            AlarmStore.cancelAndRemove(getContext(), id);
            call.resolve();
        } catch (Throwable t) {
            call.resolve();
        }
    }
}
