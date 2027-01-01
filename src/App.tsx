import { useMuxiDesktop } from '@/hooks/useMuxiDesktop';
import { useAppSurface } from '@/lib/app-surface';
import Reveillon, { ResumeReveillon } from "@/features/trusted-invites/Reveillon";
import { uiText } from '@/i18n/ui-copy';
import {ReleaseInbox} from '@/features/ReleaseCenter';
import { NativePushRuntime } from '@/features/native-push/NativePush';
import { profileHandoff } from "@/lib/profile-handoff";
import MaguelaLogin from "./pages/MaguelaLogin";
import { AdminAreaGuard, AdminAreaPage } from '@/features/admin-areas/AdminAreas';
import { WalletAccessGate } from '@/features/payment-point/WalletAccess';
import {FriendRequestAlerts} from '@/features/friend-requests/alerts';
import { isPilotPath, pilotRoutes } from './features/dangereux/paths';
import { loadingText } from '@/i18n/startup-copy';
import {afrolocReturn} from './features/locaccess/return-path';
import { AppLoadingScreen } from '@/components/AppStartupBoundary';
import { recoverApplicationAssets } from '@/lib/app-assets';
import { deferCallUpdate } from '@/lib/call-update-guard';
import { getSharedAudioContext } from '@/lib/audio-context';
import { useState, useEffect, Suspense, lazy, Component } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation, Outlet } from "react-router-dom";
import { AnimatePresence } from "framer-motion";
import { AuthProvider, useAuth } from "@/hooks/useAuth";
import { OnlineStatusTracker } from "@/components/OnlineStatusTracker";
import { LiveStreamProvider } from "@/components/live/LiveStreamProvider";
import { GlobalMessageNotifier } from "@/components/GlobalMessageNotifier";
import { GlobalLiveInviteNotifier } from "@/components/GlobalLiveInviteNotifier";
import { GlobalMokubicoSalaInvites } from "@/features/mokubico/components/GlobalMokubicoSalaInvites";
import { KumbuEarnNotifier } from "@/components/KumbuEarnNotifier";
import ThemeSync from "@/components/ThemeSync";
import { AutomaticAccountBackup } from "@/components/AutomaticAccountBackup";


// Lazy load the ActiveCallProvider since it imports heavy WebRTC hooks
const ActiveCallProvider = lazy(() => import("@/components/calls/ActiveCallProvider").then(m => ({ default: m.ActiveCallProvider })));

// Lazy load all pages for faster initial load (Instagram/TikTok style)
const DangereuxPilot = lazy(() => import('./features/dangereux/Access'));
const pilotRoutesElements = pilotRoutes.map(path => <Route key={path} path={path} element={<DangereuxPilot />} />);
const AccessVisit = lazy(() => import("./features/locaccess/AccessVisit"));
const ShareAfrolocToYamilook = lazy(() => import("./features/sharing/ShareAfrolocToYamilook"));
const CurrentAfrolocCard = lazy(() => import("./features/afroloc-card/CurrentAfrolocCard"));
const AfrolocRegistry = lazy(() => import("./features/afroloc-experience/AfrolocRegistry"));
const AfrolocExperience = lazy(() => import("./features/afroloc-experience/AfrolocExperience"));
const Home = lazy(() => import("./pages/Home"));
const Login = lazy(() => import("./pages/Login"));
const MaguelaAuthorization = lazy(() => import("./features/maguela-login/Authorization"));
const Register = lazy(() => import("./pages/Register"));
const ReveillonProjection = lazy(() => import("./features/mokubico/components/ReveillonProjection"));
const TrustedInviteRegistration = lazy(() => import("./features/trusted-invites/TrustedInviteRegistration"));
const ResumeRegistration = lazy(() => import("./pages/ResumeRegistration"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const Onboarding = lazy(() => import("./pages/Onboarding"));
const Profile = lazy(() => import("./pages/Profile"));
const PublicPost = lazy(() => import("./pages/PublicPost"));
const PublicProfile = lazy(() => import("./pages/PublicProfile"));
const NotFound = lazy(() => import("./pages/NotFound"));
const Contacts = lazy(() => import("./pages/Contacts"));
const Chat = lazy(() => import("./pages/Chat"));
const Settings = lazy(() => import("./pages/Settings"));
const Calls = lazy(() => import("./pages/Calls"));
const ScheduledCallRoom = lazy(() => import('@/features/scheduled-calls/ScheduledCallRoom'));
const Call = lazy(() => import("./pages/Call"));
const Status = lazy(() => import("./pages/Status"));
const WebKumosi = lazy(() => import('./features/kumosi/Kumosi'));
const WebCard = lazy(() => import('./features/papos/PaposProfile').then(m => ({ default: m.TapCard })));

function MyAfroCard() {
  const { user, profile } = useAuth();
  if (!user || profile?.id !== user.id) return <PageLoader />;
  return <main className="mx-auto max-w-lg space-y-5 p-5 safe-top">
    <a className="inline-block py-3 underline" href="/muxi">← Muxi</a>
    <WebCard key={user.id} id={user.id} name={profile.display_name || profile.username || ''} />
  </main>;
}

const Feed = lazy(() => import("./pages/Feed"));
const Discover = lazy(() => import("./pages/Discover"));
const DevTools = lazy(() => import("./pages/DevTools"));
const AdminAreas = lazy(() => import('./features/admin-areas/AdminAreas'));
const AdminCampaigns = lazy(() => import('./features/admin-areas/AdminCampaigns'));
const AdminTrustedInvites = lazy(() => import('./features/admin-areas/AdminTrustedInvites'));
const AdminTechnical = lazy(() => import('./features/admin-areas/AdminTechnical'));
const Admin = lazy(() => import("./pages/Admin"));
const AccessDashboard = lazy(() => import('./features/access-dashboard/AccessDashboard'));
const Moderation = lazy(() => import("./pages/Moderation"));
const ChuvaEvent = lazy(() => import("./pages/ChuvaEvent"));
const PublicBusiness = lazy(() => import("./pages/PublicBusiness"));
const MyBusiness = lazy(() => import("./pages/MyBusiness"));
const Advertising = lazy(() => import("./pages/Advertising"));
const Notifications = lazy(() => import("./pages/Notifications"));
const BrandBook = lazy(() => import("./pages/BrandBook"));
const JoinGroup = lazy(() => import("./pages/JoinGroup"));
const TermsOfService = lazy(() => import("./pages/TermsOfService"));
const PrivacyPolicy = lazy(() => import("./pages/PrivacyPolicy"));
const ServiceDirectory = lazy(() => import("./features/services/Directory"));
const HelpCenter = lazy(() => import("./pages/HelpCenter"));
const LiveHub = lazy(() => import("./pages/LiveHub"));
const BandaHub = lazy(() => import("./pages/BandaHub"));
const Live = lazy(() => import("./pages/Live"));
const Ritmos = lazy(() => import("./pages/Ritmos"));
const Palco = lazy(() => import("./pages/Palco"));
const PalcoDetail = lazy(() => import("./pages/PalcoDetail"));
const CreatePalco = lazy(() => import("./pages/CreatePalco"));
const RodaView = lazy(() => import("./pages/RodaView"));
const VoicePool = lazy(() => import("./pages/VoicePool"));
const VoiceDetail = lazy(() => import("./pages/VoiceDetail"));
const CheckoutVoice = lazy(() => import("./pages/CheckoutVoice"));
const PurchaseSuccess = lazy(() => import("./pages/PurchaseSuccess"));
const GuideDashboard = lazy(() => import("./pages/GuideDashboard"));
const PalcoManage = lazy(() => import("./pages/PalcoManage"));
const Welcome = lazy(() => import("./pages/Welcome"));
const PromoVideos = lazy(() => import("./pages/PromoVideos"));
const Apply = lazy(() => import("./pages/Apply"));
const TalatonaFairDraft = lazy(() => import("./features/talatona-fair/TalatonaFairDraft"));
const Install = lazy(() => import("./pages/Install"));
const Presentation = lazy(() => import("./pages/Presentation"));
const PresentationPrint = lazy(() => import("./pages/PresentationPrint"));
const UserAccountsManualPrint = lazy(() => import("./pages/UserAccountsManualPrint"));
const StudioHome = lazy(() => import("./features/studio-premium/StudioHome"));
const MokubHome = lazy(() => import("./features/mokubico/routes/MokubHome"));
const MokubicoSpace = lazy(() => import("./features/mokubico/routes/MokubicoSpace"));
const MokubicoConversa = lazy(() => import("./features/mokubico/routes/MokubicoConversa"));

// Academia da Banda
const AcademiaHome = lazy(() => import("./features/academia/routes/AcademiaHome"));
const AcademiaCreateSession = lazy(() => import("./features/academia/routes/AcademiaCreateSession"));
const AcademiaSession = lazy(() => import("./features/academia/routes/AcademiaSession"));
const MentorProfileScreen = lazy(() => import("./features/academia/routes/MentorProfileScreen"));
const AcademiaCommunities = lazy(() => import('./features/academia/routes/AcademiaCommunities'));
const AcademiaCohort = lazy(() => import('./features/academia/routes/AcademiaCohort'));
const AcademiaPublicWork = lazy(() => import('./features/academia/routes/AcademiaPublicWork'));
const AcademiaLearning = lazy(() => import('./features/academia/routes/AcademiaLearning'));
const AcademiaLearningGoal = lazy(() => import('./features/academia/routes/AcademiaLearningGoal'));
const AcademiaLiveRoom = lazy(() => import("./features/academia/routes/AcademiaLiveRoom"));

// Kumbu (monetização)
const Caminho = lazy(() => import("./pages/Caminho"));
const BillingPilot = lazy(() => import("./features/billing/BillingPilot"));
const PaymentPoint = lazy(() => import("./features/payment-point/PaymentPoint"));
const KumbuWallet = lazy(() => import("./features/kumbu/routes/KumbuWallet"));
const KumbuHistory = lazy(() => import("./features/kumbu/routes/KumbuHistory"));
const RankingPage = lazy(() => import("./features/kumbu/routes/Ranking"));
const CreatorApply = lazy(() => import("./features/kumbu/routes/CreatorApply"));
const KumbuPayouts = lazy(() => import("./features/kumbu/routes/Payouts"));
const AdminMonetization = lazy(() => import("./features/kumbu/routes/AdminMonetization"));
const AdminApplications = lazy(() => import("./features/kumbu/routes/AdminApplications"));
const AdminAfrolocCertifications = lazy(() => import("./features/kumbu/routes/AdminAfrolocCertifications"));
const AdminPayoutsPage = lazy(() => import("./features/kumbu/routes/AdminPayouts"));
const AdminMentors = lazy(() => import("./pages/AdminMentors"));
const AdminBilling = lazy(() => import("./pages/AdminBilling"));

const PageLoader = AppLoadingScreen;

// Detects the "stale service worker" state: a returning user's cached app shell
// references chunk filenames that no longer exist after a new deploy, so the
// dynamic import() rejects with a network/loading error.
function isChunkLoadError(error: unknown): boolean {
  const msg = String((error as Error)?.message || error || "");
  return /loading chunk|dynamically imported module|importing a module script failed|failed to fetch dynamically/i.test(
    msg
  );
}

// Self-heal: unregister the (stale) service worker, drop its caches, then reload
// so the browser fetches the current deploy fresh. Guarded against reload loops.
async function clearCachesAndReload() {
  try {
    await recoverApplicationAssets('/');
  } catch (e) {
    console.error("[clearCachesAndReload]", e);
  } finally {
    deferCallUpdate(() => window.location.reload());
  }
}

// Error boundary to catch lazy-load (chunk) failures and prevent blank screen

const CHUNK_RECOVERY_KEY = "sw-chunk-recovery-at";

class LazyLoadErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[LazyLoadErrorBoundary]", error, info);
    // A chunk-load failure on a returning user is almost always a stale service
    // worker pointing at deleted chunks. Auto-recover once (avoid reload loops).
    if (isChunkLoadError(error)) {
      try {
        const last = Number(sessionStorage.getItem(CHUNK_RECOVERY_KEY) || 0);
        if (Date.now() - last > 20000) {
          sessionStorage.setItem(CHUNK_RECOVERY_KEY, String(Date.now()));
          clearCachesAndReload();
        }
      } catch { /* Keep the visible retry controls if storage is unavailable. */ }
    }
  }

  handleRetry = () => {
    this.setState({ hasError: false });
  };

  handleReload = () => {
    // Thorough reload: clear the stale SW + caches so we don't reload the same
    // broken shell.
    clearCachesAndReload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex flex-col items-center justify-center bg-background gap-4 px-6 text-center">
          <div className="w-16 h-16 rounded-2xl bg-destructive/10 flex items-center justify-center mb-2">
            <span className="text-3xl">⚠️</span>
          </div>
          <h2 className="text-lg font-semibold text-foreground">{loadingText("Erro ao carregar a página")}</h2>
          <p className="text-sm text-muted-foreground max-w-xs">
            {loadingText("Não foi possível apresentar esta página. Tenta novamente ou recarrega a aplicação.")}
          </p>
          <div className="flex gap-3">
            <button
              onClick={this.handleRetry}
              className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-sm font-medium"
            >
              {loadingText("Tentar novamente")}
            </button>
            <button
              onClick={this.handleReload}
              className="px-4 py-2 rounded-xl bg-secondary text-secondary-foreground text-sm font-medium"
            >
              {loadingText("Recarregar")}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // TikTok/Instagram-style: show stale data instantly, refetch in background
      staleTime: 1000 * 60 * 5, // 5 minutes
      gcTime: 1000 * 60 * 30, // 30 minutes cache
      refetchOnWindowFocus: false,
      retry: 1,
      networkMode: 'offlineFirst',
    },
  },
});

function KosololaProfileGuard({ children }: { children: ReactNode }) {
  const { pathname, hash } = useLocation();
  const { loading, user, profile, signOut } = useAuth();
  const [cancelled, setCancelled] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!/^\/kosolola-(?:profile|muxi|areas|acessos)\/*$/i.test(pathname)) return <>{children}</>;
  if (loading) return <PageLoader />;
  const state = profileHandoff(hash, user?.id, profile?.id);
  if (!cancelled && state === 'allow') return <>{children}</>;
  const login = async () => {
    setBusy(true);
    try {
      if (user) await signOut('local');
      window.location.replace('/login');
    } catch {
      setBusy(false);
      setFailed(true);
    }
  };
  return <main className="min-h-screen bg-background text-foreground grid place-items-center p-6">
    <section className="max-w-sm space-y-5 text-center" role="alert">
      <h1 className="text-xl font-semibold">{cancelled ? 'Abertura cancelada' : state === 'different' ? 'Conta diferente detectada' : 'Confirme a sua conta'}</h1>
      <p>{cancelled ? 'Pode fechar esta janela e voltar à KOSOLOLA.' :
        state === 'different' ? 'A conta da YAMILOOK é diferente da conta da KOSOLOLA. Pode cancelar ou terminar a sessão da YAMILOOK neste navegador e entrar com a conta correcta.' :
        state === 'login' ? 'Entre com a conta da KOSOLOLA e volte a abrir o perfil a partir da conversa.' :
        'Não foi possível confirmar a identidade. Feche esta janela e tente novamente na KOSOLOLA.'}</p>
      {failed && <p>{uiText('Não foi possível terminar a sessão. Tente novamente.')}</p>}
      {!cancelled && <>
        {(state === 'different' || state === 'login') && <button disabled={busy} className="block w-full rounded-xl bg-primary text-primary-foreground p-3" onClick={() => void login()}>{user ? 'Sair da YAMILOOK e iniciar sessão' : 'Iniciar sessão'}</button>}
        <button disabled={busy} className="p-3 underline" onClick={() => setCancelled(true)}>Cancelar</button>
      </>}
    </section>
  </main>;
}

function ProtectedRoute({ children, skipOnboardingCheck }: { children: React.ReactNode; skipOnboardingCheck?: boolean }) {
  const protectedLocation = useLocation();
  const { user, profile, loading, profileError, refreshProfile, signOut, recoveringPassword } = useAuth();
  if (recoveringPassword) return <Navigate to="/reset-password" replace />;
  
  if (loading) {
    return <PageLoader />;
  }
  
  if (!user) {
    return <Navigate to={(protectedLocation.pathname.startsWith("/afroloc") || (protectedLocation.pathname==="/notifications" || protectedLocation.pathname==="/meus-negocios")) ? `/login?next=${encodeURIComponent(protectedLocation.pathname+protectedLocation.search+(protectedLocation.hash==='#njila'?'#njila':''))}` : "/welcome"} replace />;
  }

  // Do not expose protected content while the profile is still being fetched.
  if (!skipOnboardingCheck && !profile) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 text-center">
        <p role={profileError ? 'alert' : 'status'}>
          {profileError ? 'Não foi possível carregar o perfil. Verifique a ligação e tente novamente.' : 'A carregar perfil…'}
        </p>
        {profileError && (
          <>
            <button type="button" onClick={() => void refreshProfile()} className="rounded-lg bg-primary px-5 py-3 text-primary-foreground">
              {loadingText("Tentar novamente")}
            </button>
            <button type="button" onClick={() => void signOut('local')} className="rounded-lg px-5 py-2 underline">
              {loadingText("Iniciar sessão novamente")}
            </button>
          </>
        )}
      </div>
    );
  }

  // Redirect to onboarding if not completed (except on the onboarding page itself)
  if (!skipOnboardingCheck && profile && !profile.onboarding_completed) {
    return <Navigate to={(protectedLocation.pathname.startsWith("/afroloc/acesso/") || protectedLocation.pathname.startsWith("/afroloc/partilhar/") || (protectedLocation.pathname==="/notifications" || protectedLocation.pathname==="/meus-negocios")) ? `/onboarding?next=${encodeURIComponent(protectedLocation.pathname+protectedLocation.search+(protectedLocation.hash==='#njila'?'#njila':''))}` : "/onboarding"} replace />;
  }
  
  const path = protectedLocation.pathname.replace(/\/+$/, '');
  return sectionPaths.has(path) || /^\/(call|scheduled-call|chat|mokubico|academia)\/[^/]+$/.test(path) || path === '/calls'
    ? <SectionLayout path={path}>{children}</SectionLayout>
    : <>{children}</>;
}

const DesktopSection = lazy(() => import('./pages/Feed').then(m => ({ default: m.DesktopSection })));
const sectionPaths = new Set([
  '/mokubico', '/studio', '/academia', '/papos', '/perfil', '/profile', '/contacts',
  '/kumosi', '/afrofintek-card', '/afroloc', '/meus-negocios', '/reveillon',
  '/notifications', '/discover', '/payment-point', '/kumbu',
]);
function SectionLayout({ path, children }: { path: string; children: ReactNode }) {
  const surface = useAppSurface();
  const desktop = useMuxiDesktop();
  if (desktop && surface === 'yamilook' && import.meta.env.VITE_NATIVE_EVENT !== 'true') {
    return <DesktopSection key={path}>{children}</DesktopSection>;
  }
  return <>{children}</>;
}

function PublicRoute({ children }: { children: React.ReactNode }) {
  const { user, loading, recoveringPassword } = useAuth();
  const location = useLocation();
  if (recoveringPassword) return <Navigate to="/reset-password" replace />;
  
  if (loading) {
    return <PageLoader />;
  }
  
  if (user) {
    return <Navigate to={afrolocReturn(location.search) || "/feed"} replace />;
  }
  
  return <>{children}</>;
}

function PersistentConversa() {
  const { pathname, state } = useLocation();
  const { user } = useAuth();
  const visiting = pathname.match(/^\/mokubico\/conversa\/([^/]+)\/?$/)?.[1];
  const [pinned, setPinned] = useState<string>();
  const id = visiting || pinned;
  if (!id || !user) return null;
  return <ProtectedRoute><Suspense fallback={null}><MokubicoConversa key={user.id + id} id={id}
    minimized={!visiting} acceptedSalaInvite={!!visiting && state?.acceptedSalaInvite === true} onPin={setPinned} /></Suspense></ProtectedRoute>;
}

function AnimatedRoutes() {
  const location = useLocation();
  
  return (
    <LazyLoadErrorBoundary>
    <Suspense fallback={<PageLoader />}>
      <AnimatePresence mode="wait">
        <Routes location={location}>
          <Route path="/" element={<ProtectedRoute><ReleaseInbox home/><Home /></ProtectedRoute>} />
          <Route path="/onboarding" element={<Onboarding />} />
          <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
          <Route path="/kosolola-muxi" element={<ProtectedRoute><Feed /></ProtectedRoute>} />
          <Route path="/kosolola-areas" element={<ProtectedRoute><AdminAreas /></ProtectedRoute>} />
          <Route path="/kosolola-acessos" element={<ProtectedRoute><AccessDashboard /></ProtectedRoute>} />
          <Route path="/kosolola-profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
          <Route path="/profile/:userId" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
          <Route path="/contacts" element={<ProtectedRoute><Contacts /></ProtectedRoute>} />
          <Route path="/chat/:conversationId" element={<ProtectedRoute><Chat /></ProtectedRoute>} />
          <Route path="/maguela-login" element={<MaguelaLogin />} />
          <Route path="/settings" element={<ProtectedRoute><Settings /></ProtectedRoute>} />
          <Route path="/calls" element={<ProtectedRoute><Calls /></ProtectedRoute>} />
          <Route path="/scheduled-call/:sessionId" element={<ProtectedRoute><ScheduledCallRoom /></ProtectedRoute>} />
          <Route path="/call/:callId" element={<ProtectedRoute><Call /></ProtectedRoute>} />
          <Route path="/status" element={<ProtectedRoute><Status /></ProtectedRoute>} />
          {pilotRoutesElements}
          <Route path="/post/:postId" element={<PublicPost />} />
          <Route path="/feed" element={<ProtectedRoute><Feed /></ProtectedRoute>} />
          <Route path="/kumosi" element={<ProtectedRoute><WebKumosi /></ProtectedRoute>} />
          <Route path="/afrofintek-card" element={<ProtectedRoute><MyAfroCard /></ProtectedRoute>} />
          <Route path="/muxi" element={<ProtectedRoute><Feed /></ProtectedRoute>} />
          <Route path="/studio" element={<ProtectedRoute><StudioHome /></ProtectedRoute>} />
          <Route path="/mokubico" element={<ProtectedRoute><MokubHome /></ProtectedRoute>} />
          <Route path="/academia" element={<ProtectedRoute><AcademiaHome /></ProtectedRoute>} />
          <Route path="/academia/create" element={<ProtectedRoute><AcademiaCreateSession /></ProtectedRoute>} />
          <Route path="/academia/comunidades" element={<AcademiaCommunities />} />
          <Route path="/academia/comunidades/:slug" element={<AcademiaCommunities />} />
          <Route path="/academia/comunidades/:slug/turmas/:cohortId" element={<AcademiaCohort />} />
          <Route path="/academia/trabalhos/:workId" element={<AcademiaPublicWork />} />
          <Route path="/academia/percursos" element={<ProtectedRoute><AcademiaLearning /></ProtectedRoute>} />
          <Route path="/academia/percursos/:goalId" element={<ProtectedRoute><AcademiaLearningGoal /></ProtectedRoute>} />
          <Route path="/academia/live/:sessionId" element={<ProtectedRoute><AcademiaLiveRoom /></ProtectedRoute>} />
          <Route path="/academia/mentor/:mentorId" element={<ProtectedRoute><MentorProfileScreen /></ProtectedRoute>} />
          <Route path="/academia/:sessionId" element={<ProtectedRoute><AcademiaSession /></ProtectedRoute>} />
          <Route path="/mokubico/conversa/:id" element={null} />
          <Route path="/mokubico/:space" element={<ProtectedRoute><MokubicoSpace /></ProtectedRoute>} />
          <Route path="/papos" element={<ProtectedRoute><Home /></ProtectedRoute>} />
          <Route path="/perfil" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
          <Route path="/ritmos" element={<ProtectedRoute><Ritmos /></ProtectedRoute>} />
          
          <Route path="/palco" element={<ProtectedRoute><Palco /></ProtectedRoute>} />
          <Route path="/palco/dashboard" element={<ProtectedRoute><GuideDashboard /></ProtectedRoute>} />
          <Route path="/palco/:palcoId/manage" element={<ProtectedRoute><PalcoManage /></ProtectedRoute>} />
          <Route path="/palco/create" element={<ProtectedRoute><CreatePalco /></ProtectedRoute>} />
          <Route path="/palco/:palcoId/edit" element={<ProtectedRoute><CreatePalco /></ProtectedRoute>} />
          <Route path="/palco/:palcoId" element={<ProtectedRoute><PalcoDetail /></ProtectedRoute>} />
          <Route path="/palco/:palcoId/roda/:rodaId" element={<ProtectedRoute><RodaView /></ProtectedRoute>} />
          <Route path="/palco/:palcoId/roda/:rodaId/voices" element={<ProtectedRoute><VoicePool /></ProtectedRoute>} />
          <Route path="/palco/:palcoId/roda/:rodaId/voz/:vozId" element={<ProtectedRoute><VoiceDetail /></ProtectedRoute>} />
          <Route path="/palco/:palcoId/roda/:rodaId/checkout" element={<ProtectedRoute><CheckoutVoice /></ProtectedRoute>} />
          <Route path="/palco/:palcoId/roda/:rodaId/success" element={<ProtectedRoute><PurchaseSuccess /></ProtectedRoute>} />
          <Route path="/discover" element={<ProtectedRoute><Discover /></ProtectedRoute>} />
          <Route path="/dev" element={<DevTools />} />
          <Route path="/dev-tools" element={<DevTools />} />
          <Route path="/admin" element={<ProtectedRoute><Admin /></ProtectedRoute>} />
          <Route path="/admin/areas" element={<ProtectedRoute><AdminAreas /></ProtectedRoute>} />
          <Route path="/admin/actualizacoes" element={<ProtectedRoute><AdminCampaigns /></ProtectedRoute>} />
          <Route path="/admin/convites" element={<ProtectedRoute><AdminCampaigns /></ProtectedRoute>} />
          <Route path="/admin/campanhas" element={<ProtectedRoute><AdminCampaigns /></ProtectedRoute>} />
          <Route path="/admin/convites-confianca" element={<ProtectedRoute><AdminTrustedInvites /></ProtectedRoute>} />
          <Route path="/admin/ferramentas" element={<ProtectedRoute><AdminTechnical /></ProtectedRoute>} />
          <Route path="/admin/enderecos" element={<ProtectedRoute><AdminAreaPage area="admin_addresses"><AfrolocRegistry /></AdminAreaPage></ProtectedRoute>} />
          <Route path="/admin/acessos" element={<ProtectedRoute><AccessDashboard /></ProtectedRoute>} />
          <Route path="/admin/monetization" element={<ProtectedRoute><AdminAreaGuard area="admin_monetization"><AdminMonetization /></AdminAreaGuard></ProtectedRoute>} />
          <Route path="/admin/applications" element={<ProtectedRoute><AdminAreaGuard area="admin_creators"><AdminApplications /></AdminAreaGuard></ProtectedRoute>} />
          <Route path="/afroloc/partilhar/:code" element={<ProtectedRoute><ShareAfrolocToYamilook /></ProtectedRoute>} />
          <Route path="/afroloc/acesso/:handle" element={<ProtectedRoute><AccessVisit /></ProtectedRoute>} />
          <Route path="/afroloc/cartao" element={<ProtectedRoute><CurrentAfrolocCard /></ProtectedRoute>} />
          <Route path="/afroloc" element={<ProtectedRoute><CurrentAfrolocCard /></ProtectedRoute>} />
          <Route path="/afroloc/comunidade" element={<ProtectedRoute><AfrolocRegistry /></ProtectedRoute>} />
          <Route path="/afroloc/enderecos" element={<ProtectedRoute><AfrolocExperience /></ProtectedRoute>} />
          <Route path="/admin/afroloc-certifications" element={<ProtectedRoute><AdminAreaGuard area="admin_certifications"><AdminAfrolocCertifications /></AdminAreaGuard></ProtectedRoute>} />
          <Route path="/admin/payouts" element={<ProtectedRoute><AdminAreaGuard area="admin_payouts"><AdminPayoutsPage /></AdminAreaGuard></ProtectedRoute>} />
          <Route path="/admin/mentors" element={<ProtectedRoute><AdminMentors /></ProtectedRoute>} />
          <Route path="/admin/billing" element={<ProtectedRoute><AdminBilling /></ProtectedRoute>} />
          <Route path="/moderation" element={<ProtectedRoute><Moderation /></ProtectedRoute>} />
          <Route path="/app/chuva-de-ideias" element={<ChuvaEvent />} />
          <Route path="/eventos/reveillon-2027" element={<ChuvaEvent />} />
          <Route path="/negocio/:handle" element={<PublicBusiness />} />
          <Route path="/meus-negocios" element={<ProtectedRoute><MyBusiness /></ProtectedRoute>} />
          <Route path="/advertising" element={<ProtectedRoute><Advertising /></ProtectedRoute>} />
          <Route path="/notifications" element={<ProtectedRoute><Notifications /></ProtectedRoute>} />
          <Route path="/caminho" element={<Caminho />} />
          <Route path="/app/caminho" element={<Caminho />} />
          <Route path="/facturacao" element={<ProtectedRoute><WalletAccessGate><BillingPilot /></WalletAccessGate></ProtectedRoute>} />
          <Route path="/payment-point" element={<ProtectedRoute><WalletAccessGate><PaymentPoint /></WalletAccessGate></ProtectedRoute>} />
          <Route path="/payment-point/:id" element={<ProtectedRoute><WalletAccessGate><PaymentPoint /></WalletAccessGate></ProtectedRoute>} />
          <Route path="/kumbu" element={<ProtectedRoute><WalletAccessGate><KumbuWallet /></WalletAccessGate></ProtectedRoute>} />
          <Route path="/kumbu/history" element={<ProtectedRoute><WalletAccessGate><KumbuHistory /></WalletAccessGate></ProtectedRoute>} />
          <Route path="/ranking" element={<ProtectedRoute><WalletAccessGate><RankingPage /></WalletAccessGate></ProtectedRoute>} />
          <Route path="/creator/apply" element={<ProtectedRoute><WalletAccessGate><CreatorApply /></WalletAccessGate></ProtectedRoute>} />
          <Route path="/payouts" element={<ProtectedRoute><WalletAccessGate><KumbuPayouts /></WalletAccessGate></ProtectedRoute>} />
          <Route path="/brand-book" element={<BrandBook />} />
          <Route path="/promo" element={<PromoVideos />} />
          <Route path="/apply" element={<Apply />} />
          <Route path="/feira-natalicia-talatona" element={<TalatonaFairDraft />} />
          <Route path="/install" element={<Install />} />
          <Route path="/apresentacao" element={<Presentation />} />
          <Route path="/apresentacao/pdf" element={<PresentationPrint />} />
          <Route path="/manual/contas" element={<UserAccountsManualPrint />} />
          <Route path="/manual/contas/pdf" element={<UserAccountsManualPrint />} />
          <Route path="/terms" element={<TermsOfService />} />
          <Route path="/privacy" element={<PrivacyPolicy />} />
          <Route path="/servicos-do-bairro" element={<ServiceDirectory />} />
          <Route path="/help" element={<HelpCenter />} />
          <Route path="/join/:code" element={<JoinGroup />} />
          {/* ONE shared LiveStreamProvider across the banda hub and the live
              view so the host's room survives navigation (/banda → /live/:id).
              Separate providers were unmounting the room mid-transition, which
              ended the live the instant it opened. */}
          <Route
            element={
              <ProtectedRoute>
                <LiveStreamProvider>
                  <Outlet />
                </LiveStreamProvider>
              </ProtectedRoute>
            }
          >
            {/* Keep the frame inside the provider. Entering a room must not remount it. */}
            <Route path="/banda" element={<SectionLayout path="/banda"><BandaHub /></SectionLayout>} />
            <Route path="/live" element={<SectionLayout path="/live"><LiveHub /></SectionLayout>} />
            <Route path="/live/:sessionId" element={<SectionLayout path="/live"><Live /></SectionLayout>} />
          </Route>
          <Route path="/login" element={<PublicRoute><Login /></PublicRoute>} />
          <Route path="/maguela-login" element={<MaguelaAuthorization />} />
          <Route path="/register" element={<PublicRoute><Register /></PublicRoute>} />
          {/* Keep the recovery code visible after a trusted account establishes its session. */}
          <Route path="/reveillon/projeccao" element={<ProtectedRoute><Suspense fallback={null}><ReveillonProjection /></Suspense></ProtectedRoute>} />
          <Route path="/reveillon" element={<ProtectedRoute><Reveillon /></ProtectedRoute>} />
          <Route path="/convite-confianca" element={<TrustedInviteRegistration />} />
          <Route path="/welcome" element={<PublicRoute><Welcome /></PublicRoute>} />
          <Route path="/app/retomar" element={<PublicRoute><ResumeRegistration /></PublicRoute>} />
          <Route path="/retomar" element={<PublicRoute><ResumeRegistration /></PublicRoute>} />
          <Route path="/forgot-password" element={<PublicRoute><ForgotPassword /></PublicRoute>} />
          <Route path="/reset-password" element={<ResetPassword />} />
          {/* Open to everyone (authed or not) — ecosystem deep-link target */}
          <Route path="/u/:username" element={<PublicProfile />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </AnimatePresence>
    </Suspense>
    </LazyLoadErrorBoundary>
  );
}

function AppContent() {



  // Catch unhandled promise rejections to prevent blank screens
  useEffect(() => {
    const handleRejection = (event: PromiseRejectionEvent) => {
      console.error('Unhandled rejection:', event.reason);
      event.preventDefault();
    };
    window.addEventListener('unhandledrejection', handleRejection);
    return () => window.removeEventListener('unhandledrejection', handleRejection);
  }, []);

  // Unlock AudioContext on FIRST user gesture anywhere in the app.
  // This ensures the ringtone can play when an incoming call arrives via Realtime.
  useEffect(() => {
    const unlock = () => {
      const ctx = getSharedAudioContext();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {/* non-fatal */});
      }
      document.removeEventListener('click', unlock, true);
      document.removeEventListener('touchstart', unlock, true);
      document.removeEventListener('keydown', unlock, true);
    };
    document.addEventListener('click', unlock, true);
    document.addEventListener('touchstart', unlock, true);
    document.addEventListener('keydown', unlock, true);
    return () => {
      document.removeEventListener('click', unlock, true);
      document.removeEventListener('touchstart', unlock, true);
      document.removeEventListener('keydown', unlock, true);
    };
  }, []);

  return (
    <BrowserRouter>

      <KosololaProfileGuard>
      <FriendRequestAlerts>
      <OnlineStatusTracker />
      <GlobalMessageNotifier /><NativePushRuntime />
      <GlobalLiveInviteNotifier />
      <GlobalMokubicoSalaInvites />
      <ResumeReveillon />
      <WalletAccessGate silent><KumbuEarnNotifier /></WalletAccessGate>
      <ThemeSync />
      <AutomaticAccountBackup />
      <ActiveCallProvider>
        <AnimatedRoutes />
        <PersistentConversa />
      </ActiveCallProvider>
      </FriendRequestAlerts>
      </KosololaProfileGuard>
    </BrowserRouter>
  );
}

// A shared public link must not wait for login, calls or presence services.
// Keep the SPA route too, for navigation from an already running application.
const GuestRoot = lazy(() => import('./GuestRoot'));
const App = () => !(import.meta.env.VITE_NATIVE_EVENT === 'true') && (isPilotPath(window.location.pathname) || /^\/post\//.test(window.location.pathname)) ? (
  <BrowserRouter>
    <LazyLoadErrorBoundary>
      <Suspense fallback={<PageLoader />}>
        <Routes>{pilotRoutesElements}<Route path="/post/:postId" element={<PublicPost />} /></Routes>
      </Suspense>
    </LazyLoadErrorBoundary>
  </BrowserRouter>
) : (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        {import.meta.env.VITE_NATIVE_EVENT === 'true' ? <Suspense fallback={<PageLoader />}><GuestRoot /></Suspense> : <AppContent />}
      </TooltipProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
