package com.yamilook.app;

import android.os.Bundle;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        registerPlugin(CallCapturePlugin.class);
        registerPlugin(KumosiPlugin.class);
        registerPlugin(YamilookVibrationPlugin.class);
        registerPlugin(IncomingRingPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
