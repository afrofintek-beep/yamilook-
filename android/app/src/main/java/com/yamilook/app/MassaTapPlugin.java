package com.yamilook.app;

import android.nfc.NfcAdapter;
import android.nfc.tech.IsoDep;
import android.os.Handler;
import android.os.Looper;
import android.content.pm.PackageManager;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.ByteBuffer;
import java.util.UUID;

@CapacitorPlugin(name="MassaTap")
public final class MassaTapPlugin extends Plugin {
    private final Handler main = new Handler(Looper.getMainLooper());
    private PluginCall pending;
    private NfcAdapter adapter;

    private void clear() {
        MassaTapService.present(null);
        if (pending != null) {
            PluginCall call = pending;
            pending = null;
            try { adapter.disableReaderMode(getActivity()); } catch (RuntimeException ignored) {}
            call.reject("Leitura interrompida");
        }
    }
    @Override protected void handleOnPause() { clear(); }
    @Override protected void handleOnDestroy() { clear(); }
    @PluginMethod public void stop(PluginCall call) {
        main.post(() -> { clear(); call.resolve(); });
    }
    @PluginMethod public void start(PluginCall call) {
        main.post(() -> {
            clear();
            try {
                adapter = NfcAdapter.getDefaultAdapter(getContext());
                if (adapter == null || !adapter.isEnabled() || !getActivity().hasWindowFocus())
                    throw new IllegalStateException();
                String order = call.getString("order");
                if (order != null) {
                    if (!getContext().getPackageManager().hasSystemFeature(PackageManager.FEATURE_NFC_HOST_CARD_EMULATION))
                        throw new IllegalStateException();
                    MassaTapService.present(UUID.fromString(order));
                    call.resolve();
                    return;
                }
                pending = call;
                adapter.enableReaderMode(getActivity(), tag -> {
                    try (IsoDep iso = IsoDep.get(tag)) {
                        if (iso == null) return;
                        iso.connect();
                        iso.setTimeout(1600);
                        byte[] result = iso.transceive(MassaTapService.SELECT);
                        if (result.length != 18 || result[16] != (byte)0x90 || result[17] != 0) return;
                        ByteBuffer bytes = ByteBuffer.wrap(result);
                        String ref = new UUID(bytes.getLong(),bytes.getLong()).toString();
                        main.post(() -> {
                            if (pending != call) return;
                            pending = null;
                            try { adapter.disableReaderMode(getActivity()); } catch (RuntimeException ignored) {}
                            JSObject data = new JSObject();
                            data.put("id",ref);
                            call.resolve(data);
                        });
                    } catch (Exception ignored) { /* Stay in reader mode until cancelled or timed out. */ }
                }, NfcAdapter.FLAG_READER_NFC_A | NfcAdapter.FLAG_READER_SKIP_NDEF_CHECK, null);
                main.postDelayed(() -> { if (pending == call) clear(); },30000);
            } catch (RuntimeException e) {
                if (pending == call) clear(); else call.reject("NFC indisponível");
            }
        });
    }
}
