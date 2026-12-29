import { clientKey, norm, type Client, type ClientFormat } from './naming';
import { COLOMBIA_CODE, COUNTRY_NAMES, SPLIT_BY_COUNTRY } from './countries';
import { DATA, hasCompanyData } from './companyData';
import { isRealScreenMeasure, TAKEOVER_FORMATS } from './takeovers';

const KEY = 'bqc.clients.v1';
const TOL_KEY = 'bqc.tolerance.v1';

const now = () => new Date().toISOString();

/** Formatos solo con medida: 'HH' = 1920x1080, 'VV' = 1080x1920, o 'ANCHOxALTO'. */
function measures(...list: string[]): ClientFormat[] {
  return list.map((m) => {
    const t = m.trim().toUpperCase();
    if (t === 'HH') return { name: 'HH', width: 1920, height: 1080, uses: 1 };
    if (t === 'VV') return { name: 'VV', width: 1080, height: 1920, uses: 1 };
    const [w, h] = t.split('X').map(Number);
    return { name: `${w}x${h}`, width: w, height: h, uses: 1 };
  });
}

/** Cliente de ejemplo que solo tiene medidas. */
function measuresClient(code: string, name: string, list: string[], notes = ''): Client {
  return { id: `seed-${code.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, name, code, durations: [], useHHVV: true, formats: measures(...list), campaigns: [], notes, uses: 0, updatedAt: now() };
}

interface NetSeed {
  /** Nombre como aparece en Broadsign. */
  n: string;
  /** Código para el nombre del archivo. */
  c: string;
  /** Medidas: HH, VV o ANCHOxALTO. */
  m: string[];
  /** Pantallas por país. */
  p: Record<string, number>;
}

/**
 * Clientes de toda la red (Loop Snapshot de Broadsign, diciembre 2026, revisado pantalla por pantalla; las pantallas sin medida cuentan como HH): solo medidas y países.
 * Si el cliente ya existe, se le suman las medidas que no tenga y los países; no se borra nada.
 */
function mergeNetwork(list: Partial<Client>[]): void {
  for (const e of DATA.networkClients as NetSeed[]) {
    const countries = Object.keys(e.p);
    const found = findClient(list as Client[], e.c) ?? findClient(list as Client[], e.n);
    if (found) {
      const formats = found.formats ?? [];
      const add = measures(...e.m).filter((m) => !formats.some((f) => f.width === m.width && f.height === m.height));
      found.formats = [...formats, ...add];
      found.countries = [...new Set([...(found.countries ?? []), ...countries])];
    } else {
      list.push({ ...measuresClient(e.c, e.n, e.m, ''), id: `net-${e.c.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, countries });
    }
  }
}

/**
 * Clientes con menús 2x1 … 8x1 en Broadsign: se les suman las medidas de takeover que caben en sus menús
 * (las de TAKEOVER_FORMATS). Si ya tienen esa medida, no se toca.
 */
function addNetworkTakeovers(list: Partial<Client>[]): boolean {
  let changed = false;
  for (const [code, kinds] of Object.entries(DATA.takeoverClients.menus)) {
    const c = findClient(list as Client[], code);
    if (!c) continue;
    const formats = c.formats ?? [];
    for (const t of TAKEOVER_FORMATS) {
      if (!t.kinds.some((k) => kinds.includes(k))) continue;
      if (isRealScreenMeasure(code, t.width, t.height)) continue;
      if (formats.some((f) => f.name === t.name)) continue;
      const same = formats.find((f) => f.width === t.width && f.height === t.height);
      if (same) {
        // Una medida suelta igual ("3412x1920") toma el nombre del takeover; un nombre puesto a mano se respeta.
        if (/^(\d+x\d+)$/i.test(same.name)) {
          same.name = t.name;
          changed = true;
        }
        continue;
      }
      formats.push({ name: t.name, width: t.width, height: t.height, uses: 0 });
      changed = true;
    }
    c.formats = formats;
  }
  return changed;
}

/** Lista inicial: clientes de ejemplo + toda la red. */
function initialClients(): Client[] {
  const list: Partial<Client>[] = DATA.seedClients.map((c) => ({ ...c, formats: c.formats.map((f) => ({ ...f })) }));
  mergeNetwork(list);
  addNetworkTakeovers(list);
  splitByCountry(list);
  return list as Client[];
}

/**
 * Separa por país los clientes de SPLIT_BY_COUNTRY: el de siempre queda para Colombia ("MARCA") y se crean
 * "MARCA EC" y "MARCA CL" con sus mismas reglas (fps, takeovers, HH/VV) y medidas. No se borra ninguna medida.
 */
function splitByCountry(list: Partial<Client>[]): boolean {
  let changed = false;
  for (const [code, others] of Object.entries(SPLIT_BY_COUNTRY)) {
    const co = COLOMBIA_CODE[code];
    const coCode = co ? `${code} ${co}` : code;
    const base = list.find((c) => c.code?.toUpperCase() === code) ?? list.find((c) => c.code?.toUpperCase() === coCode);
    if (!base) continue;
    const baseName = (base.name ?? code).replace(/\s+Colombia$/i, '');
    for (const cc of others) {
      const newCode = `${code} ${cc}`;
      if (list.some((c) => c.code?.toUpperCase() === newCode)) continue;
      list.push({
        id: `${code.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${cc.toLowerCase()}`,
        name: `${baseName} ${COUNTRY_NAMES[cc]}`,
        code: newCode,
        country: cc,
        countries: [COUNTRY_NAMES[cc]],
        requiredFps: base.requiredFps,
        fpsOnlyTakeover: base.fpsOnlyTakeover,
        isMall: base.isMall,
        durations: [...(base.durations ?? [])],
        useHHVV: base.useHHVV ?? true,
        formats: (base.formats ?? []).map((f) => ({ ...f, uses: 0 })),
        campaigns: [],
        notes: `${code} en ${COUNTRY_NAMES[cc]}: en el nombre del archivo va "${newCode}". ${base.notes ?? ''}`.trim(),
        uses: 0,
        updatedAt: now(),
      });
      changed = true;
    }
    if (co === false) {
      // Sin cliente en Colombia: sus medidas pasan a los de cada país (sin repetir) y el general se quita.
      for (const cc of others) {
        const to = list.find((c) => c.code?.toUpperCase() === `${code} ${cc}`);
        if (!to) continue;
        const formats = to.formats ?? [];
        for (const f of base.formats ?? []) if (!formats.some((g) => g.width === f.width && g.height === f.height)) formats.push({ ...f, uses: 0 });
        to.formats = formats;
      }
      list.splice(list.indexOf(base), 1);
      changed = true;
    } else {
      if (base.code?.toUpperCase() !== coCode) {
        base.code = coCode;
        base.name = `${baseName} Colombia`;
        changed = true;
      }
      if (base.country !== 'CO') {
        base.country = 'CO';
        base.countries = ['Colombia'];
        changed = true;
      }
    }
  }
  return changed;
}

/** Sube este número al agregar clientes de ejemplo nuevos: se suman una sola vez a quien ya tenía la lista guardada. */
const SEED_VERSION = 11;
const SEED_KEY = 'bqc.clients.seed';
const FIX_KEY = 'bqc.clients.fix';

/** Las correcciones de datos viejos ya se aplicaron en todos los equipos: solo se marca la versión. */
const FIX_VERSION = 16;

export function loadClients(): Client[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) {
      // Sin los datos de la empresa no se marca nada: así, cuando estén, se suman.
      if (!hasCompanyData()) return [];
      localStorage.setItem(SEED_KEY, String(SEED_VERSION));
      localStorage.setItem(FIX_KEY, String(FIX_VERSION));
      return initialClients();
    }
    const list = JSON.parse(raw) as Partial<Client>[];
    const seedDone = Number(localStorage.getItem(SEED_KEY) ?? 1);
    if (seedDone < SEED_VERSION && hasCompanyData()) {
      for (const seed of DATA.seedClients) if (!list.some((c) => c.code?.toUpperCase() === seed.code)) list.push(seed);
      // 7: red revisada pantalla por pantalla (las sin medida cuentan como HH): suma medidas y clientes nuevos.
      // 8: loop del 22 dic 2026 (medidas de los displays sin marcación tomadas de sus artes).
      // 9: barrido de los dos loops: medidas de 2 cifras (696x87), con * (1152*768), dobles (física y contenido) y pantallas de prueba con cliente.
      // 10: parrilla de una marca: las pantallas de sus submarcas quedan en cada una.
      // 11: displays FHD = 1920x1080 y nombres que terminan en HH.
      if (seedDone < 11) mergeNetwork(list);
      localStorage.setItem(SEED_KEY, String(SEED_VERSION));
      localStorage.setItem(KEY, JSON.stringify(list));
    }
    if (Number(localStorage.getItem(FIX_KEY) ?? 0) < FIX_VERSION && hasCompanyData()) localStorage.setItem(FIX_KEY, String(FIX_VERSION));
    return list.map((c) => ({
      id: c.id ?? `c-${Math.random().toString(36).slice(2)}`,
      name: c.name ?? c.code ?? 'Cliente',
      code: c.code ?? 'CLIENTE',
      requiredFps: c.requiredFps,
      fpsOnlyTakeover: c.fpsOnlyTakeover,
      isMall: c.isMall,
      durations: c.durations ?? [],
      useHHVV: c.useHHVV ?? true,
      formats: c.formats ?? [],
      campaigns: c.campaigns ?? [],
      notes: c.notes ?? '',
      countries: c.countries,
      country: c.country,
      uses: c.uses ?? 0,
      updatedAt: c.updatedAt ?? now(),
    }));
  } catch {
    return hasCompanyData() ? initialClients() : [];
  }
}

export function saveClients(list: Client[]): void {
  localStorage.setItem(KEY, JSON.stringify(list));
}

export function loadTolerance(): number {
  const v = Number(localStorage.getItem(TOL_KEY));
  return Number.isFinite(v) && v > 0 ? v : 5;
}

export function saveTolerance(v: number): void {
  localStorage.setItem(TOL_KEY, String(v));
}

export function newClient(code: string, name?: string): Client {
  const c = code.toUpperCase();
  return {
    id: `c-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    name: name || c,
    code: c,
    durations: [],
    useHHVV: true,
    formats: [],
    campaigns: [],
    notes: '',
    uses: 0,
    updatedAt: now(),
  };
}

/**
 * Nombre incompleto: "GRUPO MEDICO" es el comienzo de un solo cliente (GRUPO MEDICO XYZ).
 * Si lo es de varios, no se elige ninguno (se devuelven los candidatos).
 */
export function clientsStartingWith(list: Client[], code: string): Client[] {
  const k = clientKey(code);
  if (k.length < 6) return [];
  return list.filter((x) => [clientKey(x.code), clientKey(x.name)].some((ck) => ck.length > k.length && ck.startsWith(k)));
}

export function findClient(list: Client[], code: string): Client | undefined {
  const raw = code.trim().toUpperCase();
  // Un arte con el nombre mal escrito encuentra al cliente correcto (lista en los datos de la empresa).
  const c = DATA.clientAliases[raw] ?? raw;
  if (c !== raw) code = c;
  const n = norm(code);
  // El código o el nombre comercial identifican al cliente.
  const k = clientKey(code);
  return list.find((x) => x.code.toUpperCase() === c) ?? list.find((x) => norm(x.name) === n) ?? list.find((x) => clientKey(x.code) === k || clientKey(x.name) === k);
}
