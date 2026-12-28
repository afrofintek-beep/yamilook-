package com.yamilook.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.os.Build;
import android.os.Bundle;
import androidx.core.app.NotificationCompat;
import com.capacitorjs.plugins.pushnotifications.MessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;
import java.util.regex.Pattern;

// The WebView can be absent on cold delivery. Keep Capacitor's onNewToken implementation.
public final class KosololaMessagingService extends MessagingService {
    private static final Pattern ID = Pattern.compile("(?i)[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}");
    private static final String CALL = "kosolola_calls_v1", CHAT = "kosolola_messages_v1";
    private static boolean valid(String s) { return s != null && ID.matcher(s).matches(); }

    @Override public void onMessageReceived(RemoteMessage message) {
        Map<String,String> data = message.getData();
        boolean call = "incoming-call".equals(data.get("type"));
        if (!call && !"new-message".equals(data.get("type"))) return;
        String id = data.get(call ? "callId" : "messageId");
        if (!valid(id) || (!call && !valid(data.get("conversationId")))) return;
        long timeout = 120000;
        if (call) {
            try {
                long expiry = Long.parseLong(data.get("expiresAt"));
                long now = System.currentTimeMillis();
                if (expiry <= now || expiry > now + 95000) return;
                timeout = Math.min(30000, expiry - now);
            } catch (NumberFormatException invalid) { return; }
        }
        synchronized (KosololaAlerts.class) {
            SharedPreferences state = KosololaAlerts.settings(this);
            String device = state.getString("device", null);
            if (device == null || !device.equals(data.get("deviceId"))) return;
            if (!call && !state.getBoolean("messages", false)) return;
            if (KosololaAlerts.visible) { super.onMessageReceived(message); return; }
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (!manager.areNotificationsEnabled() || (Build.VERSION.SDK_INT >= 33 &&
                    checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)) return;
            String channel = call ? CALL : CHAT;
            int sound = call ? RingtoneManager.TYPE_RINGTONE : RingtoneManager.TYPE_NOTIFICATION;
            if (Build.VERSION.SDK_INT >= 26) {
                NotificationChannel ch = new NotificationChannel(channel, call ? "Chamadas" : "Mensagens",
                    call ? NotificationManager.IMPORTANCE_HIGH : NotificationManager.IMPORTANCE_DEFAULT);
                ch.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
                ch.enableVibration(true);
                ch.setSound(RingtoneManager.getDefaultUri(sound), new AudioAttributes.Builder()
                    .setUsage(call ? AudioAttributes.USAGE_NOTIFICATION_RINGTONE : AudioAttributes.USAGE_NOTIFICATION).build());
                manager.createNotificationChannel(ch);
            }
            // Only allow a local intent. The authenticated UI rechecks every call or membership.
            Intent open = new Intent(this, MainActivity.class)
                .setAction("com.kosolola.app.OPEN." + id)
                .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            Bundle extras = new Bundle();
            extras.putString("google.message_id", id);
            extras.putString("type", data.get("type"));
            extras.putString(call ? "callId" : "messageId", id);
            if (call) extras.putString("expiresAt", data.get("expiresAt"));
            else extras.putString("conversationId", data.get("conversationId"));
            open.putExtras(extras);
            PendingIntent tap = PendingIntent.getActivity(this, 0, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            NotificationCompat.Builder alert = new NotificationCompat.Builder(this, channel)
                .setSmallIcon(call ? android.R.drawable.sym_call_incoming : android.R.drawable.ic_dialog_email)
                .setContentTitle("KOSOLOLA")
                .setContentText(call ? "Chamada recebida. Abra para verificar e atender." : "Nova mensagem")
                .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .setCategory(call ? NotificationCompat.CATEGORY_CALL : NotificationCompat.CATEGORY_MESSAGE)
                .setPriority(call ? NotificationCompat.PRIORITY_MAX : NotificationCompat.PRIORITY_DEFAULT)
                .setSound(RingtoneManager.getDefaultUri(sound)).setContentIntent(tap)
                .setTimeoutAfter(timeout).setAutoCancel(true).setOnlyAlertOnce(!call);
            try { manager.notify(call ? "kosolola-call" : id, call ? 1 : 2, alert.build()); }
            catch (SecurityException revoked) { /* Permission changed during delivery. */ }
        }
    }
}
