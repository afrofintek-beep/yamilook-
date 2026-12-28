package com.yamilook.app;

import android.app.NotificationManager;
import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "KosololaAlerts")
public class KosololaAlerts extends Plugin {
    static volatile boolean visible;
    static SharedPreferences settings(Context context) {
        return context.getSharedPreferences("kosolola_alerts", Context.MODE_PRIVATE);
    }

    // The server returns a random device row ID bound to the authenticated session.
    // Never persist the access token, FCM token, message content or caller here.
    @PluginMethod
    public void configure(PluginCall call) {
        synchronized (KosololaAlerts.class) {
            SharedPreferences prefs = settings(getContext());
            String device = call.getString("deviceId");
            boolean reset = device == null || !device.equals(prefs.getString("device", null));
            SharedPreferences.Editor editor = prefs.edit();
            if (reset) editor.clear();
            if (device != null) editor.putString("device", device)
                .putBoolean("messages", Boolean.TRUE.equals(call.getBoolean("messages", false)));
            if (!editor.commit()) { call.reject("Cannot save alert settings"); return; }
            if (reset) getContext().getSystemService(NotificationManager.class).cancelAll();
        }
        call.resolve();
    }

    @Override protected void handleOnResume() {
        synchronized (KosololaAlerts.class) {
            visible = true;
            getContext().getSystemService(NotificationManager.class).cancel("kosolola-call", 1);
        }
    }
    @Override protected void handleOnPause() { visible = false; }
}
