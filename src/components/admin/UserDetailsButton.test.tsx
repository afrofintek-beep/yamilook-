import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { UserDetailsButton } from './UserDetailsButton';

vi.mock('@/i18n/ui-copy', () => ({ uiText: (s: string) => s, uiLocale: () => 'pt', useUiLocale: () => 'pt' }));

describe('Admin user details', () => {
  it.each([true, false])('opens on click and keeps role changes separate (self=%s)', self => {
    const onProfile = vi.fn(), onAdmin = vi.fn(), onModerator = vi.fn();
    render(<UserDetailsButton profile={{ username: 'ana', display_name: 'Ana Santos', created_at: '2026-01-10', isAdmin: self, isModerator: false }}
      self={self} busy={false} onProfile={onProfile} onAdmin={onAdmin} onModerator={onModerator}><span>@ana</span></UserDetailsButton>);
    const trigger = screen.getByText('@ana', { selector: 'span' });
    fireEvent.click(trigger);
    expect(screen.getByText('Ana Santos')).toBeVisible();
    if (self) expect(screen.getByText('Remover Admin')).toBeDisabled();
    fireEvent.click(screen.getByText('Fechar'));
    expect(trigger.closest('details')).not.toHaveAttribute('open');
    fireEvent.click(screen.getByText('Detalhes'));
    fireEvent.click(screen.getByText('Ver Perfil'));
    expect(onProfile).toHaveBeenCalledTimes(1);
    expect(onAdmin).not.toHaveBeenCalled();
    expect(onModerator).not.toHaveBeenCalled();
  });
});
