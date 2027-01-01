package com.lifeledger.alarm;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * 接收 AlarmManager 闹钟广播，在锁屏或后台直接拉起全屏响铃界面。
 */
public class AlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        int id = intent.getIntExtra("alarm_id", 1);
        String title = intent.getStringExtra("alarm_title");
        if (title == null || title.isEmpty()) {
            title = "小满生活日程提醒";
        }

        Intent ringIntent = new Intent(context, AlarmRingingActivity.class);
        ringIntent.putExtra("alarm_id", id);
        ringIntent.putExtra("alarm_title", title);
        ringIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        context.startActivity(ringIntent);
    }
}
