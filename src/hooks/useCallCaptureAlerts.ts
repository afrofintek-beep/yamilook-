import { useEffect, useRef } from 'react';
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { RoomEvent, type Room, type RemoteParticipant } from 'livekit-client';
import { toast } from 'sonner';
import { uiText } from '@/i18n/ui-copy';
import { CAPTURE_TOPIC, CAPTURE_PACKET, isScreenshotReport } from '@/lib/call-capture-protocol';

interface CapturePlugin {
  setMonitoring(options: {enabled: boolean}): Promise<{active: boolean}>;
  addListener(event: 'capture', listener: (event: {kind: string}) => void): Promise<PluginListenerHandle>;
}
const nativeCapture = registerPlugin<CapturePlugin>('CallCapture');

/** Reports only OS callbacks; no browser keyboard/focus heuristics. */
export function useCallCaptureAlerts(room: Room | null, active: boolean, visible: boolean) {
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  useEffect(() => {
    if (!room || !active || !visible || !Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable('CallCapture')) return;
    void nativeCapture.setMonitoring({enabled: true}).catch(() => {});
    return () => { void nativeCapture.setMonitoring({enabled: false}).catch(() => {}); };
  }, [room, active, visible]);
  useEffect(() => {
    if (!room || !active) return;
    let disposed = false;
    let handle: PluginListenerHandle | undefined;
    const last = new Map<string, number>();
    const receive = (payload: Uint8Array, peer?: RemoteParticipant, _kind?: unknown, topic?: string) => {
      if (disposed || !peer || !room.remoteParticipants.has(peer.identity) || !isScreenshotReport(payload, topic)) return;
      const now = Date.now();
      if (now - (last.get(peer.identity) ?? 0) < 1500) return;
      last.set(peer.identity, now);
      toast.warning(uiText("Alerta de privacidade"), {
        description: (peer.name || uiText("Participante")) + ' · ' + uiText("O dispositivo reportou uma captura de ecrã.") + ' · ' + new Date(now).toLocaleTimeString(),
        duration: 8000,
      });
    };
    room.on(RoomEvent.DataReceived, receive);
    if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('CallCapture')) {
      void nativeCapture.addListener('capture', event => {
        if (disposed || !visibleRef.current || document.visibilityState !== 'visible' || event.kind !== 'screenshot' || room.state !== 'connected') return;
        void room.localParticipant.publishData(CAPTURE_PACKET, { reliable: true, topic: CAPTURE_TOPIC }).catch(() => {
          if (!disposed) toast.warning(uiText("Não foi possível enviar o alerta de captura."));
        });
      }).then(listener => {
        if (disposed) void listener.remove(); else handle = listener;
      }).catch(() => {});
    }
    return () => {
      disposed = true;
      room.off?.(RoomEvent.DataReceived, receive);
      void handle?.remove();
    };
  }, [room, active]);
}
