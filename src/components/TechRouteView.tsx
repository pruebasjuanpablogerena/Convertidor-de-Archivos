import { useEffect, useMemo, useState } from 'react';
import { decodeRoute, MARK_LABEL, progressText, REASONS, type Mark, type SiteMark, type TechRoute } from '../core/techLink';

/** Clave corta para guardar lo marcado de este enlace en el celular. */
const keyOf = (s: string) => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return `bqc.tech.${(h >>> 0).toString(36)}`;
};
const now = () => new Date().toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' });
const STYLE: Record<Mark, { card: string; btn: string; chip: string }> = {
  visitado: { card: 'border-l-emerald-500 bg-emerald-50', btn: 'bg-emerald-600 text-white', chip: 'bg-emerald-100 text-emerald-800' },
  arreglado: { card: 'border-l-sky-500 bg-sky-50', btn: 'bg-sky-600 text-white', chip: 'bg-sky-100 text-sky-800' },
  no: { card: 'border-l-rose-500 bg-rose-50', btn: 'bg-rose-600 text-white', chip: 'bg-rose-100 text-rose-800' },
};
const ICON: Record<Mark, string> = { visitado: '✓', arreglado: '🔧', no: '✕' };

/** Pantalla del técnico: se abre desde el enlace de WhatsApp, hecha para el celular. */
export function TechRouteView() {
  const hash = window.location.hash;
  const [route, setRoute] = useState<TechRoute | null>(null);
  const [error, setError] = useState('');
  const store = keyOf(hash);
  const [marks, setMarks] = useState<Record<number, SiteMark>>(() => {
    try {
      return JSON.parse(localStorage.getItem(store) || '{}');
    } catch {
      return {};
    }
  });
  const [view, setView] = useState<'pend' | 'hechos' | 'todos'>('pend');
  const [asking, setAsking] = useState<number | null>(null);

  useEffect(() => {
    decodeRoute(hash).then(setRoute, () => setError('El enlace está incompleto. Pide que te lo envíen de nuevo.'));
  }, [hash]);
  useEffect(() => {
    try {
      localStorage.setItem(store, JSON.stringify(marks));
    } catch {
      /* sin espacio */
    }
  }, [marks, store]);
  useEffect(() => {
    document.documentElement.classList.remove('dark');
    document.title = route ? `${route.title} · Técnico ${route.tech}` : 'Ruta';
  }, [route]);

  const list = useMemo(() => {
    if (!route) return [];
    const all = route.sites.map((s, i) => ({ s, i }));
    return view === 'todos' ? all : all.filter(({ i }) => (view === 'pend' ? !marks[i] : !!marks[i]));
  }, [route, marks, view]);

  if (error) return <Shell><p className="p-6 text-center text-slate-600">{error}</p></Shell>;
  if (!route) return <Shell><p className="p-6 text-center text-slate-500">Cargando la ruta…</p></Shell>;

  const total = route.sites.length;
  const done = Object.keys(marks).length;
  const count = (m: Mark) => Object.values(marks).filter((x) => x.mark === m).length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const set = (i: number, m: SiteMark | null) =>
    setMarks((x) => {
      const { [i]: _, ...rest } = x;
      return m ? { ...rest, [i]: m } : rest;
    });
  const mark = (i: number, m: Mark) => {
    if (m === 'no') return setAsking(i);
    set(i, { mark: m, time: now() });
  };
  const send = () => window.open(`https://wa.me/?text=${encodeURIComponent(progressText(route, marks))}`, '_blank');

  return (
    <Shell>
      <header className="sticky top-0 z-10 bg-gradient-to-br from-[#1F3864] to-[#2F5597] px-4 pb-3 pt-4 text-white shadow-lg">
        <p className="text-[11px] font-semibold uppercase tracking-widest text-cyan-200">Ruta de hoy · {route.date}</p>
        <h1 className="mt-0.5 text-xl font-bold leading-tight">{route.title}</h1>
        <p className="text-sm text-blue-100">Técnico {route.tech} · {total} sitios</p>
        <div className="mt-3 flex items-center gap-3">
          <div className="h-3 flex-1 overflow-hidden rounded-full bg-white/20">
            <div className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-cyan-300 transition-all duration-500" style={{ width: `${pct}%` }} />
          </div>
          <span className="text-sm font-bold tabular-nums">{done}/{total}</span>
        </div>
        <div className="mt-2 flex gap-1.5 text-[11px] font-semibold">
          <span className="rounded-full bg-white/15 px-2 py-0.5">✓ {count('visitado')}</span>
          <span className="rounded-full bg-white/15 px-2 py-0.5">🔧 {count('arreglado')}</span>
          <span className="rounded-full bg-white/15 px-2 py-0.5">✕ {count('no')}</span>
          <span className="rounded-full bg-white/15 px-2 py-0.5">⏳ {total - done}</span>
        </div>
        <div className="mt-3 grid grid-cols-3 rounded-xl bg-black/20 p-1 text-sm font-semibold">
          {(
            [
              ['pend', `Pendientes ${total - done}`],
              ['hechos', `Hechos ${done}`],
              ['todos', 'Todos'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} type="button" onClick={() => setView(k)} className={`rounded-lg py-1.5 transition ${view === k ? 'bg-white text-[#1F3864] shadow' : 'text-blue-100'}`}>
              {l}
            </button>
          ))}
        </div>
      </header>

      <div className="space-y-3 px-3 pb-28 pt-3">
        {!list.length && (
          <div className="rounded-2xl bg-white p-8 text-center shadow-sm">
            <p className="text-4xl">{view === 'pend' ? '🎉' : '📋'}</p>
            <p className="mt-2 font-semibold text-slate-700">{view === 'pend' ? '¡Terminaste la ruta!' : 'Todavía no has marcado sitios.'}</p>
            {view === 'pend' && <p className="mt-1 text-sm text-slate-500">Envía el avance por WhatsApp.</p>}
          </div>
        )}
        {list.map(({ s, i }) => {
          const m = marks[i];
          const q = encodeURIComponent(`${s.client} ${s.site} ${s.city}`);
          return (
            <article key={i} className={`rounded-2xl border-l-[6px] bg-white p-3.5 shadow-sm ring-1 ring-slate-200/70 transition ${m ? STYLE[m.mark].card : 'border-l-amber-400'}`}>
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1F3864] text-sm font-bold text-white">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-bold leading-snug text-slate-900">{s.client}</p>
                  <p className="text-sm leading-snug text-slate-600">{s.site}</p>
                </div>
                <a href={`https://www.google.com/maps/search/?api=1&query=${q}`} target="_blank" rel="noreferrer" className="shrink-0 rounded-xl bg-slate-100 px-2.5 py-2 text-xs font-semibold text-slate-700 active:bg-slate-200">
                  📍 Mapa
                </a>
              </div>

              {s.prev && <p className="mt-2 rounded-lg bg-amber-100 px-2.5 py-1.5 text-xs font-semibold text-amber-900">↩ Viene de ayer: {s.prev}</p>}

              <ul className="mt-2.5 space-y-1">
                {s.screens.map((x) => (
                  <li key={x.code} className="flex items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs">
                    <span className="font-mono font-semibold text-slate-700">{x.code}</span>
                    <span className="line-clamp-2 min-w-0 flex-1 text-slate-500">{x.name}</span>
                    {x.days != null && (
                      <span className={`shrink-0 rounded-full px-1.5 py-0.5 font-bold ${x.days >= 30 ? 'bg-rose-100 text-rose-700' : x.days >= 7 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>
                        {x.days} d
                      </span>
                    )}
                  </li>
                ))}
              </ul>

              {m ? (
                <div className="mt-3 flex items-center gap-2">
                  <span className={`rounded-full px-3 py-1.5 text-sm font-bold ${STYLE[m.mark].chip}`}>
                    {ICON[m.mark]} {MARK_LABEL[m.mark]} · {m.time}
                    {m.reason ? ` · ${m.reason}` : ''}
                  </span>
                  <button type="button" className="ml-auto rounded-xl px-3 py-1.5 text-sm font-semibold text-slate-500 active:bg-slate-100" onClick={() => set(i, null)}>
                    Cambiar
                  </button>
                </div>
              ) : asking === i ? (
                <div className="mt-3 rounded-xl bg-rose-50 p-2.5 ring-1 ring-rose-200">
                  <p className="mb-2 text-sm font-semibold text-rose-900">¿Por qué no se pudo?</p>
                  <div className="flex flex-wrap gap-1.5">
                    {REASONS.map((r) => (
                      <button key={r} type="button" className="rounded-full bg-white px-3 py-2 text-sm font-medium text-rose-800 shadow-sm ring-1 ring-rose-200 active:bg-rose-100" onClick={() => (set(i, { mark: 'no', time: now(), reason: r }), setAsking(null))}>
                        {r}
                      </button>
                    ))}
                  </div>
                  <button type="button" className="mt-2 text-xs font-semibold text-slate-500" onClick={() => setAsking(null)}>
                    Cancelar
                  </button>
                </div>
              ) : (
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {(['visitado', 'arreglado', 'no'] as Mark[]).map((k) => (
                    <button key={k} type="button" onClick={() => mark(i, k)} className={`flex h-14 flex-col items-center justify-center rounded-xl text-sm font-bold shadow-sm active:scale-95 ${STYLE[k].btn}`}>
                      <span className="text-lg leading-none">{ICON[k]}</span>
                      {MARK_LABEL[k]}
                    </button>
                  ))}
                </div>
              )}
            </article>
          );
        })}
      </div>

      <footer className="fixed inset-x-0 bottom-0 border-t border-slate-200 bg-white/95 p-3 backdrop-blur">
        <button type="button" onClick={send} className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[#25D366] text-base font-bold text-white shadow-lg active:scale-[0.98]">
          <svg viewBox="0 0 24 24" className="h-6 w-6 fill-current" aria-hidden>
            <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.3 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.5-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.9s.7-2.1 1-2.4c.3-.3.6-.3.8-.3h.6c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .5l-.4.6-.4.4c-.1.2-.3.3-.1.6.2.3.8 1.4 1.8 2.2 1.2 1.1 2.2 1.4 2.5 1.6.3.1.5.1.7-.1l.9-1.1c.2-.3.4-.2.7-.1l2 .9c.3.2.5.2.6.4.1.1.1.7-.1 1.3Z" />
          </svg>
          Enviar avance por WhatsApp
        </button>
      </footer>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto min-h-screen max-w-md bg-slate-100 font-sans text-slate-900">{children}</div>;
}
