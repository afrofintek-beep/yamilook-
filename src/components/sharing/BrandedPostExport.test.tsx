import { prepareOwnedVideoExport } from '@/lib/owned-video-export';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import BrandedPostExport from './BrandedPostExport';
import { getExportIdentity, prepareOwnedPostMedia, getOwnedMediaDescriptor } from '@/lib/owned-post-media';
import { brandImage, brandText } from '@/lib/branded-media';
import { canShareVideo, sharePreparedVideo } from '../../../shared/post-video-sharing.mjs';
import { exportVideoFromPlayback, playbackExportSupported } from '@/lib/playback-video-export';
vi.mock('@/lib/owned-video-export', () => ({ prepareOwnedVideoExport: vi.fn() }));
vi.mock('@/lib/owned-post-media', () => ({ getExportIdentity: vi.fn(), prepareOwnedPostMedia: vi.fn(), getOwnedMediaDescriptor: vi.fn() }));
vi.mock('@/lib/branded-media', () => ({ brandImage: vi.fn(), brandText: vi.fn() }));
vi.mock('../../../shared/post-video-sharing.mjs', () => ({ canShareVideo: vi.fn(), sharePreparedVideo: vi.fn() }));
vi.mock('@/lib/playback-video-export', () => ({ exportVideoFromPlayback: vi.fn(), playbackExportSupported: vi.fn() }));
const identity = { content: 'Cerimónia AFIS', author: { name: 'Antonio', username: 'tony' } };
const file = new File(['branded'], 'cartao.jpg', { type: 'image/jpeg' });
beforeEach(() => {
  vi.resetAllMocks();
  URL.createObjectURL = vi.fn(() => 'blob:preview'); URL.revokeObjectURL = vi.fn();
  vi.mocked(getExportIdentity).mockResolvedValue(identity);
  vi.mocked(prepareOwnedPostMedia).mockResolvedValue(file);
  vi.mocked(getOwnedMediaDescriptor).mockResolvedValue({ url: 'https://example.test/photo.jpg', downloadUrl: '', filename: '', type: 'image/jpeg' });
  vi.mocked(brandImage).mockResolvedValue(file); vi.mocked(brandText).mockResolvedValue([file]);
  vi.mocked(canShareVideo).mockReturnValue(true); vi.mocked(sharePreparedVideo).mockResolvedValue('shared');
  vi.mocked(playbackExportSupported).mockReturnValue(true);
  vi.mocked(exportVideoFromPlayback).mockResolvedValue(new File(['mp4'], 'video-yamilook.mp4', { type: 'video/mp4' }));
});
afterEach(cleanup);
it('requires preview and a second user tap, sends only the branded file and revokes URLs', async () => {
  const shared = vi.fn(); const view = render(<BrandedPostExport id="id" mediaUrls={['https://example.test/photo.jpg']} onShared={shared} />);
  expect(getExportIdentity).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Preparar cópia com marca'));
  const button = await screen.findByText('Confirmar e escolher aplicação');
  expect(screen.getByRole('img')).toHaveAttribute('src', 'blob:preview');
  expect(sharePreparedVideo).not.toHaveBeenCalled();
  fireEvent.click(button);
  expect(screen.queryByText('Confirmar e escolher aplicação')).not.toBeInTheDocument();
  expect(sharePreparedVideo).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Outros' })); expect(sharePreparedVideo).toHaveBeenCalledWith(file);
  await screen.findByText(/Confirma o envio na aplicação escolhida/); expect(shared).toHaveBeenCalledOnce();
  view.unmount(); expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview');
});
it('supports text-only posts and offers each page without truncating to the first', async () => {
  vi.mocked(brandText).mockResolvedValue([file, new File(['second'], 'page2.jpg', { type: 'image/jpeg' })]);
  render(<BrandedPostExport id="id" mediaUrls={[]} />);
  fireEvent.click(screen.getByText('Preparar cópia com marca'));
  await screen.findByText('Pré-visualização da cópia');
  expect(prepareOwnedPostMedia).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Cartão a enviar'), { target: { value: '1' } });
  expect(screen.getByText(/page2.jpg/)).toBeInTheDocument();
});
it('discards output when authorization fails or content changes during export', async () => {
  vi.mocked(getExportIdentity).mockResolvedValueOnce(identity).mockResolvedValueOnce({ ...identity, content: 'edited' });
  render(<BrandedPostExport id="id" mediaUrls={[]} />);
  fireEvent.click(screen.getByText('Preparar cópia com marca'));
  await screen.findByText(/publicação ou o autor mudou/);
  expect(screen.queryByRole('img')).not.toBeInTheDocument();
  expect(sharePreparedVideo).not.toHaveBeenCalled();
});
it('keeps download and preview when native file sharing is unsupported', async () => {
  vi.mocked(canShareVideo).mockReturnValue(false);
  render(<BrandedPostExport id="id" mediaUrls={[]} />);
  fireEvent.click(screen.getByText('Preparar cópia com marca'));
  expect(await screen.findByRole('link', { name: 'Guardar cópia com marca' })).toHaveAttribute('download', 'cartao.jpg');
  fireEvent.click(screen.getByText('Confirmar e escolher aplicação'));
  fireEvent.click(screen.getByRole('button', { name: 'LinkedIn' }));
  expect(screen.getByRole('link', { name: 'Guardar cópia com marca' })).toHaveAttribute('href', 'blob:preview');
  expect(screen.getByRole('link', { name: 'Guardar cópia para LinkedIn' })).toHaveAttribute('href', 'blob:preview');
  expect(screen.queryByRole('button', { name: 'Abrir opções do telemóvel' })).not.toBeInTheDocument();
  expect(screen.getByRole('img')).toBeInTheDocument();
  expect(sharePreparedVideo).not.toHaveBeenCalled();
});
it('preserves the branded preview after a failed LinkedIn file handoff', async () => {
  vi.mocked(sharePreparedVideo).mockRejectedValue(new Error('Share failed'));
  const shared = vi.fn();
  render(<BrandedPostExport id="id" mediaUrls={[]} onShared={shared} />);
  fireEvent.click(screen.getByText('Preparar cópia com marca'));
  fireEvent.click(await screen.findByText('Confirmar e escolher aplicação'));
  fireEvent.click(screen.getByRole('button', { name: 'LinkedIn' }));
  expect(sharePreparedVideo).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Tentar partilha pelo menu do telemóvel' }));
  await screen.findByText(/Não foi possível abrir a partilha/);
  expect(sharePreparedVideo).toHaveBeenCalledWith(file);
  expect(shared).not.toHaveBeenCalled();
  expect(screen.getByRole('link', { name: 'Guardar cópia com marca' })).toHaveAttribute('download', file.name);
  expect(screen.getByRole('img')).toHaveAttribute('src', 'blob:preview');
});
it('aborts preparation on unmount and prevents stale output', async () => {
  vi.mocked(getExportIdentity).mockImplementation((_id, signal) => new Promise((_resolve, reject) => signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))));
  const view = render(<BrandedPostExport id="id" mediaUrls={[]} />);
  fireEvent.click(screen.getByText('Preparar cópia com marca'));
  const signal = vi.mocked(getExportIdentity).mock.calls[0][1];
  view.unmount(); expect(signal?.aborted).toBe(true);
});

it('exports branded video by URL instead of downloading a size-limited File', async () => {
  vi.mocked(prepareOwnedVideoExport).mockResolvedValue(new File(['mp4'], 'video-yamilook.mp4', { type: 'video/mp4' }));
  render(<BrandedPostExport id="id" mediaUrls={['https://example.test/large.webm']} />);
  fireEvent.click(screen.getByText('Preparar cópia com marca'));
  await screen.findByText('Pré-visualização da cópia');
  expect(prepareOwnedPostMedia).not.toHaveBeenCalled();
  expect(prepareOwnedVideoExport).toHaveBeenCalledWith('id', 0, expect.objectContaining({ identity, signal: expect.any(AbortSignal) }));
});

it('reports a preview playback failure while retaining download recovery', async () => {
  vi.mocked(prepareOwnedVideoExport).mockResolvedValue(new File(['mp4'], 'video-yamilook.mp4', { type: 'video/mp4' }));
  render(<BrandedPostExport id="id" mediaUrls={['https://example.test/video.mp4']} />);
  fireEvent.click(screen.getByText('Preparar cópia com marca'));
  const preview = await screen.findByLabelText('Pré-visualização do vídeo exportado');
  fireEvent.error(preview);
  expect(screen.getByRole('status')).toHaveTextContent('Não foi possível reproduzir');
  expect(screen.getByRole('link', { name: 'Guardar cópia com marca' })).toHaveAttribute('download', 'video-yamilook.mp4');
});

it('recovers a decoder failure through native playback in a fresh tap and revalidates ownership', async () => {
  vi.mocked(prepareOwnedVideoExport).mockRejectedValue(new Error('Decoder failure'));
  render(<BrandedPostExport id="id" mediaUrls={['https://example.test/video.mp4']} />);
  fireEvent.click(screen.getByText('Preparar cópia com marca'));
  const retry = await screen.findByRole('button', { name: 'Preparar em modo compatível' });
  expect(retry).toBeDisabled();
  expect(screen.queryByText('Decoder failure')).not.toBeInTheDocument();
  const original = screen.getByLabelText('Vídeo original para modo compatível');
  fireEvent.loadedMetadata(original);
  const before = vi.mocked(getExportIdentity).mock.calls.length;
  fireEvent.click(retry);
  expect(exportVideoFromPlayback).toHaveBeenCalledWith(original, identity, expect.any(AbortSignal), expect.any(Function));
  expect(vi.mocked(exportVideoFromPlayback).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(getExportIdentity).mock.invocationCallOrder[before]);
  await screen.findByText('Pré-visualização da cópia');
  expect(getExportIdentity).toHaveBeenCalledTimes(before + 2);
});

it('does not expose native playback output when ownership is revoked', async () => {
  vi.mocked(prepareOwnedVideoExport).mockRejectedValue(new Error('Decoder failure'));
  render(<BrandedPostExport id="id" mediaUrls={['https://example.test/video.mp4']} />);
  fireEvent.click(screen.getByText('Preparar cópia com marca'));
  const retry = await screen.findByRole('button', { name: 'Preparar em modo compatível' });
  fireEvent.loadedMetadata(screen.getByLabelText('Vídeo original para modo compatível'));
  vi.mocked(getExportIdentity).mockRejectedValueOnce(new Error('Acesso recusado.'));
  fireEvent.click(retry);
  await screen.findByText('Acesso recusado.');
  expect(screen.queryByText('Pré-visualização da cópia')).not.toBeInTheDocument();
  expect(vi.mocked(exportVideoFromPlayback).mock.calls[0][2].aborted).toBe(true);
});

it('opens native saving with the prepared file and keeps the export dialog open', async () => {
  const shared = vi.fn();
  render(<BrandedPostExport id="id" mediaUrls={[]} onShared={shared} />);
  fireEvent.click(screen.getByText('Preparar cópia com marca'));
  fireEvent.click(await screen.findByText('Confirmar e escolher aplicação'));
  fireEvent.click(screen.getByRole('button', { name: 'LinkedIn', exact: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cópia para LinkedIn' }));
  expect(sharePreparedVideo).toHaveBeenCalledWith(file);
  await screen.findByText(/Menu fechado. Confirma/);
  expect(shared).not.toHaveBeenCalled();
  expect(screen.getByRole('link', { name: 'Abrir LinkedIn' })).not.toHaveAttribute('target');
  expect(screen.getByRole('img')).toBeInTheDocument();
});

const chat = vi.hoisted(() => ({ insert: vi.fn(), upload: vi.fn() }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'owner' } }) }));
vi.mock('@/hooks/useContacts', () => ({ useContacts: () => ({ contacts: [] }) }));
vi.mock('@/hooks/useChat', () => ({ useConversations: () => ({
  conversations: [{ id: 'room', type: 'group', name: 'Equipa' }]
}) }));
vi.mock('@/hooks/useMediaUpload', () => ({ useMediaUpload: () => ({ uploadMedia: chat.upload }) }));
vi.mock('@/lib/chat-conversations', () => ({ createChatConversation: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: () => ({ insert: chat.insert }) } }));

it('waits for confirmation and sends the prepared private copy without a public link', async () => {
  const shared = vi.fn();
  chat.upload.mockResolvedValue({ url: 'private/room/media' });
  chat.insert.mockResolvedValue({ error: null });
  render(<BrandedPostExport id="id" mediaUrls={['https://example.test/photo.jpg']} onShared={shared} />);
  fireEvent.click(screen.getByText('Preparar cópia com marca'));
  fireEvent.click(await screen.findByText('Confirmar e escolher aplicação'));
  fireEvent.click(screen.getByRole('button', { name: 'Kosolola' }));
  fireEvent.click(await screen.findByRole('checkbox', { name: /Equipa/ }));
  expect(chat.upload).not.toHaveBeenCalled();
  expect(shared).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: /Enviar/ }));
  await screen.findByText('Enviado na Kosolola.');
  expect(chat.upload).toHaveBeenCalledWith(file, expect.any(String), expect.objectContaining({ conversationId: 'room' }));
  expect(chat.insert).toHaveBeenCalledWith(expect.objectContaining({ conversation_id: 'room', media_url: 'private/room/media' }));
  expect(shared).toHaveBeenCalledOnce();
  expect(sharePreparedVideo).not.toHaveBeenCalled();
});
