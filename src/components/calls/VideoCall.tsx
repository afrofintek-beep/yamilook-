import { uiText, useUiLocale } from '@/i18n/ui-copy';
import React, { useRef, useEffect, useState, useCallback } from 'react';
import { flushSync } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import {
  Mic, MicOff, Video, VideoOff, Phone,
  MonitorUp, FlipHorizontal2, Hand, MoreVertical,
  Users, MessageSquare, Settings, Maximize2, Minimize2,
  Volume2, VolumeX, Camera, Shield, LayoutGrid
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { useActiveCallRequired } from './ActiveCallProvider';
import { useHostControls } from '@/hooks/useHostControls';
import { CallControls } from './CallControls';
import { ParticipantGrid } from './ParticipantGrid';
import { CallReactions } from './CallReactions';
import { VirtualBackgroundPicker } from './VirtualBackgroundPicker';
import { CallEffects } from './CallEffects';
import { RecordingControls } from './RecordingControls';
import { LiveCaptions } from './LiveCaptions';
import { WaitingRoomPanel } from './WaitingRoomPanel';
import { BreakoutRoomsPanel } from './BreakoutRoomsPanel';
import { HostControlsPanel } from './HostControlsPanel';
import { cn } from '@/lib/utils';
import { CallChatPanel } from './CallChatPanel';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { useToast } from '@/hooks/use-toast';
import { useCallViewport } from '@/hooks/useCallViewport';
import { hasCallVideo } from '@/lib/call-media';

interface VideoCallProps {
  conversationId?: string | null;
  callId: string;
  callType: 'voice' | 'video';
  participants: Array<{
    id: string;
    user_id: string;
    display_name: string;
    avatar_url: string | null;
    is_muted: boolean;
    is_video_enabled: boolean;
    is_screen_sharing: boolean;
    is_hand_raised: boolean;
    is_spotlight: boolean;
    role?: string;
  }>;
  onMinimize?: () => void;
  onEndCall: () => void;
  isGroupCall?: boolean;
  isHost?: boolean;
}

export function VideoCall({
  conversationId,
  callId,
  callType,
  participants,
  onMinimize, onEndCall,
  isGroupCall = false,
  isHost = false,
}: VideoCallProps) {
  useUiLocale();
  const callViewportRef = useRef<HTMLDivElement>(null);
  const compactViewport = useCallViewport(callViewportRef);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const callChatInputRef = useRef<HTMLTextAreaElement>(null);
  const { t } = useTranslation();
  const { toast } = useToast();
  const [enlargeSelf, setEnlargeSelf] = useState(false);
  useEffect(() => setEnlargeSelf(false), [callId]);
  const [isPipMode, setIsPipMode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [showChat, setShowChat] = useState(true);
  const compactChat = showChat && compactViewport;
  // Keep the composer mounted after first opening so drafts survive switching back to the call.
  const [chatOpenedOnce, setChatOpenedOnce] = useState(true);
  const [showParticipants, setShowParticipants] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [showBackgrounds, setShowBackgrounds] = useState(false);
  const [showEffects, setShowEffects] = useState(false);
  const [showHostControls, setShowHostControls] = useState(false);
  const [showWaitingRoom, setShowWaitingRoom] = useState(false);
  const [showBreakoutRooms, setShowBreakoutRooms] = useState(false);
  const [selectedBackground, setSelectedBackground] = useState<string | null>(null);
  const [activeReactions, setActiveReactions] = useState<Array<{ id: string; emoji: string }>>([]);
  const [userIsHost, setUserIsHost] = useState(isHost);

  const { checkIsHost } = useHostControls(callId);

  // Use the shared WebRTC state from ActiveCallProvider context
  const {
    webRTCState: state,
    canEnableCameraInVoiceCall,
    callIndicator,
    toggleMute,
    toggleVideo,
    toggleScreenShare,
    flipCamera,
    setVirtualBackground,
    raiseHand,
    sendReaction,
    endCall,
  } = useActiveCallRequired();

  const hasSharedScreen = state.isScreenSharing || !!state.remoteScreenStreams?.size;
  const cameraEnabled = state.isVideoEnabled && (callType === 'video' || hasCallVideo(state.localStream));
  const showLocalPreview = callType === 'video' || cameraEnabled;
  useEffect(() => {
    if (!showLocalPreview) setEnlargeSelf(false);
  }, [showLocalPreview]);

  // Check if user is host
  useEffect(() => {
    const checkHostStatus = async () => {
      const hostStatus = await checkIsHost();
      setUserIsHost(hostStatus);
    };
    checkHostStatus();
  }, [checkIsHost]);

  const attachLocalVideo = useCallback((element: HTMLVideoElement | null) => {
    localVideoRef.current = element;
    if (element) element.srcObject = state.localStream;
  }, [state.localStream]);

  // Toggle fullscreen
  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        if (!document.documentElement.requestFullscreen) throw new Error('unsupported');
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
      setIsFullscreen(!!document.fullscreenElement);
    } catch {
      toast({ title: uiText("Ecrã inteiro indisponível"), description: uiText("O navegador não permitiu abrir o ecrã inteiro."), variant: 'destructive' });
    }
  };

  useEffect(() => {
    const update = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);

  const toggleHand = async () => {
    try {
      await raiseHand(!handRaised);
      setHandRaised(value => !value);
    } catch {
      toast({ title: uiText("Não foi possível atualizar a mão levantada"), variant: 'destructive' });
    }
  };

  // Toggle PiP mode
  const togglePip = async () => {
    if (localVideoRef.current) {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
        setIsPipMode(false);
      } else {
        await localVideoRef.current.requestPictureInPicture();
        setIsPipMode(true);
      }
    }
  };

  // Handle reaction
  const handleReaction = (emoji: string) => {
    const id = crypto.randomUUID();
    setActiveReactions(prev => [...prev, { id, emoji }]);
    sendReaction(emoji);
    setTimeout(() => {
      setActiveReactions(prev => prev.filter(r => r.id !== id));
    }, 3000);
  };

  // Auto-hide controls
  useEffect(() => {
    // Keep essential controls available on touch devices without hover/mousemove.
    if (window.matchMedia('(pointer: coarse)').matches) return;
    let timeout: ReturnType<typeof setTimeout>;
    const handleMouseMove = () => {
      setShowControls(true);
      clearTimeout(timeout);
      timeout = setTimeout(() => setShowControls(false), 4000);
    };

    window.addEventListener('mousemove', handleMouseMove);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      clearTimeout(timeout);
    };
  }, []);

  const handleEndCall = () => {
    endCall();
    onEndCall();
  };

  const openCallChat = () => {
    // Mount and focus in the same tap: iOS otherwise declines to open its keyboard.
    flushSync(() => {
      setChatOpenedOnce(true);
      setShowChat(true);
    });
    callChatInputRef.current?.focus({ preventScroll: true });
  };

  // Debug: Log state for troubleshooting
  console.log('[VideoCall] callStatus:', state.callStatus, 'localStream:', !!state.localStream, 'isMuted:', state.isMuted, 'isVideoEnabled:', state.isVideoEnabled);

  return (
    <div ref={callViewportRef}
      data-testid="call-layout"
      data-compact-chat={compactChat}
      className={cn(
        "fixed inset-x-0 top-0 z-50 flex flex-col w-full bg-black overflow-hidden",
        isFullscreen && "fixed inset-0 z-50"
      )}
      style={{ height: "var(--kosolola-height, 100dvh)" }}
    >
      <header className="order-0 shrink-0 flex items-center justify-end gap-2 px-3 pb-1 pt-[calc(env(safe-area-inset-top,0px)+0.25rem)]">
      {onMinimize && <Button className="mr-auto shrink-0" onClick={onMinimize}>{uiText("Minimizar")}</Button>}
      {compactChat && <span className="min-w-0 flex-1 truncate text-sm font-medium text-white">{participants.map(p => p.display_name).join(', ')}</span>}
      <span className="rounded-full bg-black/70 px-3 py-1 text-sm text-white">
        {callIndicator ?? uiText("A estabelecer ligação…")}
      </span>
      </header>
      {/* Keep recording controls outside the stage so neither video thumbnail is covered. */}
      <div className="order-1 shrink-0"><RecordingControls callId={callId} participants={participants} compact={compactChat} /></div>
      {/* Main Video Grid */}
      <section data-testid="call-stage" className={cn("relative order-2 min-h-0 overflow-hidden", compactChat ? "h-0 shrink-0" : "flex-1 basis-0")} aria-hidden={compactChat} {...(compactChat ? { inert: "" } : {})}>
      <div data-testid="remote-call-view" className={enlargeSelf && !hasSharedScreen ? "absolute right-3 top-3 w-24 h-28 z-20 rounded-2xl overflow-hidden border-2 border-white/20" : "w-full h-full"}>
      <ParticipantGrid
        key={callId}
        onSelectParticipant={() => setEnlargeSelf(false)}
        participants={participants}
        localStream={state.localStream}
        remoteStreams={state.remoteStreams}
        screenStream={state.screenStream}
        remoteScreenStreams={state.remoteScreenStreams}
        isScreenSharing={state.isScreenSharing}
        callType={showLocalPreview ? 'video' : 'voice'}
      />
      </div>

      {/* Local Video (Picture-in-Picture style) */}
      {showLocalPreview && !hasSharedScreen && (participants.length > 0 || state.remoteStreams.size > 0) && (
        <button
          type="button"
          aria-label={enlargeSelf ? uiText("Reduzir o meu vídeo") : uiText("Ampliar o meu vídeo")}
          aria-pressed={enlargeSelf}
          onClick={() => setEnlargeSelf(value => !value)}
          className={cn("absolute overflow-hidden bg-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-white",
            enlargeSelf ? "inset-0 z-10" : "right-3 top-3 w-20 h-24 rounded-2xl shadow-2xl border-2 border-white/20 z-20")}
        >
          <video
            ref={attachLocalVideo}
            autoPlay
            muted
            playsInline
            className={cn(
              "w-full h-full object-cover",
              !state.isVideoEnabled && "hidden"
            )}
          />
          {!state.isVideoEnabled && (
            <div className="w-full h-full bg-muted flex items-center justify-center">
              <Avatar className="h-16 w-16">
                <AvatarFallback>{uiText("You")}</AvatarFallback>
              </Avatar>
            </div>
          )}
          {state.isMuted && (
            <div className="absolute bottom-2 right-2 p-1 rounded-full bg-destructive">
              <MicOff className="h-3 w-3 text-destructive-foreground" />
            </div>
          )}
        </button>
      )}

      </section>
      {chatOpenedOnce && (
        <CallChatPanel
          inline
          compact={compactChat}
          conversationId={conversationId}
          contactId={!isGroupCall && participants.length === 1 ? participants[0].user_id : undefined}
          open={showChat}
          inputRef={callChatInputRef}
          onClose={() => setShowChat(false)}
        />
      )}

      {/* Active Reactions */}
      <AnimatePresence>
        {activeReactions.map(reaction => (
          <motion.div
            key={reaction.id}
            initial={{ y: 100, opacity: 0, scale: 0 }}
            animate={{ y: -200, opacity: 1, scale: 1.5 }}
            exit={{ opacity: 0 }}
            className="absolute bottom-32 left-1/2 -translate-x-1/2 text-6xl z-30"
          >
            {reaction.emoji}
          </motion.div>
        ))}
      </AnimatePresence>

      {/* Raised Hands Indicator */}
      {participants.some(p => p.is_hand_raised) && (
        <div className="absolute top-4 right-4 bg-yellow-500 text-black px-3 py-2 rounded-lg flex items-center gap-2 z-20">
          <Hand className="h-4 w-4" />
          <span className="text-sm font-medium">
            {t('calls.raisedHands', { count: participants.filter(p => p.is_hand_raised).length })}
          </span>
        </div>
      )}

      <Sheet open={showParticipants} onOpenChange={setShowParticipants}>
        <SheetContent className="safe-top overflow-y-auto">
          <SheetHeader className="pr-12 py-4">
            <SheetTitle>{uiText("Participantes ({{value1}})", { value1: (participants.length + 1) })}</SheetTitle>
            <SheetDescription>{uiText("Pessoas nesta chamada")}</SheetDescription>
          </SheetHeader>
          <ul className="space-y-3">
            <li>{uiText("Tu — {{value1}}", { value1: (state.isMuted ? uiText("microfone desligado") : uiText("microfone ligado")) ?? "" })}</li>
            {participants.map(participant => <li key={participant.user_id} className="rounded-xl border p-3">
              <p className="font-medium">{participant.display_name}</p>
              <p className="text-sm text-muted-foreground">{participant.is_muted ? uiText("Microfone desligado") : uiText("Microfone ligado")}{participant.is_hand_raised ? uiText(" · Mão levantada") : ''}</p>
            </li>)}
          </ul>
        </SheetContent>
      </Sheet>

      {/* Call Controls */}
      <AnimatePresence>
        {(showControls || compactChat) && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            data-testid="call-controls" className={cn("relative shrink-0 z-30", compactChat ? "order-3" : "order-5")}
          >
            <div className={compactChat ? "bg-black px-2 py-1" : "bg-black p-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))]"}>
              {/* Main Controls */}
              <div className="flex flex-wrap items-center justify-center gap-2">
                {/* Mute */}
                <Button
                  variant="outline"
                  size="icon"
                  className={cn(
                    "h-11 w-11 shrink-0 rounded-full border-white/20 bg-white/10 hover:bg-white/20",
                    state.isMuted && "bg-red-500 hover:bg-red-600 border-red-500"
                  )}
                  onClick={toggleMute}
                  aria-label={state.isMuted ? uiText("Ligar microfone") : uiText("Desligar microfone")}
                  aria-pressed={state.isMuted}
                >
                  {state.isMuted ? (
                    <MicOff className="h-6 w-6 text-white" />
                  ) : (
                    <Mic className="h-6 w-6 text-white" />
                  )}
                </Button>

                {/* Video Toggle */}
                {(callType === 'video' || canEnableCameraInVoiceCall) && (
                  <Button
                    variant="outline"
                    size="icon"
                    className={cn(
                      "h-11 w-11 shrink-0 rounded-full border-white/20 bg-white/10 hover:bg-white/20",
                      cameraEnabled && "bg-primary hover:bg-primary/90 border-primary"
                    )}
                    onClick={toggleVideo}
                    disabled={state.isCameraChanging || (callType === 'voice' && state.callStatus !== 'connected')}
                    aria-label={cameraEnabled ? uiText("Desligar câmara") : uiText("Ligar câmara")}
                    aria-pressed={cameraEnabled}
                  >
                    {cameraEnabled ? (
                      <Video className="h-6 w-6 text-white" />
                    ) : (
                      <VideoOff className="h-6 w-6 text-white" />
                    )}
                  </Button>
                )}

                {/* End Call */}
                <Button
                  size="icon"
                  className="h-11 w-11 shrink-0 rounded-full bg-red-500 hover:bg-red-600"
                  onClick={handleEndCall}
                  aria-label={uiText("Desligar chamada")}
                >
                  <Phone className="h-6 w-6 text-white rotate-135" />
                </Button>

                {/* Flip Camera */}
                {showLocalPreview && !compactChat && (
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-11 w-11 shrink-0 rounded-full border-white/20 bg-white/10 hover:bg-white/20"
                    onClick={flipCamera}
                    disabled={state.isCameraChanging}
                    aria-label={uiText("Trocar câmara")}
                  >
                    <FlipHorizontal2 className="h-6 w-6 text-white" />
                  </Button>
                )}

                {!compactChat && <CallReactions inline onReaction={handleReaction} />}

                {/* More Options */}
                <Button
                  variant="outline"
                  size="icon"
                  className="h-11 w-11 shrink-0 rounded-full border-white/20 bg-white/10 hover:bg-white/20"
                  style={compactChat ? { display: 'none' } : undefined}
                  onClick={() => setShowEffects(true)}
                  aria-label={uiText("Definições da chamada")}
                >
                  <MoreVertical className="h-6 w-6 text-white" />
                </Button>
              </div>

              {/* Secondary Controls */}
                <div className={compactChat ? "hidden" : "flex items-center gap-2 mt-2 overflow-x-auto [&>button]:shrink-0"}>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-white/70 hover:text-white hover:bg-white/10"
                  onClick={() => setShowParticipants(!showParticipants)}
                >
                  <Users className="h-4 w-4 mr-2" />
                  {t('calls.participants')} ({participants.length + 1})
                </Button>

                <Button
                  variant="ghost"
                  size="sm"
                  className="text-white/70 hover:text-white hover:bg-white/10"
                  onClick={() => showChat ? setShowChat(false) : openCallChat()}
                >
                  <MessageSquare className="h-4 w-4 mr-2" />
                  {t('calls.chat')}
                </Button>

                {/* Screen Share */}
                <Button
                  variant="outline"
                  size="icon"
                  className={cn(
                    "h-11 w-11 shrink-0 rounded-full border-white/20 bg-white/10 hover:bg-white/20",
                    state.isScreenSharing && "bg-primary hover:bg-primary/90 border-primary"
                  )}
                  onClick={toggleScreenShare}
                  disabled={!state.isScreenSharing && !navigator.mediaDevices?.getDisplayMedia}
                  aria-label={state.isScreenSharing ? uiText("Parar partilha de ecrã") : uiText("Partilhar ecrã")}
                  title={!navigator.mediaDevices?.getDisplayMedia ? uiText("Partilha de ecrã não suportada neste navegador") : undefined}
                >
                  <MonitorUp className="h-6 w-6 text-white" />
                </Button>

                {/* Raise Hand */}
                <Button
                  variant="outline"
                  size="icon"
                  className="h-11 w-11 shrink-0 rounded-full border-white/20 bg-white/10 hover:bg-white/20"
                  onClick={toggleHand}
                  aria-label={handRaised ? uiText("Baixar a mão") : uiText("Levantar a mão")}
                  aria-pressed={handRaised}
                >
                  <Hand className="h-6 w-6 text-white" />
                </Button>

                {/* Host Controls Button - Only visible to hosts in group calls */}
                {isGroupCall && userIsHost && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className={cn(
                      "text-white/70 hover:text-white hover:bg-white/10",
                      showHostControls && "text-primary bg-primary/20"
                    )}
                    onClick={() => setShowHostControls(!showHostControls)}
                  >
                    <Shield className="h-4 w-4 mr-2" />
                    {t('calls.hostControls')}
                  </Button>
                )}

                {/* Breakout Rooms - Only visible to hosts in group calls */}
                {isGroupCall && userIsHost && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className={cn(
                      "text-white/70 hover:text-white hover:bg-white/10",
                      showBreakoutRooms && "text-primary bg-primary/20"
                    )}
                    onClick={() => setShowBreakoutRooms(!showBreakoutRooms)}
                  >
                    <LayoutGrid className="h-4 w-4 mr-2" />
                    {t('calls.breakout')}
                  </Button>
                )}

                <Button
                  variant="ghost"
                  size="sm"
                  className="text-white/70 hover:text-white hover:bg-white/10"
                  onClick={() => setShowBackgrounds(!showBackgrounds)}
                >
                  <Camera className="h-4 w-4 mr-2" />
                  {t('calls.backgrounds')}
                </Button>

                <Button
                  variant="ghost"
                  size="sm"
                  className="text-white/70 hover:text-white hover:bg-white/10"
                  onClick={() => setShowEffects(!showEffects)}
                >
                  <Settings className="h-4 w-4 mr-2" />
                  {t('calls.effects')}
                </Button>

                <Button
                  variant="ghost"
                  size="sm"
                  className={cn(
                    "text-white/70 hover:text-white hover:bg-white/10",
                    "opacity-50"
                  )}
                  disabled
                  aria-label={uiText("Legendas indisponíveis")}
                  title={uiText("A transcrição de chamadas ainda não está implementada")}
                >{uiText("CC")}</Button>

                <Button
                  variant="ghost"
                  size="icon"
                  className="text-white/70 hover:text-white hover:bg-white/10"
                  onClick={toggleFullscreen}
                  disabled={!document.fullscreenEnabled}
                  aria-label={isFullscreen ? uiText("Sair do ecrã inteiro") : uiText("Abrir ecrã inteiro")}
                >
                  {isFullscreen ? (
                    <Minimize2 className="h-4 w-4" />
                  ) : (
                    <Maximize2 className="h-4 w-4" />
                  )}
                </Button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Reactions Bar */}


      {/* Virtual Background Picker */}
      {showBackgrounds && (
        <VirtualBackgroundPicker
          onSelect={(id, mode) => { setSelectedBackground(id); setVirtualBackground(mode); }}
          selectedBackground={selectedBackground}
          onClose={() => setShowBackgrounds(false)}
        />
      )}

      {/* Call Effects Panel */}
      {showEffects && (
        <CallEffects onClose={() => setShowEffects(false)} />
      )}



      {/* Host Controls Panel */}
      <HostControlsPanel
        callId={callId}
        participants={participants.map(p => ({ ...p, role: p.role || 'participant' }))}
        isOpen={showHostControls}
        onClose={() => setShowHostControls(false)}
        onOpenWaitingRoom={() => {
          setShowHostControls(false);
          setShowWaitingRoom(true);
        }}
        onOpenBreakoutRooms={() => {
          setShowHostControls(false);
          setShowBreakoutRooms(true);
        }}
      />

      {/* Waiting Room Panel */}
      <WaitingRoomPanel
        callId={callId}
        isOpen={showWaitingRoom}
        onClose={() => setShowWaitingRoom(false)}
      />

      {/* Breakout Rooms Panel */}
      <BreakoutRoomsPanel
        callId={callId}
        participants={participants}
        isOpen={showBreakoutRooms}
        onClose={() => setShowBreakoutRooms(false)}
      />
    </div>
  );
}
