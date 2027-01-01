package com.lifeledger.alarm;

import android.app.Activity;
import android.app.AlarmManager;
import android.app.KeyguardManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * 原生闹钟全屏响铃页：
 * 使用 USAGE_ALARM 系统闹钟音频通道持续响铃 + 震动，支持锁屏亮起。
 */
public class AlarmRingingActivity extends Activity {

    private MediaPlayer mediaPlayer;
    private Vibrator vibrator;
    private int alarmId;
    private String alarmTitle;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
            KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
            if (km != null) {
                km.requestDismissKeyguard(this, null);
            }
        } else {
            getWindow().addFlags(
                    WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                            | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
                            | WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
            );
        }

        alarmId = getIntent().getIntExtra("alarm_id", 1);
        alarmTitle = getIntent().getStringExtra("alarm_title");
        if (alarmTitle == null) alarmTitle = "小满生活日程闹铃";

        buildUi();
        startAlarmSoundAndVibration();
    }

    private void buildUi() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setBackgroundColor(Color.parseColor("#0F172A"));
        root.setPadding(64, 64, 64, 64);

        TextView badge = new TextView(this);
        badge.setText("⏰ 小满生活 · 日程闹铃");
        badge.setTextColor(Color.parseColor("#93C5FD"));
        badge.setTextSize(15f);
        badge.setGravity(Gravity.CENTER);
        root.addView(badge);

        TextView titleView = new TextView(this);
        titleView.setText(alarmTitle);
        titleView.setTextColor(Color.WHITE);
        titleView.setTextSize(26f);
        titleView.setGravity(Gravity.CENTER);
        titleView.setPadding(0, 36, 0, 72);
        root.addView(titleView);

        Button stopBtn = new Button(this);
        stopBtn.setText("停止响铃 · 进入 App 处理");
        stopBtn.setTextColor(Color.WHITE);
        stopBtn.setBackgroundColor(Color.parseColor("#059669"));
        stopBtn.setTextSize(16f);
        stopBtn.setPadding(36, 28, 36, 28);
        stopBtn.setOnClickListener(v -> {
            stopAlarm();
            Intent main = new Intent(this, MainActivity.class);
            main.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            startActivity(main);
            finish();
        });
        root.addView(stopBtn);

        Button snoozeBtn = new Button(this);
        snoozeBtn.setText("10 分钟后再响");
        snoozeBtn.setTextColor(Color.WHITE);
        snoozeBtn.setBackgroundColor(Color.parseColor("#EA580C"));
        snoozeBtn.setTextSize(15f);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
        );
        lp.topMargin = 32;
        snoozeBtn.setLayoutParams(lp);
        snoozeBtn.setPadding(36, 26, 36, 26);
        snoozeBtn.setOnClickListener(v -> {
            stopAlarm();
            scheduleSnooze10Min();
            finish();
        });
        root.addView(snoozeBtn);

        setContentView(root);
    }

    private void startAlarmSoundAndVibration() {
        try {
            Uri alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
            if (alarmUri == null) {
                alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
            }
            mediaPlayer = new MediaPlayer();
            mediaPlayer.setDataSource(this, alarmUri);
            mediaPlayer.setAudioAttributes(
                    new AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_ALARM)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .build()
            );
            mediaPlayer.setLooping(true);
            mediaPlayer.prepare();
            mediaPlayer.start();
        } catch (Exception ignored) {
        }

        try {
            vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (vibrator != null) {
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

    private void scheduleSnooze10Min() {
        AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent intent = new Intent(this, AlarmReceiver.class);
        intent.putExtra("alarm_id", alarmId);
        intent.putExtra("alarm_title", alarmTitle);
        PendingIntent pi = PendingIntent.getBroadcast(
                this,
                alarmId,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        long nextMs = System.currentTimeMillis() + 10 * 60 * 1000L;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            am.setAlarmClock(new AlarmManager.AlarmClockInfo(nextMs, pi), pi);
        } else {
            am.setExact(AlarmManager.RTC_WAKEUP, nextMs, pi);
        }
    }

    private void stopAlarm() {
        if (mediaPlayer != null) {
            try {
                mediaPlayer.stop();
                mediaPlayer.release();
            } catch (Exception ignored) {
            }
            mediaPlayer = null;
        }
        if (vibrator != null) {
            vibrator.cancel();
        }
    }

    @Override
    protected void onDestroy() {
        stopAlarm();
        super.onDestroy();
    }
}
