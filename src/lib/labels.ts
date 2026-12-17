export const DOC_STATUS: Record<string, { label: string; tone: Tone }> = {
  draft: { label: "Brouillon", tone: "gray" },
  invoiced: { label: "Facturé", tone: "green" },
  sent: { label: "Envoyé", tone: "blue" },
  accepted: { label: "Accepté", tone: "green" },
  rejected: { label: "Refusé", tone: "red" },
  validated: { label: "Validée", tone: "green" },
  cancelled: { label: "Annulé", tone: "red" },
};

export const PAY_STATUS: Record<string, { label: string; tone: Tone }> = {
  unpaid: { label: "Non payée", tone: "amber" },
  partial: { label: "Partiellement payée", tone: "blue" },
  paid: { label: "Payée", tone: "green" },
};

export const RUN_STATUS: Record<string, { label: string; tone: Tone }> = {
  draft: { label: "Brouillon", tone: "gray" },
  validated: { label: "Validée", tone: "blue" },
  paid: { label: "Payée", tone: "green" },
};

export const PROJECT_STATUS: Record<string, { label: string; tone: Tone }> = {
  draft: { label: "Brouillon", tone: "gray" },
  active: { label: "En cours", tone: "blue" },
  on_hold: { label: "Suspendu", tone: "amber" },
  completed: { label: "Terminé", tone: "green" },
  closed: { label: "Clôturé", tone: "gray" },
  cancelled: { label: "Annulé", tone: "red" },
};

export const ENTRY_STATUS: Record<string, { label: string; tone: Tone }> = {
  draft: { label: "Brouillon", tone: "gray" },
  submitted: { label: "Soumis", tone: "amber" },
  approved: { label: "Approuvé", tone: "green" },
  rejected: { label: "Rejeté", tone: "red" },
};

export const HEALTH: Record<string, { label: string; tone: Tone }> = {
  on_track: { label: "Sous contrôle", tone: "green" },
  at_risk: { label: "À surveiller", tone: "amber" },
  off_track: { label: "En dérive", tone: "red" },
};

export const MILESTONE_STATUS: Record<string, { label: string; tone: Tone }> = {
  pending: { label: "En attente", tone: "gray" },
  ready: { label: "Prêt à facturer", tone: "amber" },
  invoiced: { label: "Facturé", tone: "green" },
};

export const BILLING_METHOD: Record<string, string> = {
  time_materials: "Régie (temps passé)",
  fixed_price: "Forfait (jalons)",
};

export const BUDGET_CATEGORY: Record<string, string> = {
  labor: "Main-d'œuvre",
  expense: "Frais",
  material: "Matériel",
  subcontract: "Sous-traitance",
};

export const PAYMENT_METHOD: Record<string, string> = {
  transfer: "Virement",
  check: "Chèque",
  cash: "Espèces",
  card: "Carte",
  bill: "Traite",
};

export const ROLES: Record<string, string> = {
  admin: "Administrateur",
  manager: "Chef de projet",
  accountant: "Comptable",
  hr: "Ressources humaines",
  employee: "Collaborateur",
};

export const MONTHS_FR = [
  "Janvier", "Février", "Mars", "Avril", "Mai", "Juin",
  "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre",
];

export const KIND_TO_TYPE = {
  devis: "quote",
  sorties: "exit",
  livraisons: "delivery",
  factures: "invoice",
  honoraires: "fee_note",
  avoirs: "credit_note",
  entrees: "receipt",
} as const;
export const TYPE_TO_KIND = {
  quote: "devis",
  exit: "sorties",
  delivery: "livraisons",
  invoice: "factures",
  fee_note: "honoraires",
  credit_note: "avoirs",
  receipt: "entrees",
} as const;
export const TYPE_LABEL = {
  quote: "Devis",
  exit: "Bon de sortie",
  delivery: "Bon de livraison",
  invoice: "Facture",
  fee_note: "Note d'honoraires",
  credit_note: "Avoir",
  receipt: "Bon d'entrée",
} as const;
export const KIND_TITLE = {
  devis: "Devis",
  sorties: "Bons de sortie",
  livraisons: "Bons de livraison",
  factures: "Factures",
  honoraires: "Notes d'honoraires",
  avoirs: "Avoirs",
  entrees: "Bons d'entrée",
} as const;

export const LEAVE_KIND: Record<string, string> = {
  annual: "Congé annuel",
  sick: "Maladie",
  unpaid: "Sans solde",
  exceptional: "Exceptionnel",
  maternity: "Maternité",
};
export const LEAVE_STATUS: Record<string, { label: string; tone: Tone }> = {
  pending: { label: "En attente", tone: "amber" },
  approved: { label: "Approuvé", tone: "green" },
  rejected: { label: "Refusé", tone: "red" },
};
export const STAGE: Record<string, { label: string; tone: Tone }> = {
  qualify: { label: "Qualification", tone: "gray" },
  develop: { label: "Développement", tone: "blue" },
  propose: { label: "Proposition", tone: "amber" },
  won: { label: "Gagnée", tone: "green" },
  lost: { label: "Perdue", tone: "red" },
};
export const PQUOTE_STATUS: Record<string, { label: string; tone: Tone }> = {
  draft: { label: "Brouillon", tone: "gray" },
  active: { label: "Actif", tone: "blue" },
  won: { label: "Gagné", tone: "green" },
  lost: { label: "Perdu", tone: "red" },
};
export const ACTUAL_TYPE: Record<string, { label: string; tone: Tone }> = {
  cost: { label: "Coût", tone: "amber" },
  unbilled_sales: { label: "Vente non facturée", tone: "blue" },
  billed_sales: { label: "Vente facturée", tone: "green" },
};
export const ACTUAL_CLASS: Record<string, string> = {
  time: "Temps",
  expense: "Dépense",
  milestone: "Jalon",
  payroll_adjustment: "Ajustement paie",
};
export const MOVEMENT_KIND: Record<string, string> = {
  receipt: "Bon d'entrée",
  delivery: "Bon de livraison",
  exit: "Bon de sortie",
  invoice: "Facture",
  credit: "Avoir",
  inventory: "Inventaire",
};
export const PAY_MODE: Record<string, string> = { transfer: "Virement", cash: "Espèces", check: "Chèque" };

export type Tone = "gray" | "blue" | "green" | "amber" | "red";

export function fmtDate(iso?: string | null): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}
