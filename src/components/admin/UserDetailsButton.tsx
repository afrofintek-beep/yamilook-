import type { ReactNode } from 'react';
import { MoreVertical } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { uiText, uiLocale } from '@/i18n/ui-copy';

type Props = {
  children: ReactNode;
  profile: { username: string; display_name: string; created_at: string; isAdmin: boolean; isModerator: boolean };
  self: boolean;
  busy: boolean;
  onProfile: () => void;
  onAdmin: () => void;
  onModerator: () => void;
};

export function UserDetailsButton({ children, profile, self, busy, onProfile, onAdmin, onModerator }: Props) {
  const name = profile.display_name || profile.username;
  return (
    <details className="group open:bg-muted/30" onToggle={event => {
      const row = event.currentTarget;
      if (row.open) row.scrollIntoView?.({ block: 'nearest' });
    }}>
      <summary className="flex cursor-pointer list-none items-center gap-3 p-3 touch-manipulation hover:bg-muted/50 [&::-webkit-details-marker]:hidden">
        {children}
        <span className="flex min-h-11 shrink-0 items-center text-sm font-medium text-primary">
          <span className="group-open:hidden">{uiText("Detalhes")}</span>
          <span className="hidden group-open:inline">{uiText("Fechar")}</span>
          <MoreVertical aria-hidden className="h-5 w-5" />
        </span>
      </summary>
      <div className="grid gap-3 px-4 pb-4 [overflow-wrap:anywhere]">
        <div>
          <strong>{name}</strong>
          <p>@{profile.username} · {profile.isAdmin ? uiText("Admin") : profile.isModerator ? uiText("Moderador") : uiText("Utilizador")}</p>
          <p className="text-sm text-muted-foreground">{uiText("Data de registo")} · {new Date(profile.created_at).toLocaleDateString(uiLocale())}</p>
        </div>
        <Button type="button" className="min-h-11" onClick={onProfile}>{uiText("Ver Perfil")}</Button>
        <div className="grid gap-2 border-t pt-3 sm:grid-cols-2">
          <Button type="button" variant="outline" className="min-h-11" disabled={self || busy} onClick={onAdmin}>
            {profile.isAdmin ? uiText("Remover Admin") : uiText("Tornar Admin")}
          </Button>
          <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={onModerator}>
            {profile.isModerator ? uiText("Remover Moderador") : uiText("Tornar Moderador")}
          </Button>
        </div>
      </div>
    </details>
  );
}
