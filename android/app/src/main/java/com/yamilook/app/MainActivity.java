package com.yamilook.app;

import com.getcapacitor.BridgeActivity;
import android.os.Bundle;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(CallCapturePlugin.class);
        registerPlugin(YamilookVibrationPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
