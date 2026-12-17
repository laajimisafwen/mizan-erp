/**
 * Génération des fichiers de déclaration à largeur fixe.
 *
 * 1) Déclaration d'employeur — Annexe I (traitements et salaires), selon le cahier des charges
 *    DGI « Dépôt de la déclaration d'employeur sur support magnétique » 2025 :
 *    fichiers ANXEMP_1_AA_1 (enregistrements de 399 caractères : E1 en-tête, L1 bénéficiaires, T1 totaux)
 *    et DECEMP_AA (récapitulatif, enregistrements de 38 caractères).
 *    Montants exprimés en millimes, cadrés à droite et complétés par des zéros.
 *
 * 2) Déclaration trimestrielle des salaires CNSS : fichier texte d'import à largeur fixe.
 *    ⚠ La structure CNSS n'étant pas publiée en open data, elle est paramétrable et doit être
 *    validée avec le guide de télédéclaration de la CNSS avant dépôt.
 */

/** Champ numérique : millimes, cadré à droite, zéros à gauche. */
export function numField(value: number, length: number, millimes = true): string {
  const v = Math.round(Math.abs(value) * (millimes ? 1000 : 1));
  const s = String(v);
  if (s.length > length) throw new Error(`Valeur trop longue pour un champ de ${length} caractères`);
  return s.padStart(length, "0");
}

/** Champ alphanumérique : majuscules sans accents, cadré à gauche, complété par des espaces. */
export function alphaField(value: string | null | undefined, length: number): string {
  const clean = (value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\x20-\x7E]/g, " ")
    .toUpperCase();
  return clean.slice(0, length).padEnd(length, " ");
}

export interface TaxIdParts {
  matricule: string; // 7 chiffres
  key: string; // lettre de contrôle
  category: string; // catégorie (M, P, C, N…)
  establishment: string; // 000
}

/** Découpe un matricule fiscal « 1234567/A/M/000 » ou « 1234567AAM000 ». */
export function parseTaxId(taxId: string | null | undefined): TaxIdParts {
  const raw = (taxId ?? "").toUpperCase().replace(/[\s/.-]/g, "");
  const m = raw.match(/^(\d{7})([A-Z])?([A-Z])?([A-Z])?(\d{3})?$/);
  if (!m) throw new Error("Matricule fiscal de l'employeur invalide ou manquant (format 1234567/A/M/000)");
  // Format complet : 7 chiffres + clé + code TVA + catégorie + établissement
  const key = m[2] ?? "A";
  const category = m[4] ?? m[3] ?? "M";
  return { matricule: m[1], key, category, establishment: m[5] ?? "000" };
}

export interface EmployerInfo {
  taxId: string | null;
  name: string;
  activity: string | null;
  city: string | null;
  address: string | null;
  postalCode: string | null;
}

export interface AnnexOneBeneficiary {
  idType: 2 | 3; // 2 = CIN, 3 = carte de séjour
  idNumber: string;
  name: string;
  job: string | null;
  address: string | null;
  maritalStatus: number; // 1..4
  children: number;
  periodStart: string; // ISO
  periodEnd: string; // ISO
  days: number;
  taxableIncome: number; // revenu imposable
  benefitsInKind: number;
  grossTaxable: number; // revenu brut imposable
  reinvested: number;
  withholding: number; // retenue régime commun (IRPP)
  withholdingForeign: number;
  css: number;
  netPaid: number;
}

const ddmmyyyy = (iso: string) => `${iso.slice(8, 10)}${iso.slice(5, 7)}${iso.slice(0, 4)}`;

function head(type: string, t: TaxIdParts, year: number) {
  // Positions 1-2 type, 3-9 matricule, 10 clé, 11 catégorie, 12-14 établissement, 15-18 exercice
  return `${type}${t.matricule}${t.key}${t.category}${t.establishment}${String(year)}`;
}

export function buildAnnexOne(employer: EmployerInfo, year: number, beneficiaries: AnnexOneBeneficiary[], actionCode: 0 | 1 | 2 = 0): string {
  const t = parseTaxId(employer.taxId);
  const lines: string[] = [];
  const street = employer.address ?? "";
  const e1 =
    head("E1", t, year) +
    "An1" +
    String(actionCode) +
    numField(beneficiaries.length, 6, false) +
    alphaField(employer.name, 40) +
    alphaField(employer.activity, 40) +
    alphaField(employer.city, 40) +
    alphaField(street, 72) +
    numField(0, 4, false) +
    numField(Number((employer.postalCode ?? "0").replace(/\D/g, "") || 0), 4, false) +
    " ".repeat(171);
  lines.push(e1);

  beneficiaries.forEach((b, i) => {
    const id = b.idType === 2 ? b.idNumber.replace(/\D/g, "").padStart(8, "0").slice(0, 8) : b.idNumber;
    const l1 =
      head("L1", t, year) +
      numField(i + 1, 6, false) +
      String(b.idType) +
      alphaField(id, 13) +
      alphaField(b.name, 40) +
      alphaField(b.job, 40) +
      alphaField(b.address, 120) +
      String(Math.min(4, Math.max(1, b.maritalStatus))) +
      numField(Math.min(99, b.children), 2, false) +
      ddmmyyyy(b.periodStart) +
      ddmmyyyy(b.periodEnd) +
      numField(Math.min(999, b.days), 3, false) +
      numField(b.taxableIncome, 15) +
      numField(b.benefitsInKind, 15) +
      numField(b.grossTaxable, 15) +
      numField(b.reinvested, 15) +
      numField(b.withholding, 15) +
      numField(b.withholdingForeign, 15) +
      numField(b.css, 15) +
      numField(b.netPaid, 15) +
      " ".repeat(19);
    lines.push(l1);
  });

  const sum = (k: keyof AnnexOneBeneficiary) => beneficiaries.reduce((a, b) => a + Number(b[k]), 0);
  const t1 =
    head("T1", t, year) +
    " ".repeat(242) +
    numField(sum("taxableIncome"), 15) +
    numField(sum("benefitsInKind"), 15) +
    numField(sum("grossTaxable"), 15) +
    numField(sum("reinvested"), 15) +
    numField(sum("withholding"), 15) +
    numField(sum("withholdingForeign"), 15) +
    numField(sum("css"), 15) +
    numField(sum("netPaid"), 15) +
    " ".repeat(19);
  lines.push(t1);

  for (const l of lines) if (l.length !== 399) throw new Error(`Enregistrement de longueur ${l.length} au lieu de 399`);
  return lines.join("\r\n") + "\r\n";
}

/** Codes des 49 lignes de détail du récapitulatif DECEMP (01 → 49), puis 999. */
export const DECEMP_CODES = [
  "010", "170", "300", "021", "022", "023", "024", "027", "030", "400", "040", "260", "060", "071", "072", "073", "074",
  "241", "242", "091", "092", "093", "094", "100", "110", "121", "122", "123", "132", "133", "134", "135", "140", "150",
  "160", "270", "271", "200", "500", "191", "192", "051", "052", "220", "250", "251", "280", "290", "600",
];

/**
 * Récapitulatif DECEMP : seule la ligne 010 (traitements et salaires, régime commun) est alimentée
 * par la paie ; les autres lignes sont à zéro.
 */
export function buildDecemp(employer: EmployerInfo, year: number, salaries: { base: number; withheld: number }, annexes: boolean[] = [true, false, false, false, false, false, false]): string {
  const t = parseTaxId(employer.taxId);
  const lines: string[] = [];
  lines.push(
    "000" + t.matricule + t.key + t.category + t.establishment + String(year) + annexes.map((a) => (a ? "0" : "1")).join("") + " ".repeat(12),
  );
  for (const code of DECEMP_CODES) {
    if (code === "010") lines.push(code + numField(salaries.base, 15) + "00000" + numField(salaries.withheld, 15));
    else if (code === "300") lines.push(code + " ".repeat(20) + numField(0, 15));
    else if (code === "170") lines.push(code + numField(0, 15) + "02000" + numField(0, 15));
    else lines.push(code + numField(0, 15) + "00000" + numField(0, 15));
  }
  lines.push("999" + " ".repeat(20) + numField(salaries.withheld, 15));
  for (const l of lines) if (l.length !== 38) throw new Error(`Enregistrement DECEMP de longueur ${l.length} au lieu de 38`);
  return lines.join("\r\n") + "\r\n";
}

export interface CnssLine {
  cnssNumber: string | null;
  name: string;
  cin: string | null;
  months: number[]; // 3 salaires mensuels
}

/**
 * Fichier d'import de la déclaration trimestrielle CNSS (DS), une ligne par assuré :
 * [N° employeur 10][Trimestre 1][Année 4][Page 3][Ligne 2][N° assuré 10][Nom 60][CIN 8][Salaire 1][Salaire 2][Salaire 3][Total] (montants en millimes, 10 car.)
 */
export function buildCnssFile(employerNumber: string | null, year: number, quarter: number, lines: CnssLine[]): string {
  const emp = (employerNumber ?? "").replace(/\D/g, "").padStart(10, "0").slice(-10);
  return (
    lines
      .map((l, i) => {
        const page = Math.floor(i / 12) + 1;
        const row = (i % 12) + 1;
        const total = l.months.reduce((a, b) => a + b, 0);
        return (
          emp +
          String(quarter) +
          String(year) +
          numField(page, 3, false) +
          numField(row, 2, false) +
          (l.cnssNumber ?? "").replace(/\D/g, "").padStart(10, "0").slice(-10) +
          alphaField(l.name, 60) +
          (l.cin ?? "").replace(/\D/g, "").padStart(8, "0").slice(-8) +
          l.months.map((m) => numField(m, 10)).join("") +
          numField(total, 10)
        );
      })
      .join("\r\n") + "\r\n"
  );
}
