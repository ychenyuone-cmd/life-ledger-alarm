package com.lifeledger.alarm;

import android.app.Activity;
import android.app.AlarmManager;
import android.app.KeyguardManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextClock;
import android.widget.TextView;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * 三星 One UI 风格原生全屏闹钟响铃页：
 * - 锁屏自动亮屏唤醒，实时大号时钟 + 日期 + 日程标题；
 * - 底部大圆角「关闭闹铃」与「稍后提醒 10 分钟」；
 * - 声音与震动由 AlarmSoundService 在 USAGE_ALARM 通道持续驱动。
 */
public class AlarmRingingActivity extends Activity {

    private int alarmId;
    private String alarmTitle;
    private PowerManager.WakeLock wakeLock;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                @SuppressWarnings("deprecation")
                int flags = PowerManager.SCREEN_BRIGHT_WAKE_LOCK | PowerManager.ACQUIRE_CAUSES_WAKEUP;
                wakeLock = pm.newWakeLock(flags, "lifeledger:alarm_wakeup");
                wakeLock.acquire(60 * 1000L);
            }
        } catch (Throwable ignored) {
        }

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
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        alarmId = getIntent().getIntExtra("alarm_id", 1);
        alarmTitle = getIntent().getStringExtra("alarm_title");
        if (alarmTitle == null || alarmTitle.isEmpty()) alarmTitle = "小满生活日程闹铃";

        buildSamsungStyleUi();
    }

    private GradientDrawable roundedBg(String hexColor, float radiusDp) {
        GradientDrawable gd = new GradientDrawable();
        gd.setColor(Color.parseColor(hexColor));
        float density = getResources().getDisplayMetrics().density;
        gd.setCornerRadius(radiusDp * density);
        return gd;
    }

    private void buildSamsungStyleUi() {
        float d = getResources().getDisplayMetrics().density;

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER_HORIZONTAL);
        root.setBackgroundColor(Color.parseColor("#0B1120"));
        root.setPadding((int) (28 * d), (int) (72 * d), (int) (28 * d), (int) (48 * d));

        // 顶部标签
        TextView brand = new TextView(this);
        brand.setText("⏰ 小满生活 · 日程闹铃");
        brand.setTextColor(Color.parseColor("#60A5FA"));
        brand.setTextSize(14f);
        brand.setGravity(Gravity.CENTER);
        root.addView(brand);

        // 三星风格超大实时数字时钟
        TextClock clock = new TextClock(this);
        clock.setFormat24Hour("HH:mm");
        clock.setFormat12Hour("HH:mm");
        clock.setTextColor(Color.WHITE);
        clock.setTextSize(72f);
        clock.setTypeface(Typeface.create("sans-serif-light", Typeface.NORMAL));
        clock.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams clockLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
        );
        clockLp.topMargin = (int) (18 * d);
        clock.setLayoutParams(clockLp);
        root.addView(clock);

        // 日期星期
        TextView dateView = new TextView(this);
        SimpleDateFormat sdf = new SimpleDateFormat("M月d日 EEEE", Locale.CHINA);
        dateView.setText(sdf.format(new Date()));
        dateView.setTextColor(Color.parseColor("#94A3B8"));
        dateView.setTextSize(16f);
        dateView.setGravity(Gravity.CENTER);
        root.addView(dateView);

        // 中部弹簧留白 + 日程卡片
        View topSpacer = new View(this);
        topSpacer.setLayoutParams(new LinearLayout.LayoutParams(1, 0, 1f));
        root.addView(topSpacer);

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER);
        card.setBackground(roundedBg("#1E293B", 24));
        card.setPadding((int) (24 * d), (int) (28 * d), (int) (24 * d), (int) (28 * d));
        LinearLayout.LayoutParams cardLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
        );
        card.setLayoutParams(cardLp);

        TextView titleLabel = new TextView(this);
        titleLabel.setText("当前日程到点");
        titleLabel.setTextColor(Color.parseColor("#93C5FD"));
        titleLabel.setTextSize(13f);
        card.addView(titleLabel);

        TextView titleView = new TextView(this);
        titleView.setText(alarmTitle);
        titleView.setTextColor(Color.WHITE);
        titleView.setTextSize(24f);
        titleView.setTypeface(null, Typeface.BOLD);
        titleView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
        );
        titleLp.topMargin = (int) (10 * d);
        titleView.setLayoutParams(titleLp);
        card.addView(titleView);

        root.addView(card);

        View bottomSpacer = new View(this);
        bottomSpacer.setLayoutParams(new LinearLayout.LayoutParams(1, 0, 1f));
        root.addView(bottomSpacer);

        // 底部三星风格操作按钮
        Button stopBtn = new Button(this);
        stopBtn.setText("关闭闹铃");
        stopBtn.setTextColor(Color.WHITE);
        stopBtn.setBackground(roundedBg("#2563EB", 32));
        stopBtn.setTextSize(18f);
        stopBtn.setTypeface(null, Typeface.BOLD);
        LinearLayout.LayoutParams stopLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                (int) (60 * d)
        );
        stopBtn.setLayoutParams(stopLp);
        stopBtn.setOnClickListener(v -> {
            stopAlarm();
            Intent main = new Intent(this, MainActivity.class);
            main.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            startActivity(main);
            finish();
        });
        root.addView(stopBtn);

        Button snoozeBtn = new Button(this);
        snoozeBtn.setText("稍后提醒 (10 分钟)");
        snoozeBtn.setTextColor(Color.parseColor("#E2E8F0"));
        snoozeBtn.setBackground(roundedBg("#334155", 32));
        snoozeBtn.setTextSize(16f);
        LinearLayout.LayoutParams snoozeLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                (int) (54 * d)
        );
        snoozeLp.topMargin = (int) (16 * d);
        snoozeBtn.setLayoutParams(snoozeLp);
        snoozeBtn.setOnClickListener(v -> {
            stopAlarm();
            scheduleSnooze10Min();
            finish();
        });
        root.addView(snoozeBtn);

        setContentView(root);
    }

    private void scheduleSnooze10Min() {
        try {
            AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            Intent intent = new Intent(this, AlarmReceiver.class);
            intent.putExtra("alarm_id", alarmId);
            intent.putExtra("alarm_title", alarmTitle);
            int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                    ? (PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)
                    : PendingIntent.FLAG_UPDATE_CURRENT;
            PendingIntent pi = PendingIntent.getBroadcast(this, alarmId, intent, flags);
            long nextMs = System.currentTimeMillis() + 10 * 60 * 1000L;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                am.setAlarmClock(new AlarmManager.AlarmClockInfo(nextMs, pi), pi);
            } else {
                am.setExact(AlarmManager.RTC_WAKEUP, nextMs, pi);
            }
        } catch (Throwable ignored) {
        }
    }

    private void stopAlarm() {
        try {
            Intent stopIntent = new Intent(this, AlarmSoundService.class);
            stopIntent.setAction("STOP_ALARM");
            startService(stopIntent);
        } catch (Throwable ignored) {
        }

        try {
            android.app.NotificationManager nm =
                    (android.app.NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.cancel(alarmId + 20000);
            }
        } catch (Throwable ignored) {
        }
    }

    @Override
    protected void onDestroy() {
        stopAlarm();
        if (wakeLock != null && wakeLock.isHeld()) {
            try {
                wakeLock.release();
            } catch (Throwable ignored) {
            }
        }
        super.onDestroy();
    }
}
