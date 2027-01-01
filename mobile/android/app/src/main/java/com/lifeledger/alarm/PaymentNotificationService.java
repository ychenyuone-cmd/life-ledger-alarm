package com.lifeledger.alarm;

import android.app.Notification;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Android 原生支付通知监听服务：
 * 捕获微信、支付宝、三星钱包及短信付款通知，实时上报至后端完成自动记账并归入当前日程任务。
 */
public class PaymentNotificationService extends NotificationListenerService {

    private static final Set<String> PAYMENT_PACKAGES = new HashSet<>(Arrays.asList(
            "com.tencent.mm",              // 微信
            "com.eg.android.AlipayGphone", // 支付宝
            "com.samsung.android.spay",    // 三星钱包 Samsung Pay
            "com.samsung.android.messaging"// 三星短信（银行动账短信）
    ));

    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null || !PAYMENT_PACKAGES.contains(sbn.getPackageName())) {
            return;
        }
        Notification notification = sbn.getNotification();
        if (notification == null || notification.extras == null) {
            return;
        }

        Bundle extras = notification.extras;
        CharSequence titleSeq = extras.getCharSequence(Notification.EXTRA_TITLE);
        CharSequence textSeq = extras.getCharSequence(Notification.EXTRA_TEXT);
        String combined = (titleSeq != null ? titleSeq.toString() : "") + " " +
                          (textSeq != null ? textSeq.toString() : "");

        if (!(combined.contains("付款") || combined.contains("支付") ||
              combined.contains("消费") || combined.contains("支出") ||
              combined.contains("扣款"))) {
            return;
        }

        String source = detectSource(sbn.getPackageName());
        sendToBackend(source, combined.trim());
    }

    private String detectSource(String pkg) {
        if ("com.tencent.mm".equals(pkg)) return "wechat";
        if ("com.eg.android.AlipayGphone".equals(pkg)) return "alipay";
        if ("com.samsung.android.spay".equals(pkg)) return "samsung";
        return "bank";
    }

    private void sendToBackend(String source, String rawText) {
        SharedPreferences prefs = getSharedPreferences("CapacitorStorage", MODE_PRIVATE);
        String apiBase = prefs.getString("lifeledger_api_base", "");
        if (apiBase == null || apiBase.isEmpty()) {
            return;
        }

        String cleanBase = apiBase.trim().replaceAll("/+$", "");
        // 安全校验：仅允许 HTTPS 加密地址或内网局域网地址，防止支付通知被明文劫持
        if (!(cleanBase.startsWith("https://")
                || cleanBase.startsWith("http://192.168.")
                || cleanBase.startsWith("http://10.")
                || cleanBase.startsWith("http://127.0.0.1"))) {
            return;
        }

        executor.execute(() -> {
            try {
                URL url = new URL(cleanBase + "/api/transactions/auto-ingest");
                HttpURLConnection conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("POST");
                conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
                conn.setDoOutput(true);
                conn.setConnectTimeout(5000);

                org.json.JSONObject payload = new org.json.JSONObject();
                payload.put("source", source);
                payload.put("raw_text", rawText);
                payload.put("auto_complete_task", false);
                String json = payload.toString();
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(json.getBytes(StandardCharsets.UTF_8));
                }
                conn.getResponseCode();
                conn.disconnect();
            } catch (Exception ignored) {
                // 网络不可达时静默忽略
            }
        });
    }
}
