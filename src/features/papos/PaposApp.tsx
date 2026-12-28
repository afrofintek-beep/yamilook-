import { WalletAccessGate } from '@/features/payment-point/WalletAccess';
import { uiText, uiLocale, useUiLocale } from '@/i18n/ui-copy';
import { androidFcm } from '@/features/native-push/client';
import { NativePushRuntime } from '@/features/native-push/NativePush';
import { refreshCallPush } from '@/lib/call-push';
import { deferCallUpdate } from '@/lib/call-update-guard';
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, Outlet, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from '@/hooks/useAuth';
import { AppSurfaceContext } from '@/lib/app-surface';
import { unlockCallAudio } from '@/lib/audio-context';
import { PaposBoundary } from './PaposBoundary';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Toaster } from '@/components/ui/toaster';
import { Toaster as Sonner } from '@/components/ui/sonner';
import { Button } from '@/components/ui/button';
import { OnlineStatusTracker } from '@/components/OnlineStatusTracker';
import { GlobalMessageNotifier } from '@/components/GlobalMessageNotifier';
import ThemeSync from '@/components/ThemeSync';
import BottomNav from '@/components/BottomNav';
import PaposLogin from './PaposLogin';
import PaposInstall from './PaposInstall';
import PaposConversations from './PaposConversations';
import { usePaposViewport } from './usePaposViewport';
const MaguelaAuthorization = lazy(() => import("@/features/maguela-login/Authorization"));
const BillingPilot = lazy(() => import("@/features/billing/BillingPilot"));
const PaymentPoint = lazy(() => import("@/features/payment-point/PaymentPoint"));
const KumbuWallet = lazy(() => import("@/features/kumbu/routes/KumbuWallet"));
const KumbuHistory = lazy(() => import("@/features/kumbu/routes/KumbuHistory"));
const RankingPage = lazy(() => import("@/features/kumbu/routes/Ranking"));
const CreatorApply = lazy(() => import("@/features/kumbu/routes/CreatorApply"));
const KumbuPayouts = lazy(() => import("@/features/kumbu/routes/Payouts"));
const Chat = lazy(() => import('@/pages/Chat'));
const SharePostToKosolola = lazy(() => import('@/features/sharing/SharePostToKosolola'));
const Contacts = lazy(() => import('@/pages/Contacts'));
const Calls = lazy(() => import('@/pages/Calls'));
const ScheduledCallRoom = lazy(() => import('@/features/scheduled-calls/ScheduledCallRoom'));
const Call = lazy(() => import('@/pages/Call'));
const Status = lazy(() => import('@/pages/Status'));
const JoinGroup = lazy(() => import('@/pages/JoinGroup'));
const PaposSettings = lazy(() => import('./PaposSettings'));
const Kumosi = lazy(() => import('@/features/kumosi/Kumosi'));
const PaposProfile = lazy(() => import('./PaposProfile'));
const ActiveCallProvider = lazy(() => import('@/components/calls/ActiveCallProvider').then(module => ({ default: module.ActiveCallProvider })));
const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, retry: 1, refetchOnWindowFocus: false } } });
export function PaposGate({ children }: { children: ReactNode }) {
  useUiLocale();
  const { user, profile, loading, refreshProfile } = useAuth(); const location = useLocation();
  if (loading) return <Loading />;
  if (!user) return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  if (!profile) return <main className="min-h-screen-safe safe-top p-6 space-y-4"><p>{uiText("Não foi possível carregar o perfil.")}</p><Button onClick={() => void refreshProfile()}>{uiText("Tentar novamente")}</Button></main>;
  if (!profile.onboarding_completed) return <main className="min-h-screen-safe safe-top p-6 space-y-4"><h1 className="text-2xl font-bold">{uiText("Conclui a tua conta")}</h1><p>{uiText("A tua conta é partilhada com a Yamilook. Conclui os dados pendentes e volta à KOSOLOLA.")}</p><Button asChild><a href={`https://www.yamilook.com/onboarding?lang=${encodeURIComponent(uiLocale())}`}>{uiText("Continuar a inscrição")}</a></Button></main>;
  return <>{children}</>;
}
export function PaposCallLayout() {
  useUiLocale();
  const location = useLocation();
  return <ActiveCallProvider>
    <PaposBoundary key={location.pathname}>
      <Suspense fallback={<Loading />}><Outlet /></Suspense>
    </PaposBoundary>
  </ActiveCallProvider>;
}
function Loading() {
  useUiLocale(); return <div role="status" className="h-screen-safe flex items-center justify-center">{uiText("A carregar a KOSOLOLA…")}</div>; }
function PaposRuntime() {
  useUiLocale();
  usePaposViewport();
  const [updateReady, setUpdateReady] = useState(false);
  const { user } = useAuth();
  useEffect(() => {
    if (!user) return;
    const refresh = () => { if (document.visibilityState === 'visible') void refreshCallPush(user.id).catch(() => {}); };
    refresh(); document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [user?.id]);
  useEffect(() => {
    // Keep gesture recovery available after iOS interrupts audio in the background.
    const unlock = () => { unlockCallAudio(); };
    document.addEventListener('click', unlock, true); document.addEventListener('touchstart', unlock, true); document.addEventListener('keydown', unlock, true);
    const update = () => setUpdateReady(true); window.addEventListener('papos:update-ready', update);
    return () => { document.removeEventListener('click', unlock, true); document.removeEventListener('touchstart', unlock, true); document.removeEventListener('keydown', unlock, true); window.removeEventListener('papos:update-ready', update); };
  }, []);
  return <>{(androidFcm || import.meta.env.VITE_KOSOLOLA_IOS === 'true') && <NativePushRuntime />}<OnlineStatusTracker /><GlobalMessageNotifier /><ThemeSync />
    {updateReady && <aside className="fixed top-0 safe-top inset-x-0 z-[200] p-3 bg-primary text-primary-foreground flex items-center justify-between gap-3"><span className="text-sm">{uiText("Nova versão disponível. Durante uma chamada, a atualização aguarda o seu fim.")}</span><Button variant="outline" onClick={() => deferCallUpdate(() => window.location.reload())}>{uiText("Atualizar")}</Button></aside>}
    <PaposBoundary><Suspense fallback={<Loading />}><Routes>
      <Route path="/login" element={<PaposLogin />} /><Route path="/welcome" element={<Navigate to="/login" replace />} />
      <Route path="/maguela-login" element={<MaguelaAuthorization kosolola />} />
      <Route path="/install" element={<PaposInstall />} />
      <Route element={<PaposGate><PaposCallLayout /></PaposGate>}>
      <Route path="/" element={<Navigate to="/papos" replace />} />
      <Route element={<PaposConversations />}>
      <Route path="/papos" element={null} />
      <Route path="/chat/:conversationId" element={<Chat />} />
      </Route>
      <Route path="/share/afroloc/:addressCode" element={<SharePostToKosolola />} />
      <Route path="/share/post/:postId" element={<SharePostToKosolola />} />
      <Route path="/facturacao" element={<WalletAccessGate><BillingPilot /></WalletAccessGate>} />
      <Route path="/payment-point" element={<WalletAccessGate><PaymentPoint /></WalletAccessGate>} />
      <Route path="/payment-point/:id" element={<WalletAccessGate><PaymentPoint /></WalletAccessGate>} />
      <Route path="/kumbu" element={<WalletAccessGate><KumbuWallet /></WalletAccessGate>} />
      <Route path="/kumbu/history" element={<WalletAccessGate><KumbuHistory /></WalletAccessGate>} />
      <Route path="/ranking" element={<WalletAccessGate><RankingPage /></WalletAccessGate>} />
      <Route path="/creator/apply" element={<WalletAccessGate><CreatorApply /></WalletAccessGate>} />
      <Route path="/payouts" element={<WalletAccessGate><KumbuPayouts /></WalletAccessGate>} />
      <Route path="/contacts" element={<Contacts />} />
      <Route path="/calls" element={<div className="h-screen-safe overflow-y-auto pb-[calc(5rem+env(safe-area-inset-bottom,0px))]"><Calls /><BottomNav /></div>} />
      <Route path="/scheduled-call/:sessionId" element={<ScheduledCallRoom />} />
      <Route path="/call/:callId" element={<Call />} />
      <Route path="/status" element={<Status />} />
      <Route path="/settings" element={<PaposSettings />} />
      <Route path="/kumosi" element={<Kumosi />} />
      <Route path="/profile" element={<PaposProfile />} />
      <Route path="/perfil" element={<Navigate to="/profile" replace />} />
      <Route path="/profile/:userId" element={<PaposProfile />} />
      <Route path="/join/:code" element={<JoinGroup />} />
      </Route>
      <Route path="*" element={<main className="min-h-screen-safe safe-top p-6 space-y-4"><h1 className="text-xl font-bold">{uiText("Esta página não está na KOSOLOLA")}</h1><Button asChild><Link to="/papos">{uiText("Voltar às conversas")}</Link></Button><Button asChild variant="outline"><a href={user?.id ? `https://www.yamilook.com/kosolola-muxi#${encodeURIComponent(user.id)}` : undefined}>{uiText("Abrir Yamilook")}</a></Button></main>} />
    </Routes></Suspense></PaposBoundary></>;
}
export default function PaposApp() {
  useUiLocale();
  return <AppSurfaceContext.Provider value="papos"><QueryClientProvider client={queryClient}><AuthProvider><TooltipProvider><Toaster /><Sonner /><BrowserRouter basename="/papos-app"><PaposRuntime /></BrowserRouter></TooltipProvider></AuthProvider></QueryClientProvider></AppSurfaceContext.Provider>;
}
