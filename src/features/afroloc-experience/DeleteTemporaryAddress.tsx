import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog';
import { uiText } from '@/i18n/ui-copy';
import { supabase } from '@/integrations/supabase/client';

type TemporaryAddress = {
  id: string;
  label: string;
  code: string;
  created_at: string;
};

export default function DeleteTemporaryAddress({ locale, onDeleted }: { locale: string; onDeleted: () => void }) {
  const [open, setOpen] = useState(false);
  const [addresses, setAddresses] = useState<TemporaryAddress[] | null>(null);
  const [selected, setSelected] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<'load' | 'delete' | null>(null);
  const [listRevision, setListRevision] = useState(0);

  useEffect(() => {
    if (!open) return;
    let active = true;
    void (async () => {
      try {
        const { data, error } = await supabase.functions.invoke('afroloc-experience', {
          body: { action: 'list', data: { personalOnly: true } },
        });
        if (error || data?.personalOnly !== true || !Array.isArray(data.addresses)) throw new Error('address list unavailable');
        if (active) setAddresses(data.addresses);
      } catch {
        if (active) setError('load');
      }
    })();
    return () => { active = false; };
  }, [open, listRevision]);

  const changeOpen = (next: boolean) => {
    if (deleting) return;
    if (next) {
      setAddresses(null);
      setSelected('');
      setError(null);
    }
    setOpen(next);
  };

  const deleteAddress = async () => {
    if (!addresses?.some(address => address.id === selected) || deleting) return;
    setDeleting(true);
    setError(null);
    try {
      const { data, error } = await supabase.functions.invoke('afroloc-experience', {
        body: { action: 'close', data: { id: selected, personalOnly: true } },
      });
      if (error || data?.ok !== true) throw new Error('address deletion unconfirmed');
      setOpen(false);
      onDeleted();
    } catch {
      setError('delete');
    } finally {
      setDeleting(false);
    }
  };

  const date = new Intl.DateTimeFormat(locale === 'pt-banda' ? 'pt' : locale, {
    dateStyle: 'short', timeStyle: 'medium', timeZone: 'Africa/Luanda',
  });

  return <Dialog open={open} onOpenChange={changeOpen}>
    <DialogTrigger asChild>
      <Button type="button" variant="outline" className="min-h-11">{uiText('Apagar endereço')}</Button>
    </DialogTrigger>
    <DialogContent hideCloseButton className="max-h-[90dvh]" dir={locale === 'ar' ? 'rtl' : 'ltr'}>
      <DialogHeader>
        <DialogTitle>{uiText('Apagar endereço temporário')}</DialogTitle>
        <DialogDescription>{uiText('Os links e códigos QR de acesso deixam de abrir o endereço apagado.')}</DialogDescription>
      </DialogHeader>
      {error === 'load' && <div className="space-y-2">
        <p role="alert">{uiText('Não foi possível carregar os endereços.')}</p>
        <Button type="button" variant="outline" className="min-h-11" onClick={() => {
          setError(null);
          setListRevision(revision => revision + 1);
        }}>{uiText('Tentar novamente')}</Button>
      </div>}
      {error === 'delete' && <p role="alert">{uiText('Não foi possível apagar o endereço. Tenta novamente.')}</p>}
      {!addresses && !error && <p role="status">{uiText('A carregar…')}</p>}
      {addresses?.length === 0 && <p>{uiText('Não tens endereços temporários para apagar.')}</p>}
      {!!addresses?.length && <fieldset className="space-y-2" disabled={deleting}>
        <legend className="mb-2 text-sm font-medium">{uiText('Selecciona o endereço a apagar')}</legend>
        {addresses.map(address => <label key={address.id} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border p-3 has-[:checked]:border-primary">
          <input type="radio" name="temporary-address" className="mt-1 h-4 w-4 shrink-0" value={address.id}
            checked={selected === address.id} onChange={() => setSelected(address.id)} />
          <span className="min-w-0">
            <span className="block break-words font-medium">{address.label}</span>
            <bdi className="block break-all text-xs text-muted-foreground">{address.code}</bdi>
            <time dateTime={address.created_at} className="block text-xs text-muted-foreground">
              {date.format(new Date(address.created_at))}
            </time>
          </span>
        </label>)}
      </fieldset>}
      <DialogFooter className="gap-2 sm:space-x-0">
        <DialogClose asChild>
          <Button type="button" variant="outline" className="min-h-11" disabled={deleting}>
            {uiText('Cancelar')}
          </Button>
        </DialogClose>
        <Button type="button" variant="destructive" className="min-h-11" disabled={!selected || deleting}
          onClick={() => void deleteAddress()}>
          {deleting ? uiText('A apagar…') : uiText('Apagar endereço')}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
