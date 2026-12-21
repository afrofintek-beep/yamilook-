import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { VoicemailRecorder } from './VoicemailRecorder';

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  upload: vi.fn(),
  insert: vi.fn(),
  select: vi.fn(),
  toast: vi.fn(),
}));

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'sender' } }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }) }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: mocks.rpc,
    storage: { from(bucket: string) {
      expect(bucket).toBe('chat-attachments');
      return { upload: mocks.upload };
    } },
    from(table: string) {
      expect(table).toBe('messages');
      return { insert: mocks.insert, select: mocks.select };
    },
  },
}));

const stopTrack = vi.fn();
const url = 'chat-attachment://direct-chat/sender/audio/audio.m4a';

class FakeRecorder {
  static isTypeSupported = (type: string) => type === 'audio/mp4';
  mimeType = 'audio/mp4';
  state = 'inactive';
  ondataavailable?: (event: { data: Blob }) => void;
  onstop?: () => void;

  start() { this.state = 'recording'; }
  pause() { this.state = 'paused'; }
  resume() { this.state = 'recording'; }
  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob(['voice'], { type: 'audio/mp4' }) });
    this.onstop?.();
  }
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: async () => ({ getTracks: () => [{ stop: stopTrack }] }) },
  });
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = () => 'blob:voicemail';
    static revokeObjectURL = vi.fn();
  });
  mocks.rpc
    .mockResolvedValueOnce({ data: { id: 'direct-chat', type: 'direct' }, error: null })
    .mockResolvedValueOnce({ data: { path: 'direct-chat/sender/audio/audio.m4a', reference: url }, error: null });
  mocks.upload.mockResolvedValue({ error: null });
  mocks.insert.mockResolvedValue({ error: null });
});

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(navigator, 'mediaDevices');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const click = async (name: string) => {
  await act(async () => { fireEvent.click(screen.getByRole('button', { name })); });
};

const record = async () => {
  const close = vi.fn();
  render(<VoicemailRecorder isOpen toUserId="recipient" toUserName="Ana" onClose={close} />);
  await click('Gravar');
  act(() => vi.advanceTimersByTime(42000));
  await click('Parar gravação');
  return close;
};

it('delivers the recording as a playable private voice attachment in the recipient’s direct chat', async () => {
  const close = await record();
  await click('Enviar');

  expect(mocks.rpc).toHaveBeenNthCalledWith(1, 'create_chat_conversation', expect.objectContaining({
    p_participant_ids: ['recipient'],
  }));
  expect(mocks.rpc).toHaveBeenNthCalledWith(2, 'reserve_chat_attachment', {
    p_conversation_id: 'direct-chat', p_filename: 'audio.m4a',
  });
  expect(mocks.upload).toHaveBeenCalledWith('direct-chat/sender/audio/audio.m4a',
    expect.objectContaining({ type: 'audio/mp4' }), expect.objectContaining({ contentType: 'audio/mp4' }));
  expect(mocks.insert).toHaveBeenCalledWith({
    id: expect.any(String), conversation_id: 'direct-chat', sender_id: 'sender',
    message_type: 'voice', media_url: url, duration_seconds: 42,
  });
  expect(stopTrack).toHaveBeenCalledOnce();
  expect(close).toHaveBeenCalledOnce();
});

it('keeps the audio after a lost response and confirms an already-sent message without duplicating it', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const close = await record();
  mocks.insert.mockResolvedValueOnce({ error: { code: '', message: 'Network error' } });
  await click('Enviar');

  expect(close).not.toHaveBeenCalled();
  expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível enviar a mensagem de voz');
  expect(screen.getByRole('button', { name: 'Ouvir gravação' })).toBeEnabled();

  const lookup = { eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: { id: 'message' }, error: null }) };
  mocks.select.mockReturnValue(lookup);
  mocks.insert.mockResolvedValueOnce({ error: { code: '23505' } });
  await click('Tentar novamente');

  expect(mocks.upload).toHaveBeenCalledOnce();
  expect(mocks.insert).toHaveBeenCalledTimes(2);
  expect(mocks.insert.mock.calls[1][0]).toEqual(mocks.insert.mock.calls[0][0]);
  expect(lookup.eq).toHaveBeenCalledWith('id', mocks.insert.mock.calls[0][0].id);
  expect(lookup.eq).toHaveBeenCalledWith('media_url', url);
  expect(close).toHaveBeenCalledOnce();
});

it('hard-stops at two recorded minutes after pausing and resuming', async () => {
  render(<VoicemailRecorder isOpen toUserId="recipient" toUserName="Ana" onClose={vi.fn()} />);
  await click('Gravar');
  act(() => vi.advanceTimersByTime(30000));
  await click('Pausar gravação');
  act(() => vi.advanceTimersByTime(60000));
  expect(screen.getByText('0:30')).toBeInTheDocument();
  await click('Retomar gravação');
  act(() => vi.advanceTimersByTime(90000));
  expect(screen.getByText('2:00')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Enviar' })).toBeEnabled();
});

it('does not create a chat message if the audio upload fails', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const close = await record();
  mocks.upload.mockResolvedValueOnce({ error: { message: 'Upload failed' } });
  await click('Enviar');

  expect(mocks.insert).not.toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeEnabled();
});
