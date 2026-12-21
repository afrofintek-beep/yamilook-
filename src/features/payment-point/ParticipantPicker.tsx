import { uiText, useUiLocale } from '@/i18n/ui-copy';
import { useState } from 'react';
import { Check, Search, X, Star } from 'lucide-react';
import { money, parseAmount } from './api';
import { splitBill } from './bill';
export type Candidate = {
  id: string;
  name: string;
  alias?: string;
  photo?: string | null;
  favorite?: boolean;
};
const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
function history(actor: string): Record<string, number> {
  try {
    return (
      JSON.parse(localStorage.getItem('massa-frequent:' + actor) || '{}') || {}
    );
  } catch {
    return {};
  }
}
export function rememberParticipants(actor: string, ids: string[]) {
  try {
    const counts = history(actor);
    for (const id of new Set(ids)) counts[id] = (Number(counts[id]) || 0) + 1;
    localStorage.setItem(
      'massa-frequent:' + actor,
      JSON.stringify(
        Object.fromEntries(
          Object.entries(counts)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 100),
        ),
      ),
    );
  } catch {
    /* private browsing */
  }
}
function Face({ p }: { p: Candidate }) {
  const [failed, setFailed] = useState(false);
  return (
    <span
      aria-hidden="true"
      className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/15 text-xs font-semibold text-primary"
    >
      {p.photo && !failed ? (
        <img
          loading="lazy"
          alt=""
          className="h-full w-full object-cover"
          src={p.photo}
          onError={() => setFailed(true)}
        />
      ) : (
        p.name
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((w) => w[0])
          .join('')
          .toUpperCase()
      )}
    </span>
  );
}
export function ShareSummary({
  total,
  count,
}: {
  total: string;
  count: number;
}) {
  useUiLocale();
  let amount = '';
  try {
    const values = splitBill(parseAmount(total), count);
    amount =
      values[0] === values[count - 1]
        ? uiText('{{amount}} por pessoa', { amount: money(values[0]) })
        : uiText('{{min}} a {{max}} por pessoa', { min: money(values[count - 1]), max: money(values[0]) });
  } catch {
    /* invalid input is handled on review */
  }
  return (
    <div aria-live="polite" className="text-sm tabular-nums">
      {count === 1 ? uiText("Só eu") : uiText("{{total}} participantes, incluindo-te", { total: count })}
      {amount && <strong className="block text-primary">{amount}</strong>}
    </div>
  );
}
export function ParticipantPicker({
  actor,
  people,
  chosen,
  change,
}: {
  actor: string;
  people: Candidate[];
  chosen: string[];
  change: (ids: string[]) => void;
}) {
  const locale = useUiLocale();
  const [term, search] = useState(''),
    [filter, set] = useState('Todos');
  const [counts] = useState(() => history(actor));
  const selected = new Set(chosen);
  const toggle = (id: string) =>
    change(selected.has(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
  const matches = people
    .filter(
      (p) =>
        p.id !== actor &&
        (filter === 'Todos' ||
          (filter === 'Favoritos' ? p.favorite : counts[p.id] > 0)) &&
        norm(p.name + ' @' + (p.alias || '')).includes(norm(term.trim())),
    )
    .sort(
      (a, b) =>
        (counts[b.id] || 0) - (counts[a.id] || 0) ||
        Number(!!b.favorite) - Number(!!a.favorite) ||
        a.name.localeCompare(b.name, locale),
    );
  return (
    <div className="min-w-0 space-y-2">
      {chosen.length > 0 && (
        <div className="flex gap-2 overflow-x-auto py-1">
          {chosen.map((id) => {
            const p = people.find((c) => c.id === id) || {
              id,
              name: uiText('Indisponível'),
            };
            return (
              <button
                type="button"
                key={id}
                aria-label={uiText("Retirar {{name}}", { name: p.name })}
                onClick={() => toggle(id)}
                className="flex shrink-0 items-center gap-2 rounded-full bg-primary/10 pl-1 pr-3 py-1"
              >
                <Face p={p} />
                <span className="max-w-32 truncate text-sm">{p.name}</span>
                <X size={15} />
              </button>
            );
          })}
        </div>
      )}
      <label className="flex items-center gap-2 rounded-xl border px-3 text-muted-foreground">
        <Search size={18} />
        <input
          type="search"
          aria-label={uiText("Pesquisar participantes")}
          placeholder={uiText("Nome ou @utilizador")}
          className="min-w-0 flex-1 bg-transparent py-3 text-base text-foreground"
          value={term}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      <div className="flex flex-wrap gap-1">
        {[
          ['Todos', uiText('Todos')],
          ['Frequentes', uiText('Frequentes')],
          ['Favoritos', uiText('Favoritos')],
        ].map(([f, label]) => (
          <button
            type="button"
            key={f}
            aria-pressed={filter === f}
            className="rounded-full px-3 py-2 text-xs aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            onClick={() => set(f)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="max-h-[27dvh] overflow-y-auto divide-y">
        {matches.map((p) => (
          <label
            key={p.id}
            className="flex cursor-pointer items-center gap-2 py-2"
          >
            <Face p={p} />
            <span className="min-w-0 flex-1">
              <span className="block truncate">{p.name}</span>
              {p.alias && (
                <small className="block truncate text-muted-foreground">
                  @{p.alias}
                </small>
              )}
            </span>
            {p.favorite && (
              <Star size={14} className="text-amber-500" aria-hidden />
            )}
            <input
              type="checkbox"
              className="peer sr-only"
              checked={selected.has(p.id)}
              disabled={!selected.has(p.id) && chosen.length >= 49}
              onChange={() => toggle(p.id)}
            />
            <span className="rounded-full border p-1 text-transparent peer-checked:bg-primary peer-checked:text-primary-foreground peer-focus-visible:ring-2 peer-disabled:opacity-30">
              <Check size={16} />
            </span>
          </label>
        ))}
        {!matches.length && (
          <p className="py-2 text-sm text-muted-foreground">
            {filter === 'Frequentes' && !term
              ? uiText("Os contactos aparecem aqui depois de criar pedidos neste dispositivo.")
              : uiText("Sem resultados.")}
          </p>
        )}
      </div>
    </div>
  );
}
