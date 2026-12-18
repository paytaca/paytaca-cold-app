package com.paytaca.cold;

import android.app.Activity;
import android.app.UiModeManager;
import android.content.Context;
import android.os.Build;
import android.view.WindowManager;

import androidx.appcompat.app.AppCompatDelegate;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "ScreenSecurity")
public class ScreenSecurityPlugin extends Plugin {

    @PluginMethod
    public void setScreenProtected(PluginCall call) {
        Boolean enabled = call.getBoolean("enabled", false);
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity is not available");
            return;
        }

        activity.runOnUiThread(() -> {
            if (Boolean.TRUE.equals(enabled)) {
                activity.getWindow().setFlags(
                    WindowManager.LayoutParams.FLAG_SECURE,
                    WindowManager.LayoutParams.FLAG_SECURE
                );
            } else {
                activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
            }

            JSObject result = new JSObject();
            result.put("enabled", Boolean.TRUE.equals(enabled));
            result.put("supported", true);
            call.resolve(result);
        });
    }

    @PluginMethod
    public void setNightMode(PluginCall call) {
        String mode = call.getString("mode", "system");
        if (!"light".equals(mode) && !"dark".equals(mode) && !"system".equals(mode)) {
            call.reject("Invalid night mode");
            return;
        }

        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity is not available");
            return;
        }

        activity.runOnUiThread(() -> {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    UiModeManager uiModeManager =
                        (UiModeManager) activity.getSystemService(Context.UI_MODE_SERVICE);
                    if (uiModeManager == null) {
                        call.reject("Night mode service is not available");
                        return;
                    }
                    int nightMode = "dark".equals(mode)
                        ? UiModeManager.MODE_NIGHT_YES
                        : "light".equals(mode)
                            ? UiModeManager.MODE_NIGHT_NO
                            : UiModeManager.MODE_NIGHT_AUTO;
                    uiModeManager.setApplicationNightMode(nightMode);
                } else {
                    int nightMode = "dark".equals(mode)
                        ? AppCompatDelegate.MODE_NIGHT_YES
                        : "light".equals(mode)
                            ? AppCompatDelegate.MODE_NIGHT_NO
                            : AppCompatDelegate.MODE_NIGHT_FOLLOW_SYSTEM;
                    AppCompatDelegate.setDefaultNightMode(nightMode);
                }

                JSObject result = new JSObject();
                result.put("mode", mode);
                result.put("supported", true);
                call.resolve(result);
            } catch (Exception error) {
                call.reject("Unable to update night mode");
            }
        });
    }
}
