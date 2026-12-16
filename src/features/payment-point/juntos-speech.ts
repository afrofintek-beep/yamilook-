import { supabase } from '@/integrations/supabase/client';

export type VoiceState = 'idle' | 'loading' | 'ready' | 'playing' | 'paused' | 'blocked' | 'error';

// Retain the latest audio for direct, user-initiated playback on mobile.
export function createJuntosSpeaker(
  onError: () => void,
  onState: (state: VoiceState) => void = () => {},
  getAudio: () => HTMLAudioElement | null = () => new Audio(),
) {
  let generation = 0;
  let controller: AbortController | undefined;
  let audio: HTMLAudioElement | undefined;
  let url: string | undefined;
  let cachedText: string | undefined;
  function stop() {
    generation++;
    controller?.abort();
    controller = undefined;
    if (audio) {
      audio.onended = audio.onerror = audio.onplaying = audio.onpause = null;
      audio.pause(); audio.removeAttribute('src'); audio.load();
    }
    audio = undefined;
    if (url) URL.revokeObjectURL(url);
    url = undefined;
    cachedText = undefined;
    onState('idle');
  }
  function replay() {
    if (!audio || !url) return;
    const current = generation;
    audio.currentTime = 0;
    // Play synchronously within the click; do not fetch the response again.
    void audio.play().catch((error: unknown) => {
      if (current !== generation) return;
      if ((error as { name?: string })?.name === 'NotAllowedError') onState('blocked');
      else { onState('error'); onError(); }
    });
  }
  async function speak(text: string) {
    if (cachedText === text && url && audio) { replay(); return; }
    stop();
    const current = generation;
    const request = new AbortController();
    controller = request;
    onState('loading');
    const timeout = setTimeout(() => request.abort(), 25000);
    try {
      const { data } = await supabase.auth.getSession();
      if (current !== generation) return;
      if (!data.session) throw new Error('Session required');
      const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/juntos-speech`, {
        method: 'POST', signal: request.signal,
        headers: { 'Content-Type': 'application/json',
          apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
          Authorization: `Bearer ${data.session.access_token}` },
        body: JSON.stringify({ text }),
      });
      if (!response.ok || !response.headers.get('content-type')?.startsWith('audio/')) throw new Error('Voice unavailable');
      const blob = await response.blob();
      if (current !== generation) return;
      const player = getAudio();
      if (!player) throw new Error('Player unavailable');
      url = URL.createObjectURL(blob);
      audio = player;
      cachedText = text;
      audio.src = url;
      audio.onended = () => { if (current === generation) onState('ready'); };
      audio.onplaying = () => { if (current === generation) onState('playing'); };
      audio.onpause = () => { if (current === generation) onState('paused'); };
      audio.onerror = () => { if (current === generation) { onState('error'); onError(); } };
      onState('ready');
      replay();
    } catch {
      if (current === generation) { stop(); onState('error'); onError(); }
    } finally { clearTimeout(timeout); }
  }
  return { speak, stop, replay };
}
