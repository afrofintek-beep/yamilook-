package com.yamilook.app;

import android.app.Activity;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "CallCapture")
public class CallCapturePlugin extends Plugin {
    private Activity.ScreenCaptureCallback callback;
    private boolean enabled;
    private boolean resumed;

    @PluginMethod
    public void setMonitoring(PluginCall call) {
        boolean requested = Boolean.TRUE.equals(call.getBoolean("enabled"));
        getActivity().runOnUiThread(() -> {
            enabled = requested;
            reconcile();
            JSObject result = new JSObject();
            result.put("active", callback != null);
            call.resolve(result);
        });
    }

    private void reconcile() {
        if (Build.VERSION.SDK_INT < 34) return;
        if (enabled && resumed && callback == null) {
            Activity.ScreenCaptureCallback next = () -> {
                if (!enabled || !resumed) return;
                JSObject event = new JSObject();
                event.put("kind", "screenshot");
                notifyListeners("capture", event);
            };
            try {
                getActivity().registerScreenCaptureCallback(getActivity().getMainExecutor(), next);
                callback = next;
            } catch (RuntimeException e) {
                callback = null;
            }
        } else if ((!enabled || !resumed) && callback != null) {
            getActivity().unregisterScreenCaptureCallback(callback);
            callback = null;
        }
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        resumed = true;
        reconcile();
    }

    @Override
    protected void handleOnPause() {
        resumed = false;
        reconcile();
        super.handleOnPause();
    }
}
