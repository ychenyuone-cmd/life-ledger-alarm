package com.lifeledger.alarm;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.IBinder;
import android.os.VibrationEffect;
import android.os.Vibrator;

/**
 * 原生闹钟前台响铃服务：
 * 即使手机处于锁屏/后台，也会走 USAGE_ALARM 通道持续循环播放系统闹钟铃声与震动。
 */
public class AlarmSoundService extends Service {

    private static final String CH_ID = "lifeledger_alarm_service";
    private static MediaPlayer mediaPlayer;
    private static Vibrator vibrator;

    public static synchronized void forceStop(Context ctx) {
        stopSoundAndVibrateStatic();
        try {
            ctx.stopService(new Intent(ctx, AlarmSoundService.class));
        } catch (Throwable ignored) {
        }
    }

    private static synchronized void stopSoundAndVibrateStatic() {
        if (mediaPlayer != null) {
            try {
                if (mediaPlayer.isPlaying()) {
                    mediaPlayer.stop();
                }
            } catch (Throwable ignored) {
            }
            try {
                mediaPlayer.release();
            } catch (Throwable ignored) {
            }
            mediaPlayer = null;
        }
        if (vibrator != null) {
            try {
                vibrator.cancel();
            } catch (Throwable ignored) {
            }
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && "STOP_ALARM".equals(intent.getAction())) {
            stopSoundAndVibrateStatic();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE);
            } else {
                @SuppressWarnings("deprecation")
                boolean remove = true;
                stopForeground(remove);
            }
            stopSelf();
            return START_NOT_STICKY;
        }

        int alarmId = intent != null ? intent.getIntExtra("alarm_id", 1) : 1;
        String title = intent != null ? intent.getStringExtra("alarm_title") : "小满生活日程闹铃";
        if (title == null) title = "小满生活日程闹铃";
        String taskType = intent != null ? intent.getStringExtra("alarm_task_type") : "general";
        if (taskType == null || taskType.isEmpty()) taskType = "general";

        AlarmStore.cancelAndRemove(this, alarmId);
        boolean fgStarted = createForegroundNotification(alarmId, title);
        if (!fgStarted) {
            // 避免 Android 12+ 未成功进入前台被系统 5 秒后强杀弹出“屡次停止运行”
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    stopForeground(STOP_FOREGROUND_REMOVE);
                } else {
                    @SuppressWarnings("deprecation")
                    boolean remove = true;
                    stopForeground(remove);
                }
            } catch (Throwable ignored) {
            }
            stopSelf();
            return START_NOT_STICKY;
        }
        startSoundAndVibrate(taskType);
        return START_NOT_STICKY;
    }

    private boolean createForegroundNotification(int alarmId, String title) {
        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationChannel ch = new NotificationChannel(
                        CH_ID,
                        "闹钟响铃服务",
                        NotificationManager.IMPORTANCE_HIGH
                );
                ch.setSound(null, null);
                nm.createNotificationChannel(ch);
            }

            Intent openRing = new Intent(this, AlarmRingingActivity.class);
            openRing.putExtra("alarm_id", alarmId);
            openRing.putExtra("alarm_title", title);
            int pFlags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                    ? (PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)
                    : PendingIntent.FLAG_UPDATE_CURRENT;
            PendingIntent pi = PendingIntent.getActivity(this, alarmId, openRing, pFlags);

            Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Notification.Builder(this, CH_ID)
                    : new Notification.Builder(this);

            Notification notif = b
                    .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                    .setContentTitle("⏰ 正在响铃：" + title)
                    .setContentText("点击停止响铃")
                    .setContentIntent(pi)
                    .setOngoing(true)
                    .build();

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(30001, notif, android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            } else {
                startForeground(30001, notif);
            }
            return true;
        } catch (Throwable ignored) {
            return false;
        }
    }

    private void startSoundAndVibrate(String taskType) {
        stopSoundAndVibrate();
        try {
            android.content.SharedPreferences sp = getSharedPreferences("LifeLedgerAlarmPrefs", MODE_PRIVATE);
            String typeUri = (taskType != null && !taskType.isEmpty())
                    ? sp.getString("ringtone_uri_" + taskType, "")
                    : "";
            String customUri = (typeUri != null && !typeUri.isEmpty())
                    ? typeUri
                    : sp.getString("alarm_ringtone_uri", "");
            Uri uri = (customUri != null && !customUri.isEmpty()) ? Uri.parse(customUri) : null;
            if (uri == null) uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
            if (uri == null) uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
            if (uri == null) uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
            mediaPlayer = new MediaPlayer();
            mediaPlayer.setDataSource(this, uri);
            mediaPlayer.setAudioAttributes(
                    new AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_ALARM)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .build()
            );
            mediaPlayer.setLooping(true);
            mediaPlayer.setOnPreparedListener(mp -> {
                try {
                    mp.start();
                } catch (Throwable ignored) {
                }
            });
            mediaPlayer.setOnErrorListener((mp, what, extra) -> {
                stopSoundAndVibrateStatic();
                return true;
            });
            mediaPlayer.prepareAsync();
        } catch (Exception ignored) {
            stopSoundAndVibrateStatic();
        }

        try {
            android.content.SharedPreferences sp = getSharedPreferences("LifeLedgerAlarmPrefs", MODE_PRIVATE);
            boolean shouldVibrate = sp.getBoolean("alarm_vibrate", true);
            vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (shouldVibrate && vibrator != null) {
                long[] pattern = {0, 600, 400};
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0));
                } else {
                    vibrator.vibrate(pattern, 0);
                }
            }
        } catch (Exception ignored) {
        }
    }

    private void stopSoundAndVibrate() {
        stopSoundAndVibrateStatic();
    }

    @Override
    public void onDestroy() {
        stopSoundAndVibrate();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
