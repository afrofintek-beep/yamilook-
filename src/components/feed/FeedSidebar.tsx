import { WalletAccessGate } from '@/features/payment-point/WalletAccess';
import { uiText, useUiLocale } from '@/i18n/ui-copy';
import { useNavigate } from 'react-router-dom';
import { Radio, ChevronRight, Users } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import type { ActiveStream } from '@/hooks/useActiveStreams';

/**
 * Desktop-only right rail for the feed. Fills the space next to the centered
 * column with on-brand Yamilook content: a branded Kumbu cover (entry point to
 * the wallet, no balance exposed) and the bandas that are live right now.
 */
export function FeedSidebar({ activeStreams }: { activeStreams: ActiveStream[] }) {
  const locale = useUiLocale();
  const openKumbu = locale === 'pt' || locale === 'pt-banda'
    ? 'Abrir o meu KUMBU'
    : uiText("Abrir a tua carteira");
  const navigate = useNavigate();

  return (
    <div className="sticky top-4 space-y-4">
      {/* Wallet pilot access */}
      <WalletAccessGate silent>
      <button
        onClick={() => navigate('/kumbu')}
        aria-label={openKumbu}
        className="group relative block w-full overflow-hidden rounded-2xl bg-gradient-to-br from-yellow-300 to-amber-500 p-5 text-left text-zinc-950 shadow-md transition-transform hover:scale-[1.02]"
      >
        {/* soft glow + oversized coin motif */}
        <div className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-white/15 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-3 -right-1 select-none text-7xl leading-none opacity-20 rotate-12">🪙</div>
        <div className="relative">
          <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-zinc-950">Yamilook</div>
          <div className="mt-0.5 text-3xl font-extrabold tracking-tight drop-shadow-sm">{uiText("KUMBU")}</div>
          <div className="mt-1 text-xs text-zinc-950">{uiText("Kumbu é valor")}</div>
          <div className="mt-3 inline-flex items-center gap-1 text-xs font-semibold">{openKumbu}<ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
          </div>
        </div>
      </button></WalletAccessGate>

      {/* Bandas ao vivo — clickable red cover, coherent with the live branding */}
      <button
        onClick={() => navigate('/live')}
        aria-label={uiText("Ver as bandas ao vivo")}
        className={`group relative block w-full overflow-hidden rounded-2xl p-5 text-left shadow-sm transition-colors ${activeStreams.length ? 'bg-gradient-to-br from-red-600 to-red-800 text-white' : 'border bg-card text-foreground hover:bg-muted'}`}
      >
        {/* soft glow + oversized radio motif */}
        <div className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-white/20 blur-2xl" />
        <Radio className="pointer-events-none absolute -bottom-4 -right-3 h-24 w-24 opacity-10 rotate-12" />
        <div className="relative">
          {activeStreams.length > 0 && <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-white/85">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-white" />
            </span>{uiText("Ao vivo")}</div>}
          <div className="mt-0.5 text-2xl font-extrabold tracking-tight drop-shadow-sm">{uiText("Bandas ao vivo")}</div>

          {activeStreams.length === 0 ? (
            <div className="mt-1 text-sm text-muted-foreground">{uiText("Ninguém ao vivo agora. Sê o primeiro a abrir a tua banda!")}</div>
          ) : (
            <div className="mt-3 space-y-2">
              {activeStreams.slice(0, 3).map((s) => (
                <div key={s.id} className="flex items-center gap-2.5">
                  <Avatar className="h-8 w-8 ring-2 ring-white/40 shrink-0">
                    <AvatarImage src={s.host.avatar_url ?? undefined} />
                    <AvatarFallback className="text-red-700 bg-white text-xs">
                      {(s.host.display_name ?? '?').charAt(0).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium truncate">{s.host.display_name}</div>
                    <div className="text-[11px] text-white/80 truncate flex items-center gap-1">
                      <Users className="w-3 h-3 shrink-0" />
                      {s.viewer_count} · {s.title}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="mt-3 inline-flex items-center gap-1 text-xs font-semibold">
            {activeStreams.length > 0 ? uiText("Entrar na live") : uiText("Abrir a minha banda")}
            <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
          </div>
        </div>
      </button>

      <section className="rounded-2xl border bg-card p-4">
        <h2 className="font-semibold">{uiText("Eventos")}</h2>
        <button onClick={() => navigate('/eventos/reveillon-2027')} className="my-3 flex w-full items-center gap-3 rounded-xl bg-muted p-3 text-left hover:underline">
          <span className="rounded-lg bg-amber-400 px-2 py-1 text-center font-bold text-black">31<br/>DEZ</span>
          <span>Réveillon 2027<br/><small>Futungo de Belas</small></span>
        </button>
        <button className="flex w-full items-center gap-2 py-2 hover:underline" onClick={() => navigate('/contacts')}>
          <Users size={18} />{uiText("Contactos")}<ChevronRight size={16} />
        </button>
      </section>
      <p className="text-xs text-muted-foreground px-1">{uiText("Yamilook · a vida na tua banda")}</p>
    </div>
  );
}
