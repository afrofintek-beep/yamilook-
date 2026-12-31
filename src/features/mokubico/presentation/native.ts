import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
export const available = () => Capacitor.isPluginAvailable('MokubicoScreen');
export const native = registerPlugin<{
  addListener(event: 'ended', callback: (event: { session: string }) => void): Promise<PluginListenerHandle>;
  start(options: { url: string; token: string; session: string }): Promise<void>;
  stop(options: { session: string }): Promise<void>;
  preview(): Promise<void>;
}>('MokubicoScreen');
