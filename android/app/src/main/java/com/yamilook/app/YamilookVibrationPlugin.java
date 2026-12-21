package com.yamilook.app;

import android.content.Context;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "YamilookVibration")
public class YamilookVibrationPlugin extends Plugin {
    @PluginMethod
    public void pulse(PluginCall call) {
        Vibrator vibrator = getContext().getSystemService(Vibrator.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            VibratorManager manager = getContext().getSystemService(VibratorManager.class);
            if (manager != null) {
                vibrator = manager.getDefaultVibrator();
            }
        }
        if (vibrator != null && vibrator.hasVibrator()) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vibrator.vibrate(VibrationEffect.createOneShot(180, VibrationEffect.DEFAULT_AMPLITUDE));
            } else {
                vibrator.vibrate(180);
            }
        }
        call.resolve();
    }
}
