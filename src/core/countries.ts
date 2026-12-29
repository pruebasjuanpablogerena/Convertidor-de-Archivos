import { DATA } from './companyData';
/**
 * Clientes divididos por país: el código del archivo lleva el país ("MARCA EC", "MARCA CL"); Colombia queda sin sufijo ("MARCA").
 * Cada uno ve solo las pantallas de su país en Broadsign.
 */
export const COUNTRY_NAMES: Record<string, string> = {
  CO: 'Colombia',
  EC: 'Ecuador',
  CL: 'Chile',
  MX: 'México',
  PE: 'Perú',
  CR: 'Costa Rica',
};

/** Clientes que se separan por país (además de Colombia, que conserva el código sin sufijo). Vienen de los datos de la empresa. */
export const SPLIT_BY_COUNTRY: Record<string, string[]> = DATA.splitByCountry;

/** Cómo queda Colombia: sin sufijo (lo normal), con sufijo propio ("MARCA COL") o sin cliente (false). */
export const COLOMBIA_CODE: Record<string, string | false> = DATA.colombiaCode;

/** Nombre con que aparecen en Broadsign los que usan otro código. */
export const SPLIT_ALIASES: Record<string, string> = DATA.splitAliases;

/** "MARCA EC" → { base: "MARCA", country: "EC" }. Un código sin sufijo de país devuelve country undefined. */
export function splitCode(code: string): { base: string; country?: string } {
  const m = /^(.+?)\s+(COL|CO|EC|CL|MX|PE|CR)$/i.exec(code.trim());
  if (m && SPLIT_BY_COUNTRY[m[1].toUpperCase()]) return { base: m[1].toUpperCase(), country: m[2].toUpperCase() === 'COL' ? 'CO' : m[2].toUpperCase() };
  const up = code.trim().toUpperCase();
  return SPLIT_BY_COUNTRY[up] ? { base: up, country: 'CO' } : { base: up };
}

/** ¿Son la misma marca (p. ej. MARCA y MARCA EC)? Así no se alertan entre sí como "otro cliente". */
export function sameBrand(a: string, b: string): boolean {
  return splitCode(a).base === splitCode(b).base;
}
