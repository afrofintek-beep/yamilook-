import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { holdCallUpdates } from '@/lib/call-update-guard';
import { WebUpdate } from './WebUpdate';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@/lib/ota', () => ({ watchWebRelease: (_: string, notify: () => void) => { notify(); } }));

it('hides the offer while a room is active and honours Later', () => {
  vi.useFakeTimers();
  const release = holdCallUpdates();
  const view = render(<WebUpdate />);
  expect(screen.queryByRole('status')).toBeNull();
  act(() => { release(); vi.advanceTimersByTime(1600); });
  fireEvent.click(screen.getByText('ota.later'));
  act(() => vi.advanceTimersByTime(3000));
  expect(screen.queryByRole('status')).toBeNull();
  view.unmount();
  vi.useRealTimers();
});
