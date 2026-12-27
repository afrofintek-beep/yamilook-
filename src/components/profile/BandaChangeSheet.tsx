import { residenceChangeDate } from '@/lib/residence-date';
import { uiText, useUiLocale, uiLocale } from '@/i18n/ui-copy';
import { useTranslation } from 'react-i18next';
import { useId, useRef } from 'react';
import { Input } from '@/components/ui/input';
import { localizedCountryName } from '@/lib/localized-country-name';
import { RESIDENCE_COUNTRY_CODES, loadResidenceCities, matchingResidenceCities } from '@/lib/residence-locations';
import locationHints from '@/i18n/location-labels.json';
import { submitResidence } from '@/lib/residence';
import { useEffect, useMemo, useState } from 'react';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { MapPin, Loader2, ShieldCheck, Home, Clock, Flame, CheckCircle2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { AFRICAN_LOCATIONS } from '@/lib/african-locations';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { snapToGrid } from '@/lib/geo-privacy';

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  current: { country_code: string | null; city: string | null; neighborhood: string | null };
  onChanged: () => void;
}

interface Residency {
  status: 'none' | 'novo' | 'residente' | 'verificado';
  days?: number;
  activity?: number;
  present_days_14?: number;
  need_present?: number;
  next_change_at?: string;
  can_change_now?: boolean;
}

const RESIDENCY_BADGE: Record<string, { label: string; className: string; icon: typeof Home }> = {
  novo: { get label() { return uiText("Novo na banda"); }, className: 'bg-amber-500/15 text-amber-600', icon: Home },
  residente: { get label() { return uiText("Membro com antiguidade"); }, className: 'bg-sky-500/15 text-sky-600', icon: Home },
  verificado: { get label() { return uiText("Presença regular"); }, className: 'bg-emerald-500/15 text-emerald-600', icon: ShieldCheck },
};

/** "Mudei-me" — change the user's banda (neighborhood). One change per 60 days.
 *  Captures the new location so the AFROLOC code regenerates for the new place. */
export function BandaChangeSheet({ open, onOpenChange, current, onChanged }: Props) {
  useUiLocale();
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage || i18n.language;
  const locale = language.toLowerCase().split(/[-_]/)[0] as keyof typeof locationHints;
  const captureGeneration = useRef(0);
  useEffect(() => () => { captureGeneration.current++; }, [open]);
  const cityListId = useId();
  const neighborhoodListId = useId();
  const [cityData, setCityData] = useState<{country:string; cities:string[]}>({country:'',cities:[]});
  const [country, setCountry] = useState(current.country_code || 'AO');
  const [city, setCity] = useState(current.city || '');
  const [neighborhood, setNeighborhood] = useState(current.neighborhood || '');
  const [gps, setGps] = useState<{ lat: number; lng: number } | null>(null);
  const [homeConfirmed, setHomeConfirmed] = useState(false);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [streak, setStreak] = useState<number | null>(null);
  const [residency, setResidency] = useState<Residency | null>(null);

  const loadResidency = () =>
    supabase.rpc('banda_residency', {}).then(({ data }) => setResidency((data as unknown as Residency) ?? null));

  useEffect(() => {
    if (!open) return;
    captureGeneration.current++;
    setLocating(false);
    setCountry(current.country_code || 'AO');
    setCity(current.city || '');
    setNeighborhood(current.neighborhood || '');
    setGps(null);
    setHomeConfirmed(false);
    setGpsAccuracy(null);
    setStreak(null);
    loadResidency();
  }, [open, current.country_code, current.city, current.neighborhood]);

  const checkIn = async () => {
    setChecking(true);
    try {
      const pos = await new Promise<GeolocationPosition>((res, rej) =>
        navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, timeout: 10000 }),
      );
      const _cell = snapToGrid(pos.coords.latitude, pos.coords.longitude);
      const { data, error } = await supabase.rpc('podp_check_in', {
        p_lat: _cell.lat,
        p_lng: _cell.lng,
        p_accuracy: pos.coords.accuracy ?? null,
      });
      if (error) throw error;
      const r = data as { ok: boolean; reason?: string; present?: boolean; already?: boolean; streak?: number };
      if (!r.ok) {
        toast.error(r.reason === 'no_home' ? uiText('Define primeiro a tua banda.')
          : r.reason === 'low_accuracy' ? uiText('Sinal fraco — tenta ao ar livre.')
          : uiText('Não foi possível fazer check-in.'));
        return;
      }
      if (!r.present) toast.error(uiText("Estás longe da tua banda — o check-in conta perto de casa."));
      else if (r.already) toast.info(uiText("Já fizeste check-in hoje. 👍🏾"));
      else toast.success(uiText("Check-in feito! Presença registada. 🏡"));
      if (typeof r.streak === 'number') setStreak(r.streak);
      await loadResidency();
    } catch {
      toast.error(uiText("Não foi possível confirmar a tua presença."));
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    let active = true;
    loadResidenceCities(country).then(cities => {if(active) setCityData({country,cities});}).catch(() => {if(active) setCityData({country,cities:[]});});
    return () => {active=false;};
  }, [open,country]);
  const countryCodes = useMemo(() => [...RESIDENCE_COUNTRY_CODES].sort((a,b)=>localizedCountryName(a,language).localeCompare(localizedCountryName(b,language),locale)), [language, locale]);
  const citySuggestions = useMemo(() => matchingResidenceCities(cityData.country===country?cityData.cities:[],city,language), [cityData, country, city, language]);
  const clearLocation = () => {captureGeneration.current++;setLocating(false);setGps(null);setGpsAccuracy(null);};
  const countryData = useMemo(() => AFRICAN_LOCATIONS.find((l) => l.countryCode === country), [country]);
  const cities = countryData?.cities ?? [];
  const neighborhoods = cities.find((c) => c.name === city)?.neighborhoods ?? [];

  const changingBanda = country !== (current.country_code || 'AO') || neighborhood.trim() !== (current.neighborhood || '').trim()
    || city.trim() !== (current.city || '').trim();
  const blockedByCooldown = changingBanda && residency?.can_change_now === false;
  const nextChange = residenceChangeDate(residency?.next_change_at,uiLocale());

  const useGps = async () => {
    setGps(null);
    setGpsAccuracy(null);
    const request = ++captureGeneration.current;
    setLocating(true);
    try {
      const pos = await new Promise<GeolocationPosition>((res, rej) =>
        navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, timeout: 25000, maximumAge: 0 }),
      );
      if (request !== captureGeneration.current) return;
      const {accuracy, latitude, longitude} = pos.coords;
      if (!Number.isFinite(accuracy) || accuracy <= 0 || accuracy > 1000 ||
          !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        toast.error(t("onboardingFlow.weakSignal"));
        return;
      }
      const _cell = snapToGrid(latitude, longitude);
      setGps({ lat: _cell.lat, lng: _cell.lng });
      setGpsAccuracy(pos.coords.accuracy);
      toast.success(uiText("Localização captada. A validação fica pendente."));
    } catch (error) {
      if (request !== captureGeneration.current) return;
      toast.error((error as GeolocationPositionError)?.code === 1
        ? uiText("Permite o acesso à localização precisa nas definições e tenta novamente.")
        : t("onboardingFlow.locationFailed"));
    } finally {
      if (request === captureGeneration.current) setLocating(false);
    }
  };

  const save = async () => {
    if (saving || locating || (homeConfirmed && !gps)) return;
    if (!neighborhood.trim() || !city.trim()) {
      toast.info(uiText("Escolhe cidade e bairro."));
      return;
    }
    setSaving(true);
    try {
      await submitResidence(gps && homeConfirmed
        ? {method:'home',lat:gps.lat,lng:gps.lng,accuracy:gpsAccuracy || undefined}
        : {method:'away'},country,city.trim(),neighborhood.trim());
      toast.success(changingBanda ? uiText('Mudaste de banda! 🏡') : uiText('Endereço AFROLOC actualizado.'));
      onChanged();
      onOpenChange(false);
    } catch {
      toast.error(uiText("Não foi possível guardar. Verifica o prazo de mudança de Banda e tenta novamente."));
    } finally {
      setSaving(false);
    }
  };

  const badge = residency && residency.status !== 'none' ? RESIDENCY_BADGE[residency.status] : null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="h-auto max-h-[88vh] overflow-y-auto rounded-t-3xl">
        <SheetHeader className="mb-4">
          <SheetTitle className="flex items-center gap-2"><MapPin className="w-5 h-5 text-primary" />{uiText(" A minha banda")}</SheetTitle>
        </SheetHeader>

        <div className="space-y-4">
          {/* Current banda + residency */}
          <div className="rounded-2xl bg-secondary/50 p-4 space-y-2">
            <div className="text-sm text-muted-foreground">{uiText("Banda atual")}</div>
            <div className="text-base font-semibold">
              {current.neighborhood || '—'}{current.city ? ` · ${current.city}` : ''}
            </div>
            {badge && (
              <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium', badge.className)}>
                <badge.icon className="w-3.5 h-3.5" /> {badge.label}
              </span>
            )}
            {residency && residency.status !== 'none' && residency.status !== 'verificado' && (
              <p className="text-[11px] text-muted-foreground">{uiText("A antiguidade, a atividade e os check-ins mostram participação. A validação do endereço é um processo separado.")}</p>
            )}
          </div>

          {/* PoDP — prova de presença na banda por check-in */}
          {residency && residency.status !== 'none' && (
            <div className="rounded-2xl border border-border p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-sm font-medium flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-primary" />{uiText(" Presença na banda")}</div>
                {(streak ?? 0) > 0 && (
                  <span className="inline-flex items-center gap-1 text-xs text-orange-600 font-medium">
                    <Flame className="w-3.5 h-3.5" /> {streak} {streak === 1 ? uiText("dia") : uiText("dias")}
                  </span>
                )}
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-muted-foreground">
                  <span>{uiText("Últimos 14 dias")}</span>
                  <span>{uiText("{{value1}}/{{value2}} dias", { value1: (residency.present_days_14 ?? 0) ?? "", value2: (residency.need_present ?? 8) ?? "" })}</span>
                </div>
                <div className="h-1.5 rounded-full bg-secondary overflow-hidden">
                  <div
                    className="h-full bg-primary transition-all"
                    style={{ width: `${Math.min(100, ((residency.present_days_14 ?? 0) / (residency.need_present ?? 8)) * 100)}%` }}
                  />
                </div>
              </div>
              <Button
                type="button" variant="secondary"
                className="w-full h-11 rounded-xl"
                onClick={checkIn} disabled={checking}
              >
                {checking ? <Loader2 className="w-4 h-4 animate-spin" /> : <MapPin className="w-4 h-4 mr-1" />}{uiText("Estou na minha banda")}</Button>
              <p className="text-[11px] text-muted-foreground">{uiText("Um check-in por dia, perto de casa, prova que vives mesmo aqui.")}</p>
            </div>
          )}

          {/* Cooldown notice */}
          {residency?.can_change_now === false && nextChange && (
            <div className="flex items-start gap-2 rounded-xl bg-amber-500/10 text-amber-700 p-3 text-xs">
              <Clock className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{uiText("Mudaste de banda há pouco. Podes voltar a mudar a partir de ")}<b>{nextChange}</b>.</span>
            </div>
          )}

          {/* Mudei-me — new location */}
          <div className="space-y-3 pt-1">
            <Label className="text-sm font-medium">{uiText("Mudei-me — para onde?")}</Label>

            <div className="grid grid-cols-1 gap-3">
              <Select value={country} onValueChange={(v) => { clearLocation(); setCountry(v); setCity(''); setNeighborhood(''); }}>
                <SelectTrigger aria-label={t("onboardingFlow.country")} className="h-11 rounded-xl"><SelectValue placeholder={t("onboardingFlow.country")} /></SelectTrigger>
                <SelectContent className="z-[9999] max-h-64">
                  {countryCodes.map(code => (
                    <SelectItem key={code} value={code}>{localizedCountryName(code,language)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Input aria-label={t("onboardingFlow.city")} list={cityListId} value={city} maxLength={200} autoComplete="address-level2" aria-describedby={`${cityListId}-hint`} placeholder={t("onboardingFlow.city")} onChange={e=>{clearLocation();setCity(e.target.value);setNeighborhood('');}} />
              <datalist id={cityListId}>{citySuggestions.map(name=><option key={name} value={name}/>)}</datalist>
              <p id={`${cityListId}-hint`} className="text-xs text-muted-foreground">{locationHints[locale] || locationHints.pt}</p>
              <Input aria-label={t("onboardingFlow.neighborhood")} list={neighborhoodListId} value={neighborhood} maxLength={200} disabled={!city.trim()} placeholder={t("onboardingFlow.neighborhood")} onChange={e=>{clearLocation();setNeighborhood(e.target.value);}} />
              <datalist id={neighborhoodListId}>{neighborhoods.map(name=><option key={name} value={name}/>)}</datalist>
              <a href="https://www.geonames.org/" target="_blank" rel="noreferrer" className="text-xs text-muted-foreground underline">{uiText("GeoNames · CC BY 4.0")}</a>
            </div>

            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={homeConfirmed} disabled={saving} onChange={e=>{
              setHomeConfirmed(e.target.checked);
              if (e.target.checked) void useGps();
              else clearLocation();
            }}/>{uiText("Estou agora no meu endereço de residência")}</label>
            <Button
              type="button" variant="outline"
              className={cn('w-full h-11 rounded-xl', gps && 'border-green-500 text-green-600')}
              onClick={useGps} disabled={saving || locating || !homeConfirmed}
            >
              {locating ? <Loader2 className="w-4 h-4 animate-spin" /> : <MapPin className="w-4 h-4 mr-1" />}
              {gps ? uiText("Localização captada — validação pendente") : uiText("Captar localização do meu endereço")}
            </Button>
            <p className="text-[11px] text-muted-foreground">{uiText("Se estás no endereço, aguarda a localização antes de guardar. Se alterares a cidade ou o bairro, volta a captar a localização.")}</p>
          </div>

          <Button
            className="w-full h-12 rounded-xl"
            onClick={save}
            disabled={saving || (homeConfirmed && !gps) || blockedByCooldown || !neighborhood.trim() || !city.trim() || locating}
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : (changingBanda ? uiText("Confirmar mudança") : uiText("Guardar"))}
          </Button>
          {blockedByCooldown && (
            <p className="text-[11px] text-center text-muted-foreground">{uiText("Em período de espera até {{value1}}.", { value1: (nextChange) ?? "" })}</p>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
