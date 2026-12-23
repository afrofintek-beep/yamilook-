import { useTranslation } from 'react-i18next';
import { registrationUsernameCopy } from '@/i18n/registration-username-copy';
import type { RegistrationUsernameStatus } from '@/hooks/useRegistrationUsername';

type Props = {
  value: string; status: RegistrationUsernameStatus; suggestions: string[];
  onSelect: (value: string) => void; disabled?: boolean; id?: string;
};

export function RegistrationUsernameGuidance({ value, status, suggestions, onSelect, disabled, id }: Props) {
  const { i18n } = useTranslation();
  const copy = registrationUsernameCopy(i18n.resolvedLanguage || i18n.language || 'pt');
  return (
    <div className="space-y-2 text-sm" id={id}>
      <p className="text-xs text-muted-foreground">{copy.example}. {copy.hint}</p>
      {value && status !== 'invalid' && <div className="rounded-lg bg-secondary/50 px-3 py-2">
        <span className="block text-xs text-muted-foreground">{copy.preview}</span>
        <bdi dir="ltr" className="font-medium break-all">@{value}</bdi>
      </div>}
      {status !== 'idle' && <p role="status" aria-live="polite" className={status === 'available' ? 'text-green-600 dark:text-green-400' : status === 'taken' || status === 'invalid' ? 'text-destructive' : 'text-muted-foreground'}>{copy[status]}</p>}
      {suggestions.length > 0 && <div>
        <p className="text-xs text-muted-foreground mb-1">{copy.suggestions}</p>
        <div className="flex flex-wrap gap-2">
          {suggestions.map(item => <button key={item} type="button" disabled={disabled}
            onClick={() => onSelect(item)} className="rounded-full border border-primary/40 px-3 py-2 text-xs font-medium hover:bg-primary/10 disabled:opacity-50">
            <bdi dir="ltr">{item}</bdi>
          </button>)}
        </div>
      </div>}
    </div>
  );
}
