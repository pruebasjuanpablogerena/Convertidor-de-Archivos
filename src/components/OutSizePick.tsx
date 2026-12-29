import { useState } from 'react';
import { parseName, type Client } from '../core/naming';

export type Size = { width: number; height: number };

/** Medidas comunes por proporción, para bajar o subir un arte sin deformarlo (por ejemplo 4K a HD). */
const COMMON: [number, number][] = [
  [3840, 2160], [2560, 1440], [1920, 1080], [1280, 720], [960, 540],
  [2160, 3840], [1440, 2560], [1080, 1920], [720, 1280], [540, 960],
  [1080, 1080], [720, 720],
];

/** Selector de la medida de salida de un arte: su medida, otras de la misma proporción (comunes y las pantallas del cliente) o una a mano. */
export function OutSizePick({ w, h, name, clients, value, result, disabled, onChange }: { w: number; h: number; name: string; clients: Client[]; value?: Size; result?: Size; disabled?: boolean; onChange: (s: Size | undefined) => void }) {
  const [custom, setCustom] = useState(false);
  const ratio = w / h;
  const same = (a: number, b: number) => Math.abs(a / b - ratio) / ratio < 0.02;
  const code = parseName(name)?.clientCode;
  const client = code ? clients.find((c) => c.code.toUpperCase() === code.toUpperCase()) : undefined;
  const opts = new Map<string, string>();
  for (const f of client?.formats ?? []) if (same(f.width, f.height) && !(f.width === w && f.height === h)) opts.set(`${f.width}x${f.height}`, `${f.width}×${f.height} · pantalla de ${client!.code}`);
  for (const [a, b] of COMMON)
    if (same(a, b) && !(a === w && b === h) && !opts.has(`${a}x${b}`)) opts.set(`${a}x${b}`, `${a}×${b}${a === 1920 && b === 1080 ? ' (HD · HH)' : a === 1080 && b === 1920 ? ' (HD · VV)' : a === 3840 || b === 3840 ? ' (4K)' : ''}`);
  if (value && !opts.has(`${value.width}x${value.height}`)) opts.set(`${value.width}x${value.height}`, `${value.width}×${value.height} · a mano`);
  const sel = custom ? 'custom' : value ? `${value.width}x${value.height}` : '';
  const pick = (val: string) => {
    if (val === 'custom') return setCustom(true);
    setCustom(false);
    if (!val) return onChange(undefined);
    const [a, b] = val.split('x').map(Number);
    onChange({ width: a, height: b });
  };
  const r = value ?? result;
  const stretched = !!value && !!r && !same(r.width, r.height);
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
      <span className="text-slate-400">Medida de salida:</span>
      <select className={`input !w-auto !py-0.5 !text-[11px] ${value ? '!border-cyan-400/60 text-cyan-200' : ''}`} value={sel} disabled={disabled} onChange={(e) => pick(e.target.value)} title="Para bajar un 4K a HD o llevarlo a otra pantalla de la misma proporción">
        <option value="">Su medida ({w}×{h})</option>
        {[...opts.entries()].map(([k, label]) => (
          <option key={k} value={k}>
            {label}
          </option>
        ))}
        <option value="custom">Otra medida…</option>
      </select>
      {custom && (
        <CustomSize
          w={w}
          h={h}
          onSet={(a, b) => {
            setCustom(false);
            onChange({ width: a, height: b });
          }}
        />
      )}
      {stretched && <span className="text-amber-300">Ojo: no es la misma proporción, el arte se estira.</span>}
    </div>
  );
}

function CustomSize({ w, h, onSet }: { w: number; h: number; onSet: (w: number, h: number) => void }) {
  const [a, setA] = useState(w);
  const [b, setB] = useState(h);
  const even = (n: number) => Math.max(2, Math.round(n) - (Math.round(n) % 2));
  return (
    <span className="flex items-center gap-1">
      <input
        className="input !w-16 !px-1 !py-0.5 font-mono !text-[11px]"
        type="number"
        value={a}
        onChange={(e) => {
          const n = +e.target.value || 0;
          setA(n);
          setB(even((n * h) / w));
        }}
        aria-label="Ancho"
      />
      ×
      <input className="input !w-16 !px-1 !py-0.5 font-mono !text-[11px]" type="number" value={b} onChange={(e) => setB(+e.target.value || 0)} aria-label="Alto" />
      <button type="button" className="btn-ghost !px-2 !py-0.5 text-[10px]" onClick={() => a >= 16 && b >= 16 && onSet(even(a), even(b))}>
        Usar
      </button>
    </span>
  );
}
