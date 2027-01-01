package com.lifeledger.alarm;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.Executors;

/**
 * 系统开机、App 覆盖升级、精确闹钟权限变更广播接收器：
 * 校验预期 Action 后在后台线程自动恢复所有未过期日程闹钟，避免主线程阻塞 ANR。
 */
public class BootReceiver extends BroadcastReceiver {

    private static final Set<String> ALLOWED_ACTIONS = new HashSet<>(Arrays.asList(
            Intent.ACTION_BOOT_COMPLETED,
            "android.intent.action.QUICKBOOT_POWERON",
            Intent.ACTION_MY_PACKAGE_REPLACED,
            "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED"
    ));

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !ALLOWED_ACTIONS.contains(intent.getAction())) {
            return;
        }
        final PendingResult pr = goAsync();
        final Context appCtx = context.getApplicationContext();
        Executors.newSingleThreadExecutor().execute(() -> {
            try {
                AlarmStore.restoreAll(appCtx);
            } catch (Throwable ignored) {
            } finally {
                pr.finish();
            }
        });
    }
}
