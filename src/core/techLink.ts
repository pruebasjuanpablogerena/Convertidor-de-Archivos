/**
 * Enlace de ruta para el técnico: la ruta viaja comprimida dentro del enlace, después del "#".
 * Esa parte del enlace no se manda al servidor: solo la lee el celular que lo abre.
 */

export interface TechScreen {
  /** Código del player (LXX_P0001_CE). */
  code: string;
  /** Pantalla, sin el código ni el cliente (SITIO LED 1X2 P 2.6). */
  name: string;
  /** Días sin reportar. */
  days: number | null;
}
export interface TechSite {
  client: string;
  site: string;
  /** Ciudad para buscarlo en el mapa. */
  city: string;
  screens: TechScreen[];
  /** Lo que quedó del día anterior ("No se pudo · Local cerrado"). */
  prev?: string;
}
export interface TechRoute {
  v: 1;
  /** Ruta 1 (R1) · Bogotá */
  title: string;
  tech: number;
  /** 29/12/2026 */
  date: string;
  sites: TechSite[];
}

const PREFIX = '#ruta=';

const toB64 = (u8: Uint8Array) => {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64 = (s: string) => {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};
async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([data as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

/** Forma compacta: [título, técnico, fecha, [[cliente, sitio, ciudad, previo, [[código, pantalla, días]…]]…]] */
type Packed = [string, number, string, [string, string, string, string, [string, string, number | null][]][]];

export async function encodeRoute(r: TechRoute, base: string): Promise<string> {
  const packed: Packed = [r.title, r.tech, r.date, r.sites.map((s) => [s.client, s.site, s.city, s.prev ?? '', s.screens.map((x) => [x.code, x.name, x.days])])];
  const z = await pipe(new TextEncoder().encode(JSON.stringify(packed)), new CompressionStream('deflate-raw'));
  return `${base}${PREFIX}${toB64(z)}`;
}

export const isRouteLink = (hash: string) => hash.startsWith(PREFIX);

export async function decodeRoute(hash: string): Promise<TechRoute> {
  const raw = await pipe(fromB64(hash.slice(PREFIX.length)), new DecompressionStream('deflate-raw'));
  const [title, tech, date, sites] = JSON.parse(new TextDecoder().decode(raw)) as Packed;
  return {
    v: 1,
    title,
    tech,
    date,
    sites: sites.map(([client, site, city, prev, screens]) => ({ client, site, city, prev: prev || undefined, screens: screens.map(([code, name, days]) => ({ code, name, days })) })),
  };
}

export type Mark = 'visitado' | 'arreglado' | 'no';
export interface SiteMark {
  mark: Mark;
  /** 8:15 a. m. */
  time: string;
  reason?: string;
  note?: string;
}

export const REASONS = ['Local cerrado', 'Sin acceso', 'Apagado por el cliente', 'Falta repuesto', 'Sin internet en el sitio', 'Otro'];
export const MARK_LABEL: Record<Mark, string> = { visitado: 'Visitado', arreglado: 'Arreglado', no: 'No se pudo' };
const ICON: Record<Mark, string> = { visitado: '✅', arreglado: '🔧', no: '❌' };

/** Mensaje de avance para WhatsApp: corto arriba y el detalle abajo. Operaciones lo pega en Rutas. */
export function progressText(r: TechRoute, marks: Record<number, SiteMark>): string {
  const n = (m: Mark) => Object.values(marks).filter((x) => x.mark === m).length;
  const done = Object.keys(marks).length;
  const lines = [
    `*${r.title} · Técnico ${r.tech} · ${r.date}*`,
    `Avance: ${done} de ${r.sites.length} sitios`,
    `✅ ${n('visitado')} visitados · 🔧 ${n('arreglado')} arreglados · ❌ ${n('no')} no se pudo · ⏳ ${r.sites.length - done} pendientes`,
    '',
  ];
  r.sites.forEach((s, i) => {
    const m = marks[i];
    const head = `${m ? ICON[m.mark] : '⏳'} ${i + 1}. ${s.client} · ${s.site}`;
    const tail = m ? ` · ${m.time}${m.reason ? ` · ${m.reason}` : ''}${m.note ? ` · ${m.note}` : ''}` : '';
    lines.push(head + tail);
  });
  return lines.join('\n');
}
