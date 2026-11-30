import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

interface PasswordRequirementListProps {
  id?: string;
  requirements: { label: string; met: boolean }[];
  className?: string;
}

export function PasswordRequirementList({ id, requirements, className }: PasswordRequirementListProps) {
  return (
    <ul id={id} className={cn('space-y-1', className)}>
      {requirements.map(({ label, met }) => (
        <li key={label} className={cn('flex items-center gap-2 text-xs transition-colors', met ? 'text-green-600' : 'text-muted-foreground')}>
          {met ? (
            <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
          ) : (
            <span className="h-3 w-3 shrink-0 rounded-full border border-current" aria-hidden="true" />
          )}
          {label}
        </li>
      ))}
    </ul>
  );
}
