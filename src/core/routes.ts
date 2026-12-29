import type { NetPlayer } from './networkStatus';

/** Ciudades conocidas por el código que trae el nombre del player (L22_P0090_I3_CTG_…). */
export const CITY_NAMES: Record<string, string> = {
  BOG: 'Bogotá',
  MDE: 'Medellín',
  CLO: 'Cali',
  BAQ: 'Barranquilla',
  CTG: 'Cartagena',
  BGA: 'Bucaramanga',
  PEI: 'Pereira',
  CUC: 'Cúcuta',
  SMR: 'Santa Marta',
  IBE: 'Ibagué',
  IBG: 'Ibagué',
  NEI: 'Neiva',
  TUN: 'Tunja',
  YOP: 'Yopal',
  SOG: 'Sogamoso',
  HON: 'Honda',
  VVC: 'Villavicencio',
  MZL: 'Manizales',
  UIO: 'Quito',
  GYE: 'Guayaquil',
  CHI: 'Chile',
  SCL: 'Santiago',
  MEX: 'México',
  LIM: 'Lima',
  PER: 'Perú',
};

/** Código de ciudad: el cuarto bloque del nombre del player ("…_CE_BOG_…" → BOG). */
export function cityOf(name: string): string {
  const t = name.split('_');
  const c = (t[3] ?? '').trim().toUpperCase();
  return /^[A-Z]{3}$/.test(c) ? c : '';
}

/** Ciudad del lugar: el código que va después del cliente ("…_COL_MARCA_YOP_SITIO…" → YOP). */
export function placeCityOf(name: string): string {
  const t = name.split('_').map((x) => x.trim());
  return t.find((x, k) => k > 7 && /^[A-Z]{3}$/.test(x)) ?? '';
}

/** Alrededores que se atienden con la ciudad (Chía con Bogotá). */
const NEARBY: Record<string, string[]> = { BOG: ['CHI', 'SOP', 'MOS', 'FUN', 'CAJ', 'COT', 'ZIP', 'SOA'] };
/** El lugar queda en otra ciudad de la regional (Yopal, Sogamoso… para BOG). */
export function outOfCity(name: string, city: string): boolean {
  const c = placeCityOf(name);
  return !!c && !!city && c !== city && !(NEARBY[city] ?? []).includes(c);
}

/** Ruta del técnico: el sexto bloque del nombre ("…_BOG_INS_R1_COL_…" → R1). R0 = fuera de la ciudad. */
export function routeOf(name: string): string {
  const r = (name.split('_')[5] ?? '').trim().toUpperCase();
  return /^R\d$/.test(r) ? r : 'SIN RUTA';
}
/** Canal: el quinto bloque ("…_BOG_INS_R1…" → INS). */
export const canalOf = (name: string) => (name.split('_')[4] ?? '').trim().toUpperCase();
/** Como lo parte operaciones: PLAYER (los 3 primeros bloques) y CLIENTE (desde el país). */
export const playerCode = (name: string) => name.split('_').slice(0, 3).join('_');
export const clientPart = (name: string) => name.split('_').slice(6).join('_');
export const routeLabel = (r: string) => (r === 'R0' ? 'R0 · fuera de la ciudad' : r === 'SIN RUTA' ? 'Sin ruta en el nombre' : `Ruta ${r.slice(1)} (${r})`);

export const cityLabel = (c: string) => (c ? (CITY_NAMES[c] ? `${CITY_NAMES[c]} (${c})` : c) : 'Sin ciudad');

/** Players que el técnico no debe visitar: desinstalados o retirados según su nombre. */
export const isRetired = (name: string) => /DESINSTALAD|RETIRAD|NO VISITAR/i.test(name);

/** Caído: no está en línea y lleva al menos `hours` horas sin reportar. */
export type NetKind = 'institucional' | 'publicidad';
/** Canales de publicidad (la red propia) y su nombre, según operaciones. */
export const PUB_CANALS: Record<string, string> = {
  // Confirmado por operaciones (y así están en Broadsign).
  TEM: 'Torres empresariales',
  TME: 'Torres médicas',
  'C.C': 'Circuitos en centros comerciales',
  CC: 'Circuitos en centros comerciales',
  SUP: 'Supermercados',
  GYM: 'Gimnasios',
  GRA: 'Gran formato',
  VAL: 'Vallas',
};
/** Canales institucionales (los clientes). */
export const INS_CANALS: Record<string, string> = { INS: 'Institucional', NOC: 'NOC', SHO: 'Eventos' };

/**
 * Institucional o publicidad, por el canal del nombre (…_BOG_INS_R1_… / …_BOG_TEM_R2_…), como lo separa operaciones.
 * Si el nombre no trae un canal conocido, se usa la carpeta: NETWORK es publicidad.
 */
export function kindOf(p: NetPlayer): NetKind {
  const c = canalOf(p.name);
  if (c in PUB_CANALS) return 'publicidad';
  if (c in INS_CANALS) return 'institucional';
  return /(^|›)\s*NETWORK\s*(›|$)/i.test(p.path) ? 'publicidad' : 'institucional';
}

export function isDown(p: NetPlayer, hours: number): boolean {
  return !/^online$/i.test(p.status) && (p.lastMin ?? Infinity) >= hours * 60;
}

export interface Stop {
  key: string;
  client: string;
  site: string;
  players: NetPlayer[];
}

const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
/** Palabras que no dicen el lugar: categorías internas de algunos clientes (MARCA_CLIENTES_PÚBLICO_…). */
const FILLER = new Set(['CLIENTES', 'CLIENTE', 'PUBLICO', 'ALIMENTOS', 'MANUFACTURAS', 'TRANSPORTE', 'SERVICIOS', 'EDUCACION', 'SALUD', 'FINANCIERO', 'EVENTO', 'SEDE', 'TIENDA', 'CC', 'C.C.', 'C.C']);

/** La carpeta no es un lugar físico (el nombre del cliente, BOG, R1, REVISION, TRANSITO…). */
function genericFolder(site: string, client: string): boolean {
  let t = ` ${norm(site)} `;
  for (const w of norm(client).split(/\s+/)) t = t.replace(` ${w} `, ' ');
  t = t.replace(/\b(R\d|REVISION|OFF|ACTIVOS|TRANSITO|[A-Z]{3})\b/g, ' ');
  return !t.trim();
}

/** Lugar según el nombre del player: lo que va después de la ciudad del cliente ("…_COL_MARCA_BOG_CENTRO NORTE VW…" → CENTRO NORTE). */
export function placeOf(name: string): string {
  const t = name.split('_').map((x) => x.trim());
  let i = t.findIndex((x, k) => k > 7 && /^[A-Z]{3}$/.test(x));
  if (i < 0) i = 7;
  const words = t
    .slice(i + 1)
    .join(' ')
    .replace(/\(.*?\)|\d+(?:[.,]\d+)?\s*["”]|\b\d+X\d+\b/gi, ' ')
    .split(/\s+/)
    .filter((w) => w && !FILLER.has(norm(w)));
  return words.slice(0, 2).join(' ').toUpperCase();
}

/** Una parada por lugar: todo lo de un mismo sitio lo atiende el mismo técnico. */
export function stopsOf(players: NetPlayer[]): Stop[] {
  const m = new Map<string, Stop>();
  for (const p of players) {
    const site = genericFolder(p.site, p.client) ? placeOf(p.name) || p.site : p.site;
    const key = `${p.client}|${site}`;
    const s = m.get(key) ?? { key, client: p.client, site, players: [] };
    s.players.push(p);
    m.set(key, s);
  }
  for (const s of m.values()) s.players.sort((a, b) => a.name.localeCompare(b.name));
  return [...m.values()];
}

/** Peso de una parada: el desplazamiento cuenta más que cada equipo adicional del mismo sitio. */
const weight = (s: Stop) => 1 + 0.25 * (s.players.length - 1);

/**
 * Reparte las paradas entre `n` técnicos, equilibrando la carga (las más grandes primero, al técnico con menos).
 * `manual` fija paradas a un técnico (0..n-1). Sin direcciones no hay orden geográfico: dentro de cada técnico se ordena por cliente y sitio.
 */
export function assign(stops: Stop[], n: number, manual: Record<string, number> = {}): Stop[][] {
  const out: Stop[][] = Array.from({ length: Math.max(1, n) }, () => []);
  const load = out.map(() => 0);
  const free: Stop[] = [];
  for (const s of stops) {
    const t = manual[s.key];
    if (t !== undefined && t >= 0 && t < out.length) {
      out[t].push(s);
      load[t] += weight(s);
    } else free.push(s);
  }
  free.sort((a, b) => weight(b) - weight(a) || a.key.localeCompare(b.key));
  for (const s of free) {
    let best = 0;
    for (let i = 1; i < load.length; i++) if (load[i] < load[best]) best = i;
    out[best].push(s);
    load[best] += weight(s);
  }
  for (const r of out) r.sort((a, b) => a.client.localeCompare(b.client) || a.site.localeCompare(b.site));
  return out;
}
