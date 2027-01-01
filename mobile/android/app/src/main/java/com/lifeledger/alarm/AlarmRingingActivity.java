package com.lifeledger.alarm;

import android.app.Activity;
import android.app.AlarmManager;
import android.app.KeyguardManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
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
 * - 支持「接受并开始」「稍后提醒(10分钟)」「不接受，换新任务」三种状态交互；
 * - 将用户的交互结果写入 SharedPreferences，App 回到前台后自动执行对应的日程顺延、完成起床或子任务转新任务逻辑。
 */
public class AlarmRingingActivity extends Activity {

    private static final String PREFS_NAME = "LifeLedgerAlarmPrefs";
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

    private void savePendingAction(String action, int minutes) {
        try {
            SharedPreferences sp = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
            sp.edit()
                    .putInt("pending_action_alarm_id", alarmId)
                    .putString("pending_action_type", action)
                    .putInt("pending_action_minutes", minutes)
                    .putLong("pending_action_ts", System.currentTimeMillis())
                    .apply();
        } catch (Throwable ignored) {
        }
    }

    private void openMainApp() {
        Intent main = new Intent(this, MainActivity.class);
        main.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        startActivity(main);
    }

    private void buildSamsungStyleUi() {
        float d = getResources().getDisplayMetrics().density;
        boolean isWakeUp = alarmTitle.contains("起床");

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER_HORIZONTAL);
        root.setBackgroundColor(Color.parseColor("#0B1120"));
        root.setPadding((int) (26 * d), (int) (64 * d), (int) (26 * d), (int) (40 * d));

        TextView brand = new TextView(this);
        brand.setText(isWakeUp ? "☀️ 小满生活 · 起床闹铃" : "⏰ 小满生活 · 日程开始提醒");
        brand.setTextColor(Color.parseColor(isWakeUp ? "#FDBA74" : "#60A5FA"));
        brand.setTextSize(14f);
        brand.setGravity(Gravity.CENTER);
        root.addView(brand);

        TextClock clock = new TextClock(this);
        clock.setFormat24Hour("HH:mm");
        clock.setFormat12Hour("HH:mm");
        clock.setTextColor(Color.WHITE);
        clock.setTextSize(68f);
        clock.setTypeface(Typeface.create("sans-serif-light", Typeface.NORMAL));
        clock.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams clockLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
        );
        clockLp.topMargin = (int) (14 * d);
        clock.setLayoutParams(clockLp);
        root.addView(clock);

        TextView dateView = new TextView(this);
        SimpleDateFormat sdf = new SimpleDateFormat("M月d日 EEEE", Locale.CHINA);
        dateView.setText(sdf.format(new Date()));
        dateView.setTextColor(Color.parseColor("#94A3B8"));
        dateView.setTextSize(15f);
        dateView.setGravity(Gravity.CENTER);
        root.addView(dateView);

        View topSpacer = new View(this);
        topSpacer.setLayoutParams(new LinearLayout.LayoutParams(1, 0, 1f));
        root.addView(topSpacer);

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER);
        card.setBackground(roundedBg("#1E293B", 24));
        card.setPadding((int) (22 * d), (int) (24 * d), (int) (22 * d), (int) (24 * d));
        card.setLayoutParams(new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
        ));

        TextView titleLabel = new TextView(this);
        titleLabel.setText(isWakeUp ? "准备起床了吗？" : "是否接受并开始当前任务？");
        titleLabel.setTextColor(Color.parseColor("#93C5FD"));
        titleLabel.setTextSize(13f);
        card.addView(titleLabel);

        TextView titleView = new TextView(this);
        titleView.setText(alarmTitle);
        titleView.setTextColor(Color.WHITE);
        titleView.setTextSize(23f);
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

        // 1. 接受并开始
        Button acceptBtn = new Button(this);
        acceptBtn.setText(isWakeUp ? "☀️ 已起床，开启今日" : "✓ 接受，开始执行");
        acceptBtn.setTextColor(Color.WHITE);
        acceptBtn.setBackground(roundedBg("#059669", 28));
        acceptBtn.setTextSize(17f);
        acceptBtn.setTypeface(null, Typeface.BOLD);
        acceptBtn.setLayoutParams(new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                (int) (56 * d)
        ));
        acceptBtn.setOnClickListener(v -> {
            stopAlarm();
            savePendingAction("accept", 0);
            openMainApp();
            finish();
        });
        root.addView(acceptBtn);

        // 2. 延迟 10 分钟（起床赖床顺延 / 普通延迟）
        Button snoozeBtn = new Button(this);
        snoozeBtn.setText(isWakeUp ? "😴 再睡 10 分钟（延迟起床）" : "⏳ 延迟 10 分钟（自动顺延）");
        snoozeBtn.setTextColor(Color.WHITE);
        snoozeBtn.setBackground(roundedBg("#EA580C", 28));
        snoozeBtn.setTextSize(15.5f);
        LinearLayout.LayoutParams snoozeLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                (int) (50 * d)
        );
        snoozeLp.topMargin = (int) (12 * d);
        snoozeBtn.setLayoutParams(snoozeLp);
        snoozeBtn.setOnClickListener(v -> {
            stopAlarm();
            scheduleSnoozeMinutes(10);
            savePendingAction("snooze", 10);
            finish();
        });
        root.addView(snoozeBtn);

        // 2b. 更长延迟快捷按钮行（+30分 / +1小时 / +2小时）
        LinearLayout snoozeRow = new LinearLayout(this);
        snoozeRow.setOrientation(LinearLayout.HORIZONTAL);
        LinearLayout.LayoutParams rowLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
        );
        rowLp.topMargin = (int) (8 * d);
        snoozeRow.setLayoutParams(rowLp);

        int[] quickMins = new int[]{30, 60, 120};
        String[] quickLabels = new String[]{"+30分钟", "+1小时", "+2小时"};
        for (int i = 0; i < quickMins.length; i++) {
            final int mins = quickMins[i];
            Button qBtn = new Button(this);
            qBtn.setText(quickLabels[i]);
            qBtn.setTextColor(Color.parseColor("#FDBA74"));
            qBtn.setBackground(roundedBg("#1E293B", 20));
            qBtn.setTextSize(13f);
            LinearLayout.LayoutParams qLp = new LinearLayout.LayoutParams(0, (int) (42 * d), 1f);
            if (i > 0) qLp.leftMargin = (int) (8 * d);
            qBtn.setLayoutParams(qLp);
            qBtn.setOnClickListener(v -> {
                stopAlarm();
                scheduleSnoozeMinutes(mins);
                savePendingAction("snooze", mins);
                finish();
            });
            snoozeRow.addView(qBtn);
        }
        root.addView(snoozeRow);

        // 3. 不接受，换新任务
        Button declineBtn = new Button(this);
        declineBtn.setText("✕ 不接受（子任务转新任务 / 改排）");
        declineBtn.setTextColor(Color.parseColor("#CBD5E1"));
        declineBtn.setBackground(roundedBg("#334155", 28));
        declineBtn.setTextSize(14.5f);
        LinearLayout.LayoutParams decLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                (int) (48 * d)
        );
        decLp.topMargin = (int) (12 * d);
        declineBtn.setLayoutParams(decLp);
        declineBtn.setOnClickListener(v -> {
            stopAlarm();
            savePendingAction("decline", 0);
            openMainApp();
            finish();
        });
        root.addView(declineBtn);

        setContentView(root);
    }

    private void scheduleSnoozeMinutes(int minutes) {
        try {
            long nextMs = System.currentTimeMillis() + minutes * 60 * 1000L;
            AlarmStore.scheduleAndSave(this, alarmId, alarmTitle, nextMs);
        } catch (Throwable ignored) {
        }
    }

    private void stopAlarm() {
        AlarmSoundService.forceStop(this);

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
        // 注意：不要在 onDestroy 中擅自 stopAlarm()，避免系统切换或划掉主 App 时误杀正在响铃的闹钟！
        if (wakeLock != null && wakeLock.isHeld()) {
            try {
                wakeLock.release();
            } catch (Throwable ignored) {
            }
        }
        super.onDestroy();
    }
}
