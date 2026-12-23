import { act, renderHook } from '@testing-library/react';
import { useRegistrationUsername } from './useRegistrationUsername';

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc } }));

describe('registration username availability', () => {
  beforeEach(() => { vi.useFakeTimers(); rpc.mockReset(); });
  afterEach(() => { vi.useRealTimers(); });

  it('reports confirmed availability and never queries invalid entries', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    const { result, rerender } = renderHook(({ value }) => useRegistrationUsername(value, ''), { initialProps: { value: 'ana@email.com' } });
    expect(result.current.status).toBe('invalid');
    expect(rpc).not.toHaveBeenCalled();
    rerender({ value: '@Ana_Manuel' });
    expect(result.current.status).toBe('checking');
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    expect(rpc).toHaveBeenCalledWith('get_public_profile', { p_username: 'ana_manuel' });
    expect(result.current.status).toBe('available');
  });

  it('does not report an occupied username or a failed network lookup as available', async () => {
    rpc.mockResolvedValueOnce({ data: { username: 'ana' }, error: null })
      .mockResolvedValueOnce({ data: null, error: { message: 'network' } });
    const { result, rerender } = renderHook(({ value }) => useRegistrationUsername(value, ''), { initialProps: { value: 'ana' } });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    expect(result.current.status).toBe('taken');
    rerender({ value: 'ana2' });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    expect(result.current.status).toBe('unknown');
  });

  it('ignores stale results when a person edits the name during a lookup', async () => {
    let finishOld: (value: { data: null; error: null }) => void = () => {};
    rpc.mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; }))
      .mockResolvedValueOnce({ data: { username: 'ana2' }, error: null });
    const { result, rerender } = renderHook(({ value }) => useRegistrationUsername(value, ''), { initialProps: { value: 'ana' } });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    rerender({ value: 'ana2' });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    expect(result.current.status).toBe('taken');
    await act(async () => finishOld({ data: null, error: null }));
    expect(result.current.status).toBe('taken');
  });

  it('only offers verified available suggestions and does not query disabled registration', async () => {
    rpc.mockImplementation((_function: string, args: { p_username: string }) => Promise.resolve({
      data: args.p_username === 'rubson_moreira' ? { username: 'rubson_moreira' } : null,
      error: args.p_username === 'rubsonmoreira' ? { message: 'network' } : null,
    }));
    const { result, rerender } = renderHook(({ enabled }) => useRegistrationUsername('', 'Rubson Moreira', enabled), { initialProps: { enabled: false } });
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    expect(rpc).not.toHaveBeenCalled();
    rerender({ enabled: true });
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    expect(result.current.suggestions).not.toContain('rubson_moreira');
    expect(result.current.suggestions).not.toContain('rubsonmoreira');
    expect(result.current.suggestions).toContain('rubsonm');
  });
});
