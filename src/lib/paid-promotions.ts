import { Capacitor } from '@capacitor/core';

export function canUsePaidPromotions() {
  return Capacitor.getPlatform() !== 'ios';
}
