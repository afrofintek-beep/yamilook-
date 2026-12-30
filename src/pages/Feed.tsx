import { useMuxiDesktop } from '@/hooks/useMuxiDesktop';
import { muxiLabels } from '@/i18n/muxi-labels';
import { Maximize, Minimize, PanelRightClose, PanelRightOpen, Moon, Sun, CreditCard, Bluetooth } from 'lucide-react';
import { useSettings } from '@/hooks/useSettings';
import { applyTheme } from '@/lib/theme';
import { GlobalSearch } from '@/components/chat/GlobalSearch';
import { toast } from 'sonner';
import {FriendNotificationBell} from '@/features/friend-requests/alerts';
import { uiText, useUiLocale } from '@/i18n/ui-copy';
import { useState, useEffect, useRef, useMemo, lazy, Suspense } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import KosololaLogo from '@/components/brand/KosololaLogo';
import { Plus, Search, MessageCircle, Radio, Loader2, ArrowUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { PostCard } from '@/components/feed/PostCard';
import { FeedSidebar } from '@/components/feed/FeedSidebar';


import { StatusList } from '@/components/status/StatusList';

import BottomNav from '@/components/BottomNav';
import { FeedSkeleton } from '@/components/ui/ShimmerSkeleton';
import { LiveIndicatorBadge } from '@/components/live/LiveIndicatorBadge';
import { LivePreviewTooltip } from '@/components/live/LivePreviewTooltip';
import { usePosts, PostWithUser } from '@/hooks/usePosts';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { useAdvertising, Advertisement, BusinessProfile } from '@/hooks/useAdvertising';
import { useActiveStreams } from '@/hooks/useActiveStreams';
import { useArchivedPosts } from '@/hooks/useArchivedPosts';
import YamilookLogo from '@/components/brand/YamilookLogo';
import '@/styles/feed-layout.css';

const FeedDiagnostics = lazy(() => import('@/components/feed/FeedDiagnostics'));
// Sponsorship never gates the organic feed. Load the rendering code only if
// the server actually returns a visible ad; preserve existing ad behavior.
const SponsoredPostCard = lazy(() => import('@/components/advertising/SponsoredPostCard').then(m => ({ default: m.SponsoredPostCard })));


// Heavy creation/comment editors are never loaded by a passive feed visit.
// Preserve the existing controls and mount the real sheet only on user intent.
const CreatePostSheet = lazy(() => import('@/components/feed/CreatePostSheet').then(m => ({ default: m.CreatePostSheet })));
const CommentsSheet = lazy(() => import('@/components/feed/CommentsSheet').then(m => ({ default: m.CommentsSheet })));


function ThemeSwitch() {
  const labels = muxiLabels(useUiLocale());
  const { loading, updateSettings } = useSettings();
  const [saving, setSaving] = useState(false);
  async function toggle() {
    const theme = document.documentElement.classList.contains('dark') ? 'light' : 'dark';
    setSaving(true);
    applyTheme(theme);
    try {
      const { error } = await updateSettings({ theme });
      if (error) throw error;
    } catch {
      toast.error(labels.themeError);
    } finally {
      setSaving(false);
    }
  }
  return <Button variant="ghost" size="icon" disabled={loading || saving} onClick={toggle}
    aria-label={labels.toggle} className="rounded-full">
    <Moon className="dark:hidden" /><Sun className="hidden dark:block" />
  </Button>;
}

export default function Feed() {
  const labels = muxiLabels(useUiLocale());
  const [webSearch, setWebSearch] = useState(false);
  const webMuxi = window.location.pathname !== '/kosolola-muxi' && import.meta.env.VITE_NATIVE_EVENT !== 'true';
  const navigate = useNavigate();
  const { feedPosts, loading, feedError, loadMoreError, retryLoadMorePosts, fetchFeedPosts, loadMoreFeedPosts, hasMoreFeed, loadingMoreFeed, newPostsCount } = usePosts({ loadDiscovery: false });
  const { fetchActiveAdsForFeed, interleaveAdsInFeed } = useAdvertising();
  const { hasActiveStreams, activeStreams } = useActiveStreams();
  const { archivedPostIds, fetchArchivedIds, toggleArchive, isArchived } = useArchivedPosts();

  const [createOpen, setCreateOpen] = useState(false);
  const [createEverOpened, setCreateEverOpened] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [commentsEverOpened, setCommentsEverOpened] = useState(false);
  const [selectedPost, setSelectedPost] = useState<PostWithUser | null>(null);
  const [feedAds, setFeedAds] = useState<(Advertisement & { business: BusinessProfile })[]>([]);
  // Enriching reactions/topics must not fetch the same ads again.
  const feedPostIdentity = useMemo(() => feedPosts.map(post => post.id).join('|'), [feedPosts]);
  const feedWithAds = useMemo(() => {
    const visiblePosts = feedPosts.filter(post => !archivedPostIds.has(post.id));
    return interleaveAdsInFeed(visiblePosts, feedAds);
  }, [feedPosts, archivedPostIds, feedAds, interleaveAdsInFeed]);

  // Refresh feed when create sheet closes (different hook instances don't share state)
  const handleCreateOpenChange = (open: boolean) => {
    if (open) setCreateEverOpened(true);
    setCreateOpen(open);
    if (!open) {
      fetchFeedPosts();
    }
  };

  // Load archived post IDs on mount
  useEffect(() => {
    fetchArchivedIds();
  }, [fetchArchivedIds]);

  // Organic posts render immediately; advertising must never block the feed.
  // Ignore late responses after a refresh or unmount.
  useEffect(() => {
    let current = true;
    setFeedAds([]);
    if (feedPostIdentity) {
      fetchActiveAdsForFeed(undefined, feedPostIdentity.split('|').length)
        .then(ads => { if (current) setFeedAds(ads); })
        .catch(() => { /* Keep organic posts visible if advertising is unavailable. */ });
    }
    return () => { current = false; };
  }, [feedPostIdentity, fetchActiveAdsForFeed]);

  const handleCommentClick = (post: PostWithUser) => {
    setCommentsEverOpened(true);
    setSelectedPost(post);
    setCommentsOpen(true);
  };

  const scrollRef = useRef<HTMLDivElement>(null);
  const handleShowNewPosts = () => {
    fetchFeedPosts();
    const vp = scrollRef.current?.querySelector('[data-radix-scroll-area-viewport]') as HTMLElement | null;
    vp?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Pull-to-refresh on the feed viewport
  const { pullDistance, refreshing: refreshingFeed } = usePullToRefresh({
    onRefresh: () => fetchFeedPosts(),
    getScrollElement: () => scrollRef.current?.querySelector('[data-radix-scroll-area-viewport]') as HTMLElement | null,
  });

  // Infinite scroll: observe a sentinel at the bottom of the (Radix ScrollArea)
  // list and load the next page as it approaches the viewport.
  const sentinelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasMoreFeed) return;
    const root = sentinel.closest('[data-radix-scroll-area-viewport]') as HTMLElement | null;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) loadMoreFeedPosts();
      },
      { root, rootMargin: '400px' }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMoreFeed, loadMoreFeedPosts, feedWithAds.length]);

  return (
    <div data-web-muxi={webMuxi || undefined} className="feed-shell h-screen-safe overflow-hidden bg-muted/30 flex flex-col pb-[calc(5rem+env(safe-area-inset-bottom,0px))]">
      {new URLSearchParams(window.location.search).get('diagnostico') === '1' && <Suspense fallback={null}><FeedDiagnostics /></Suspense>}
      <MuxiHeader {...{ webMuxi, setWebSearch, handleCreateOpenChange, activeStreams, hasActiveStreams }} />
      {webSearch && <GlobalSearch open={webSearch} onOpenChange={setWebSearch} />}

      {/* New-posts pill (realtime) */}
      {newPostsCount > 0 && (
        <div className="fixed left-1/2 -translate-x-1/2 top-[calc(6rem+env(safe-area-inset-top,0px))] z-40">
          <motion.button
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            onClick={handleShowNewPosts}
            className="flex items-center gap-1.5 rounded-full bg-primary text-primary-foreground text-xs font-semibold px-4 py-2 shadow-lg"
          >
            <ArrowUp className="w-3.5 h-3.5" />
            {newPostsCount} {newPostsCount === 1 ? uiText("novo post") : uiText("novos posts")}
          </motion.button>
        </div>
      )}

      <ScrollArea ref={scrollRef} className="feed-scroll min-h-0 flex-1 [&_[data-radix-scroll-area-viewport]]:overscroll-y-contain">
        {/* Pull-to-refresh indicator */}
        <div
          className="flex items-start justify-center overflow-hidden"
          style={{ height: refreshingFeed ? 44 : pullDistance, transition: 'height 0.2s ease' }}
        >
          <Loader2
            className={`w-5 h-5 text-muted-foreground mt-3 ${refreshingFeed ? 'animate-spin' : ''}`}
            style={refreshingFeed ? undefined : { opacity: Math.min(pullDistance / 70, 1), transform: `rotate(${pullDistance * 3}deg)` }}
          />
        </div>
        {/* Responsive feed with room for desktop navigation and the right rail. */}
        <div className="feed-grid">
          <main className="feed-column min-w-0 w-full">
        {/* Status stories */}
        <div className="feed-stories bg-card border-b border-border">
          <StatusList />
        </div>

        {webMuxi && <section className="mb-4 rounded-2xl border bg-card p-3">
          <div className="flex items-center gap-2">
            <button className="flex flex-1 items-center gap-3 rounded-full bg-muted px-4 py-3 text-left hover:text-primary" onClick={() => handleCreateOpenChange(true)}>
              <Plus size={20} /> {labels.composer}
            </button>
            <Button className="rounded-full" variant="ghost" onClick={() => navigate('/live')}>
              <Radio className="mr-2 text-red-500" size={18} />{uiText('Ao vivo')}
            </Button>
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between lg:hidden">
            <Button variant="ghost" size="sm" onClick={() => navigate('/kumosi')}><Bluetooth size={16} /> KUMOSI</Button>
            <Button variant="ghost" size="sm" onClick={() => navigate('/afrofintek-card')}><CreditCard size={16} /> AFROFINTEK CARD</Button>
            <Button size="icon" variant="ghost" aria-label={uiText("Pesquisar")} onClick={() => navigate('/discover')}><Search size={18} /></Button>
          </div>
        </section>}
        {/* Feed posts */}
        <div className="feed-posts">
          {feedError && (
            <div role="alert" className="mx-3 my-3 flex items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-card px-4 py-3 text-sm">
              <span>{uiText("Não foi possível atualizar as publicações. Verifique a ligação e tente novamente.")}</span>
              <Button size="sm" variant="outline" onClick={() => void fetchFeedPosts()}>{uiText("Repetir")}</Button>
            </div>
          )}
          {loading ? (
            <FeedSkeleton count={3} />
          ) : feedPosts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 px-8 text-center">
              <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center mb-4">
                <MessageCircle className="w-8 h-8 text-muted-foreground" />
              </div>
              <h3 className="text-lg font-semibold mb-2 text-foreground">{uiText("Ainda não há partilhas na tua comunidade")}</h3>
              <p className="text-muted-foreground text-sm mb-6">{uiText("Partilha o que se passa à tua volta.")}</p>
              <Button
                className="rounded-full bg-primary text-primary-foreground px-6"
                onClick={() => handleCreateOpenChange(true)}
              >
                <Plus className="w-4 h-4 mr-2" />{uiText("Criar publicação")}</Button>
            </div>
          ) : feedWithAds.length === 0 ? null : (
            <>
              {feedWithAds.map((item, index) => (
                <div key={item.id}>
                  {'isAd' in item ? (
                    <div className="py-2">
                      <Suspense fallback={<div className="min-h-24" aria-hidden="true" />}>
                        <SponsoredPostCard ad={item} />
                      </Suspense>
                    </div>
                  ) : (
                    <PostCard
                      post={item}
                      mediaPriority={index === 0}
                      onCommentClick={() => handleCommentClick(item)}
                      isArchived={isArchived(item.id)}
                      onToggleArchive={toggleArchive}
                    />
                  )}
                </div>
              ))}
              {hasMoreFeed && <div ref={sentinelRef} className="h-px" aria-hidden="true" />}
              {loadMoreError && (
                <div role="alert" className="flex items-center justify-center gap-3 py-4 text-sm">
                  <span>{uiText("Não foi possível carregar mais publicações.")}</span>
                  <Button variant="outline" size="sm" onClick={() => void retryLoadMorePosts()}>{uiText("Repetir")}</Button>
                </div>
              )}
              {loadingMoreFeed && (
                <div className="flex justify-center py-6">
                  <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
                </div>
              )}
            </>
          )}
        </div>
          </main>
          <aside className="feed-right-rail min-w-0" aria-label={uiText("Na tua banda")}>
            <FeedSidebar activeStreams={activeStreams} />
          </aside>
        </div>
      </ScrollArea>

      {!(import.meta.env.VITE_NATIVE_EVENT === 'true') && <BottomNav layout="feed" />}

      {/* Sheets */}
      {createEverOpened && (
        <Suspense fallback={<div role="status" aria-label={uiText("A carregar editor")} className="sr-only">{uiText("A carregar editor")}</div>}>
          <CreatePostSheet open={createOpen} onOpenChange={handleCreateOpenChange} />
        </Suspense>
      )}
      {commentsEverOpened && selectedPost && (
        <Suspense fallback={<div role="status" aria-label={uiText("A carregar comentários")} className="sr-only">{uiText("A carregar comentários")}</div>}>
          <CommentsSheet
            open={commentsOpen}
            onOpenChange={setCommentsOpen}
            post={selectedPost}
          />
        </Suspense>
      )}
    </div>
  );
}

function MuxiHeader({ webMuxi, setWebSearch, handleCreateOpenChange, activeStreams, hasActiveStreams }: {
  webMuxi: boolean;
  setWebSearch: (open: boolean) => void;
  handleCreateOpenChange: (open: boolean) => void;
  activeStreams: ReturnType<typeof useActiveStreams>['activeStreams'];
  hasActiveStreams: boolean;
}) {
  const navigate = useNavigate();
  const desktop = useMuxiDesktop();
  const { pathname } = useLocation();
  return <>
    {/* Header - Clean, minimal */}
      <header className="relative z-50 shrink-0 bg-card border-b border-border safe-top safe-inline">
        <div className="flex items-center justify-between px-3 py-1 mx-auto w-full max-w-[1440px]">
          <YamilookLogo className="feed-logo" size="sm" showTagline={false} animate={false} bgClassName="bg-card" />
          {webMuxi && desktop && <button onClick={() => setWebSearch(true)}
            className="hidden lg:flex w-2/5 items-center gap-3 rounded-full border bg-muted px-5 py-3 text-muted-foreground hover:text-foreground">
            <Search size={18} /> {uiText('Pesquisar')} · YAMILOOK
          </button>}
          <div className="flex items-center gap-0">
            {webMuxi && desktop && <ViewModes key={pathname} path={pathname} />}
            {webMuxi && <ThemeSwitch />}
            <Button size="icon" aria-label={uiText("Criar publicação")} className="h-11 w-11 rounded-full shrink-0" onClick={() => handleCreateOpenChange(true)}>
              <Plus className="w-5 h-5" />
            </Button>
            <LivePreviewTooltip activeStreams={activeStreams} hasActiveStreams={hasActiveStreams}>
              <div className="relative">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={uiText("Bandas ao vivo")}
                  className="h-11 w-11 rounded-full text-destructive"
                  onClick={() => navigate('/live')}
                >
                  <Radio className="w-5 h-5" />
                </Button>
                {hasActiveStreams && <LiveIndicatorBadge />}
              </div>
            </LivePreviewTooltip>
            <FriendNotificationBell />
            {!webMuxi && <Button
              variant="ghost"
              size="icon"
              className="h-11 w-11 rounded-full"
              aria-label={uiText("Pesquisar")}
              onClick={() => navigate('/discover')}
            >
              <Search className="w-5 h-5" />
            </Button>}
            <Button
              variant="ghost"
              size="icon"
              className="h-11 w-11 rounded-full"
              aria-label={uiText("Abrir conversas")}
              onClick={() => navigate('/papos')}
            >
              <KosololaLogo color="currentColor" className="w-6 h-6" />
            </Button>
          </div>
        </div>
      </header>
  </>;
}

export function DesktopSection({ children }: { children: React.ReactNode }) {
  useUiLocale();
  const { activeStreams, hasActiveStreams } = useActiveStreams();
  const [search, setSearch] = useState(false);
  const [create, setCreate] = useState(false);
  return (
    <div data-web-muxi className="feed-shell muxi-section h-screen-safe overflow-hidden bg-muted/30 flex flex-col">
      <MuxiHeader webMuxi setWebSearch={setSearch} handleCreateOpenChange={setCreate}
        activeStreams={activeStreams} hasActiveStreams={hasActiveStreams} />
      <BottomNav layout="feed" />
      <div className="feed-grid min-h-0 flex-1">
        <div className="feed-column muxi-content min-w-0 w-full rounded-2xl border bg-card">
          <Suspense fallback={<Loader2 className="mx-auto mt-8 animate-spin" />}>{children}</Suspense>
        </div>
        <aside className="feed-right-rail min-w-0" aria-label={uiText('Na tua banda')}>
          <FeedSidebar activeStreams={activeStreams} />
        </aside>
      </div>
      {search && <GlobalSearch open={search} onOpenChange={setSearch} />}
      {create && <Suspense fallback={null}>
        <CreatePostSheet open={create} onOpenChange={setCreate} />
      </Suspense>}
    </div>
  );
}

const immersive = /^\/(mokubico|academia|papos|chat|kumosi|afroloc|meus-negocios|live|banda|call|calls|scheduled-call)(\/|$)/;
const viewLabels: Record<string, string[]> = {
  pt: ['Expandir', 'Restaurar', 'Ecrã inteiro', 'Sair do ecrã inteiro'],
  en: ['Expand', 'Restore', 'Full screen', 'Exit full screen'],
  fr: ['Agrandir', 'Rétablir', 'Plein écran', 'Quitter le plein écran'],
  ar: ['توسيع','استعادة','ملء الشاشة','الخروج من ملء الشاشة'],
  sw: ['Panua','Rejesha','Skrini nzima','Ondoka kwenye skrini nzima'],
  am: ['አስፋ','መልስ','ሙሉ ማያ','ከሙሉ ማያ ውጣ'],
  ln: ['Kómisa monene','Zongisa','Ekrá mobimba','Bima na ekrá mobimba'],
  yo: ['Fẹ̀ sí i','Dá padà','Gbogbo ojú ìbojú','Jáde kúrò ní gbogbo ojú ìbojú'],
  sn: ['Wedzera','Dzorera','Sikirini yose','Buda musikirini yose'],
  zu: ['Nweba','Buyisela','Isikrini esigcwele','Phuma esikrinini esigcwele'],
};

function ViewModes({ path }: { path: string }) {
  const [expanded, expand] = useState(false);
  const [full, fill] = useState(false);
  const labels = viewLabels[useUiLocale()] ?? viewLabels.pt;
  useEffect(() => {
    if (!expanded && !full) return;
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.repeat || event.defaultPrevented ||
          document.fullscreenElement || document.querySelector('[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"]')) return;
      if (full) fill(false);
      else expand(false);
    }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [expanded, full]);
  const widthLabel = labels[expanded ? 1 : 0];
  const fullLabel = labels[full ? 3 : 2];
  return <div className="muxi-modes flex items-center" data-view={full ? 'full' : expanded ? 'expanded' : 'normal'}>
    {!full && <Button variant="ghost" size="icon" data-mode="expand" title={widthLabel}
      aria-label={widthLabel} aria-pressed={expanded} onClick={() => expand(!expanded)}>
      {expanded ? <PanelRightOpen /> : <PanelRightClose />}
    </Button>}
    {immersive.test(path) && <Button variant="ghost" size="icon" data-mode="full" title={fullLabel}
      aria-label={fullLabel} aria-pressed={full} onClick={() => fill(!full)}>
      {full ? <Minimize /> : <Maximize />}
    </Button>}
  </div>;
}
