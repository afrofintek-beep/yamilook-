// @vitest-environment jsdom
import { it, expect, vi, afterEach } from 'vitest';
import {
  act,
  cleanup,
  render,
  screen,
  fireEvent,
} from '@testing-library/react';
import { JuntosCapture } from './JuntosCapture';
import { respond, summary, type Turn } from './juntos-dialogue';
const contacts = [
  { id: '1', name: 'Ana Silva', alias: 'anas' },
  { id: '2', name: 'Ana Mendes', alias: 'anam' },
  { id: '3', name: 'Letícia' },
  { id: '4', name: 'Santos' },
];
const initial: Turn = { title: '', total: '', chosen: [] };
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it('speaks after opt-in and resolves ambiguous accounts before manual review', () => {
  const speak = vi.fn(),
    review = vi.fn(),
    command = vi.fn(),
    receipt = vi.fn();
  vi.stubGlobal('speechSynthesis', { speak, cancel: vi.fn() });
  vi.stubGlobal(
    'SpeechSynthesisUtterance',
    class {
      constructor(public text: string) {}
    },
  );
  let current: any;
  vi.stubGlobal(
    'webkitSpeechRecognition',
    class {
      constructor() {
        current = this;
      }
      start() {}
      stop() {}
      abort() {}
    },
  );
  render(
    <JuntosCapture
      guide={{ contacts, initial, review }}
      onCommand={command}
      onReceipt={receipt}
    />,
  );
  fireEvent.click(screen.getByText('Conversar com o JUNTOS'));
  expect(speak).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Ouvir respostas'));
  expect(speak.mock.calls[0][0].text).toMatch(/total da conta/);
  function say(transcript: string) {
    fireEvent.click(screen.getByText('Responder por voz'));
    act(() => {
      current.onresult({
        results: [Object.assign([{ transcript }], { isFinal: true })],
      });
      current.onend();
    });
  }
  say('A conta foi de trinta mil kwanzas.');
  expect(speak.mock.calls.at(-1)?.[0].text).toContain('trinta mil kwanzas');
  say('Jantar');
  say('Somos quatro');
  say('Letícia e Ana e Santos');
  expect(screen.queryByText('Rever divisão')).toBeNull();
  expect(screen.getByText('Ana Silva @anas')).toBeVisible();
  say('Ana Mendes');
  expect(screen.getByText(/7.500,00 Kz por pessoa/)).toBeVisible();
  expect(review).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Rever divisão'));
  expect(review).toHaveBeenCalledWith(
    expect.objectContaining({
      total: '30000',
      title: 'Jantar',
      chosen: ['3', '2', '4'],
    }),
  );
  expect(command).not.toHaveBeenCalled();
  expect(receipt).not.toHaveBeenCalled();
});
it('keeps the organiser, deduplicates, corrects and rejects sending', () => {
  let t: Turn = { ...initial, title: 'Almoço' };
  const say = (v: string) => {
    t = respond(t, v, contacts);
  };
  say('30 mil');
  say('Eu e Santos e Santos');
  expect(t.chosen).toEqual(['4']);
  say('Total 100,01');
  expect(summary(t, contacts)).toContain('50,01');
  say('Enviar dinheiro para Ana');
  expect(t.message).toMatch(/Não envio/);
  say('Retirar Santos');
  expect(t.chosen).toEqual([]);
  say('Corrigir total');
  expect(t.total).toBe('');
  say('Recomeçar');
  expect(t).toEqual(initial);
});
