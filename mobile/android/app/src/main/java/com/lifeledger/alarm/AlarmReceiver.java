package com.lifeledger.alarm;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;

/**
 * 接收 AlarmManager 闹钟广播：
 * 使用 FullScreenIntent + CATEGORY_ALARM + USAGE_ALARM 音频通道触发真正系统级闹钟响铃，
 * 绕过 Android 10+ 后台 startActivity 拦截，锁屏/后台 100% 响铃并拉起全屏界面。
 */
public class AlarmReceiver extends BroadcastReceiver {

    private static final String CHANNEL_ID = "lifeledger_native_alarm_v1";

    @Override
    public void onReceive(Context context, Intent intent) {
        int id = intent.getIntExtra("alarm_id", 1);
        String title = intent.getStringExtra("alarm_title");
        if (title == null || title.isEmpty()) {
            title = "小满生活日程闹铃";
        }

        // 启动前台响铃服务（确保即便系统未自动亮屏，闹钟铃声和震动也能持续响起）
        try {
            Intent serviceIntent = new Intent(context, AlarmSoundService.class);
            serviceIntent.putExtra("alarm_id", id);
            serviceIntent.putExtra("alarm_title", title);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(serviceIntent);
            } else {
                context.startService(serviceIntent);
            }
        } catch (Throwable ignored) {
            // Android 14+ 极端后台限制下若服务启动受限，仍继续发送 FullScreenIntent 闹钟通知
        }

        // 同时发送带 FullScreenIntent 的原生闹钟通知
        Intent ringIntent = new Intent(context, AlarmRingingActivity.class);
        ringIntent.putExtra("alarm_id", id);
        ringIntent.putExtra("alarm_title", title);
        ringIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);

        PendingIntent fullScreenPi = PendingIntent.getActivity(
                context,
                id + 10000,
                ringIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        // 若已授予悬浮窗权限，亮屏时也直接弹出全屏响铃界面（模拟系统原生闹钟抢屏）
        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M || android.provider.Settings.canDrawOverlays(context)) {
                context.startActivity(ringIntent);
            }
        } catch (Throwable ignored) {
        }

        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationChannel ch = new NotificationChannel(
                        CHANNEL_ID,
                        "小满生活系统级闹铃",
                        NotificationManager.IMPORTANCE_HIGH
                );
                ch.setDescription("日程到点持续闹铃通道");
                ch.enableVibration(true);
                ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
                Uri alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
                if (alarmUri != null) {
                    ch.setSound(
                            alarmUri,
                            new AudioAttributes.Builder()
                                    .setUsage(AudioAttributes.USAGE_ALARM)
                                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                                    .build()
                    );
                }
                nm.createNotificationChannel(ch);
            }

            Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Notification.Builder(context, CHANNEL_ID)
                    : new Notification.Builder(context);

            Notification notif = builder
                    .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                    .setContentTitle("⏰ " + title)
                    .setContentText("点击进入小满生活处理日程或停止响铃")
                    .setCategory(Notification.CATEGORY_ALARM)
                    .setVisibility(Notification.VISIBILITY_PUBLIC)
                    .setAutoCancel(true)
                    .setContentIntent(fullScreenPi)
                    .setFullScreenIntent(fullScreenPi, true)
                    .build();

            nm.notify(id + 20000, notif);
        }
    }
}
