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
    private final java.util.concurrent.ExecutorService bgExecutor = java.util.concurrent.Executors.newSingleThreadExecutor();

    @Override
    protected void handleOnDestroy() {
        stopPreviewInternal();
        bgExecutor.shutdownNow();
        super.handleOnDestroy();
    }

    private static final String VAULT_PREFS = "LifeLedgerNativeVault";
    private static final String KEY_VAULT_JSON = "vault_backup_json";
    private static final String KEY_WEBDAV_URL = "webdav_url";
    private static final String KEY_WEBDAV_USER = "webdav_user";
    private static final String KEY_WEBDAV_PASS = "webdav_pass";
    private static final String KEY_WEBDAV_AUTO = "webdav_auto";
    private static final String KEY_WEBDAV_LAST_SYNC = "webdav_last_sync";
    private static final String DEFAULT_WEBDAV_URL = "https://dav.jianguoyun.com/dav/";
    private static final String KEY_LLM_ENDPOINT = "llm_endpoint";
    private static final String KEY_LLM_MODEL = "llm_model";
    private static final String KEY_LLM_KEY = "llm_api_key";
    private static final String DEFAULT_LLM_ENDPOINT = "https://api.deepseek.com/chat/completions";
    private static final String DEFAULT_LLM_MODEL = "deepseek-chat";

    @PluginMethod
    public void getLlmConfig(PluginCall call) {
        try {
            SharedPreferences sp = getContext().getSharedPreferences(VAULT_PREFS, Context.MODE_PRIVATE);
            JSObject ret = new JSObject();
            ret.put("endpoint", sp.getString(KEY_LLM_ENDPOINT, DEFAULT_LLM_ENDPOINT));
            ret.put("model", sp.getString(KEY_LLM_MODEL, DEFAULT_LLM_MODEL));
            ret.put("apiKey", sp.getString(KEY_LLM_KEY, ""));
            call.resolve(ret);
        } catch (Throwable t) {
            JSObject ret = new JSObject();
            ret.put("endpoint", DEFAULT_LLM_ENDPOINT);
            ret.put("model", DEFAULT_LLM_MODEL);
            ret.put("apiKey", "");
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void saveLlmConfig(PluginCall call) {
        try {
            String endpoint = call.getString("endpoint", DEFAULT_LLM_ENDPOINT);
            String model = call.getString("model", DEFAULT_LLM_MODEL);
            String apiKey = call.getString("apiKey", "");
            if (endpoint == null || endpoint.trim().isEmpty()) endpoint = DEFAULT_LLM_ENDPOINT;
            if (model == null || model.trim().isEmpty()) model = DEFAULT_LLM_MODEL;

            SharedPreferences sp = getContext().getSharedPreferences(VAULT_PREFS, Context.MODE_PRIVATE);
            sp.edit()
                    .putString(KEY_LLM_ENDPOINT, endpoint.trim())
                    .putString(KEY_LLM_MODEL, model.trim())
                    .putString(KEY_LLM_KEY, apiKey != null ? apiKey.trim() : "")
                    .apply();

            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Throwable t) {
            JSObject ret = new JSObject();
            ret.put("ok", false);
            ret.put("message", t.getMessage());
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void callLlmAgent(PluginCall call) {
        bgExecutor.execute(() -> {
            JSObject ret = new JSObject();
            java.net.HttpURLConnection conn = null;
            try {
                SharedPreferences sp = getContext().getSharedPreferences(VAULT_PREFS, Context.MODE_PRIVATE);
                String endpoint = call.getString("endpoint", sp.getString(KEY_LLM_ENDPOINT, DEFAULT_LLM_ENDPOINT));
                String model = call.getString("model", sp.getString(KEY_LLM_MODEL, DEFAULT_LLM_MODEL));
                String apiKey = call.getString("apiKey", sp.getString(KEY_LLM_KEY, ""));
                String systemPrompt = call.getString("systemPrompt", "你是小满生活智能助手。");
                String userPrompt = call.getString("userPrompt", "");

                if (apiKey == null || apiKey.trim().isEmpty()) {
                    ret.put("ok", false);
                    ret.put("message", "未配置 DeepSeek API Key");
                    call.resolve(ret);
                    return;
                }
                if (endpoint == null || endpoint.trim().isEmpty()) endpoint = DEFAULT_LLM_ENDPOINT;
                if (model == null || model.trim().isEmpty()) model = DEFAULT_LLM_MODEL;

                org.json.JSONObject bodyObj = new org.json.JSONObject();
                bodyObj.put("model", model.trim());
                bodyObj.put("temperature", 0.2);
                org.json.JSONArray msgs = new org.json.JSONArray();
                org.json.JSONObject sysMsg = new org.json.JSONObject();
                sysMsg.put("role", "system");
                sysMsg.put("content", systemPrompt);
                org.json.JSONObject usrMsg = new org.json.JSONObject();
                usrMsg.put("role", "user");
                usrMsg.put("content", userPrompt);
                msgs.put(sysMsg);
                msgs.put(usrMsg);
                bodyObj.put("messages", msgs);

                java.net.URL url = new java.net.URL(endpoint.trim());
                conn = (java.net.HttpURLConnection) url.openConnection();
                conn.setRequestMethod("POST");
                conn.setDoOutput(true);
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(30000);
                conn.setRequestProperty("Authorization", "Bearer " + apiKey.trim());
                conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");

                byte[] payload = bodyObj.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8);
                try (java.io.OutputStream os = conn.getOutputStream()) {
                    os.write(payload);
                    os.flush();
                }

                int code = conn.getResponseCode();
                java.io.InputStream is = (code >= 200 && code < 300) ? conn.getInputStream() : conn.getErrorStream();
                java.io.ByteArrayOutputStream baos = new java.io.ByteArrayOutputStream();
                if (is != null) {
                    byte[] buf = new byte[4096];
                    int n;
                    while ((n = is.read(buf)) != -1) {
                        baos.write(buf, 0, n);
                    }
                    is.close();
                }
                String respStr = new String(baos.toByteArray(), java.nio.charset.StandardCharsets.UTF_8);

                if (code < 200 || code >= 300) {
                    ret.put("ok", false);
                    ret.put("message", "AI 接口返回错误 HTTP " + code + (code == 401 ? "（API Key 无效）" : ""));
                    call.resolve(ret);
                    return;
                }

                org.json.JSONObject respJson = new org.json.JSONObject(respStr);
                String content = respJson.getJSONArray("choices")
                        .getJSONObject(0)
                        .getJSONObject("message")
                        .getString("content");
                ret.put("ok", true);
                ret.put("content", content);
                call.resolve(ret);
            } catch (Throwable t) {
                ret.put("ok", false);
                ret.put("message", "AI 请求异常：" + (t.getMessage() != null ? t.getMessage() : "超时"));
                call.resolve(ret);
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    @PluginMethod
    public void getWebDavConfig(PluginCall call) {
        try {
            SharedPreferences sp = getContext().getSharedPreferences(VAULT_PREFS, Context.MODE_PRIVATE);
            JSObject ret = new JSObject();
            ret.put("url", sp.getString(KEY_WEBDAV_URL, DEFAULT_WEBDAV_URL));
            ret.put("username", sp.getString(KEY_WEBDAV_USER, ""));
            ret.put("password", sp.getString(KEY_WEBDAV_PASS, ""));
            ret.put("autoSync", sp.getBoolean(KEY_WEBDAV_AUTO, true));
            ret.put("lastSyncAt", sp.getString(KEY_WEBDAV_LAST_SYNC, ""));
            call.resolve(ret);
        } catch (Throwable t) {
            JSObject ret = new JSObject();
            ret.put("url", DEFAULT_WEBDAV_URL);
            ret.put("username", "");
            ret.put("password", "");
            ret.put("autoSync", true);
            ret.put("lastSyncAt", "");
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void saveWebDavConfig(PluginCall call) {
        try {
            String url = call.getString("url", DEFAULT_WEBDAV_URL);
            if (url == null || url.trim().isEmpty()) url = DEFAULT_WEBDAV_URL;
            String username = call.getString("username", "");
            String password = call.getString("password", "");
            boolean autoSync = Boolean.TRUE.equals(call.getBoolean("autoSync", true));

            SharedPreferences sp = getContext().getSharedPreferences(VAULT_PREFS, Context.MODE_PRIVATE);
            sp.edit()
                    .putString(KEY_WEBDAV_URL, url.trim())
                    .putString(KEY_WEBDAV_USER, username != null ? username.trim() : "")
                    .putString(KEY_WEBDAV_PASS, password != null ? password.trim() : "")
                    .putBoolean(KEY_WEBDAV_AUTO, autoSync)
                    .apply();

            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Throwable t) {
            JSObject ret = new JSObject();
            ret.put("ok", false);
            ret.put("message", t.getMessage());
            call.resolve(ret);
        }
    }

    private String normalizeWebDavBase(String rawUrl) {
        String base = (rawUrl == null || rawUrl.trim().isEmpty()) ? DEFAULT_WEBDAV_URL : rawUrl.trim();
        while (base.endsWith("/")) {
            base = base.substring(0, base.length() - 1);
        }
        return base;
    }

    private String basicAuthHeader(String user, String pass) throws Exception {
        String token = user + ":" + pass;
        String encoded = android.util.Base64.encodeToString(
                token.getBytes(java.nio.charset.StandardCharsets.UTF_8),
                android.util.Base64.NO_WRAP
        );
        return "Basic " + encoded;
    }

    private int executeMkcol(String dirUrl, String authHeader) throws Exception {
        java.net.URL url = new java.net.URL(dirUrl);
        java.net.HttpURLConnection conn = (java.net.HttpURLConnection) url.openConnection();
        conn.setRequestMethod("MKCOL");
        conn.setConnectTimeout(12000);
        conn.setReadTimeout(12000);
        conn.setRequestProperty("Authorization", authHeader);
        conn.setRequestProperty("User-Agent", "XiaoManLife-Android/2.1.3");
        int code = conn.getResponseCode();
        conn.disconnect();
        return code;
    }

    @PluginMethod
    public void webDavSync(PluginCall call) {
        bgExecutor.execute(() -> {
            JSObject ret = new JSObject();
            try {
                SharedPreferences sp = getContext().getSharedPreferences(VAULT_PREFS, Context.MODE_PRIVATE);
                String mode = call.getString("mode", "test");
                String rawUrl = call.getString("url", sp.getString(KEY_WEBDAV_URL, DEFAULT_WEBDAV_URL));
                String user = call.getString("username", sp.getString(KEY_WEBDAV_USER, ""));
                String pass = call.getString("password", sp.getString(KEY_WEBDAV_PASS, ""));
                if (user == null) user = "";
                if (pass == null) pass = "";
                user = user.trim();
                pass = pass.trim();

                if (user.isEmpty() || pass.isEmpty()) {
                    ret.put("ok", false);
                    ret.put("message", "请先填写坚果云账号和应用密码");
                    call.resolve(ret);
                    return;
                }

                String baseUrl = normalizeWebDavBase(rawUrl);
                String dirUrl = baseUrl + "/XiaoManLife";
                String fileUrl = dirUrl + "/xiaoman-backup.json";
                String auth = basicAuthHeader(user, pass);

                int mkCode = executeMkcol(dirUrl, auth);
                if (mkCode == 401) {
                    ret.put("ok", false);
                    ret.put("message", "账号或应用密码错误（请在坚果云网页版安全选项中生成第三方应用密码）");
                    call.resolve(ret);
                    return;
                }
                if (mkCode != 200 && mkCode != 201 && mkCode != 204 && mkCode != 405 && mkCode != 301 && mkCode != 302) {
                    ret.put("ok", false);
                    ret.put("message", "连接 WebDAV 目录失败（HTTP " + mkCode + "）");
                    call.resolve(ret);
                    return;
                }

                if ("test".equals(mode)) {
                    sp.edit()
                            .putString(KEY_WEBDAV_URL, baseUrl + "/")
                            .putString(KEY_WEBDAV_USER, user)
                            .putString(KEY_WEBDAV_PASS, pass)
                            .apply();
                    ret.put("ok", true);
                    ret.put("message", "连接成功！已绑定云端同步目录 /XiaoManLife");
                    call.resolve(ret);
                    return;
                }

                if ("upload".equals(mode)) {
                    String json = call.getString("json", sp.getString(KEY_VAULT_JSON, ""));
                    if (json == null || json.trim().isEmpty()) {
                        ret.put("ok", false);
                        ret.put("message", "本地暂无数据可上传");
                        call.resolve(ret);
                        return;
                    }
                    byte[] payload = json.getBytes(java.nio.charset.StandardCharsets.UTF_8);
                    java.net.URL u = new java.net.URL(fileUrl);
                    java.net.HttpURLConnection conn = (java.net.HttpURLConnection) u.openConnection();
                    conn.setRequestMethod("PUT");
                    conn.setDoOutput(true);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(20000);
                    conn.setRequestProperty("Authorization", auth);
                    conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                    conn.setRequestProperty("User-Agent", "XiaoManLife-Android/2.1.3");
                    try (java.io.OutputStream os = conn.getOutputStream()) {
                        os.write(payload);
                        os.flush();
                    }
                    int code = conn.getResponseCode();
                    conn.disconnect();
                    if (code >= 200 && code < 300) {
                        String nowStr = new java.text.SimpleDateFormat("yyyy-MM-dd HH:mm:ss", java.util.Locale.CHINA)
                                .format(new java.util.Date());
                        sp.edit().putString(KEY_WEBDAV_LAST_SYNC, nowStr).apply();
                        ret.put("ok", true);
                        ret.put("lastSyncAt", nowStr);
                        ret.put("message", "已加密上传至坚果云（" + nowStr + "）");
                    } else if (code == 401) {
                        ret.put("ok", false);
                        ret.put("message", "云端认证失败（401），请检查应用密码");
                    } else {
                        ret.put("ok", false);
                        ret.put("message", "上传失败（HTTP " + code + "）");
                    }
                    call.resolve(ret);
                    return;
                }

                if ("download".equals(mode)) {
                    java.net.URL u = new java.net.URL(fileUrl);
                    java.net.HttpURLConnection conn = (java.net.HttpURLConnection) u.openConnection();
                    conn.setRequestMethod("GET");
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(20000);
                    conn.setRequestProperty("Authorization", auth);
                    conn.setRequestProperty("User-Agent", "XiaoManLife-Android/2.1.3");
                    int code = conn.getResponseCode();
                    if (code == 404) {
                        conn.disconnect();
                        ret.put("ok", false);
                        ret.put("message", "云端暂无备份文件，请先点击“立即备份到云端”");
                        call.resolve(ret);
                        return;
                    }
                    if (code < 200 || code >= 300) {
                        conn.disconnect();
                        ret.put("ok", false);
                        ret.put("message", "下载失败（HTTP " + code + "）");
                        call.resolve(ret);
                        return;
                    }
                    java.io.ByteArrayOutputStream baos = new java.io.ByteArrayOutputStream();
                    try (java.io.InputStream is = conn.getInputStream()) {
                        byte[] buf = new byte[4096];
                        int n;
                        while ((n = is.read(buf)) != -1) {
                            baos.write(buf, 0, n);
                        }
                    }
                    conn.disconnect();
                    String body = new String(baos.toByteArray(), java.nio.charset.StandardCharsets.UTF_8);
                    String nowStr = new java.text.SimpleDateFormat("yyyy-MM-dd HH:mm:ss", java.util.Locale.CHINA)
                            .format(new java.util.Date());
                    sp.edit().putString(KEY_WEBDAV_LAST_SYNC, nowStr).apply();
                    ret.put("ok", true);
                    ret.put("json", body);
                    ret.put("lastSyncAt", nowStr);
                    ret.put("message", "已拉取云端备份");
                    call.resolve(ret);
                    return;
                }

                ret.put("ok", false);
                ret.put("message", "未知同步模式");
                call.resolve(ret);
            } catch (Throwable t) {
                ret.put("ok", false);
                ret.put("message", "网络或服务器异常：" + (t.getMessage() != null ? t.getMessage() : "连接超时"));
                call.resolve(ret);
            }
        });
    }

    @PluginMethod
    public void saveNativeVault(PluginCall call) {
        try {
            String json = call.getString("json", "");
            if (json != null && !json.isEmpty()) {
                SharedPreferences sp = getContext().getSharedPreferences(VAULT_PREFS, Context.MODE_PRIVATE);
                sp.edit().putString(KEY_VAULT_JSON, json).apply();
            }
            call.resolve();
        } catch (Throwable t) {
            call.resolve();
        }
    }

    @PluginMethod
    public void loadNativeVault(PluginCall call) {
        try {
            SharedPreferences sp = getContext().getSharedPreferences(VAULT_PREFS, Context.MODE_PRIVATE);
            String json = sp.getString(KEY_VAULT_JSON, "");
            JSObject ret = new JSObject();
            ret.put("json", json != null ? json : "");
            call.resolve(ret);
        } catch (Throwable t) {
            JSObject ret = new JSObject();
            ret.put("json", "");
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void stopActiveAlarm(PluginCall call) {
        try {
            Context ctx = getContext();
            AlarmSoundService.forceStop(ctx);
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                // 仅清除响铃弹窗通知，保留常驻守护通知 39999
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    for (android.service.notification.StatusBarNotification sbn : nm.getActiveNotifications()) {
                        if (sbn.getId() != 39999) {
                            nm.cancel(sbn.getId());
                        }
                    }
                }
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
        bgExecutor.execute(() -> {
            try {
                Context ctx = getContext();
                org.json.JSONArray arr = new org.json.JSONArray();
                java.util.Set<String> seen = new java.util.HashSet<>();
                int[] types = new int[]{
                        RingtoneManager.TYPE_ALARM,
                        RingtoneManager.TYPE_RINGTONE,
                        RingtoneManager.TYPE_NOTIFICATION
                };

                for (int type : types) {
                    RingtoneManager rm = new RingtoneManager(ctx);
                    rm.setType(type);
                    android.database.Cursor cursor = null;
                    try {
                        cursor = rm.getCursor();
                        if (cursor != null) {
                            while (cursor.moveToNext()) {
                                String title = cursor.getString(RingtoneManager.TITLE_COLUMN_INDEX);
                                Uri uri = rm.getRingtoneUri(cursor.getPosition());
                                if (uri != null && !seen.contains(uri.toString())) {
                                    seen.add(uri.toString());
                                    org.json.JSONObject item = new org.json.JSONObject();
                                    item.put("name", title != null ? title : "系统铃声");
                                    item.put("uri", uri.toString());
                                    arr.put(item);
                                }
                                if (arr.length() >= 45) break;
                            }
                        }
                    } catch (Throwable ignored) {
                    } finally {
                        if (cursor != null) {
                            try {
                                cursor.close();
                            } catch (Throwable ignored) {
                            }
                        }
                    }
                    if (arr.length() >= 45) break;
                }

                JSObject ret = new JSObject();
                ret.put("items", new com.getcapacitor.JSArray(arr.toString()));
                call.resolve(ret);
            } catch (Throwable t) {
                JSObject ret = new JSObject();
                ret.put("items", new com.getcapacitor.JSArray());
                call.resolve(ret);
            }
        });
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
            previewPlayer.setOnPreparedListener(mp -> {
                try {
                    mp.start();
                } catch (Throwable ignored) {
                }
            });
            previewPlayer.setOnErrorListener((mp, what, extra) -> {
                stopPreviewInternal();
                return true;
            });
            previewPlayer.prepareAsync();
            call.resolve();
        } catch (Throwable t) {
            stopPreviewInternal();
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
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("audio/*");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
            startActivityForResult(call, intent, "handleRingtoneResult");
        } catch (Throwable t) {
            call.reject("无法打开音频文件选择器: " + t.getMessage());
        }
    }

    @ActivityCallback
    private void handleRingtoneResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        try {
            if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
                call.reject("cancelled");
                return;
            }
            Uri uri = result.getData().getData();
            Context ctx = getContext();
            try {
                ctx.getContentResolver().takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
            } catch (Throwable ignored) {
            }

            String name = "自定义音频";
            try (android.database.Cursor c = ctx.getContentResolver().query(uri, null, null, null, null)) {
                if (c != null && c.moveToFirst()) {
                    int idx = c.getColumnIndex(android.provider.OpenableColumns.DISPLAY_NAME);
                    if (idx >= 0) {
                        String disp = c.getString(idx);
                        if (disp != null && !disp.isEmpty()) {
                            name = disp.replaceFirst("\\.[^.]+$", "");
                        }
                    }
                }
            } catch (Throwable ignored) {
            }

            SharedPreferences sp = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            sp.edit().putString(KEY_RINGTONE_URI, uri.toString()).putString(KEY_RINGTONE_NAME, name).apply();

            JSObject ret = new JSObject();
            ret.put("uri", uri.toString());
            ret.put("name", name);
            call.resolve(ret);
        } catch (Throwable t) {
            call.reject("读取音频失败: " + t.getMessage());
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

    private static final String[] RINGTONE_TASK_TYPES = new String[]{
            "wakeup", "sleep", "breakfast", "lunch", "dinner",
            "delivery", "resale", "grocery", "chores", "bill", "meal", "general"
    };

    @PluginMethod
    public void getCategoryRingtones(PluginCall call) {
        try {
            SharedPreferences sp = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            JSObject map = new JSObject();
            for (String t : RINGTONE_TASK_TYPES) {
                String uri = sp.getString("ringtone_uri_" + t, "");
                String name = sp.getString("ringtone_name_" + t, "");
                if (uri != null && !uri.isEmpty()) {
                    JSObject item = new JSObject();
                    item.put("uri", uri);
                    item.put("name", (name != null && !name.isEmpty()) ? name : "专属铃声");
                    map.put(t, item);
                }
            }
            JSObject ret = new JSObject();
            ret.put("items", map);
            call.resolve(ret);
        } catch (Throwable t) {
            JSObject ret = new JSObject();
            ret.put("items", new JSObject());
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void setCategoryRingtone(PluginCall call) {
        try {
            String taskType = call.getString("taskType", "general");
            String uri = call.getString("uri", "");
            String name = call.getString("name", "");
            if (taskType == null || taskType.trim().isEmpty()) taskType = "general";
            SharedPreferences sp = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            SharedPreferences.Editor ed = sp.edit();
            if (uri == null || uri.trim().isEmpty()) {
                ed.remove("ringtone_uri_" + taskType.trim());
                ed.remove("ringtone_name_" + taskType.trim());
            } else {
                ed.putString("ringtone_uri_" + taskType.trim(), uri.trim());
                ed.putString("ringtone_name_" + taskType.trim(), (name != null && !name.isEmpty()) ? name.trim() : "专属铃声");
            }
            ed.apply();
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Throwable t) {
            JSObject ret = new JSObject();
            ret.put("ok", false);
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void scheduleNativeAlarm(PluginCall call) {
        try {
            Integer idObj = call.getInt("id", 1);
            int id = idObj != null ? idObj : 1;
            String title = call.getString("title", "日程提醒");
            String taskType = call.getString("taskType", "general");
            Long triggerObj = call.getLong("triggerAtMs", System.currentTimeMillis() + 5000L);
            long triggerAtMs = triggerObj != null ? triggerObj : (System.currentTimeMillis() + 5000L);

            boolean usedExact = AlarmStore.scheduleAndSave(getContext(), id, title, triggerAtMs, taskType);

            JSObject ret = new JSObject();
            ret.put("scheduled", true);
            ret.put("exact", usedExact);
            call.resolve(ret);
        } catch (Throwable t) {
            call.reject("闹钟调度异常: " + t.getMessage());
        }
    }

    @PluginMethod
    public void openExternalUrl(PluginCall call) {
        String url = call.getString("url", "");
        if (url == null || url.trim().isEmpty()) {
            call.reject("URL 不能为空");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url.trim()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Throwable t) {
            call.reject("无法打开浏览器: " + t.getMessage());
        }
    }

    @PluginMethod
    public void checkRemoteVersion(PluginCall call) {
        String urlStr = call.getString("url", "");
        if (urlStr == null || urlStr.trim().isEmpty()) {
            JSObject ret = new JSObject();
            ret.put("ok", false);
            ret.put("status", 0);
            ret.put("message", "无效的版本检查地址");
            call.resolve(ret);
            return;
        }
        bgExecutor.execute(() -> {
            JSObject ret = new JSObject();
            java.net.HttpURLConnection conn = null;
            try {
                java.net.URL u = new java.net.URL(urlStr.trim());
                conn = (java.net.HttpURLConnection) u.openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(10000);
                conn.setReadTimeout(10000);
                conn.setRequestProperty("Accept", "application/json");
                conn.setRequestProperty("User-Agent", "XiaoManLife-Android/2.1.4");
                int code = conn.getResponseCode();
                ret.put("status", code);
                if (code >= 200 && code < 300) {
                    java.io.ByteArrayOutputStream baos = new java.io.ByteArrayOutputStream();
                    try (java.io.InputStream is = conn.getInputStream()) {
                        byte[] buf = new byte[4096];
                        int n;
                        while ((n = is.read(buf)) != -1) {
                            baos.write(buf, 0, n);
                        }
                    }
                    ret.put("ok", true);
                    ret.put("body", new String(baos.toByteArray(), java.nio.charset.StandardCharsets.UTF_8));
                } else {
                    ret.put("ok", false);
                    ret.put("message", "HTTP " + code);
                }
            } catch (Throwable t) {
                ret.put("ok", false);
                ret.put("status", 0);
                ret.put("message", t.getMessage() != null ? t.getMessage() : "网络请求失败");
            } finally {
                if (conn != null) conn.disconnect();
            }
            call.resolve(ret);
        });
    }

    private boolean isValidApkFile(java.io.File f) {
        if (f == null || !f.exists() || f.length() < 1024 * 1024) return false;
        byte[] magic = new byte[2];
        try (java.io.FileInputStream fis = new java.io.FileInputStream(f)) {
            return fis.read(magic) == 2 && magic[0] == 0x50 && magic[1] == 0x4B;
        } catch (Throwable ignored) {
            return false;
        }
    }

    private void updateDownloadNotification(Context ctx, int percent, boolean done, java.io.File apkFile) {
        try {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            String chId = "lifeledger_update_dl";
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                android.app.NotificationChannel ch = new android.app.NotificationChannel(
                        chId, "应用更新下载", NotificationManager.IMPORTANCE_LOW
                );
                ch.setSound(null, null);
                nm.createNotificationChannel(ch);
            }
            android.app.Notification.Builder nb = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new android.app.Notification.Builder(ctx, chId)
                    : new android.app.Notification.Builder(ctx);
            nb.setSmallIcon(android.R.drawable.stat_sys_download);
            if (done && apkFile != null && apkFile.exists()) {
                Uri contentUri = androidx.core.content.FileProvider.getUriForFile(
                        ctx, ctx.getPackageName() + ".fileprovider", apkFile
                );
                Intent installIntent = new Intent(Intent.ACTION_VIEW);
                installIntent.setDataAndType(contentUri, "application/vnd.android.package-archive");
                installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                PendingIntent pi = PendingIntent.getActivity(ctx, 39998, installIntent, pendingFlags());
                nb.setSmallIcon(android.R.drawable.stat_sys_download_done)
                        .setContentTitle("小满生活新版已下载完成")
                        .setContentText("点击立即覆盖安装更新")
                        .setProgress(0, 0, false)
                        .setAutoCancel(true)
                        .setContentIntent(pi);
            } else {
                nb.setContentTitle("正在下载小满生活更新")
                        .setContentText(percent > 0 ? ("已下载 " + percent + "%") : "正在连接加速节点…")
                        .setProgress(100, Math.max(0, percent), percent <= 0)
                        .setOngoing(true);
            }
            nm.notify(39998, nb.build());
        } catch (Throwable ignored) {
        }
    }

    private void launchApkInstaller(Context ctx, java.io.File outFile, PluginCall call) {
        JSObject ret = new JSObject();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !ctx.getPackageManager().canRequestPackageInstalls()) {
            try {
                Intent permIntent = new Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + ctx.getPackageName())
                );
                permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(permIntent);
            } catch (Throwable ignored) {
            }
            ret.put("ok", false);
            ret.put("needInstallPerm", true);
            ret.put("message", "安装包已保存！请开启“允许安装未知应用”后返回点击「安装已下载的安装包」");
            call.resolve(ret);
            return;
        }
        Uri contentUri = androidx.core.content.FileProvider.getUriForFile(
                ctx, ctx.getPackageName() + ".fileprovider", outFile
        );
        Intent installIntent = new Intent(Intent.ACTION_VIEW);
        installIntent.setDataAndType(contentUri, "application/vnd.android.package-archive");
        installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
        ctx.startActivity(installIntent);
        ret.put("ok", true);
        ret.put("message", "已打开系统安装界面，请点击“更新”");
        call.resolve(ret);
    }

    @PluginMethod
    public void getCachedUpdateApk(PluginCall call) {
        try {
            Context ctx = getContext();
            java.io.File outFile = new java.io.File(ctx.getCacheDir(), "life-ledger-update.apk");
            boolean exists = isValidApkFile(outFile);
            JSObject ret = new JSObject();
            ret.put("exists", exists);
            ret.put("sizeBytes", exists ? outFile.length() : 0L);
            ret.put(
                    "updatedAt",
                    exists
                            ? new java.text.SimpleDateFormat("MM-dd HH:mm", java.util.Locale.CHINA)
                                    .format(new java.util.Date(outFile.lastModified()))
                            : ""
            );
            call.resolve(ret);
        } catch (Throwable t) {
            JSObject ret = new JSObject();
            ret.put("exists", false);
            ret.put("sizeBytes", 0L);
            ret.put("updatedAt", "");
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void installCachedApk(PluginCall call) {
        try {
            Context ctx = getContext();
            java.io.File outFile = new java.io.File(ctx.getCacheDir(), "life-ledger-update.apk");
            if (!isValidApkFile(outFile)) {
                JSObject ret = new JSObject();
                ret.put("ok", false);
                ret.put("message", "未找到完整的已下载安装包，请重新下载");
                call.resolve(ret);
                return;
            }
            launchApkInstaller(ctx, outFile, call);
        } catch (Throwable t) {
            JSObject ret = new JSObject();
            ret.put("ok", false);
            ret.put("message", "拉起安装器失败：" + (t.getMessage() != null ? t.getMessage() : "未知错误"));
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void downloadAndInstallApk(PluginCall call) {
        String apkUrl = call.getString("url", "");
        if (apkUrl == null || apkUrl.trim().isEmpty()) {
            JSObject ret = new JSObject();
            ret.put("ok", false);
            ret.put("message", "下载地址为空");
            call.resolve(ret);
            return;
        }
        bgExecutor.execute(() -> {
            JSObject ret = new JSObject();
            try {
                Context ctx = getContext();
                java.io.File outFile = new java.io.File(ctx.getCacheDir(), "life-ledger-update.apk");
                String rawUrl = apkUrl.trim();
                java.util.List<String> candidates = new java.util.ArrayList<>();
                if (rawUrl.startsWith("https://github.com/")) {
                    candidates.add("https://gh-proxy.com/" + rawUrl);
                    candidates.add("https://mirror.ghproxy.com/" + rawUrl);
                    candidates.add("https://ghfast.top/" + rawUrl);
                }
                candidates.add(rawUrl);

                boolean downloadedOk = false;
                int lastCode = 0;

                for (String candUrl : candidates) {
                    if (outFile.exists()) {
                        //noinspection ResultOfMethodCallIgnored
                        outFile.delete();
                    }
                    java.net.HttpURLConnection conn = null;
                    try {
                        String currentUrl = candUrl;
                        int code = 0;
                        for (int hop = 0; hop < 6; hop++) {
                            java.net.URL u = new java.net.URL(currentUrl);
                            conn = (java.net.HttpURLConnection) u.openConnection();
                            conn.setInstanceFollowRedirects(false);
                            conn.setConnectTimeout(12000);
                            conn.setReadTimeout(45000);
                            conn.setRequestProperty("User-Agent", "XiaoManLife-Android/2.4.1");
                            code = conn.getResponseCode();
                            if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                                String loc = conn.getHeaderField("Location");
                                conn.disconnect();
                                if (loc == null || loc.isEmpty()) break;
                                currentUrl = loc;
                                continue;
                            }
                            break;
                        }
                        lastCode = code;
                        if (conn == null || code < 200 || code >= 300) {
                            if (conn != null) conn.disconnect();
                            continue;
                        }
                        long totalBytes = conn.getContentLengthLong();
                        long downloadedBytes = 0L;
                        long lastNotifyTs = 0L;
                        int lastPct = -1;
                        updateDownloadNotification(ctx, 0, false, null);

                        try (java.io.InputStream is = conn.getInputStream();
                             java.io.FileOutputStream fos = new java.io.FileOutputStream(outFile)) {
                            byte[] buf = new byte[8192];
                            int n;
                            while ((n = is.read(buf)) != -1) {
                                fos.write(buf, 0, n);
                                downloadedBytes += n;
                                int pct = totalBytes > 0 ? (int) Math.min(99, (downloadedBytes * 100L) / totalBytes) : 0;
                                long nowTs = System.currentTimeMillis();
                                if (nowTs - lastNotifyTs >= 250 || (pct - lastPct >= 2)) {
                                    lastNotifyTs = nowTs;
                                    lastPct = pct;
                                    JSObject prog = new JSObject();
                                    prog.put("percent", pct);
                                    prog.put("downloadedBytes", downloadedBytes);
                                    prog.put("totalBytes", totalBytes);
                                    prog.put("status", "downloading");
                                    notifyListeners("apkDownloadProgress", prog);
                                    updateDownloadNotification(ctx, pct, false, null);
                                }
                            }
                            fos.flush();
                        }
                        conn.disconnect();

                        if (isValidApkFile(outFile)) {
                            downloadedOk = true;
                            break;
                        }
                    } catch (Throwable ignored) {
                        if (conn != null) {
                            try {
                                conn.disconnect();
                            } catch (Throwable ignored2) {
                            }
                        }
                    }
                }

                if (!downloadedOk) {
                    JSObject failProg = new JSObject();
                    failProg.put("percent", 0);
                    failProg.put("downloadedBytes", 0L);
                    failProg.put("totalBytes", 0L);
                    failProg.put("status", "failed");
                    notifyListeners("apkDownloadProgress", failProg);
                    try {
                        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
                        if (nm != null) nm.cancel(39998);
                    } catch (Throwable ignored) {
                    }
                    try {
                        Intent browserIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(rawUrl));
                        browserIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        ctx.startActivity(browserIntent);
                    } catch (Throwable ignored) {
                    }
                    ret.put("ok", false);
                    ret.put("fallbackBrowser", true);
                    ret.put("message", "直连与镜像均超时（HTTP " + lastCode + "），已自动打开系统浏览器下载");
                    call.resolve(ret);
                    return;
                }

                JSObject doneProg = new JSObject();
                doneProg.put("percent", 100);
                doneProg.put("downloadedBytes", outFile.length());
                doneProg.put("totalBytes", outFile.length());
                doneProg.put("status", "done");
                notifyListeners("apkDownloadProgress", doneProg);
                updateDownloadNotification(ctx, 100, true, outFile);

                launchApkInstaller(ctx, outFile, call);
            } catch (Throwable t) {
                ret.put("ok", false);
                ret.put("message", "下载更新失败：" + (t.getMessage() != null ? t.getMessage() : "未知错误"));
                call.resolve(ret);
            }
        });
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

    @PluginMethod
    public void pruneNativeAlarms(PluginCall call) {
        try {
            com.getcapacitor.JSArray arr = call.getArray("keepIds");
            java.util.Set<Integer> keepSet = new java.util.HashSet<>();
            if (arr != null) {
                for (int i = 0; i < arr.length(); i++) {
                    try {
                        keepSet.add(arr.getInt(i));
                    } catch (Throwable ignored) {
                    }
                }
            }
            int removed = AlarmStore.cancelOrphans(getContext(), keepSet);
            JSObject ret = new JSObject();
            ret.put("removed", removed);
            call.resolve(ret);
        } catch (Throwable t) {
            JSObject ret = new JSObject();
            ret.put("removed", 0);
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void fetchWebPageText(PluginCall call) {
        String urlStr = call.getString("url", "");
        if (urlStr == null || (!urlStr.trim().startsWith("http://") && !urlStr.trim().startsWith("https://"))) {
            JSObject ret = new JSObject();
            ret.put("ok", false);
            ret.put("message", "请输入有效的 http/https 链接");
            call.resolve(ret);
            return;
        }
        bgExecutor.execute(() -> {
            JSObject ret = new JSObject();
            java.net.HttpURLConnection conn = null;
            try {
                java.net.URL u = new java.net.URL(urlStr.trim());
                conn = (java.net.HttpURLConnection) u.openConnection();
                conn.setRequestMethod("GET");
                conn.setInstanceFollowRedirects(true);
                conn.setConnectTimeout(12000);
                conn.setReadTimeout(12000);
                conn.setRequestProperty(
                        "User-Agent",
                        "Mozilla/5.0 (Linux; Android 13; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36"
                );
                int code = conn.getResponseCode();
                if (code < 200 || code >= 300) {
                    ret.put("ok", false);
                    ret.put("message", "页面访问失败（HTTP " + code + "）");
                    call.resolve(ret);
                    return;
                }
                java.io.ByteArrayOutputStream baos = new java.io.ByteArrayOutputStream();
                try (java.io.InputStream is = conn.getInputStream()) {
                    byte[] buf = new byte[4096];
                    int n;
                    int total = 0;
                    while ((n = is.read(buf)) != -1 && total < 204800) {
                        baos.write(buf, 0, n);
                        total += n;
                    }
                }
                String html = new String(baos.toByteArray(), java.nio.charset.StandardCharsets.UTF_8);
                String title = "";
                java.util.regex.Matcher tm = java.util.regex.Pattern
                        .compile("(?is)<title[^>]*>(.*?)</title>")
                        .matcher(html);
                if (tm.find()) {
                    title = tm.group(1).replaceAll("\\s+", " ").trim();
                }
                String clean = html
                        .replaceAll("(?is)<script[^>]*>.*?</script>", " ")
                        .replaceAll("(?is)<style[^>]*>.*?</style>", " ")
                        .replaceAll("(?is)<[^>]+>", "\n")
                        .replace("&nbsp;", " ")
                        .replaceAll("[ \\t\\x0B\\f\\r]+", " ")
                        .replaceAll("\\n{2,}", "\n")
                        .trim();
                if (clean.length() > 4500) {
                    clean = clean.substring(0, 4500);
                }
                ret.put("ok", true);
                ret.put("title", title);
                ret.put("text", clean);
                call.resolve(ret);
            } catch (Throwable t) {
                ret.put("ok", false);
                ret.put("message", "抓取网页失败：" + (t.getMessage() != null ? t.getMessage() : "超时"));
                call.resolve(ret);
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }
}
