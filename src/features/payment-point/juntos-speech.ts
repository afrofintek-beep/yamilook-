import { supabase } from '@/integrations/supabase/client';

// An explicit audio player prevents an old response playing after a new turn.
export function createJuntosSpeaker(onError: () => void) {
  let generation = 0;
  let controller: AbortController | undefined;
  let audio: HTMLAudioElement | undefined;
  let url: string | undefined;
  function stop() {
    generation++;
    controller?.abort();
    controller = undefined;
    if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load(); }
    audio = undefined;
    if (url) URL.revokeObjectURL(url);
    url = undefined;
  }
  async function speak(text: string) {
    stop();
    const current = generation;
    const request = new AbortController();
    controller = request;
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
      url = URL.createObjectURL(blob);
      audio = new Audio(url);
      audio.onended = () => { if (current === generation) stop(); };
      audio.onerror = () => { if (current === generation) { stop(); onError(); } };
      await audio.play();
    } catch {
      if (current === generation) { stop(); onError(); }
    } finally { clearTimeout(timeout); }
  }
  return { speak, stop };
}
