import { useMuxiDesktop } from '@/hooks/useMuxiDesktop';
import { muxiLabels } from '@/i18n/muxi-labels';
import { Bluetooth, CreditCard, MapPin, Store, CalendarDays } from 'lucide-react';
import { uiText, useUiLocale } from '@/i18n/ui-copy';
import KosololaLogo from '@/components/brand/KosololaLogo';
import { useTranslation } from 'react-i18next';
import i18n from '@/i18n';
import { useAppSurface } from "@/lib/app-surface";
import { createPortal } from "react-dom";
import { NavLink, useLocation } from "react-router-dom";
import { Home, Flame, GraduationCap, User, Users, Phone, Settings, Wallet } from "lucide-react";

const navItems = [
  { to: "/muxi", get label() { return uiText("Muxi"); }, Icon: Flame },
  { to: "/mokubico", get label() { return uiText("Mokubico"); }, Icon: Home },
  { to: "/academia", get label() { return uiText("Academia"); }, Icon: GraduationCap },
  { to: "/papos", label: "KOSOLOLA", Icon: KosololaLogo },
  { to: "/perfil", get label() { return uiText("Perfil"); }, Icon: User },
];

export default function BottomNav({ layout = 'default' }: { layout?: 'default' | 'feed' }) {
  const labels = muxiLabels(useUiLocale());
  const desktop = useMuxiDesktop();
  useTranslation();
  const { pathname } = useLocation();
  const surface = useAppSurface();
  const items = surface === 'papos' ? [
    { to: '/papos', label: i18n.t('settingsScreen.text1'), Icon: KosololaLogo },
    { to: '/contacts', label: i18n.t('settingsScreen.text2'), Icon: Users },
    { to: '/payment-point', label: uiText("Carteira"), Icon: Wallet },
    { to: '/calls', label: i18n.t('settingsScreen.text3'), Icon: Phone },
    { to: '/settings', label: i18n.t('settingsScreen.text4'), Icon: Settings },
  ] : navItems;
  return createPortal(
    <nav aria-label={i18n.t('settingsScreen.text5')} className={`app-bottom-nav fixed bottom-0 left-0 right-0 z-50 h-[calc(5rem+env(safe-area-inset-bottom,0px))] glass-nav ${layout === 'feed' && surface !== 'papos' ? 'feed-primary-nav' : ''}`}>
      <div style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }} className="mx-auto grid h-full max-w-md items-center px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom,0px))]">
        {items.map(({ to, label, Icon }) => (
          <NavLink
            key={to}
            data-feed-current={layout === 'feed' && (
              (to === '/muxi' && ['/feed', '/kosolola-muxi'].includes(pathname)) ||
              (to === '/perfil' && pathname === '/profile')
            ) || undefined}
            data-wallet={surface === 'papos' && to === '/payment-point' || undefined}
            to={to}
            className={({ isActive }) =>
              [
                "flex h-full flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-2 text-[11px] transition-all duration-150 active:scale-[0.92]",
                (isActive || (to === "/mokubico" && pathname === "/studio"))
                  ? "text-primary font-semibold"
                  : "text-muted-foreground hover:text-foreground",
              ].join(" ")
            }
          >
            {({ isActive }) => { const current = isActive || (to === "/mokubico" && pathname === "/studio"); return (
              <>
                <div className={`relative rounded-lg p-1 transition-all duration-150 ${current ? 'bg-primary/10' : ''}`}>
                  <Icon color="currentColor" className={`h-5 w-5 transition-transform duration-150 ${current ? 'scale-110' : ''}`} />
                  {current && (
                    <span className="absolute -bottom-1.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-primary animate-scale-in" />
                  )}
                </div>
                <span className="leading-none">{label}</span>
              </>
            ); }}
          </NavLink>
        ))}
        {layout === 'feed' && surface !== 'papos' && desktop && [
          { to: '/contacts', label: uiText('Contactos'), Icon: Users },
          { to: '/kumosi', label: 'KUMOSI', Icon: Bluetooth },
          { to: '/afrofintek-card', label: 'AFROFINTEK CARD', Icon: CreditCard },
          { to: '/afroloc', label: 'AFROLOC', Icon: MapPin },
          { to: '/meus-negocios', label: labels.business, Icon: Store },
          { to: '/eventos/reveillon-2027', label: 'Réveillon 2027', Icon: CalendarDays },
        ].map(({to, label, Icon}) => (
          <NavLink key={to} to={to} className="hidden lg:flex items-center rounded-xl">
            <Icon size={20} className="shrink-0" /><span>{label}</span>
          </NavLink>
        ))}
      </div>
    </nav>,
    document.body,
  );
}

