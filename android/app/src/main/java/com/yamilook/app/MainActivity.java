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
        if (getPackageName().equals("com.kosolola.app") || getPackageName().equals("com.kosolola.app.preview")) {
            registerPlugin(KosololaNFCPlugin.class);
        }
        super.onCreate(savedInstanceState);
        if(getPackageName().equals("com.kosolola.kumosi.pilot.redmi.preview")){
            android.view.View content=findViewById(android.R.id.content);
            androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(content,(v,insets)->{
                androidx.core.graphics.Insets bars=insets.getInsets(androidx.core.view.WindowInsetsCompat.Type.systemBars() | androidx.core.view.WindowInsetsCompat.Type.displayCutout());
                v.setPadding(bars.left,bars.top,bars.right,bars.bottom);
                return insets;
            });
            androidx.core.view.ViewCompat.requestApplyInsets(content);
        }
    }
}
