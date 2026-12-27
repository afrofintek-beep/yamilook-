package com.yamilook.app;

import android.nfc.cardemulation.HostApduService;
import android.os.Bundle;
import android.os.SystemClock;
import android.app.KeyguardManager;
import java.nio.ByteBuffer;
import java.util.Arrays;
import java.util.UUID;

// Private AID. SELECT only returns an opaque sandbox order reference.
public final class MassaTapService extends HostApduService {
    static final byte[] SELECT = {0, (byte)0xA4, 4, 0, 8, (byte)0xF0, 0x4D, 0x41, 0x53, 0x53, 0x41, 0x01, 0x01, 0};
    private static UUID active;
    private static long end;

    static synchronized void present(UUID id) {
        active = id;
        end = SystemClock.elapsedRealtime() + 30000;
    }
    @Override public byte[] processCommandApdu(byte[] command, Bundle extras) {
        KeyguardManager lock = (KeyguardManager) getSystemService(KEYGUARD_SERVICE);
        synchronized (MassaTapService.class) {
            if (lock == null || lock.isKeyguardLocked() || !Arrays.equals(SELECT, command)
                    || active == null || SystemClock.elapsedRealtime() >= end)
                return new byte[]{0x69, (byte)0x85};
            UUID id = active;
            active = null;
            return ByteBuffer.allocate(18).putLong(id.getMostSignificantBits())
                .putLong(id.getLeastSignificantBits()).putShort((short)0x9000).array();
        }
    }
    @Override public void onDeactivated(int reason) {}
}
