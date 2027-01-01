package com.lifeledger.alarm;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * 系统开机、App 覆盖升级、精确闹钟权限变更广播接收器：
 * 自动把所有已保存的未过期日程闹钟重新注册进系统 AlarmManager，并恢复通知栏守护图标。
 */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        try {
            AlarmStore.restoreAll(context.getApplicationContext());
        } catch (Throwable ignored) {
        }
    }
}
