/**
 * Datos de la empresa (clientes, medidas, reglas por país, marcas…). No van en el código: se leen al abrir la app
 * de la carpeta "datos" (en la versión de OneDrive, la carpeta "Datos" junto a la app). Sin esa carpeta,
 * la app funciona igual pero arranca vacía: los clientes se agregan o se importan en Clientes y pantallas.
 */
import type { Client } from './naming';

export interface CompanyData {
  /** Clientes de partida, con sus medidas y reglas. */
  seedClients: Client[];
  /** Clientes de toda la red: código, nombre, medidas y pantallas por país. */
  networkClients: unknown[];
  /** Takeovers: pantallas reales por cliente (videowalls, LED) y menús 2x1 … 8x1 de cada cliente. */
  takeoverClients: { screens: Record<string, string[]>; menus: Record<string, string[]> };
  /** Clientes separados por país (además de Colombia). */
  splitByCountry: Record<string, string[]>;
  /** Cómo queda Colombia en esos clientes: sin sufijo, con sufijo propio o sin cliente (false). */
  colombiaCode: Record<string, string | false>;
  /** Nombre en Broadsign → código del cliente. */
  splitAliases: Record<string, string>;
  /** Nombres mal escritos en los artes → código correcto. */
  clientAliases: Record<string, string>;
  /** Palabras comunes que también son nombres de clientes (solo cuentan con el nombre completo). */
  commonWords: string[];
  /** Siglas cortas que sí identifican una marca. */
  shortBrands: string[];
  /** Carpetas de Broadsign que agrupan varios clientes: el cliente es la carpeta de adentro. */
  holders: string[];
  /** Carpetas que se muestran como un solo cliente: [expresión, cliente]. */
  mergeClients: [string, string][];
  /** Carpetas de la raíz de Broadsign que no son un cliente. */
  rootFolders: string[];
  /** Nombres de centros comerciales (además de CC, MALL, PLAZA, CENTRO COMERCIAL). */
  mallNames: string[];
  /** Nombres con que algunos clientes aparecen en Broadsign: cliente → otros nombres. */
  screenAliases: Record<string, string[]>;
  /** Cliente cuyas pantallas sirven a los centros comerciales sin pantallas propias. */
  mallCircuit: string;
  /** Pantallas internas de un cliente que van aparte: cliente, código aparte y marca en el nombre del display. */
  internalSplit?: { client: string; code: string; pattern: string };
}

/** Lo que se lee de la carpeta de datos. Los objetos se llenan en su lugar, así quien los importó ve los datos. */
export const DATA: CompanyData = {
  seedClients: [],
  networkClients: [],
  takeoverClients: { screens: {}, menus: {} },
  splitByCountry: {},
  colombiaCode: {},
  splitAliases: {},
  clientAliases: {},
  commonWords: [],
  shortBrands: [],
  holders: [],
  mergeClients: [],
  rootFolders: [],
  mallNames: [],
  screenAliases: {},
  mallCircuit: '',
};

let loaded = false;
/** ¿Se leyeron los datos de la empresa? Sin ellos no se suman clientes de partida (para no marcarlos como ya sumados). */
export const hasCompanyData = () => loaded;

const fill = <T extends object>(to: T, from: unknown) => {
  if (Array.isArray(to) && Array.isArray(from)) to.push(...from);
  else if (from && typeof from === 'object') Object.assign(to, from);
};

/** Pone los datos (también sirve para pruebas fuera del navegador). */
export function setCompanyData(d: Partial<CompanyData>): void {
  for (const k of Object.keys(DATA) as (keyof CompanyData)[]) {
    const v = d[k];
    if (v === undefined) continue;
    if (typeof DATA[k] === 'object' && DATA[k] !== null) fill(DATA[k] as object, v);
    else (DATA as unknown as Record<string, unknown>)[k] = v;
  }
  if (d.internalSplit) DATA.internalSplit = d.internalSplit;
  loaded = true;
}

const base = () => (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';

/** Lee datos/empresa.json. Si no está (versión web pública), la app sigue sin datos. */
export async function loadCompanyData(): Promise<void> {
  try {
    const r = await fetch(`${base()}datos/empresa.json`, { cache: 'no-cache' });
    if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) return;
    setCompanyData((await r.json()) as Partial<CompanyData>);
  } catch {
    /* sin datos */
  }
}

/** Base de pantallas de la red (datos/pantallas.json); vacía si no está. */
export async function loadScreensFile<T>(): Promise<T[]> {
  try {
    const r = await fetch(`${base()}datos/pantallas.json`, { cache: 'no-cache' });
    if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) return [];
    return (await r.json()) as T[];
  } catch {
    return [];
  }
}
