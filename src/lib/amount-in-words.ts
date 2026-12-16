/**
 * Conversion d'un montant en toutes lettres (français), format usuel des factures tunisiennes :
 * « Arrêtée la présente facture à la somme de : Mille deux cent trente-quatre dinars et
 *   cinq cent soixante-sept millimes ».
 */
import { round3 } from "./money";

const UNITS = [
  "zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf",
  "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize",
  "dix-sept", "dix-huit", "dix-neuf",
];
const TENS = ["", "dix", "vingt", "trente", "quarante", "cinquante", "soixante"];

function below100(n: number): string {
  if (n < 20) return UNITS[n];
  if (n < 70) {
    const t = Math.floor(n / 10);
    const u = n % 10;
    if (u === 0) return TENS[t];
    if (u === 1) return `${TENS[t]} et un`;
    return `${TENS[t]}-${UNITS[u]}`;
  }
  if (n < 80) {
    // 70..79 : soixante-dix, soixante et onze, soixante-douze…
    const u = n - 60;
    return u === 11 ? "soixante et onze" : `soixante-${UNITS[u]}`;
  }
  // 80..99
  const u = n - 80;
  if (u === 0) return "quatre-vingts";
  return `quatre-vingt-${UNITS[u]}`;
}

function below1000(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  let out = "";
  if (h === 1) out = "cent";
  else if (h > 1) out = `${UNITS[h]} cent${r === 0 ? "s" : ""}`;
  if (r > 0) {
    // « quatre-vingts » perd son « s » quand il n'est pas en fin de nombre : géré par l'appelant.
    out = out ? `${out} ${below100(r)}` : below100(r);
  }
  return out;
}

/** Convertit un entier positif en lettres. */
export function integerToFrench(value: number): string {
  let n = Math.floor(Math.abs(value));
  if (n === 0) return "zéro";

  const parts: string[] = [];
  const billions = Math.floor(n / 1_000_000_000);
  n %= 1_000_000_000;
  const millions = Math.floor(n / 1_000_000);
  n %= 1_000_000;
  const thousands = Math.floor(n / 1000);
  const rest = n % 1000;

  const strip80s = (s: string) => s.replace(/quatre-vingts$/, "quatre-vingt").replace(/cents$/, "cent");

  if (billions) parts.push(`${below1000(billions)} milliard${billions > 1 ? "s" : ""}`);
  if (millions) parts.push(`${below1000(millions)} million${millions > 1 ? "s" : ""}`);
  if (thousands) {
    // « mille » est invariable ; « un mille » → « mille » ; « quatre-vingt mille », « deux cent mille »
    parts.push(thousands === 1 ? "mille" : `${strip80s(below1000(thousands))} mille`);
  }
  if (rest) parts.push(below1000(rest));

  return parts.join(" ");
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Montant TND en lettres : « Cent vingt dinars et cinq cents millimes ». */
export function amountToWordsTND(amount: number): string {
  const v = round3(Math.abs(amount));
  const dinars = Math.floor(v);
  const millimes = Math.round((v - dinars) * 1000);

  const dinarsText = `${integerToFrench(dinars)} dinar${dinars > 1 ? "s" : ""}`;
  const text =
    millimes > 0
      ? `${dinarsText} et ${integerToFrench(millimes)} millime${millimes > 1 ? "s" : ""}`
      : dinarsText;
  return capitalize(amount < 0 ? `moins ${text}` : text);
}
