import { hasNativeTonePlayer, playNativeWave } from '@/lib/vibration';
import { notificationWave } from '@/lib/notification-wave';
import { supportsVibration as isVibrationSupported, playVibration } from '@/lib/vibration';
import { useCallback, useEffect, useRef } from 'react';
import { useSettings } from './useSettings';
import { SoundName, SOUND_PLAYERS } from '@/lib/notification-sounds';

// Vibration patterns for different notification types
const VIBRATION_PATTERNS = {
  message: [100, 50, 100],
  reaction: [50],
  mention: [100, 30, 100, 30, 100],
};


// Check if current time is within quiet hours
const isInQuietHours = (
  quietHoursEnabled: boolean,
  quietHoursStart: string | null,
  quietHoursEnd: string | null
): boolean => {
  if (!quietHoursEnabled || !quietHoursStart || !quietHoursEnd) {
    return false;
  }

  const now = new Date();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  
  const [startH, startM] = quietHoursStart.split(':').map(Number);
  const [endH, endM] = quietHoursEnd.split(':').map(Number);
  
  const startMinutes = startH * 60 + startM;
  const endMinutes = endH * 60 + endM;

  // Handle overnight quiet hours (e.g., 22:00 to 07:00)
  if (startMinutes > endMinutes) {
    return currentMinutes >= startMinutes || currentMinutes < endMinutes;
  }
  
  return currentMinutes >= startMinutes && currentMinutes < endMinutes;
};

const ALL_SOUND_NAMES: SoundName[] = ['default', 'chime', 'pop', 'marimba', 'whistle', 'djembe'];

export function useMessageNotification() {
  const { settings } = useSettings();
  const audioContextRef = useRef<AudioContext | null>(null);
  const tail = useRef<Promise<boolean> | null>(null);
  const pending = useRef(0);
  const currentSettings = useRef(settings);
  useEffect(() => { currentSettings.current = settings; }, [settings]);
  const hasAttemptedUnlockRef = useRef(false);

  const initAudioContext = useCallback(() => {
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      return audioContextRef.current;
    }
    audioContextRef.current = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    console.log('[MessageNotification] 🔊 AudioContext created, state:', audioContextRef.current.state);
    return audioContextRef.current;
  }, []);

  // Unlock AudioContext on first user interaction
  useEffect(() => {
    if (hasAttemptedUnlockRef.current) return;
    hasAttemptedUnlockRef.current = true;

    const unlock = () => {
      try {
        const ctx = initAudioContext();
        if (ctx.state === 'suspended') {
          ctx.resume().then(() => {
            console.log('[MessageNotification] 🔓 AudioContext unlocked via gesture, state:', ctx.state);
          }).catch(() => undefined);
        }
      } catch {
        // ignore
      }
    };

    window.addEventListener('pointerdown', unlock, { once: true, passive: true });
    window.addEventListener('keydown', unlock, { once: true });
    window.addEventListener('touchstart', unlock, { once: true, passive: true });

    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      window.removeEventListener('touchstart', unlock);
    };
  }, [initAudioContext]);

  const renderSound = useCallback(async (soundType: SoundName = 'default') => {
    if (soundType === 'none') return true;
    const player = SOUND_PLAYERS[soundType];
    if (!player) return false;
    try {
      if (hasNativeTonePlayer()) {
        try {
          const renderer = new OfflineAudioContext(1, 33075, 22050);
          player(renderer);
          const buffer = await renderer.startRendering();
          await playNativeWave(notificationWave(buffer.getChannelData(0), buffer.sampleRate));
          return true;
        } catch (error) {
          // Older iOS shells only implement pulse.
          if ((error as { code?: string })?.code !== 'UNIMPLEMENTED') throw error;
        }
      }
      const ctx = initAudioContext();
      if (ctx.state !== 'running') await ctx.resume();
      if (ctx.state !== 'running') return false;
      player(ctx);
      return true;
    } catch (error) {
      console.warn('Notification playback failed', error);
      return false;

    }
  }, [initAudioContext]);

  // Serialise short bursts while native playback is pending. Bound the
  // backlog so a busy chat cannot leave minutes of alerts behind.
  const playNotificationSound = useCallback((soundType: SoundName = 'default') => {
    if (pending.current >= 8) return Promise.resolve(false);
    pending.current++;
    const previous = tail.current;
    const task = previous ? previous.then(() => renderSound(soundType)) : renderSound(soundType);
    tail.current = task;
    void task.finally(() => {
      pending.current--;
      if (tail.current === task) tail.current = null;
    });
    return task;
  }, [renderSound]);

  const triggerVibration = useCallback((pattern: keyof typeof VIBRATION_PATTERNS = 'message') => {
    if (!isVibrationSupported()) return false;
    
    try {
      return playVibration(VIBRATION_PATTERNS[pattern]);
    } catch (error) {
      console.warn('[MessageNotification] Error triggering vibration:', error);
      return false;
    }
  }, []);

  const notify = useCallback((type: 'message' | 'reaction' | 'mention' = 'message') => {
    // Realtime subscriptions may outlive the initial settings fetch.
    const settings = currentSettings.current;
    if (!settings?.notifications_enabled) {
      console.log('[MessageNotification] Notifications disabled');
      return;
    }

    if (isInQuietHours(
      settings.quiet_hours_enabled,
      settings.quiet_hours_start,
      settings.quiet_hours_end
    )) {
      console.log('[MessageNotification] In quiet hours, skipping notification');
      return;
    }

    const soundSettingRaw = settings.notification_sound || 'default';
    const soundSetting = String(soundSettingRaw).toLowerCase() as SoundName;
    if (soundSetting !== 'none') {
      const soundType = ALL_SOUND_NAMES.includes(soundSetting) ? soundSetting : 'default';
      playNotificationSound(soundType);
    }

    if (settings.vibration_enabled) {
      triggerVibration(type);
    }
  }, [playNotificationSound, triggerVibration]);

  const notifyMessage = useCallback(() => notify('message'), [notify]);
  const notifyReaction = useCallback(() => notify('reaction'), [notify]);
  const notifyMention = useCallback(() => notify('mention'), [notify]);

  return {
    notify,
    notifyMessage,
    notifyReaction,
    notifyMention,
    playNotificationSound,
    triggerVibration,
  };
}
