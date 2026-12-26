package com.yamilook.app;

import android.nfc.*;
import android.nfc.tech.Ndef;
import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name="KosololaNFC")
public final class KosololaNFCPlugin extends Plugin {
    private final Handler ui = new Handler(Looper.getMainLooper());
    private volatile PluginCall pending;
    private NfcAdapter adapter;
    private final Runnable timeout = () -> finish(pending, "NFC timeout");

    @PluginMethod public void available(PluginCall c) {
        NfcAdapter a = NfcAdapter.getDefaultAdapter(getContext());
        JSObject result = new JSObject();
        result.put("available", a != null && a.isEnabled());
        c.resolve(result);
    }

    @PluginMethod public void write(PluginCall c) {
        String url = c.getString("url", "");
        if (!url.matches("https://www[.]kosolola[.]com/papos-app/profile[?]card=[a-fA-F0-9]{8}-(?:[a-fA-F0-9]{4}-){3}[a-fA-F0-9]{12}")) {
            c.reject("Invalid card URL");
            return;
        }
        ui.post(() -> {
            if (pending != null) { c.reject("NFC busy"); return; }
            pending = c;
            try {
                adapter = NfcAdapter.getDefaultAdapter(getContext());
                if (adapter == null || !adapter.isEnabled()) { finish(c, "NFC unavailable"); return; }
                AtomicBoolean claimed = new AtomicBoolean();
                adapter.enableReaderMode(getActivity(), tag -> {
                    if (pending != c || !claimed.compareAndSet(false, true)) return;
                    String error = encode(tag, url, c);
                    ui.post(() -> finish(c, error));
                }, NfcAdapter.FLAG_READER_NFC_A | NfcAdapter.FLAG_READER_NFC_B |
                   NfcAdapter.FLAG_READER_NFC_F | NfcAdapter.FLAG_READER_NFC_V, null);
                ui.postDelayed(timeout, 45000);
            } catch (RuntimeException e) { finish(c, "NFC unavailable"); }
        });
    }

    private String encode(Tag tag, String url, PluginCall c) {
        try (Ndef n = Ndef.get(tag)) {
            if (n == null) return "NDEF required";
            n.connect();
            NdefMessage msg = new NdefMessage(NdefRecord.createUri(url));
            if (!n.isWritable() || n.getMaxSize() < msg.getByteArrayLength()) return "NDEF capacity";
            NdefMessage old = n.getNdefMessage();
            if (old != null) for (NdefRecord record : old.getRecords())
                if (record.getTnf() != NdefRecord.TNF_EMPTY) return "NDEF occupied";
            if (pending != c || !n.isConnected()) return "NFC cancelled";
            n.writeNdefMessage(msg);
            return msg.equals(n.getNdefMessage()) ? null : "NFC verification failed";
        } catch (Exception e) { return "NFC not confirmed"; }
    }

    private void finish(PluginCall c, String error) {
        if (c == null || pending != c) return;
        pending = null;
        ui.removeCallbacks(timeout);
        try { if (adapter != null) adapter.disableReaderMode(getActivity()); }
        catch (RuntimeException ignored) { }
        adapter = null;
        if (error != null) c.reject(error);
        else {
            JSObject result = new JSObject();
            result.put("verified", true);
            c.resolve(result);
        }
    }

    @PluginMethod public void cancel(PluginCall c) {
        ui.post(() -> { finish(pending, "NFC cancelled"); c.resolve(); });
    }

    @Override protected void handleOnPause() {
        finish(pending, "NFC cancelled");
        super.handleOnPause();
    }
}
