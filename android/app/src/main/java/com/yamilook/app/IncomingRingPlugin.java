package com.yamilook.app;

import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "IncomingRing")
public class IncomingRingPlugin extends Plugin {
    private final Handler main = new Handler(Looper.getMainLooper());
    private Ringtone tone;
    private String owner;
    private final Runnable timeout = this::release;

    private void release() {
        main.removeCallbacks(timeout);
        owner = null;
        Ringtone previous = tone;
        tone = null;
        if (previous != null) {
            try { previous.stop(); } catch (RuntimeException ignored) {}
        }
    }

    @PluginMethod
    public void start(PluginCall call) {
        main.post(() -> {
            String id = call.getString("id");
            if (id == null || Build.VERSION.SDK_INT < 28) {
                call.unavailable();
                return;
            }
            release();
            try {
                AudioManager audio = getContext().getSystemService(AudioManager.class);
                float volume = call.getFloat("volume", 0.5f);
                if (!(volume > 0) || audio.getRingerMode() != AudioManager.RINGER_MODE_NORMAL
                        || audio.getStreamVolume(AudioManager.STREAM_RING) == 0
                        || RingtoneManager.getActualDefaultRingtoneUri(getContext(), RingtoneManager.TYPE_RINGTONE) == null) {
                    call.resolve();
                    return;
                }
                tone = RingtoneManager.getRingtone(getContext(),
                    RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE));
                if (tone == null) { call.unavailable(); return; }
                owner = id;
                tone.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
                tone.setVolume(Math.min(1f, volume));
                tone.setLooping(true);
                tone.play();
                main.postDelayed(timeout, 90000);
                call.resolve();
            } catch (RuntimeException error) {
                release();
                call.reject("Android ringtone unavailable");
            }
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        main.post(() -> {
            if (owner != null && owner.equals(call.getString("id"))) release();
            call.resolve();
        });
    }

    @Override
    protected void handleOnDestroy() {
        main.post(this::release);
        super.handleOnDestroy();
    }
}
