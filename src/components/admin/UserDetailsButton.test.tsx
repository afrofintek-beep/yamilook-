import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { UserDetailsButton } from './UserDetailsButton';

vi.mock('@/i18n/ui-copy', () => ({ uiText: (s: string) => s, uiLocale: () => 'pt', useUiLocale: () => 'pt' }));

describe('Admin user details', () => {
  it.each([true, false])('opens on click and keeps role changes separate (self=%s)', self => {
    const onProfile = vi.fn(), onAdmin = vi.fn(), onModerator = vi.fn();
    render(<UserDetailsButton profile={{ username: 'ana', display_name: 'Ana Santos', created_at: '2026-01-10', isAdmin: self, isModerator: false }}
      self={self} busy={false} onProfile={onProfile} onAdmin={onAdmin} onModerator={onModerator} />);
    const trigger = screen.getByRole('button', { name: /@ana/ });
    fireEvent.click(trigger);
    expect(screen.getByRole('dialog', { name: 'Ana Santos' })).toBeVisible();
    if (self) expect(screen.getByText('Remover Admin')).toBeDisabled();
    fireEvent.click(screen.getByText('Fechar'));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(trigger);
    fireEvent.click(screen.getByText('Ver Perfil'));
    expect(onProfile).toHaveBeenCalledTimes(1);
    expect(onAdmin).not.toHaveBeenCalled();
    expect(onModerator).not.toHaveBeenCalled();
  });
});
