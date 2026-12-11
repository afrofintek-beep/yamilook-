import i18n from '@/i18n';
import { useTranslation } from 'react-i18next';
import AuthorizedAfrolocLink from '@/components/account-link/AuthorizedAfrolocLink';
import CallPushSettings from './CallPushSettings';
import CallRingtoneSettings from './CallRingtoneSettings';
import PaposLanguageSelector from './PaposLanguageSelector';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { useAdmin } from '@/hooks/useAdmin';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import BottomNav from '@/components/BottomNav';
import { InviteSheet } from '@/components/settings/InviteSheet';
import { ArchivedChatsSheet } from '@/components/settings/ArchivedChatsSheet';
import { BlockedUsersSheet } from '@/components/settings/BlockedUsersSheet';
import PaposBrand from './PaposBrand';
import { ConnectedDevices } from '@/components/settings/ConnectedDevices';
import { PhoneAccess } from '@/features/phone-access/PhoneAccess';
import { isKosololaPhonePilotEnabled, normalizeAngolaMobile } from '@/features/phone-access/api';
import { BackupManager } from '@/components/settings/BackupManager';
import { AdminAreasLink } from '@/features/admin-areas/AdminAreas';
import { AccessDashboardLink } from '@/features/access-dashboard/AccessDashboardLink';
export default function PaposSettings() {
  const { t, i18n: locale } = useTranslation();
  const portuguese = locale.language.startsWith('pt');
  const { isAdmin } = useAdmin();
  const queryClient = useQueryClient();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const { user, profile, updateProfile, signOut } = useAuth(); const { toast } = useToast(); const navigate = useNavigate();
  const confirmedPhone = user?.phone && user.phone_confirmed_at ? user.phone : null;
  const confirmedAngolaPhone = confirmedPhone && normalizeAngolaMobile('+' + confirmedPhone.replace(/^\+/, ''));
  const [archived, setArchived] = useState(false); const [blocked, setBlocked] = useState(false); const [busy, setBusy] = useState(false);
  const privacy = [ ['show_online_status', t('settings.showOnlineStatus')], ['show_last_seen', t('settings.showLastSeen')], ['show_read_receipts', t('settings.readReceipts')], ['show_typing_indicators', t('kosolola.typing')] ] as const;
  const leave = async () => {
    if (busy) return;
    setBusy(true); setLogoutError('');
    try {
      await queryClient.cancelQueries();
      queryClient.clear();
      await signOut('local');
      navigate('/login', { replace: true, state: { signedOut: true } });
    } catch {
      setLogoutError(t('kosolola.logoutError'));
    } finally { setBusy(false); }
  };
  const change = async (key: typeof privacy[number][0], value: boolean) => {
    setBusy(true);
    try { const result = await updateProfile({ [key]: value }); if (result.error) throw result.error; }
    catch { toast({ title: t('kosolola.saveError'), variant: 'destructive' }); }
    finally { setBusy(false); }
  };
  return <div className="h-screen-safe flex flex-col bg-background pb-[calc(5rem+env(safe-area-inset-bottom,0px))]">
    <header className="safe-top shrink-0 border-b p-4"><Button asChild variant="ghost"><Link to="/papos">{t('kosolola.back')}</Link></Button><h1 className="text-xl font-bold">{t('settings.title')}</h1></header>
    <main className="flex-1 min-h-0 overflow-y-auto p-4 space-y-6 max-w-lg w-full mx-auto"><PaposBrand /><p className="text-xs text-muted-foreground">{t('kosolola.ecosystem')}</p>
      <Button asChild variant="outline" className="w-full"><Link to="/profile">{profile?.display_name || t('kosolola.myProfile')}</Link></Button>
      <Button variant="outline" className="w-full" onClick={() => setInviteOpen(true)}>{t('settings.inviteFriends', { defaultValue: i18n.t('settingsScreen.text0') })}</Button>
      <PaposLanguageSelector />
      {isKosololaPhonePilotEnabled() && (
        confirmedPhone
          ? <p className="rounded-xl border p-4 text-sm" lang={portuguese ? 'pt' : 'en'}>
              {confirmedAngolaPhone
                ? (portuguese ? 'Telefone confirmado para entrada por SMS.' : 'Phone confirmed for SMS sign-in.')
                : (portuguese ? 'O piloto de entrada por SMS está disponível para números de Angola.' : 'SMS sign-in is available for Angolan numbers during the pilot.')}
            </p>
          : <PhoneAccess mode="link" surface="kosolola" />
      )}
      <AuthorizedAfrolocLink />
      <AccessDashboardLink external /><AdminAreasLink external />
      <CallRingtoneSettings />
      <CallPushSettings />
      <ConnectedDevices />
      <section className="rounded-2xl border p-4 space-y-5"><h2 className="font-semibold">{t('settings.privacy')}</h2>{privacy.map(([key, label]) => <label key={key} className="flex items-center justify-between gap-3 text-sm"><span>{label}</span><Switch checked={profile?.[key] ?? true} disabled={busy} onCheckedChange={value => void change(key, value)} /></label>)}<p className="text-xs text-muted-foreground">{t('kosolola.shared')}</p></section>
      <div className="grid gap-3"><Button variant="outline" onClick={() => setArchived(true)}>{t('kosolola.archived')}</Button><Button variant="outline" onClick={() => setBlocked(true)}>{t('settings.blockedUsers')}</Button><Button asChild variant="outline"><Link to="/install">{t('kosolola.install')}</Link></Button><Button asChild variant="outline"><a href="https://www.yamilook.com/muxi">{t('kosolola.openYamilook')}</a></Button></div>
      <p className="text-xs text-muted-foreground">{i18n.t('settingsScreen.text45')}</p>
      <p className="text-xs text-muted-foreground">{i18n.t('settingsScreen.text46')}</p>
      {logoutError && <p role="alert" className="text-sm text-destructive">{logoutError}</p>}
      <Button variant="outline" className="w-full" disabled={busy} onClick={() => void leave()}>{t('settings.logOut')}</Button>
    </main><InviteSheet isAdmin={isAdmin} open={inviteOpen} onOpenChange={setInviteOpen} /><ArchivedChatsSheet open={archived} onOpenChange={setArchived} /><BlockedUsersSheet open={blocked} onOpenChange={setBlocked} /><BottomNav /></div>;
}

