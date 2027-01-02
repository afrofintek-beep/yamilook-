import { Clapperboard, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { studioPilot } from '@/features/studio-premium/access';
import { MyClips } from '../recording/MyClips';
import { uiText, useUiLocale } from '@/i18n/ui-copy';
import { SpaceCard } from '../components/SpaceCard';
import { LiveSummaryCard } from '../components/LiveSummaryCard';
import { MOKUBICO_COPY, SPACES } from '../copy';
import BottomNav from '@/components/BottomNav';
import { useLiveSpaces } from '../hooks/useMokubicoData';
import { motion } from 'framer-motion';

export default function MokubHome() {
  useUiLocale();
  const { data: liveSpaces } = useLiveSpaces();
  const LIVE_SPACES = liveSpaces ?? new Set<string>();

  return (
    <div className="flex h-screen-safe overflow-hidden flex-col bg-background pb-[calc(5rem+env(safe-area-inset-bottom,0px)+1rem)]">
      {/* Header - glass morphism */}
      <header className="relative shrink-0 z-30 glass-nav px-4 safe-top">
        <div className="flex items-center gap-3 h-14">
          <motion.div 
            className="flex items-center gap-2.5"
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.4 }}
          >
            <div className="h-9 w-9 rounded-xl bg-primary/10 flex items-center justify-center">
              <span className="text-lg">🏠</span>
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-foreground">{MOKUBICO_COPY.title}</h1>
              <p className="text-[10px] text-muted-foreground -mt-0.5">{MOKUBICO_COPY.subtitle}</p>
            </div>
          </motion.div>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain space-y-6 px-4 pt-5">
        {/* Live summary */}
        <LiveSummaryCard />
        {studioPilot && <Link to="/studio" className="flex min-h-16 items-center gap-3 rounded-2xl border border-border/40 bg-card p-4 shadow-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Clapperboard size={22} aria-hidden="true"/></span><span className="min-w-0 flex-1"><span className="block font-semibold">ONJANGO Studio 2.0 <span className="text-xs font-medium text-muted-foreground">· Premium</span></span><span className="block text-xs text-muted-foreground">Acesso e produção audiovisual</span></span><ChevronRight className="shrink-0 text-muted-foreground" size={18} aria-hidden="true"/></Link>}
        <MyClips />

        {/* Spaces grid - visual cards */}
        <section className="space-y-3">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.2, duration: 0.4 }}
            className="flex items-center justify-between"
          >
            <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              {MOKUBICO_COPY.chooseSpace}
            </h2>
            <span className="text-[10px] text-muted-foreground/50">{SPACES.length}{uiText(" espaços")}</span>
          </motion.div>
          <div className="space-y-3">
            {SPACES.map((space, i) => (
              <SpaceCard
                key={space.key}
                space={space}
                isLive={LIVE_SPACES.has(space.key)}
                index={i}
              />
            ))}
          </div>
        </section>
      </div>

      <BottomNav />
    </div>
  );
}
