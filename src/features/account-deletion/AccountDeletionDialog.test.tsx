import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, expect, it, vi } from 'vitest';
import { changeAppLanguage } from '@/i18n';
import { AccountDeletionDialog } from './AccountDeletionDialog';
import { accountDeletion } from './api';

vi.mock('./api', () => ({ accountDeletion: vi.fn() }));

beforeEach(async () => {
  vi.resetAllMocks();
  await changeAppLanguage('en');
});

function renderDialog() {
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <AccountDeletionDialog userId="account-id" trigger={<button type="button">Delete account</button>} />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

it('shows the processing time and submits only after confirmation, then shows the receipt', async () => {
  vi.mocked(accountDeletion)
    .mockResolvedValueOnce({ processingDays: 30, request: null })
    .mockResolvedValueOnce({
      processingDays: 30,
      request: { id: 'receipt-123', requested_at: '2026-12-19T07:00:00Z', processing_days: 30 },
    });
  const user = renderDialog();
  await user.click(screen.getByRole('button', { name: 'Delete account' }));
  expect(await screen.findByText(/up to 30 calendar days/i)).toBeInTheDocument();
  expect(accountDeletion).toHaveBeenCalledTimes(1);

  await user.click(screen.getByRole('button', { name: 'Request permanent deletion' }));

  expect(await screen.findByText('Request reference: receipt-123')).toBeInTheDocument();
  expect(accountDeletion).toHaveBeenLastCalledWith('submit');
  expect(screen.queryByRole('button', { name: 'Request permanent deletion' })).not.toBeInTheDocument();
});

it('offers no submit action before a processing time is configured', async () => {
  vi.mocked(accountDeletion).mockResolvedValue({ processingDays: null, request: null });
  const user = renderDialog();
  await user.click(screen.getByRole('button', { name: 'Delete account' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('temporarily unavailable');
  expect(screen.queryByRole('button', { name: 'Request permanent deletion' })).not.toBeInTheDocument();
  expect(accountDeletion).toHaveBeenCalledTimes(1);
});
