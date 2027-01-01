package com.lifeledger.alarm;

import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(NativeAlarmPlugin.class);
        super.onCreate(savedInstanceState);

        try {
            Window window = getWindow();
            window.setStatusBarColor(Color.parseColor("#F3F6FB"));
            window.setNavigationBarColor(Color.parseColor("#FFFFFF"));
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                View decor = window.getDecorView();
                int flags = decor.getSystemUiVisibility() | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                }
                decor.setSystemUiVisibility(flags);
            }
        } catch (Throwable ignored) {
        }

        try {
            WebView wv = getBridge() != null ? getBridge().getWebView() : null;
            if (wv != null) {
                wv.setVerticalScrollBarEnabled(false);
                wv.setHorizontalScrollBarEnabled(false);
                wv.setOverScrollMode(View.OVER_SCROLL_NEVER);
            }
        } catch (Throwable ignored) {
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        try {
            WebView wv = getBridge() != null ? getBridge().getWebView() : null;
            if (wv == null || isFinishing() || isDestroyed()) {
                super.onBackPressed();
                return;
            }
            wv.evaluateJavascript(
                    "(function(){var ev=new CustomEvent('androidBackPress',{cancelable:true});var notCanceled=window.dispatchEvent(ev);return notCanceled?'allow_exit':'handled';})()",
                    value -> {
                        if (value == null || value.contains("allow_exit")) {
                            runOnUiThread(() -> {
                                try {
                                    if (!isFinishing() && !isDestroyed()) {
                                        MainActivity.super.onBackPressed();
                                    }
                                } catch (Throwable ignored) {
                                }
                            });
                        }
                    }
            );
        } catch (Throwable ignored) {
            super.onBackPressed();
        }
    }
}
