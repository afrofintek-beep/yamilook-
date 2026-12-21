import { toggleGroup } from './groupPolicy';
import { useEffect, useRef, useState } from 'react';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ShieldCheck, RefreshCw } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useIntegrationAccess } from '@/features/integration-access/useIntegrationAccess';
import { useUiLocale } from '@/i18n/ui-copy';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  loadDashboard, savePolicy, setOverride, createAccessGroup, setGroupMember, previewAccess,
  type FeatureKey, type FeaturePolicy, type ProfileOption, type ProfileOverride, type AccessGroup,
} from './api';
import { accessDashboardCopy, type AccessDashboardCopy } from './copy';
import { featureLabel, accessReasonLabel, auditActionLabel } from './labels';
import { PolicyEditor } from './PolicyEditor';
import { ProfilePicker } from './ProfilePicker';
import { formatLuanda, fromLuandaInput, toLuandaInput } from './time';
import { adminAreaKeys, isAdminArea } from '@/features/admin-areas/catalog';
import { AdminAreaLinks } from '@/features/admin-areas/AdminAreas';
import { HistoryDetails } from './HistoryDetails';

const FEATURE_KEYS: FeatureKey[] = ['google_maps', 'maguela', 'wallet', 'business_registration', ...adminAreaKeys];
type Mutate = (change: () => Promise<void>) => Promise<boolean>;

export default function AccessDashboard() {
  const locale = useUiLocale();
  const copy = accessDashboardCopy(locale);
  const access = useIntegrationAccess();
  const { user } = useAuth();
  if (!access.admin) return <main className="mx-auto min-h-screen max-w-xl space-y-4 px-4 py-8 safe-top"><h1 className="text-2xl font-semibold">{copy.title}</h1><p role={access.error ? 'alert' : 'status'}>{access.loading ? copy.checking : access.error ? copy.accessUnavailable : copy.deniedPage}</p>{access.error && <Button variant="outline" onClick={() => void access.retry()}>{copy.retry}</Button>}<Button asChild variant="outline"><Link to="/feed">{copy.backYamilook}</Link></Button></main>;
  return <Dashboard key={`${user?.id}:${user?.last_sign_in_at}`} locale={locale} copy={copy} />;
}

function Dashboard({ locale, copy }: { locale: string; copy: AccessDashboardCopy }) {
  const { user } = useAuth();
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['access-dashboard', user?.id, user?.last_sign_in_at],
    queryFn: loadDashboard,
    staleTime: 0, gcTime: 0, retry: false,
    refetchOnMount: 'always', refetchOnWindowFocus: true, refetchInterval: 30_000,
  });
  const [tab, setTab] = useState<'features' | 'people' | 'groups' | 'history'>('features');
  const [search, setSearch] = useState('');
  const [selectedFeature, setSelectedFeature] = useState<FeatureKey>('google_maps');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<'saved' | 'saveError' | 'conflict' | null>(null);
  const lock = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const data = query.data;
  const available = query.isSuccess && query.isFetchedAfterMount;
  const busy = saving || !available;
  const mutate: Mutate = async change => {
    if (lock.current || !available) return false;
    lock.current = true; setSaving(true); setNotice(null);
    try {
      await change();
      if (!alive.current) return false;
      await query.refetch({ throwOnError: true });
      if (!alive.current) return false;
      await Promise.all([
        client.invalidateQueries({ queryKey: ['integration-access'] }),
        client.invalidateQueries({ queryKey: ['admin-area-access'] }),
        client.invalidateQueries({ queryKey: ['feature-access'] }),
        client.invalidateQueries({ queryKey: ['wallet-access'] }),
        client.invalidateQueries({ queryKey: ['access-dashboard-preview'] }),
      ]);
      if (!alive.current) return false;
      setNotice('saved'); return true;
    } catch (error) {
      if (alive.current) setNotice((error as { code?: string })?.code === 'conflict' || /conflict|revision|409/i.test((error as Error)?.message || '') ? 'conflict' : 'saveError');
      return false;
    } finally { lock.current = false; if (alive.current) setSaving(false); }
  };
  const searchTerm = search.trim().toLocaleLowerCase();
  const matches = data?.policies.filter(policy => featureLabel(policy.feature, copy).toLocaleLowerCase().includes(searchTerm)) || [];

  return <div className="min-h-screen bg-background pb-16">
    <header className="sticky top-0 z-30 border-b bg-background/95 px-4 py-3 backdrop-blur safe-top">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3"><ShieldCheck aria-hidden className="h-6 w-6 shrink-0 text-primary" /><h1 className="text-xl font-semibold">{copy.title}</h1></div>
        <div className="flex flex-wrap gap-2"><Button asChild variant="ghost"><Link to="/admin">{copy.back}</Link></Button><Button variant="outline" disabled={saving || query.isFetching} onClick={() => { setNotice(null); void query.refetch(); }}><RefreshCw aria-hidden className="mr-2 h-4 w-4" />{copy.refresh}</Button></div>
      </div>
    </header>
    <main className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
      <div className="space-y-2"><p>{copy.description}</p><p className="text-sm text-muted-foreground">{copy.adminHint}</p></div>
      {query.isPending && <p role="status">{copy.loading}</p>}
      {query.isError && <div role="alert" className="space-y-3 rounded-xl border border-destructive/30 p-4"><p>{copy.loadError}</p><Button variant="outline" onClick={() => void query.refetch()}>{copy.retry}</Button></div>}
      {notice && <div role={notice === 'saved' ? 'status' : 'alert'} className={`rounded-xl border p-3 text-sm ${notice === 'saved' ? 'border-primary/30' : 'border-destructive/30'}`}>{copy[notice]}</div>}
      {data && <>
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            [copy.policyCount, data.policies.filter(policy => policy.enabled).length], [copy.overrideCount, data.overrides.length],
            [copy.groupCount, data.groups.length], [copy.auditCount, data.audit.length],
          ].map(([label, count]) => <div key={label} className="rounded-xl border bg-card p-4"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="mt-2 text-3xl font-semibold">{count}</dd></div>)}
        </dl>
        <div role="tablist" aria-label={copy.title} className="grid grid-cols-2 gap-2 rounded-xl border bg-card p-2 sm:grid-cols-4">
          {(['features', 'people', 'groups', 'history'] as const).map(value => <button key={value} id={`access-tab-${value}`} role="tab" type="button" aria-selected={tab === value} aria-controls={`access-panel-${value}`} className={`min-h-11 rounded-lg px-3 py-2 text-sm font-medium ${tab === value ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'}`} onClick={() => setTab(value)}>{copy[value]}</button>)}
        </div>
        <section id="access-panel-features" role="tabpanel" aria-labelledby="access-tab-features" hidden={tab !== 'features'} className="space-y-4">
          <label className="grid gap-2 text-sm font-medium">{copy.searchFeatures}<Input value={search} onChange={event => setSearch(event.target.value)} /></label>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {matches.map(policy => <button key={policy.feature} type="button" aria-pressed={selectedFeature === policy.feature} className={`min-h-24 rounded-xl border bg-card p-4 text-start ${selectedFeature === policy.feature ? 'border-primary ring-1 ring-primary' : 'hover:bg-muted'}`} onClick={() => setSelectedFeature(policy.feature)}>
              <span className="block font-semibold">{featureLabel(policy.feature, copy)}</span><span className="mt-2 block text-sm text-muted-foreground">{policy.enabled ? copy.enabled : copy.paused} · {copy[({ admins: 'modeAdmins', selected: 'modeSelected', criteria: 'modeCriteria', all: 'modeAll' } as const)[policy.mode]]}</span>
            </button>)}
          </div>
          {matches.length === 0 && <p className="text-sm text-muted-foreground">{copy.noFeatures}</p>}
          {data.policies.map(policy => <div key={policy.feature} hidden={selectedFeature !== policy.feature}><PolicyEditor policy={policy} groups={data.groups} busy={busy} saving={saving} copy={copy} onSave={proposed => mutate(() => savePolicy(proposed))} /></div>)}
        </section>
        <section id="access-panel-people" role="tabpanel" aria-labelledby="access-tab-people" hidden={tab !== 'people'}><PeoplePanel copy={copy} locale={locale} overrides={data.overrides} busy={busy} mutate={mutate} /></section>
        <section id="access-panel-groups" role="tabpanel" aria-labelledby="access-tab-groups" hidden={tab !== 'groups'}><GroupsPanel policies={data.policies} overrides={data.overrides} copy={copy} groups={data.groups} busy={busy} mutate={mutate} /></section>
        <section id="access-panel-history" role="tabpanel" aria-labelledby="access-tab-history" hidden={tab !== 'history'} className="space-y-3">
          <h2 className="text-xl font-semibold">{copy.history}</h2><p className="text-sm text-muted-foreground">{copy.luandaTime} · {copy.last100Hint}</p>
          {data.audit.length === 0 && <p>{copy.noHistory}</p>}
          {data.audit.map(entry => <article key={entry.id} className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
            <div><p className="text-xs text-muted-foreground">{copy.date}</p><p className="text-sm">{formatLuanda(entry.createdAt, locale)}</p></div>
            <div><p className="text-xs text-muted-foreground">{copy.actor}</p><p className="break-words text-sm">{entry.actorName}</p></div>
            <div><p className="text-xs text-muted-foreground">{copy.action}</p><p className="text-sm">{auditActionLabel(entry.action, copy)}</p></div>
            <div><p className="text-xs text-muted-foreground">{copy.target}</p><p className="break-words text-sm">{entry.targetName || (entry.feature ? featureLabel(entry.feature, copy) : '—')}</p></div>
            <div className="sm:col-span-2 lg:col-span-4"><HistoryDetails entry={entry} groups={data.groups} locale={locale} copy={copy} /></div>
          </article>)}
        </section>
      </>}
      <AdminAreaLinks />
      <section className="space-y-3 border-t pt-6"><h2 className="text-xl font-semibold">{copy.otherManagers}</h2><p className="text-sm text-muted-foreground">{copy.managersHint}</p><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {[
          [copy.mentors, '/admin/mentors'],
          [copy.services, '/servicos-do-bairro'], [copy.dangereux, '/app/dangereux/'],
        ].map(([label, href]) => <a key={href} href={href} aria-label={label} className="flex min-h-20 flex-col justify-center rounded-xl border bg-card p-4 hover:bg-muted"><span className="font-medium">{label}</span><span className="mt-1 text-sm text-muted-foreground">{copy.openManager}</span></a>)}
      </div></section>
    </main>
  </div>;
}

function PeoplePanel({ copy, locale, overrides, busy, mutate }: { copy: AccessDashboardCopy; locale: string; overrides: ProfileOverride[]; busy: boolean; mutate: Mutate }) {
  const { user } = useAuth();
  const [profile, setProfile] = useState<ProfileOption | null>(null);
  const [feature, setFeature] = useState<FeatureKey>('google_maps');
  const [previewRequested, setPreviewRequested] = useState(false);
  const preview = useQuery({
    queryKey: ['access-dashboard-preview', user?.id, user?.last_sign_in_at, profile?.id],
    queryFn: () => previewAccess(profile!.id),
    enabled: !!profile && previewRequested,
    retry: false, staleTime: 0, gcTime: 0,
  });
  const mine = overrides.filter(item => item.userId === profile?.id);
  return <div className="space-y-5 rounded-xl border bg-card p-4 md:p-6">
    <h2 className="text-xl font-semibold">{copy.individualExceptions}</h2><p className="text-sm text-muted-foreground">{copy.exceptionHint}</p>
    <ProfilePicker value={profile} onChange={next => { setProfile(next); setPreviewRequested(false); }} disabled={busy} copy={copy} />
    {profile && <>
      {profile.isAdmin && <p className="rounded-lg border p-3 text-sm">{copy.adminProfile}</p>}
      <label className="grid gap-2 text-sm font-medium">{copy.features}<select className="min-h-11 rounded-md border bg-background px-3 text-base" value={feature} disabled={busy} onChange={event => setFeature(event.target.value as FeatureKey)}>{FEATURE_KEYS.map(key => <option key={key} value={key}>{featureLabel(key, copy)}</option>)}</select></label>
      {feature === 'wallet' && <p className="rounded-lg border p-3 text-sm text-muted-foreground">{copy.walletHint}</p>}
      <OverrideEditor key={`${profile.id}:${feature}`} feature={feature} profile={profile} initial={mine.find(item => item.feature === feature)} busy={busy} copy={copy} mutate={mutate} />
      <div className="space-y-2">
        {mine.length === 0 && <p className="text-sm text-muted-foreground">{copy.noOverrides}</p>}
        {mine.map(item => <article key={item.feature} className="space-y-1 rounded-lg border p-3"><p className="font-medium">{featureLabel(item.feature, copy)} · {item.effect === 'allow' ? copy.effectAllow : copy.effectDeny}</p><p className="text-sm">{copy.expiresAt}: {item.expiresAt ? formatLuanda(item.expiresAt, locale) : copy.unlimited}</p>{item.note && <p className="break-words text-sm text-muted-foreground">{item.note}</p>}</article>)}
      </div>
      <div className="space-y-3 border-t pt-4"><h3 className="font-semibold">{copy.previewTitle}</h3><Button variant="outline" disabled={busy || preview.isFetching} onClick={() => { if (previewRequested) void preview.refetch(); else setPreviewRequested(true); }}>{copy.preview}</Button>
        {previewRequested && preview.isPending && <p role="status">{copy.checking}</p>}
        {previewRequested && preview.isError && <p role="alert" className="text-sm">{copy.previewError}</p>}
        {previewRequested && preview.isSuccess && <div className="grid gap-3 sm:grid-cols-2">{preview.data.map(item => <div key={item.feature} className="rounded-lg border p-3"><p className="font-medium">{featureLabel(item.feature, copy)}</p><p className="mt-1 text-sm">{item.allowed ? copy.allowed : copy.denied}</p><p className="mt-1 text-sm text-muted-foreground">{copy.reason}: {accessReasonLabel(item.reason, copy)}</p></div>)}</div>}
      </div>
    </>}
  </div>;
}

function OverrideEditor({ feature, profile, initial, busy, copy, mutate }: { feature: FeatureKey; profile: Pick<ProfileOption, 'id' | 'isAdmin'>; initial?: ProfileOverride; busy: boolean; copy: AccessDashboardCopy; mutate: Mutate }) {
  const [effect, setEffect] = useState<'allow' | 'deny' | 'inherit'>(initial?.effect || 'inherit');
  const [expires, setExpires] = useState(toLuandaInput(initial?.expiresAt || null));
  const [note, setNote] = useState(initial?.note || '');
  const [dirty, setDirty] = useState(false);
  const [invalid, setInvalid] = useState(false);
  useEffect(() => { if (!dirty) { setEffect(initial?.effect || 'inherit'); setExpires(toLuandaInput(initial?.expiresAt || null)); setNote(initial?.note || ''); } }, [initial, dirty]);
  return <form className="space-y-4" onSubmit={event => {
    event.preventDefault(); if (busy || profile.isAdmin) return;
    let expiry: string | null;
    try { expiry = effect === 'inherit' ? null : fromLuandaInput(expires); } catch { setInvalid(true); return; }
    if (expiry && Date.parse(expiry) <= Date.now()) { setInvalid(true); return; }
    void mutate(() => setOverride(feature, profile.id, effect, expiry, note.trim())).then(ok => { if (ok) setDirty(false); });
  }}>
    <fieldset disabled={busy || profile.isAdmin} className="space-y-4">
      <label className="grid gap-2 text-sm font-medium">{copy.effect}<select className="min-h-11 rounded-md border bg-background px-3 text-base" value={effect} onChange={event => { setEffect(event.target.value as typeof effect); setDirty(true); setInvalid(false); }}><option value="inherit">{copy.effectInherit}</option><option value="allow">{copy.effectAllow}</option><option value="deny">{copy.effectDeny}</option></select></label>
      {effect !== 'inherit' && <label className="grid gap-2 text-sm font-medium">{copy.expiresAt}<Input type="datetime-local" value={expires} onChange={event => { setExpires(event.target.value); setDirty(true); setInvalid(false); }} /><span className="font-normal text-muted-foreground">{copy.luandaTime} · {copy.optionalTime}</span></label>}
      <label className="grid gap-2 text-sm font-medium">{copy.note}<Textarea value={note} maxLength={500} rows={3} onChange={event => { setNote(event.target.value); setDirty(true); }} /></label>
      {invalid && <p role="alert" className="text-sm text-destructive">{copy.invalidExpiry}</p>}
      <Button type="submit" disabled={busy || profile.isAdmin || !dirty}>{copy.apply}</Button>
    </fieldset>
  </form>;
}

function GroupsPanel({ policies, overrides, copy, groups, busy, mutate }: { policies: FeaturePolicy[]; overrides: ProfileOverride[]; copy: AccessDashboardCopy; groups: AccessGroup[]; busy: boolean; mutate: Mutate }) {
  const [name, setName] = useState('');
  const [groupId, setGroupId] = useState('');
  const [profile, setProfile] = useState<ProfileOption | null>(null);
  const group = groups.find(item => item.id === groupId);
  return <div className="space-y-5 rounded-xl border bg-card p-4 md:p-6">
    <h2 className="text-xl font-semibold">{copy.groups}</h2>
    <form className="flex flex-wrap items-end gap-3" onSubmit={event => { event.preventDefault(); if (!busy && name.trim()) void mutate(() => createAccessGroup(name.trim())).then(ok => { if (ok) setName(''); }); }}>
      <label className="grid min-w-0 flex-1 gap-2 text-sm font-medium">{copy.groupName}<span className="text-xs text-muted-foreground">Escolhe uma sugestão ou escreve um nome. O grupo só recebe permissões ao ser associado a uma área.</span><datalist id="yl-team-names">{['Gestão de comunidade','Comunicação','Moderação','Gestão financeira','Operações técnicas','Auditoria'].map(n=><option key={n} value={n}/>)}</datalist><Input aria-label={copy.groupName} list="yl-team-names" value={name} maxLength={80} required disabled={busy} onChange={event => setName(event.target.value)} /></label><Button type="submit" disabled={busy || !name.trim()}>{copy.createGroup}</Button>
    </form>
    {groups.length === 0 ? <p className="text-sm text-muted-foreground">{copy.noGroups}</p> : <label className="grid gap-2 text-sm font-medium">{copy.selectGroup}<select className="min-h-11 rounded-md border bg-background px-3 text-base" value={groupId} disabled={busy} onChange={event => { setGroupId(event.target.value); setProfile(null); }}><option value="">{copy.selectGroup}</option>{groups.map(item => <option key={item.id} value={item.id}>{item.name} ({item.members.length})</option>)}</select></label>}
    {group && <div className="space-y-4 border-t pt-4"><h3 className="font-semibold">{group.name} · {copy.members}: {group.members.length}</h3>
      <ProfilePicker value={profile} onChange={setProfile} disabled={busy} copy={copy} />
      <Button disabled={busy || !profile || group.members.some(member => member.userId === profile.id)} onClick={() => { if (profile) void mutate(() => setGroupMember(group.id, profile.id, true)).then(ok => { if (ok) setProfile(null); }); }}>{copy.addMember}</Button>
      <GroupMatrix key={group.id} group={group} policies={policies} overrides={overrides} copy={copy} busy={busy} mutate={mutate} />
      <div className="divide-y rounded-lg border">{group.members.map(member => <div key={member.userId} className="flex flex-wrap items-center justify-between gap-3 p-3"><div className="min-w-0"><p className="break-words text-sm font-medium">{member.displayName || member.username}</p><p dir="ltr" className="break-all text-sm text-muted-foreground">@{member.username.replace(/^@+/, '')}</p></div><Button variant="outline" disabled={busy} onClick={() => void mutate(() => setGroupMember(group.id, member.userId, false))}>{copy.removeMember}</Button></div>)}</div>
    </div>}
  </div>;
}

type MatrixProps = {
  group: AccessGroup;
  policies: FeaturePolicy[];
  overrides: ProfileOverride[];
  copy: AccessDashboardCopy;
  busy: boolean;
  mutate: Mutate;
};

function GroupMatrix({ group, policies, overrides, copy, busy, mutate }: MatrixProps) {
  const { user } = useAuth();
  const pt = useUiLocale().toLowerCase().startsWith('pt');
  const [offset, setOffset] = useState(0);
  const [checking, setChecking] = useState(false);
  const [edit, setEdit] = useState<{ feature: FeatureKey; id: string } | null>(null);
  const start = offset < group.members.length ? offset : 0;
  const members = group.members.slice(start, start + 3);
  const results = useQueries({ queries: members.map(member => ({
    queryKey: ['access-dashboard-preview', user?.id, user?.last_sign_in_at, member.userId],
    queryFn: () => previewAccess(member.userId),
    enabled: checking, retry: false, gcTime: 0, staleTime: 0,
  })) });
  const editor = useRef<HTMLDivElement>(null);
  useEffect(() => { if (edit) editor.current?.scrollIntoView?.({ block: 'nearest' }); }, [edit]);
  const index = members.findIndex(member => member.userId === edit?.id);
  const selected = members[index];
  const decision = results[index]?.data?.find(item => item.feature === edit?.feature);
  const modes = { admins: copy.modeAdmins, all: copy.modeAll, selected: copy.modeSelected, criteria: copy.modeCriteria };
  const roles = { any: copy.roleAny, user: copy.roleUser, moderator: copy.roleModerator };
  const page = (next: number) => { setOffset(next); setEdit(null); };
  return <div className="min-w-0 space-y-3">
    <h4 className="font-semibold">{copy.policies} · {group.name}</h4>
    <p className="text-sm text-muted-foreground">{pt
      ? 'A coluna do grupo indica a regra. Verifica o acesso efectivo antes de personalizar uma célula. As excepções individuais aplicam-se ao perfil em todos os grupos. Para mudar regras globais ou pausadas, usa Funcionalidades.'
      : 'The group column shows the rule. Check access before editing a cell. Individual overrides apply across groups. Edit global or paused rules under Features.'}</p>
    <div className="flex flex-wrap items-center gap-2">
      <Button disabled={busy || !members.length || results.some(r => r.isFetching)} onClick={() => {
        if (checking) results.forEach(r => void r.refetch()); else setChecking(true);
      }}>{copy.preview}</Button>
      {group.members.length > 3 && <>
        <Button variant="outline" disabled={busy || !start} onClick={() => page(start - 3)}>←</Button>
        <span>{start + 1}–{start + members.length} / {group.members.length}</span>
        <Button variant="outline" disabled={busy || start + 3 >= group.members.length} onClick={() => page(start + 3)}>→</Button>
      </>}
    </div>
    <div className="max-h-[60vh] overflow-auto rounded-lg border">
      <table className="w-full text-left text-sm">
        <thead className="sticky top-0 z-10 bg-card"><tr>
          <th className="sticky left-0 bg-card p-2">{copy.features}</th><th className="p-2">{group.name}</th>
          {members.map(m => <th key={m.userId} className="max-w-44 break-all p-2">@{m.username.replace(/^@+/, '')}</th>)}
        </tr></thead>
        <tbody>{policies.map(policy => {
          const { feature, criteria, mode } = policy;
          const label = featureLabel(feature, copy);
          const included = mode === 'criteria' && criteria.groupIds.includes(group.id);
          const next = toggleGroup(policy, group.id);
          const restricted = mode === 'criteria' && (criteria.role !== 'any' || criteria.minAccountAgeDays > 0);
          const action = included ? (pt ? 'Retirar grupo' : 'Remove group')
            : restricted ? (pt ? 'Incluir com critérios' : 'Include with criteria')
            : (pt ? 'Activar para todos do grupo' : 'Enable for whole group');
          const admin = isAdminArea(feature);
          return <tr key={feature} className="border-t align-top">
            <th scope="row" className="sticky left-0 min-w-32 max-w-40 bg-card p-2">{label}
              {admin && <small className="block text-primary">{pt ? 'Gestão administrativa' : 'Administrative access'}</small>}
            </th>
            <td className="min-w-44 p-2">
              {!policy.enabled ? copy.paused : included ? (pt ? 'Grupo incluído' : 'Group included') : modes[mode]}
              {mode === 'criteria' && <small className="block">{roles[criteria.role]} · {criteria.minAccountAgeDays} {copy.days}</small>}
              {(policy.startsAt || policy.endsAt) && <small className="block">{policy.startsAt || '…'} → {policy.endsAt || '…'}</small>}
              {next && <button type="button" className="min-h-11 text-left font-medium text-primary underline" disabled={busy} onClick={() => {
                const details = [action, group.name, label, admin && (pt ? 'Autoriza operações administrativas.' : 'Allows administrative operations.'),
                  modes[next.mode], next.mode === 'criteria' && roles[next.criteria.role], copy.save].filter(Boolean);
                if (window.confirm(details.join('\n'))) void mutate(() => savePolicy(next));
              }}>{action}</button>}
            </td>
            {members.map((member, i) => {
              const result = results[i];
              const item = result.data?.find(d => d.feature === feature);
              const override = overrides.find(o => o.userId === member.userId && o.feature === feature);
              return <td key={member.userId} className="min-w-36 p-2">
                <small>{override ? override.effect === 'allow' ? copy.effectAllow : copy.effectDeny : copy.effectInherit}</small>
                {checking && (result.isFetching ? <p>{copy.checking}</p> : result.isError || !item ? <p>{copy.previewError}</p> :
                  <button type="button" className="block min-h-11 text-left" disabled={busy || item.reason === 'admin'}
                    onClick={() => setEdit({ feature, id: member.userId })}>
                    <strong className="block text-primary underline">{item.allowed ? copy.allowed : copy.denied}</strong>
                    {accessReasonLabel(item.reason, copy)}
                  </button>)}
              </td>;
            })}
          </tr>;
        })}</tbody>
      </table>
    </div>
    {selected && edit && decision && decision.reason !== 'admin' && !results[index].isError &&
      <div ref={editor} className="space-y-3 rounded-lg border p-3">
        <h4 className="font-semibold">@{selected.username} · {featureLabel(edit.feature, copy)}</h4>
        <p className="text-sm">{pt ? 'Seguir a política remove a excepção deste perfil.' : 'Following policy removes this profile override.'}</p>
        <OverrideEditor key={edit.id + ':' + edit.feature} feature={edit.feature} profile={{ id: edit.id, isAdmin: results[index].data?.some(d => d.reason === 'admin') ?? true }}
          initial={overrides.find(o => o.userId === edit.id && o.feature === edit.feature)}
          busy={busy || results[index].isFetching} copy={copy} mutate={mutate} />
        <Button variant="outline" disabled={busy} onClick={() => setEdit(null)}>{copy.discard}</Button>
      </div>}
  </div>;
}
