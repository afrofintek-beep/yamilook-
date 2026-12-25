import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { AudioInterruption } from './AudioInterruption';

it('reports interruption, retries from a tap, and clears on hardware recovery', async () => {
  const track = Object.assign(new EventTarget(), { muted: false, readyState: 'live' });
  const stream = { getAudioTracks: () => [track] } as unknown as MediaStream;
  const recover = vi.fn().mockResolvedValue(undefined);
  const report = vi.fn();
  render(<AudioInterruption stream={stream} muted={false} recover={recover} report={report} />);
  act(() => { track.muted = true; track.dispatchEvent(new Event('mute')); });
  expect(report).toHaveBeenLastCalledWith(true);
  await act(async () => fireEvent.click(screen.getByRole('button')));
  expect(recover).toHaveBeenCalledOnce();
  act(() => { track.muted = false; track.dispatchEvent(new Event('unmute')); });
  expect(report).toHaveBeenLastCalledWith(false);
  expect(screen.queryByRole('button')).toBeNull();
});

it('allows iOS routing to settle and repairs persistent loss before prompting', async () => {
  vi.useFakeTimers();
  const track = Object.assign(new EventTarget(), { muted: true, readyState: 'live' });
  const stream = { getAudioTracks: () => [track] } as unknown as MediaStream;
  const recover = vi.fn().mockResolvedValue(undefined);
  const view = render(<AudioInterruption autoRecover stream={stream} muted={false} recover={recover} />);
  try {
    expect(view.queryByRole('button')).toBeNull();
    act(() => { track.muted = false; track.dispatchEvent(new Event('unmute')); });
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(recover).not.toHaveBeenCalled();
    act(() => { track.muted = true; track.dispatchEvent(new Event('mute')); });
    await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
    expect(recover).toHaveBeenCalledOnce();
    expect(view.queryByRole('button')).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
    expect(view.queryByRole('button')).not.toBeNull();
    view.rerender(<AudioInterruption autoRecover stream={stream} muted recover={recover} />);
    expect(view.queryByRole('button')).toBeNull();
  } finally {
    view.unmount();
    vi.useRealTimers();
  }
});
