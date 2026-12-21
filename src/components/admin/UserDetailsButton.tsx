import { useRef, useState } from 'react';
import { Loader2, MoreVertical } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { uiText, uiLocale } from '@/i18n/ui-copy';

type Props = {
  profile: { username: string; display_name: string; created_at: string; isAdmin: boolean; isModerator: boolean };
  self: boolean;
  busy: boolean;
  onProfile: () => void;
  onAdmin: () => void;
  onModerator: () => void;
};

export function UserDetailsButton({ profile, self, busy, onProfile, onAdmin, onModerator }: Props) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const name = profile.display_name || profile.username;
  const choose = (action: () => void) => {
    setOpen(false);
    action();
  };

  return <>
    <Button type="button" ref={trigger} variant="ghost" size="icon"
      aria-label={uiText("Detalhes") + ' · @' + profile.username}
      aria-haspopup="dialog" aria-expanded={open} disabled={busy}
      className="h-11 w-11 shrink-0 touch-manipulation"
      onClick={() => setOpen(true)}>
      {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <MoreVertical className="h-5 w-5" />}
    </Button>
    {open && <Dialog open onOpenChange={setOpen}>
      <DialogContent className="w-[92vw] max-w-sm rounded-2xl p-4 [overflow-wrap:anywhere]"
        onCloseAutoFocus={event => {
          event.preventDefault();
          if (!document.querySelector('[role="alertdialog"]')) trigger.current?.focus({ preventScroll: true });
        }}>
        <DialogTitle>{name}</DialogTitle>
        <DialogDescription>
          @{profile.username} · {profile.isAdmin ? uiText("Admin") : profile.isModerator ? uiText("Moderador") : uiText("Utilizador")}
          <br />{uiText("Data de registo")} · {new Date(profile.created_at).toLocaleDateString(uiLocale())}
        </DialogDescription>
        <Button type="button" className="min-h-11" onClick={() => choose(onProfile)}>{uiText("Ver Perfil")}</Button>
        <div className="grid gap-2 border-t pt-3">
          <Button type="button" variant="outline" className="min-h-11" disabled={self || busy} onClick={() => choose(onAdmin)}>
            {profile.isAdmin ? uiText("Remover Admin") : uiText("Tornar Admin")}
          </Button>
          <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => choose(onModerator)}>
            {profile.isModerator ? uiText("Remover Moderador") : uiText("Tornar Moderador")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>}
  </>;
}
