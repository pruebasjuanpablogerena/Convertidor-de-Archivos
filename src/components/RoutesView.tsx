import { useEffect, useMemo, useState } from 'react';
import { Copy, Download, FileSpreadsheet, Route, Users } from 'lucide-react';
import { Card } from './ui';
import { setTab, toast, useStore } from '../store';
import { agoEs, statusEs, type NetPlayer } from '../core/networkStatus';
import { SendBar, TechDirectory } from './TechContacts';
import { canalOf, CITY_NAMES, cityLabel, cityOf, clientPart, INS_CANALS, isDown, isRetired, playerCode, PUB_CANALS, routeLabel, routeOf, stopsOf, type Stop } from '../core/routes';
import { buildXlsx, type Sheet, type Table } from '../core/xlsx';

/** Técnicos por ruta (clave ciudad|ruta); sin dato, 1. Se guarda para el día siguiente. */
const TECHS_KEY = 'bqc.routes.techs.v1';
const loadTechs = (): Record<string, number> => {
  try {
    return JSON.parse(localStorage.getItem(TECHS_KEY) ?? '{}') as Record<string, number>;
  } catch {
    return {};
  }
};

/**
 * Parte una ruta en `n` técnicos con carga pareja, sin separar un sitio. Se respeta el orden (por cliente y sitio),
 * así cada técnico se queda con clientes completos en lo posible. Los sitios movidos a mano van con su técnico.
 */
function splitStops(stops: Stop[], n: number, fixed: (s: Stop) => number | undefined): Stop[][] {
  const out: Stop[][] = Array.from({ length: Math.max(1, n) }, () => []);
  if (n <= 1) return [stops];
  const w = (s: Stop) => 1 + 0.5 * (s.players.length - 1);
  const free = stops.filter((s) => {
    const t = fixed(s);
    if (t !== undefined && t < n) {
      out[t].push(s);
      return false;
    }
    return true;
  });
  const total = stops.reduce((a, s) => a + w(s), 0);
  const load = out.map((l) => l.reduce((a, s) => a + w(s), 0));
  let k = 0;
  for (const s of free) {
    // Pasa al siguiente técnico cuando este ya tiene su parte (y quedan técnicos).
    while (k < n - 1 && load[k] + w(s) / 2 > total / n) k++;
    out[k].push(s);
    load[k] += w(s);
  }
  for (const l of out) l.sort((a, b) => a.client.localeCompare(b.client) || a.site.localeCompare(b.site));
  return out;
}

const KEY = 'bqc.routes.v2';
interface Saved {
  hours: number;
  city: string;
  skipRetired: boolean;
  /** Dejar por fuera los que llevan más de `maxDays` días (suelen estar desinstalados). */
  skipOld: boolean;
  maxDays: number;
  /** Incluir R0 (fuera de la ciudad: Neiva, Ibagué, Villavicencio… en BOG). */
  withR0: boolean;
  /** Canal del nombre (INS, NOC, TEM, SHO…). Operaciones arma las rutas solo con INS. Vacío = todos. */
  canal: string;
}
const DEF: Saved = { hours: 24, city: 'BOG', skipRetired: true, skipOld: false, maxDays: 100, withR0: false, canal: 'INS' };
const load = (): Saved => {
  try {
    const c = { ...DEF, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>) };
    // Un canal suelto guardado antes (TEM, C.C…) ahora va dentro de Publicidad.
    if (c.canal && !c.canal.startsWith('C:') && !['INS', 'NOC', 'SHO', 'PUBLICIDAD', 'SIN CANAL'].includes(c.canal)) c.canal = 'PUBLICIDAD';
    return c;
  } catch {
    return DEF;
  }
};

/** Una ruta de una ciudad, con sus sitios (cada sitio completo en una sola ruta). */
interface CityRoute {
  city: string;
  route: string;
  stops: Stop[];
}

/** País del grupo (el que más se repite entre sus players), en mayúsculas y sin tildes. */
const countryOf = (r: { stops: Stop[] }) => {
  const m = new Map<string, number>();
  for (const s of r.stops) for (const p of s.players) {
    const c = (p.country || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
    m.set(c, (m.get(c) ?? 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
};
/** Como el Excel de operaciones: tabla azul con filtros y filas alternas; además, título, encabezado fijo y DIAS en colores. */
const LOOK = { title: 0, table: { header: 2, style: 'TableStyleMedium2' }, freeze: 3, daysCol: 7 } as const;
/** Color de pestaña por ciudad o país, para ubicarse rápido. */
const TAB: Record<string, string> = { BOG: '4472C4', MDE: '70AD47', CLO: 'ED7D31', BAQ: 'FFC000', CTG: '5B9BD5', BGA: 'A5A5A5', ECUADOR: 'FFD966', CHILE: 'C00000', MEXICO: '00B050', PERU: 'FF0000' };
/** Grupo de canal: INS, NOC y SHO van solos; R0–R9 en el lugar del canal es un nombre mal armado; los demás (TEM, C.C, GYM, SUP, GRA, TME, VAL…) son publicidad. */
const canalGroup = (name: string) => {
  const c = canalOf(name);
  return c in INS_CANALS ? c : /^R\d$/.test(c) || !c ? 'SIN CANAL' : 'PUBLICIDAD';
};
/** ¿El player entra en el canal elegido? Grupo (INS, PUBLICIDAD…) o un canal de publicidad solo ("C:TEM"). */
const inCanal = (name: string, sel: string) => !sel || (sel.startsWith('C:') ? canalOf(name) === sel.slice(2) : canalGroup(name) === sel);
const ALL = '*';
const GROUPS: [string, string][] = [
  ['INS', 'INS · institucional (como operaciones)'],
  ['NOC', 'NOC'],
  ['SHO', 'SHO · eventos'],
  ['PUBLICIDAD', 'Publicidad'],
  ['SIN CANAL', 'Sin canal en el nombre (revisar)'],
];
const order = (r: string) => (r === 'SIN RUTA' ? 98 : r === 'R0' ? 99 : +r.slice(1));
const daysOf = (p: NetPlayer) => (p.lastMin == null ? null : Math.floor(p.lastMin / 1440));
const cityUpper = (c: string) => (CITY_NAMES[c] ?? c).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();

export function RoutesView() {
  const report = useStore((s) => s.netReport);
  const [cfg, setCfg] = useState<Saved>(load);
  const set = <K extends keyof Saved>(k: K, v: Saved[K]) => setCfg((c) => ({ ...c, [k]: v }));
  useEffect(() => localStorage.setItem(KEY, JSON.stringify(cfg)), [cfg]);
  /** Sitios que el usuario movió a mano a otra ruta (clave: ciudad|cliente|sitio). */
  const [manual, setManual] = useState<Record<string, string>>({});
  /** Sitios que el usuario pasó a mano a otro técnico de la misma ruta (clave: ciudad|parada → índice). */
  const [techManual, setTechManual] = useState<Record<string, number>>({});
  useEffect(() => {
    setManual({});
    setTechManual({});
  }, [report]);
  const [techs, setTechs] = useState<Record<string, number>>(loadTechs);
  useEffect(() => localStorage.setItem(TECHS_KEY, JSON.stringify(techs)), [techs]);
  const techsOf = (r: { city: string; route: string }) => Math.max(1, techs[`${r.city}|${r.route}`] ?? 1);
  const setTechsOf = (r: CityRoute, n: number) => {
    setTechs((t) => ({ ...t, [`${r.city}|${r.route}`]: Math.min(20, Math.max(1, n)) }));
    // Otra cantidad de técnicos: se reparte de nuevo esa ruta.
    setTechManual((m) => Object.fromEntries(Object.entries(m).filter(([k]) => !r.stops.some((st) => k === `${r.city}|${st.key}`))));
  };
  const groupsOf = (r: CityRoute) => splitStops(r.stops, techsOf(r), (st) => techManual[`${r.city}|${st.key}`]);

  const downAll = useMemo(() => (report?.players ?? []).filter((p) => isDown(p, cfg.hours)), [report, cfg.hours]);
  const byKind = useMemo(() => downAll.filter((p) => inCanal(p.name, cfg.canal)), [downAll, cfg.canal]);
  const inCity = (c: string) => cfg.city === ALL || c === cfg.city;
  const isOld = (p: NetPlayer) => (p.lastMin ?? Infinity) > cfg.maxDays * 1440;
  const eligible = useMemo(
    () => byKind.filter((p) => !(cfg.skipOld && isOld(p)) && !(cfg.skipRetired && isRetired(p.name))),
    [byKind, cfg.skipOld, cfg.maxDays, cfg.skipRetired], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // Todas las ciudades, cada una con sus rutas (R1, R2…). La ruta sale del nombre del player; un sitio movido a mano va completo.
  const all = useMemo(() => {
    const byCity = new Map<string, NetPlayer[]>();
    for (const p of eligible) {
      const c = cityOf(p.name);
      byCity.set(c, [...(byCity.get(c) ?? []), p]);
    }
    const out: CityRoute[] = [];
    for (const [city, list] of byCity) {
      // Primero la ruta que trae cada player; dentro de cada ruta, un sitio = una parada.
      const byRoute = new Map<string, NetPlayer[]>();
      for (const p of list) byRoute.set(routeOf(p.name), [...(byRoute.get(routeOf(p.name)) ?? []), p]);
      const routes = new Map<string, Stop[]>();
      for (const [auto, ps] of byRoute)
        for (const st of stopsOf(ps)) {
          const s2 = { ...st, key: `${auto}|${st.key}` };
          const r = manual[`${city}|${s2.key}`] ?? auto;
          routes.set(r, [...(routes.get(r) ?? []), s2]);
        }
      for (const [route, stops] of routes) {
        stops.sort((a, b) => a.client.localeCompare(b.client) || a.site.localeCompare(b.site));
        out.push({ city, route, stops });
      }
    }
    return out.sort((a, b) => a.city.localeCompare(b.city) || order(a.route) - order(b.route));
  }, [eligible, manual]);

  const count = (r: CityRoute) => r.stops.reduce((a, s) => a + s.players.length, 0);
  const counted = (r: CityRoute) => r.route !== 'R0' || cfg.withR0;
  const cities = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of all) if (counted(r)) m.set(r.city, (m.get(r.city) ?? 0) + count(r));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [all, cfg.withR0]); // eslint-disable-line react-hooks/exhaustive-deps
  const here = all.filter((r) => inCity(r.city));
  const shown = here.filter(counted);
  const total = shown.reduce((a, r) => a + count(r), 0);
  const sites = shown.reduce((a, r) => a + r.stops.length, 0);
  const routeOptions = (city: string) => [...new Set(['R1', 'R2', 'R3', 'R4', ...all.filter((r) => r.city === city).map((r) => r.route)])].sort((a, b) => order(a) - order(b));
  const r0Count = here.filter((r) => r.route === 'R0').reduce((a, r) => a + count(r), 0);

  const inCityAll = byKind.filter((p) => inCity(cityOf(p.name)));
  const retiredCount = inCityAll.filter((p) => isRetired(p.name)).length;
  const oldCount = inCityAll.filter(isOld).length;
  const canalCount = new Map<string, number>();
  /** Canales que forman cada grupo en esta ciudad (para mostrar qué entra en Publicidad). */
  const groupCanals = new Map<string, Map<string, number>>();
  for (const p of downAll)
    if (inCity(cityOf(p.name))) {
      const g = canalGroup(p.name);
      canalCount.set(g, (canalCount.get(g) ?? 0) + 1);
      const m = groupCanals.get(g) ?? new Map<string, number>();
      m.set(canalOf(p.name) || '—', (m.get(canalOf(p.name) || '—') ?? 0) + 1);
      groupCanals.set(g, m);
    }
  const detail = (g: string) => [...(groupCanals.get(g) ?? new Map()).entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c).join(', ');

  const nameOf = (c: string) => cityLabel(c).replace(/ \(.*\)$/, '');
  const cityName = cfg.city === ALL ? 'todas las ciudades' : nameOf(cfg.city);
  const allCount = cities.reduce((a, [, k]) => a + k, 0);
  const date = report?.generatedOn?.split(' ')[0]?.replace(/\//g, '-') ?? '';

  const move = (city: string, key: string, route: string) => {
    setManual((m) => ({ ...m, [`${city}|${key}`]: route }));
    setTechManual((m) => {
      const { [`${city}|${key}`]: _, ...rest } = m;
      return rest;
    });
  };
  /** Pasar un sitio a otro técnico: los demás sitios de la ruta se quedan con el técnico que tienen (no se reparte de nuevo). */
  const moveTech = (r: CityRoute, key: string, t: number) => {
    const frozen: Record<string, number> = {};
    groupsOf(r).forEach((l, k) => l.forEach((st) => (frozen[`${r.city}|${st.key}`] = k)));
    setTechManual((m) => ({ ...m, ...frozen, [`${r.city}|${key}`]: t }));
  };
  const pc = (l: Stop[]) => l.reduce((a, s) => a + s.players.length, 0);

  const listText = (l: Stop[]) => l.flatMap((s, k) => [`${k + 1}. ${s.client} · ${s.site}`, ...s.players.map((p) => `   - ${p.name} (${agoEs(p.lastMin)})`)]);
  const copy = async (r: CityRoute) => {
    const gs = groupsOf(r);
    const text = [`${routeLabel(r.route)} · ${nameOf(r.city)} · ${r.stops.length} sitios · ${count(r)} players`, '']
      .concat(gs.length > 1 ? gs.flatMap((l, t) => [`TÉCNICO ${t + 1} · ${l.length} sitios · ${pc(l)} players`, ...listText(l), '']) : listText(r.stops))
      .join('\n');
    await navigator.clipboard.writeText(text);
    toast(`${routeLabel(r.route)} copiada.`, 'ok');
  };
  /** Texto de la ruta de un técnico (o de la ruta completa con un solo técnico), para WhatsApp o correo. */
  const techText = (r: CityRoute, l: Stop[], t: number, n: number) =>
    [`*${routeLabel(r.route)} · ${nameOf(r.city)}${n > 1 ? ` · TÉCNICO ${t + 1}` : ''}*`, `${date ? `Reporte del ${report?.generatedOn ?? date} · ` : ''}${l.length} sitios · ${pc(l)} players`, '', ...listText(l)].join('\n');
  const subjectOf = (r: CityRoute, t: number, n: number) => `${routeLabel(r.route)} · ${nameOf(r.city)}${n > 1 ? ` · Técnico ${t + 1}` : ''} · ${new Date().toLocaleDateString('es-CO')}`;
  /** Solo la parte de un técnico, para mandársela a él. */
  const copyTech = async (r: CityRoute, l: Stop[], t: number) => {
    const text = [`${routeLabel(r.route)} · ${nameOf(r.city)} · TÉCNICO ${t + 1} · ${l.length} sitios · ${pc(l)} players`, '', ...listText(l)].join('\n');
    await navigator.clipboard.writeText(text);
    toast(`Técnico ${t + 1} de ${routeLabel(r.route)} copiado.`, 'ok');
  };

  /**
   * Excel con el formato de operaciones. Completo: el resumen y una hoja por ciudad y ruta de Colombia, y después una hoja por cada país.
   * De una ciudad o una ruta: solo sus hojas.
   */
  const excel = async (list: CityRoute[], file: string, full = false) => {
    const sel = list.filter(counted);
    if (!sel.length) return toast('No hay players para descargar.', 'warn');
    const head = ['PLAYER', 'CIUDAD', 'CANAL', 'RUTA', 'CLIENTE', 'ESTADO', 'TIEMPO', 'DIAS'];
    const widths = [15, 9, 8, 9, 70, 18, 38, 7];
    const rowsOf = (r: CityRoute) => r.stops.flatMap((s) => s.players.map((p) => [playerCode(p.name), r.city, canalOf(p.name), r.route === 'SIN RUTA' ? '' : r.route, clientPart(p.name), p.status, p.lastPoll, daysOf(p)]));
    const canalsOf = (rs: CityRoute[]) => [...new Set(rs.flatMap((r) => r.stops.flatMap((s) => s.players.map((p) => canalOf(p.name)))))].filter(Boolean).join(', ');
    const routeSheets = (rs: CityRoute[]): Sheet[] => {
      const perCity = new Map<string, number>();
      for (const r of rs) perCity.set(r.city, (perCity.get(r.city) ?? 0) + 1);
      return rs.map((r) => {
        const name = r.route === 'SIN RUTA' ? `SIN RUTA ${cityUpper(r.city)}` : perCity.get(r.city)! > 1 ? `RUTA ${r.route.slice(1)} ${cityUpper(r.city)}` : `RUTA ${cityUpper(r.city)}`;
        const title = `Detalles para Cuenta de ESTADO - RUTA: ${r.route}, CIUDAD: ${r.city}, CANAL: ${canalsOf([r])}`;
        const gs = groupsOf(r);
        if (gs.length <= 1) return { name, rows: [[title], [], head, ...rowsOf(r)], ...LOOK, tabColor: TAB[r.city] ?? '7F7F7F', widths };
        // Varios técnicos: un cuadro por técnico en la misma hoja, uno debajo del otro.
        const rows: Sheet['rows'] = [[title], []];
        const tables: Table[] = [];
        const bands: number[] = [];
        gs.forEach((l, t) => {
          if (!l.length) return;
          bands.push(rows.length);
          rows.push([`TÉCNICO ${t + 1} · ${l.length} sitios · ${pc(l)} players`]);
          const header = rows.length;
          rows.push([...head], ...rowsOf({ ...r, stops: l }));
          tables.push({ header, style: 'TableStyleMedium2', lastRow: rows.length - 1 });
          rows.push([], []);
        });
        return { name, rows, title: 0, bands, tables, daysCol: 7, tabColor: TAB[r.city] ?? '7F7F7F', widths };
      });
    };
    const co = sel.filter((r) => countryOf(r) === 'COLOMBIA');
    const coRoutes = co.filter((r) => r.route !== 'SIN RUTA');
    const sheets: Sheet[] = [];
    // Resumen de Colombia: ruta por ciudad, como la tabla dinámica.
    if (coRoutes.length) {
      const cs = [...new Set(coRoutes.map((r) => r.city))].sort();
      const rs = [...new Set(coRoutes.map((r) => r.route))].sort((a, b) => order(a) - order(b));
      const n = (c: string, rt: string) => coRoutes.filter((r) => r.city === c && r.route === rt).reduce((a, r) => a + count(r), 0);
      sheets.push({
        name: 'Resumen',
        rows: [
          [`Colombia · players caídos hace más de ${cfg.hours} h · reporte del ${report?.generatedOn ?? ''}`],
          [],
          ['Ruta', ...cs, 'Total general'],
          ...rs.map((rt) => [rt, ...cs.map((c) => n(c, rt) || null), cs.reduce((a, c) => a + n(c, rt), 0)]),
          ['Total general', ...cs.map((c) => rs.reduce((a, rt) => a + n(c, rt), 0)), coRoutes.reduce((a, r) => a + count(r), 0)],
        ],
        title: 0,
        bold: [2],
        total: rs.length + 3,
        table: { header: 2, style: 'TableStyleMedium9', lastRow: rs.length + 2 },
        freeze: 3,
        tabColor: '1F3864',
        widths: [14, ...cs.map(() => 9), 13],
      });
    }
    if (!full) {
      sheets.push(...routeSheets(sel));
    } else {
      sheets.push(...routeSheets(coRoutes));
      const coLoose = co.filter((r) => r.route === 'SIN RUTA');
      // Colombia sin ruta en el nombre (nombre mal armado en Broadsign): todos en una hoja, para revisarlos.
      if (coLoose.length) sheets.push({ name: 'SIN RUTA COLOMBIA', rows: [['Players de Colombia sin ruta (R1, R2…) en el nombre: revisar el nombre en Broadsign'], [], head, ...coLoose.flatMap(rowsOf)], ...LOOK, tabColor: 'C00000', widths });
      // Fuera de Colombia: una hoja por país con todos sus players (ciudad y ruta en sus columnas).
      const byCountry = new Map<string, CityRoute[]>();
      for (const r of sel) if (countryOf(r) !== 'COLOMBIA') byCountry.set(countryOf(r), [...(byCountry.get(countryOf(r)) ?? []), r]);
      for (const [c, rs] of [...byCountry.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
        rs.sort((a, b) => a.city.localeCompare(b.city) || order(a.route) - order(b.route));
        sheets.push({ name: c || 'OTROS', rows: [[`Detalles para Cuenta de ESTADO - PAÍS: ${c || 'OTROS'}, CANAL: ${canalsOf(rs)}`], [], head, ...rs.flatMap(rowsOf)], ...LOOK, tabColor: TAB[c] ?? '7030A0', widths });
      }
    }
    saveBlob(await buildXlsx(sheets), file);
  };

  if (!report)
    return (
      <Card title="Rutas de técnicos" icon={<Route className="h-4 w-4 text-accent" />}>
        <p className="text-sm text-slate-300">
          Primero carga el reporte de conectividad en{' '}
          <button type="button" className="text-cyan-300 underline" onClick={() => setTab('network')}>
            Estado de la red
          </button>
          . Con la versión OneDrive se carga solo desde la carpeta "Reporte de red".
        </p>
      </Card>
    );

  return (
    <div className="space-y-4">
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto]">
        <div className="glass flex flex-wrap items-end gap-3 p-3">
          <label className="block">
            <span className="label">Ciudad</span>
            <select className="input py-1.5" value={cfg.city} onChange={(e) => set('city', e.target.value)}>
              <option value={ALL}>Todas las ciudades · {allCount}</option>
              {cfg.city !== ALL && !cities.some(([c]) => c === cfg.city) && <option value={cfg.city}>{cityLabel(cfg.city)} · 0</option>}
              {cities.map(([c, k]) => (
                <option key={c || '-'} value={c}>
                  {cityLabel(c)} · {k}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="label">Sin reportar desde (horas)</span>
            <input className="input w-28 py-1.5 font-mono" type="number" min={1} value={cfg.hours} onChange={(e) => set('hours', Math.max(1, +e.target.value || 1))} />
          </label>
          <label className="block" title="Operaciones arma las rutas solo con el canal INS. Publicidad: TEM torres empresariales, TME torres médicas, C.C circuitos en centros comerciales, SUP supermercados, GYM gimnasios, GRA gran formato, VAL vallas.">
            <span className="label">Canal</span>
            <select className="input py-1.5" value={cfg.canal} onChange={(e) => set('canal', e.target.value)}>
              <option value="">Todos · {[...canalCount.values()].reduce((a, b) => a + b, 0)}</option>
              {GROUPS.filter(([g]) => canalCount.has(g) || g === cfg.canal || g === 'INS').flatMap(([g, label]) => [
                <option key={g} value={g}>
                  {label}
                  {g === 'PUBLICIDAD' ? ' · todos' : g === 'SIN CANAL' && detail(g) ? ` (${detail(g)})` : ''} · {canalCount.get(g) ?? 0}
                </option>,
                // Cada canal de publicidad por separado, con su nombre.
                ...(g === 'PUBLICIDAD'
                  ? [...(groupCanals.get(g) ?? new Map<string, number>()).entries()]
                      .sort((a, b) => b[1] - a[1])
                      .map(([c, k]) => (
                        <option key={`C:${c}`} value={`C:${c}`}>
                          {'\u00a0\u00a0\u00a0'}
                          {c} · {PUB_CANALS[c] ?? 'publicidad'} · {k}
                        </option>
                      ))
                  : []),
              ])}
              {cfg.canal.startsWith('C:') && !groupCanals.get('PUBLICIDAD')?.has(cfg.canal.slice(2)) && (
                <option value={cfg.canal}>
                  {'\u00a0\u00a0\u00a0'}
                  {cfg.canal.slice(2)} · {PUB_CANALS[cfg.canal.slice(2)] ?? 'publicidad'} · 0
                </option>
              )}
            </select>
          </label>
          <div className="flex items-center gap-2 pb-2 text-xs text-slate-300">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={cfg.skipOld} onChange={(e) => set('skipOld', e.target.checked)} />
              Dejar por fuera los de más de
            </label>
            <input className="input !w-16 !px-1.5 !py-0.5 font-mono" type="number" min={1} value={cfg.maxDays} onChange={(e) => set('maxDays', Math.max(1, +e.target.value || 1))} aria-label="Días" />
            días ({oldCount})
          </div>
          <label className="flex items-center gap-2 pb-2 text-xs text-slate-300">
            <input type="checkbox" checked={cfg.skipRetired} onChange={(e) => set('skipRetired', e.target.checked)} />
            Quitar desinstalados ({retiredCount})
          </label>
          <label className="flex items-center gap-2 pb-2 text-xs text-slate-300" title="R0: equipos fuera de la ciudad (Neiva, Ibagué, Villavicencio… en Bogotá)">
            <input type="checkbox" checked={cfg.withR0} onChange={(e) => set('withR0', e.target.checked)} />
            Incluir R0 · fuera de la ciudad ({r0Count})
          </label>
        </div>
        <div className="glass flex flex-wrap items-end gap-2 p-3">
          <TechDirectory />
          <button className="btn-primary py-1.5" onClick={() => void excel(all, `Rutas_${date}.xlsx`, true)} disabled={!all.length} title="Colombia: resumen y una hoja por ciudad y ruta. Después, una hoja por cada país">
            <FileSpreadsheet className="h-4 w-4" /> Excel completo (Colombia + países)
          </button>
          <button className="btn-ghost py-1.5" onClick={() => void excel(here, `Rutas_${safe(cityName)}_${date}.xlsx`)} disabled={!shown.length}>
            <Download className="h-4 w-4" /> {cfg.city === ALL ? 'Excel de lo que se ve' : `Solo ${cityName}`}
          </button>
        </div>
      </div>

      <p className="text-xs text-slate-400">
        Reporte del <strong className="text-slate-200">{report.generatedOn}</strong> · {cityName}: <strong className="text-slate-200">{total}</strong> players caídos hace más de {cfg.hours} h en{' '}
        <strong className="text-slate-200">{sites}</strong> sitios. La ruta sale del nombre del player (…_BOG_INS_<strong>R1</strong>_COL_…). Todo lo de un mismo sitio va en la misma ruta; si uno debe ir en otra, muévelo con su selector.
        {r0Count > 0 && !cfg.withR0 && <> Aparte quedan {r0Count} en R0 (fuera de la ciudad).</>}
      </p>

      {!shown.length ? (
        <Card>
          <p className="text-sm text-slate-300">No hay players caídos hace más de {cfg.hours} h en {cityName}.</p>
        </Card>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {shown.map((r) => (
            <Card
              key={`${r.city}|${r.route}`}
              title={`${cfg.city === ALL ? `${nameOf(r.city)} · ` : ''}${routeLabel(r.route)} · ${r.stops.length} sitios · ${count(r)} players`}
              icon={<Users className="h-4 w-4 text-accent" />}
              actions={
                <div className="flex flex-wrap items-center justify-end gap-1">
                  <label className="mr-1 flex items-center gap-1 text-[11px] text-slate-400" title="Cuántos técnicos salen a esta ruta: se parte en partes parejas, sin separar un sitio">
                    Técnicos
                    <input className="input !w-14 !px-1.5 !py-0.5 font-mono" type="number" min={1} max={20} value={techsOf(r)} onChange={(e) => setTechsOf(r, +e.target.value || 1)} />
                  </label>
                  {techsOf(r) <= 1 && <SendBar slot={`${r.city}|${r.route}|0`} subject={subjectOf(r, 0, 1)} text={() => techText(r, r.stops, 0, 1)} />}
                  <button className="btn-ghost !px-2 !py-1 text-xs" onClick={() => void copy(r)} title="Copiar la ruta como texto (para WhatsApp o correo)">
                    <Copy className="h-3.5 w-3.5" /> Copiar
                  </button>
                  <button className="btn-ghost !px-2 !py-1 text-xs" onClick={() => void excel([r], `Ruta_${r.route}_${safe(nameOf(r.city))}_${date}.xlsx`)}>
                    <Download className="h-3.5 w-3.5" /> Excel
                  </button>
                </div>
              }
            >
              <div className="max-h-[520px] space-y-3 overflow-auto pr-1 text-[11px]">
                {groupsOf(r).map((l, t, gs) => (
                  <div key={t}>
                    {gs.length > 1 && (
                      <div className="mb-1.5 flex flex-wrap items-center gap-2 rounded-md border-l-2 border-cyan-400 bg-cyan-500/10 px-2 py-1 text-xs font-semibold text-cyan-100">
                        <span className="flex-1">
                          Técnico {t + 1} · {l.length} sitios · {pc(l)} players
                        </span>
                        {!!l.length && <SendBar small slot={`${r.city}|${r.route}|${t}`} subject={subjectOf(r, t, gs.length)} text={() => techText(r, l, t, gs.length)} />}
                        <button className="btn-ghost !px-2 !py-0.5 text-[11px] font-normal" onClick={() => void copyTech(r, l, t)} disabled={!l.length} title={`Copiar solo la ruta del técnico ${t + 1}`}>
                          <Copy className="h-3 w-3" /> Copiar
                        </button>
                      </div>
                    )}
                    <ol className="space-y-2">
                      {l.map((s, k) => (
                        <StopRow
                          key={s.key}
                          n={k + 1}
                          stop={s}
                          route={r.route}
                          options={routeOptions(r.city)}
                          onMove={(to) => move(r.city, s.key, to)}
                          tech={gs.length > 1 ? { value: t, count: gs.length, onChange: (x) => moveTech(r, s.key, x) } : undefined}
                        />
                      ))}
                    </ol>
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function StopRow({ n, stop, route, options, onMove, tech }: { n: number; stop: Stop; route: string; options: string[]; onMove: (r: string) => void; tech?: { value: number; count: number; onChange: (t: number) => void } }) {
  return (
    <li className="rounded-lg border border-white/[0.06] bg-ink-950/40 p-2">
      <div className="flex items-start gap-2">
        <span className="font-mono text-slate-500">{n}.</span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-slate-200">
            {stop.client} <span className="font-normal text-slate-400">· {stop.site}</span>
          </p>
          <ul className="mt-0.5 space-y-0.5 text-slate-300">
            {stop.players.map((p) => (
              <li key={p.id || p.name} className="[overflow-wrap:anywhere]">
                {p.name} <span className="text-slate-500">· {statusEs(p.status)} · {agoEs(p.lastMin)}</span>
              </li>
            ))}
          </ul>
        </div>
        {tech && (
          <select className="input !w-auto !py-0.5 text-[10px]" value={tech.value} onChange={(e) => tech.onChange(+e.target.value)} title="Pasar este sitio a otro técnico de la ruta">
            {Array.from({ length: tech.count }, (_, k) => (
              <option key={k} value={k}>
                Técnico {k + 1}
              </option>
            ))}
          </select>
        )}
        <select className="input !w-auto !py-0.5 text-[10px]" value={route} onChange={(e) => onMove(e.target.value)} title="Mover este sitio a otra ruta">
          {options.map((o) => (
            <option key={o} value={o}>
              {o === 'SIN RUTA' ? 'Sin ruta' : o}
            </option>
          ))}
        </select>
      </div>
    </li>
  );
}

const safe = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, '_').trim() || 'ciudad';

function saveBlob(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
