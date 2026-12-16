// @vitest-environment jsdom
import { afterEach, it, expect, vi } from 'vitest';
import {
  act,
  render,
  screen,
  fireEvent,
  cleanup,
} from '@testing-library/react';
import { JuntosCapture } from './JuntosCapture';
vi.mock('@/components/ui/button', () => ({ Button: 'button' }));
vi.mock('@/components/ui/input', () => ({ Input: 'input' }));
vi.mock('@/components/ui/textarea', () => ({ Textarea: 'textarea' }));
vi.mock('./AmountInput', () => ({
  AmountInput: ({ onValueChange, ...props }: any) => (
    <input {...props} onChange={(e) => onValueChange(e.target.value)} />
  ),
}));
afterEach(cleanup);
it('requires a separate confirmation for voice and receipt import', () => {
  const receipt = vi.fn(),
    command = vi.fn();
  render(<JuntosCapture onReceipt={receipt} onCommand={command} />);
  fireEvent.click(screen.getByText('Ditar por voz'));
  fireEvent.change(screen.getByLabelText('Instrução por voz ou texto'), {
    target: { value: 'Total cinquenta mil' },
  });
  expect(command).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Aplicar instrução'));
  expect(command).toHaveBeenCalledWith({ kind: 'total', total: '50000' });
  fireEvent.click(screen.getByText('Voltar às opções'));
  fireEvent.click(screen.getByText('Introduzir manualmente'));
  fireEvent.click(screen.getByText('Colar texto da factura'));
  fireEvent.change(screen.getByLabelText('Texto da factura'), {
    target: { value: 'Água 2.500,00\nTOTAL 2.500,00' },
  });
  fireEvent.click(screen.getByText('Recriar linhas a partir do texto'));
  expect(receipt).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Confirmar e dividir'));
  expect(receipt.mock.calls[0][0][0].value).toBe('2500');
});
it('stops speech recognition when leaving the component', () => {
  const abort = vi.fn();
  const Constructor = vi.fn(function (this: any) {
    this.start = vi.fn();
    this.abort = abort;
  });
  Object.defineProperty(window, 'SpeechRecognition', {
    configurable: true,
    value: Constructor,
  });
  const view = render(
    <JuntosCapture onReceipt={vi.fn()} onCommand={vi.fn()} />,
  );
  fireEvent.click(screen.getByText('Ditar por voz'));
  fireEvent.click(screen.getByText('Ditar instrução'));
  expect(Constructor).toHaveBeenCalledTimes(1);
  view.unmount();
  expect(abort).toHaveBeenCalledTimes(1);
  delete (window as any).SpeechRecognition;
});

it('keeps native pickers hidden and separates camera and gallery', () => {
  const { container } = render(
    <JuntosCapture onReceipt={vi.fn()} onCommand={vi.fn()} />,
  );
  expect(screen.queryByRole('textbox')).toBeNull();
  const inputs = container.querySelectorAll('input[type=file]');
  expect(inputs[0]).toHaveAttribute('capture', 'environment');
  expect(inputs[1]).not.toHaveAttribute('capture');
  ['Fotografar factura', 'Escolher da galeria'].forEach((title, i) => {
    expect(inputs[i]).not.toBeVisible();
    const click = vi.spyOn(inputs[i] as HTMLInputElement, 'click');
    fireEvent.click(screen.getByText(title));
    expect(click).toHaveBeenCalledOnce();
  });
});
vi.mock('tesseract.js', () => ({
  createWorker: async () => ({
    recognize: async () => ({
      data: { text: 'Água 1.500,50\nPão 500,00\nTOTAL 2.100,50' },
    }),
    terminate: vi.fn(),
  }),
}));
it('previews the receipt, reconciles cents and imports only after confirmation', async () => {
  const receipt = vi.fn();
  vi.stubGlobal(
    'Image',
    class {
      width = 100;
      height = 100;
      decode = async () => {};
    },
  );
  vi.stubGlobal('URL', {
    createObjectURL: () => 'blob:photo',
    revokeObjectURL: vi.fn(),
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    fillRect: vi.fn(),
    drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(
    'data:image/jpeg;base64,abc',
  );
  try {
    const { container } = render(
      <JuntosCapture onReceipt={receipt} onCommand={vi.fn()} />,
    );
    fireEvent.change(container.querySelector('input[type=file]')!, {
      target: {
        files: [new File(['image'], 'test.jpg', { type: 'image/jpeg' })],
      },
    });
    expect(await screen.findByText('2.000,50 Kz')).toBeVisible();
    expect(screen.getByRole('img')).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent('100,00 Kz');
    expect(screen.getByText('Confirmar e dividir')).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Valor lido 2'), {
      target: { value: '600' },
    });
    expect(receipt).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Confirmar e dividir'));
    expect(receipt).toHaveBeenCalledOnce();
    expect(screen.queryByRole('img')).toBeNull();
  } finally {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  }
});

it('allows keyboard dictation without starting browser recognition', () => {
  const command = vi.fn();
  render(<JuntosCapture onReceipt={vi.fn()} onCommand={command} />);
  fireEvent.click(screen.getByText('Ditar por voz'));
  fireEvent.click(screen.getByText('Abrir teclado para ditar'));
  const field = screen.getByLabelText('Instrução por voz ou texto');
  expect(field).toHaveFocus();
  fireEvent.change(field, { target: { value: 'Total cinquenta mil.' } });
  expect(command).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Aplicar instrução'));
  expect(command).toHaveBeenCalledWith({ kind: 'total', total: '50000' });
});
it('keeps the specific network error after end and handles a retry', () => {
  let retry = false;
  class Recognition {
    onerror?: (e: { error: string }) => void;
    onend?: () => void;
    onresult?: (e: unknown) => void;
    start() {
      if (retry) this.onresult?.({ results: [[{ transcript: 'Total 5000' }]] });
      else this.onerror?.({ error: 'network' });
      this.onend?.();
    }
  }
  vi.stubGlobal('SpeechRecognition', Recognition);
  try {
    render(<JuntosCapture onReceipt={vi.fn()} onCommand={vi.fn()} />);
    fireEvent.click(screen.getByText('Ditar por voz'));
    fireEvent.click(screen.getByText('Ditar instrução'));
    expect(screen.getByRole('status')).toHaveTextContent('ligação ao serviço');
    retry = true;
    fireEvent.click(screen.getByText('Ditar instrução'));
    expect(screen.getByLabelText('Instrução por voz ou texto')).toHaveValue(
      'Total 5000',
    );
  } finally {
    vi.unstubAllGlobals();
  }
});
it('shows live text, suppresses stale guidance and recovers when Safari omits end', () => {
  vi.useFakeTimers();
  let session: any;
  class Speech {
    constructor() {
      session = this;
    }
    start() {}
    stop() {}
    abort = vi.fn();
  }
  vi.stubGlobal('webkitSpeechRecognition', Speech);
  try {
    render(<JuntosCapture onReceipt={vi.fn()} onCommand={vi.fn()} />);
    fireEvent.click(screen.getByText('Ditar por voz'));
    const input = screen.getByLabelText('Instrução por voz ou texto');
    fireEvent.change(input, {
      target: { value: 'O que está a acontecer aqui' },
    });
    fireEvent.click(screen.getByText('Ditar instrução'));
    expect(input).toHaveValue('');
    expect(screen.queryByText(/não corresponde/)).toBeNull();
    act(() => session.onspeechstart());
    expect(screen.getByRole('status')).toHaveTextContent('Voz detectada');
    const emit = (transcript: string, isFinal: boolean) =>
      act(() =>
        session.onresult({
          results: [Object.assign([{ transcript }], { isFinal })],
        }),
      );
    emit('A conta foi', false);
    expect(input).toHaveValue('A conta foi');
    expect(screen.getByText('Aplicar instrução')).toBeDisabled();
    emit('A conta foi de trinta mil kwanzas.', true);
    act(() => vi.advanceTimersByTime(2600));
    expect(screen.getByText('Aplicar instrução')).toBeEnabled();
    expect(session.abort).toHaveBeenCalledOnce();
    const old = session;
    fireEvent.click(screen.getByText('Ditar instrução'));
    act(() => old.onend());
    act(() => vi.advanceTimersByTime(16000));
    expect(screen.getByRole('status')).toHaveTextContent(
      'Mantive o texto anterior',
    );
    expect(screen.getByText('Abrir teclado para ditar')).toBeEnabled();
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
it('requires review of a partial transcript before a proposal', () => {
  let session: any;
  class Speech {
    constructor() {
      session = this;
    }
    start() {}
    abort() {}
  }
  vi.stubGlobal('SpeechRecognition', Speech);
  try {
    render(<JuntosCapture onReceipt={vi.fn()} onCommand={vi.fn()} />);
    fireEvent.click(screen.getByText('Ditar por voz'));
    fireEvent.click(screen.getByText('Ditar instrução'));
    act(() => {
      session.onresult({
        results: [
          Object.assign([{ transcript: 'Total 500' }], { isFinal: false }),
        ],
      });
      session.onend();
    });
    expect(screen.getByText('Aplicar instrução')).toBeDisabled();
    fireEvent.click(screen.getByText('Usar texto revisto'));
    expect(screen.getByText('Aplicar instrução')).toBeEnabled();
  } finally {
    vi.unstubAllGlobals();
  }
});
