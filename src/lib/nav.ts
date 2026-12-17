/** Menus des trois applications (structure inspirée de Facture Tunisie, Paie Tunisie et Project Operations). */

export type AppKey = "facture" | "paie" | "projets";

export interface NavItem {
  href: string;
  label: string;
  icon: string;
}
export interface NavSection {
  title: string;
  items: NavItem[];
}

export const APPS: Record<AppKey, { name: string; tagline: string; color: string; accent: string; home: string }> = {
  facture: { name: "Mizan Facture", tagline: "Votre facturation en ligne", color: "#1e4f8f", accent: "#c8102e", home: "/facture" },
  paie: { name: "Mizan Paie", tagline: "Votre fiche de paie en ligne", color: "#7a1f3d", accent: "#1e4f8f", home: "/paie" },
  projets: { name: "Mizan Projets", tagline: "Project Operations", color: "#1f635b", accent: "#e99a1c", home: "/projets" },
};

const account = (app: AppKey): NavSection => ({
  title: "Mon compte",
  items: [
    ...(app === "paie" ? [{ href: "/paie/identification", label: "Identification", icon: "IdCard" }] : []),
    { href: `/${app}/abonnement`, label: "Abonnement", icon: "BadgeCheck" },
    { href: `/${app}/utilisateurs`, label: "Utilisateurs", icon: "Users" },
  ],
});

export const NAV: Record<AppKey, NavSection[]> = {
  facture: [
    {
      title: "Accueil",
      items: [
        { href: "/facture", label: "Tableau de bord", icon: "LineChart" },
        { href: "/facture/historique", label: "Historique des mises à jour", icon: "Newspaper" },
      ],
    },
    {
      title: "Données",
      items: [
        { href: "/facture/entreprise", label: "Fiche d'entreprise", icon: "Building2" },
        { href: "/facture/mise-en-page", label: "Mise en page", icon: "LayoutTemplate" },
        { href: "/facture/parametres", label: "Paramètres", icon: "Settings2" },
        { href: "/facture/tva", label: "TVA", icon: "Percent" },
        { href: "/facture/unites", label: "Unités", icon: "Ruler" },
        { href: "/facture/numeros", label: "Numéros initiaux des documents", icon: "ListOrdered" },
        { href: "/facture/compteur", label: "Compteur des documents", icon: "Gauge" },
        { href: "/facture/cloture", label: "Clore l'année commerciale", icon: "CalendarCheck" },
      ],
    },
    {
      title: "Catalogue",
      items: [
        { href: "/facture/categories", label: "Catégories de produit", icon: "FolderTree" },
        { href: "/facture/produits", label: "Produits", icon: "Package" },
      ],
    },
    {
      title: "Achat",
      items: [
        { href: "/facture/fournisseurs", label: "Fournisseurs", icon: "Truck" },
        { href: "/facture/entrees", label: "Bons d'entrée", icon: "PackagePlus" },
        { href: "/facture/certificats", label: "Certificats de retenue manuels", icon: "FileBadge" },
      ],
    },
    {
      title: "Vente",
      items: [
        { href: "/facture/clients", label: "Clients", icon: "Users" },
        { href: "/facture/devis", label: "Devis", icon: "FileText" },
        { href: "/facture/sorties", label: "Bons de sortie", icon: "PackageMinus" },
        { href: "/facture/livraisons", label: "Bons de livraison", icon: "FileOutput" },
        { href: "/facture/factures", label: "Factures", icon: "FileCheck2" },
        { href: "/facture/honoraires", label: "Notes d'honoraires", icon: "FileSignature" },
        { href: "/facture/avoirs", label: "Avoirs", icon: "FileMinus2" },
        { href: "/facture/journal", label: "Journal de vente", icon: "BookOpen" },
        { href: "/facture/reglements", label: "Règlements", icon: "HandCoins" },
      ],
    },
    {
      title: "Stock",
      items: [
        { href: "/facture/inventaires", label: "Inventaires", icon: "ClipboardList" },
        { href: "/facture/stock", label: "Stock", icon: "Warehouse" },
      ],
    },
    account("facture"),
  ],
  paie: [
    {
      title: "Accueil",
      items: [
        { href: "/paie", label: "Tableau de bord", icon: "LineChart" },
        { href: "/paie/historique", label: "Historique des mises à jour", icon: "Newspaper" },
      ],
    },
    {
      title: "Données",
      items: [
        { href: "/paie/entreprise", label: "Fiche d'entreprise", icon: "Building2" },
        { href: "/paie/salaries", label: "Salariés", icon: "Users" },
        { href: "/paie/primes", label: "Primes", icon: "Award" },
        { href: "/paie/avantages", label: "Avantages en nature", icon: "Car" },
        { href: "/paie/parametres", label: "Paramètres de paie", icon: "SlidersHorizontal" },
      ],
    },
    {
      title: "Paie",
      items: [
        { href: "/paie/calcul", label: "Calcul de la paie", icon: "Calculator" },
        { href: "/paie/journal", label: "Journal de paie", icon: "BookOpen" },
        { href: "/paie/journal-avance", label: "Journal de paie avancé", icon: "BookOpenCheck" },
        { href: "/paie/virements", label: "Virements bancaires", icon: "ArrowLeftRight" },
        { href: "/paie/caisse", label: "État de caisse", icon: "Wallet" },
        { href: "/paie/simulateur", label: "Simulateur brut ↔ net", icon: "Sigma" },
      ],
    },
    {
      title: "CNSS",
      items: [
        { href: "/paie/cnss", label: "État CNSS", icon: "FileSpreadsheet" },
        { href: "/paie/cnss/declaration", label: "Déclaration CNSS", icon: "Landmark" },
        { href: "/paie/cnss/fichier", label: "Déclaration CNSS sur fichier", icon: "HardDriveDownload" },
      ],
    },
    {
      title: "Documents",
      items: [
        { href: "/paie/conges", label: "État de congé", icon: "CalendarDays" },
        { href: "/paie/certificats", label: "Certificats de retenue", icon: "FileBadge" },
        { href: "/paie/export", label: "Export des salariés", icon: "FileDown" },
        { href: "/paie/declaration-employeur", label: "Déclaration d'employeur", icon: "FileStack" },
        { href: "/paie/declaration-employeur/fichier", label: "Déclaration d'employeur sur fichier", icon: "HardDriveDownload" },
      ],
    },
    account("paie"),
  ],
  projets: [
    {
      title: "Accueil",
      items: [{ href: "/projets", label: "Tableau de bord", icon: "LineChart" }],
    },
    {
      title: "Ventes",
      items: [
        { href: "/projets/opportunites", label: "Opportunités", icon: "Target" },
        { href: "/projets/devis", label: "Devis projet", icon: "FileText" },
        { href: "/projets/contrats", label: "Contrats projet", icon: "FileSignature" },
      ],
    },
    {
      title: "Projets",
      items: [
        { href: "/projets/projets", label: "Projets", icon: "Briefcase" },
        { href: "/projets/rentabilite", label: "Rentabilité", icon: "TrendingUp" },
      ],
    },
    {
      title: "Ressources",
      items: [
        { href: "/projets/ressources", label: "Ressources", icon: "UsersRound" },
        { href: "/projets/ressources/demandes", label: "Demandes de ressources", icon: "UserSearch" },
        { href: "/projets/ressources/planning", label: "Planning & occupation", icon: "CalendarRange" },
        { href: "/projets/roles", label: "Rôles", icon: "BadgeCheck" },
        { href: "/projets/competences", label: "Compétences", icon: "Sparkles" },
      ],
    },
    {
      title: "Temps & dépenses",
      items: [
        { href: "/projets/temps", label: "Feuille de temps", icon: "Clock" },
        { href: "/projets/depenses", label: "Dépenses", icon: "Receipt" },
        { href: "/projets/approbations", label: "Approbations", icon: "CheckCheck" },
      ],
    },
    {
      title: "Finance",
      items: [
        { href: "/projets/tarifs", label: "Listes de prix", icon: "Tags" },
        { href: "/projets/categories-depenses", label: "Catégories de dépenses", icon: "FolderTree" },
        { href: "/projets/facturation", label: "Facturation projet", icon: "FileCheck2" },
        { href: "/projets/reels", label: "Réels (comptabilisation)", icon: "BookOpen" },
      ],
    },
    account("projets"),
  ],
};
