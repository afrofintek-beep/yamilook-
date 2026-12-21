import { uiText, useUiLocale } from '@/i18n/ui-copy';
import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Pause, Play, Send, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { createChatConversation } from '@/lib/chat-conversations';
import { uploadPrivateChatFile } from '@/lib/private-chat-media';

const MAX_DURATION = 120;
const FORMATS = [
  { mimeType: 'audio/mp4', extension: 'm4a' },
  { mimeType: 'audio/webm', extension: 'webm' },
  { mimeType: 'audio/ogg', extension: 'ogg' },
];

interface VoicemailRecorderProps {
  toUserId: string;
  toUserName: string;
  isOpen: boolean;
  onClose: () => void;
}

interface Recording {
  blob: Blob;
  duration: number;
  url: string;
  senderId: string;
  recipientId: string;
  messageId: string;
  attachment?: { conversationId: string; reference: string };
}

export function VoicemailRecorder({ toUserId, toUserName, isOpen, onClose }: VoicemailRecorderProps) {
  useUiLocale();
  const { user } = useAuth();
  const { toast } = useToast();
  const [status, setStatus] = useState<'idle' | 'starting' | 'recording' | 'paused' | 'finishing'>('idle');
  const [duration, setDuration] = useState(0);
  const [recording, setRecording] = useState<Recording | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);
  const active = useRef(false);
  const sending = useRef(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval>>();
  const durationRef = useRef(0);
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      clearInterval(timerRef.current);
      const recorder = recorderRef.current;
      recorderRef.current = null;
      if (recorder && recorder.state !== 'inactive') recorder.stop();
      streamRef.current?.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (recording) URL.revokeObjectURL(recording.url);
    };
  }, [recording]);

  const stopRecording = () => {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === 'inactive') return;
    clearInterval(timerRef.current);
    setStatus('finishing');
    recorder.stop();
  };

  const startTimer = () => {
    timerRef.current = setInterval(() => {
      durationRef.current += 1;
      setDuration(durationRef.current);
      if (durationRef.current >= MAX_DURATION) stopRecording();
    }, 1000);
  };

  const startRecording = async () => {
    if (!user || status !== 'idle') return;
    setStatus('starting');
    setDuration(0);
    durationRef.current = 0;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!active.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      streamRef.current = stream;
      const format = FORMATS.find(({ mimeType }) => MediaRecorder.isTypeSupported(mimeType));
      const recorder = new MediaRecorder(stream, format ? { mimeType: format.mimeType } : undefined);
      recorderRef.current = recorder;
      const chunks: Blob[] = [];

      const release = () => {
        clearInterval(timerRef.current);
        stream.getTracks().forEach(track => track.stop());
        streamRef.current = null;
        recorderRef.current = null;
        setStatus('idle');
      };

      recorder.ondataavailable = event => {
        if (event.data.size) chunks.push(event.data);
      };
      recorder.onstop = () => {
        if (recorderRef.current !== recorder) return;
        release();
        if (!chunks.length) {
          toast({ title: uiText("Erro ao gravar áudio"), variant: 'destructive' });
          return;
        }
        const blob = new Blob(chunks, { type: chunks[0].type || recorder.mimeType });
        setRecording({
          blob,
          duration: Math.max(1, durationRef.current),
          url: URL.createObjectURL(blob),
          senderId: user.id,
          recipientId: toUserId,
          messageId: crypto.randomUUID(),
        });
      };
      recorder.onerror = () => {
        if (recorderRef.current !== recorder) return;
        release();
        toast({ title: uiText("Erro ao gravar áudio"), variant: 'destructive' });
      };

      recorder.start(1000);
      setStatus('recording');
      startTimer();
    } catch (error) {
      if (!active.current) return;
      streamRef.current?.getTracks().forEach(track => track.stop());
      streamRef.current = null;
      recorderRef.current = null;
      setStatus('idle');
      console.error('Could not start voicemail recording:', error);
      toast({ title: uiText("Não foi possível iniciar a gravação"), variant: 'destructive' });
    }
  };

  const togglePause = () => {
    const recorder = recorderRef.current;
    if (recorder?.state === 'recording') {
      recorder.pause();
      clearInterval(timerRef.current);
      setStatus('paused');
    } else if (recorder?.state === 'paused') {
      recorder.resume();
      setStatus('recording');
      startTimer();
    }
  };

  const togglePlayback = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.paused) {
      audio.pause();
      return;
    }

    try {
      await audio.play();
    } catch {
      toast({ title: uiText("Não foi possível reproduzir o áudio"), variant: 'destructive' });
    }
  };

  const sendVoicemail = async () => {
    if (!recording || sending.current || !user ||
      recording.senderId !== user.id || recording.recipientId !== toUserId) return;

    sending.current = true;
    setIsSending(true);
    setSendFailed(false);
    try {
      if (!recording.attachment) {
        const { data: conversation, error } = await createChatConversation([toUserId]);
        if (error || conversation?.type !== 'direct') throw error || new Error('Direct conversation unavailable');
        const mimeType = recording.blob.type.split(';')[0];
        const extension = FORMATS.find(format => format.mimeType === mimeType)?.extension || 'audio';
        const reference = await uploadPrivateChatFile(conversation.id, recording.blob, `audio.${extension}`, mimeType);
        recording.attachment = { conversationId: conversation.id, reference };
      }

      const { conversationId, reference } = recording.attachment;
      const { error } = await supabase.from('messages').insert({
        id: recording.messageId,
        conversation_id: conversationId,
        sender_id: recording.senderId,
        message_type: 'voice',
        media_url: reference,
        duration_seconds: recording.duration,
      });

      if (error) {
        if (error.code !== '23505') throw error;
        // An earlier attempt may have saved the message before the connection dropped.
        const existing = await supabase.from('messages').select('id')
          .eq('id', recording.messageId)
          .eq('sender_id', recording.senderId)
          .eq('conversation_id', conversationId)
          .eq('message_type', 'voice')
          .eq('media_url', reference)
          .maybeSingle();
        if (existing.error || !existing.data) throw error;
      }

      if (active.current) {
        toast({
          title: uiText("Mensagem enviada!"),
          description: uiText("A tua mensagem de voz foi enviada para {{value1}}", { value1: toUserName }),
        });
        onClose();
      }
    } catch (error) {
      console.error('Could not send voicemail:', error);
      if (active.current) setSendFailed(true);
    } finally {
      sending.current = false;
      if (active.current) setIsSending(false);
    }
  };

  const discardRecording = () => {
    setRecording(null);
    setDuration(0);
    setIsPlaying(false);
    setSendFailed(false);
  };

  const captureActive = status === 'recording' || status === 'paused';
  const displayDuration = recording?.duration ?? duration;
  const time = `${Math.floor(displayDuration / 60)}:${String(displayDuration % 60).padStart(2, '0')}`;

  return (
    <Dialog open={isOpen} onOpenChange={open => { if (!open && !sending.current) onClose(); }}>
      <DialogContent hideCloseButton className="w-[calc(100%-2rem)] max-w-sm rounded-2xl">
        <div className="flex items-center justify-between gap-2">
          <DialogTitle>{uiText("Deixar mensagem de voz")}</DialogTitle>
          <Button variant="ghost" size="icon" aria-label={uiText("Fechar")} onClick={onClose} disabled={isSending}>
            <X className="h-5 w-5" />
          </Button>
        </div>
        <DialogDescription>{uiText("{{value1}} não atendeu. Deixa uma mensagem de voz.", { value1: toUserName })}</DialogDescription>

        <div className="flex flex-col items-center gap-4 py-2">
          {recording ? (
            <Button variant="secondary" size="icon" className="h-24 w-24 rounded-full"
              onClick={togglePlayback} aria-label={isPlaying ? uiText("Pausar") : uiText("Ouvir gravação")}>
              {isPlaying ? <Pause className="h-8 w-8" /> : <Play className="h-8 w-8" />}
            </Button>
          ) : (
            <div className={status === 'recording' ? 'rounded-full bg-red-500/20 p-8 text-red-600 animate-pulse' : 'rounded-full bg-secondary p-8 text-muted-foreground'}>
              <Mic className="h-8 w-8" />
            </div>
          )}

          <div className="font-mono text-2xl tabular-nums">{time}</div>
          {sendFailed && (
            <p role="alert" className="text-center text-sm text-destructive">
              {uiText("Não foi possível enviar a mensagem de voz")}
            </p>
          )}

          <div className="flex items-center gap-3">
            {recording ? (
              <>
                <Button variant="outline" size="icon" className="rounded-full" onClick={discardRecording}
                  disabled={isSending} aria-label={uiText("Apagar gravação")}>
                  <Trash2 className="h-5 w-5" />
                </Button>
                <Button className="min-h-11 rounded-full" onClick={sendVoicemail}
                  disabled={isSending || user?.id !== recording.senderId}>
                  <Send className="mr-2 h-5 w-5" />
                  {isSending ? uiText("A enviar…") : sendFailed ? uiText("Tentar novamente") : uiText("Enviar")}
                </Button>
              </>
            ) : captureActive ? (
              <>
                <Button variant="outline" size="icon" className="rounded-full" onClick={togglePause}
                  aria-label={status === 'paused' ? uiText("Retomar gravação") : uiText("Pausar gravação")}>
                  {status === 'paused' ? <Play className="h-5 w-5" /> : <Pause className="h-5 w-5" />}
                </Button>
                <Button size="icon" className="rounded-full bg-red-600 text-white hover:bg-red-700"
                  onClick={stopRecording} aria-label={uiText("Parar gravação")}>
                  <MicOff className="h-5 w-5" />
                </Button>
              </>
            ) : (
              <Button className="min-h-11 rounded-full" onClick={startRecording} disabled={!user || status !== 'idle'}>
                <Mic className="mr-2 h-5 w-5" />{uiText("Gravar")}
              </Button>
            )}
          </div>
        </div>

        {recording && (
          <audio ref={audioRef} src={recording.url} onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)} onEnded={() => setIsPlaying(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}
