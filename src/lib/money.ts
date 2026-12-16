/**
 * Utilitaires monétaires — le Dinar tunisien (TND) compte 3 décimales (millimes).
 * Tous les calculs sont arrondis au millime le plus proche.
 */

/** Arrondi au millime (3 décimales), robuste aux erreurs de virgule flottante. */
export function round3(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const sign = value < 0 ? -1 : 1;
  return (sign * Math.round(Math.abs(value) * 1000 + 1e-7)) / 1000;
}

/** Arrondi à 2 décimales (pourcentages, quantités). */
export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const sign = value < 0 ? -1 : 1;
  return (sign * Math.round(Math.abs(value) * 100 + 1e-7)) / 100;
}

/** Convertit une valeur de base de données (numeric → string) en nombre. */
export function num(value: unknown): number {
  if (value === null || value === undefined || value === "") return 0;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

/** Somme arrondie au millime. */
export function sum(values: number[]): number {
  return round3(values.reduce((acc, v) => acc + v, 0));
}

/** Formatage d'un montant en TND : 1 234,567 TND */
export function formatTND(value: number | string, withCurrency = true): string {
  const n = num(value);
  const formatted = new Intl.NumberFormat("fr-FR", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  })
    .format(n)
    .replace(/ | /g, " ");
  return withCurrency ? `${formatted} TND` : formatted;
}

export function formatPct(value: number | string, digits = 1): string {
  return `${num(value).toFixed(digits).replace(".", ",")} %`;
}

/** Sérialisation pour une colonne numeric(…, 3). */
export function toDb(value: number): string {
  return round3(value).toFixed(3);
}
