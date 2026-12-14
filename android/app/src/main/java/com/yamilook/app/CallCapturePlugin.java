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

    @PluginMethod
    public void capabilities(PluginCall call) {
        JSObject result = new JSObject();
        result.put("screenshot", Build.VERSION.SDK_INT >= 34);
        call.resolve(result);
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        if (Build.VERSION.SDK_INT >= 34 && callback == null) {
            callback = () -> {
                JSObject event = new JSObject();
                event.put("kind", "screenshot");
                notifyListeners("capture", event);
            };
            try {
                getActivity().registerScreenCaptureCallback(getActivity().getMainExecutor(), callback);
            } catch (RuntimeException e) {
                callback = null;
            }
        }
    }

    @Override
    protected void handleOnPause() {
        if (Build.VERSION.SDK_INT >= 34 && callback != null) {
            getActivity().unregisterScreenCaptureCallback(callback);
            callback = null;
        }
        super.handleOnPause();
    }
}
