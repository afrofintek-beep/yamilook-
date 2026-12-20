import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.yamilook.app',
  appName: 'Yamilook',
  webDir: 'dist',
  plugins: { PushNotifications: { presentationOptions: ['badge', 'sound', 'banner', 'list'] } },
  server: {
    url: 'https://www.yamilook.com',
    cleartext: false,
  },
};

export default config;
