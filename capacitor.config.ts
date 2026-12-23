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


/** KOSOLOLA uses the same codebase, not Yamilook's native identity or remote shell. */
const kosolola: CapacitorConfig = {
  appId: 'com.kosolola.app',
  appName: 'KOSOLOLA',
  webDir: 'dist-kosolola',
  ios: { path: 'ios-kosolola', preferredContentMode: 'mobile' },
  server: { appStartPath: '/papos-app/index.html', cleartext: false },
};

export default (process.env.KOSOLOLA_IOS === '1' || process.env.KOSOLOLA_ANDROID === '1') ? kosolola : config;

