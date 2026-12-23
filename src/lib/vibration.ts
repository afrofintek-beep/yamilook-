import { Capacitor, registerPlugin } from '@capacitor/core';

const native = registerPlugin<{ pulse(): Promise<void>; playTone(options: { wave: string }): Promise<void> }>('YamilookVibration');

function hasNativeVibration() {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('YamilookVibration');
}

export function supportsVibration() {
  return hasNativeVibration() || (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function');
}

export function playVibration(pattern: number | number[]) {
  if (hasNativeVibration()) {
    // The native bridge supplies one pulse. The ringtone hook owns repetition and cancellation.
    if (Array.isArray(pattern) ? pattern.length > 0 : pattern > 0) {
      void native.pulse().catch(error => console.warn('Native vibration failed', error));
    }
    return true;
  }
  return supportsVibration() && navigator.vibrate(pattern);
}


export function hasNativeTonePlayer() {
  return Capacitor.getPlatform() === 'ios' && hasNativeVibration();
}

export async function testPulse() {
  if (hasNativeVibration()) {
    await native.pulse();
    return true;
  }
  return playVibration(150);
}

export function playNativeWave(wave: string) {
  return native.playTone({ wave });
}
