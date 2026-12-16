# Mizan ERP — ميزان

**ERP SaaS tunisien** qui réunit **facturation**, **paie** et **gestion de projets** (inspiré de Dynamics 365 Project Operations), avec les règles fiscales et sociales tunisiennes en vigueur (Loi de finances 2026).

> Démo : `demo@mizan.tn` / `Demo2026!` (chef de projet : `manager@mizan.tn` / `Demo2026!`)

---

## Fonctionnalités

### 1. Ventes & facturation
- Clients (matricule fiscal contrôlé, client public, suspension de TVA), articles et services
- **Devis → facture → avoir** avec numérotation continue et sans trou (`FA-2026-00001`, `DV-…`, `AV-…`)
- TVA **19 / 13 / 7 / 0 %** par ligne avec récapitulatif par taux, **FODEC 1 %** (inclus dans l'assiette TVA)
- **Droit de timbre** paramétrable (1,000 TND ; 1,500 / 2,000 TND grandes surfaces — LF 2026)
- **Retenue à la source** (1 %, 1,5 %, 3 %…) au-delà du seuil de 1 000 TND et **retenue TVA 25 / 50 / 100 %** (organismes publics)
- Facture validée non modifiable → correction par **avoir** (plafonné au montant restant)
- Règlements partiels (virement, chèque, traite…), statut payé / partiel, factures en retard
- Impression A4 / PDF avec **montant en toutes lettres** (« Arrêtée la présente facture… ») et **QR code**
- Montants en dinars à **3 décimales** (millimes), arrondis au millime

### 2. Paie & RH (règles 2026)
| Élément | Valeur appliquée |
|---|---|
| CNSS salariale | **9,68 %** (9,18 % + 0,5 % perte d'emploi, LF 2025) |
| CNSS patronale | **17,07 %** + accident du travail (0,4 % à 4 %) |
| TFP / FOPROLOS | 2 % (1 % industrie) / 1 % |
| IRPP | **Barème LF 2025 à 8 tranches** : 0 / 15 / 25 / 30 / 33 / 36 / 38 / 40 % |
| Frais professionnels | 10 % plafonnés à 2 000 TND/an |
| Déductions | chef de famille 300 ; enfant 100 (4 max.) ; étudiant 1 000 ; handicapé 2 000 ; parent 5 % plaf. 150 |
| CSS | **0,5 %** en 2025-2026 (LF 2026 art. 87), **1 % à partir de 2027**, exonérée ≤ 5 000 TND |

- Fiche salarié (CIN, CNSS, RIB, situation familiale, primes fixes soumises/non soumises CNSS et IRPP)
- Paie mensuelle : absences (base 26 j), heures supplémentaires (125 %), primes ponctuelles, avances, retenues
- Validation → bulletins figés ; **bulletin de paie imprimable** avec détail du calcul IRPP annualisé
- **Déclaration trimestrielle CNSS**, **état annuel IRPP / CSS**, **ordre de virement** (CSV)
- **Simulateur brut ↔ net** (calcul inverse par dichotomie)
- Tous les taux sont **surchargeables par société** (Paramètres) pour suivre les futures lois de finances

### 3. Projets (inspiré de Project Operations)
- **Cycle de vie** : brouillon → en cours ⇄ suspendu → terminé → clôturé (contrôles : pas de clôture avec des temps en attente)
- **WBS** (tâches, heures prévues, avancement), équipe avec **taux de coût / de vente** par projet
- **Budget prévisionnel vs réel** par catégorie (main-d'œuvre, frais, matériel, sous-traitance)
- **Feuilles de temps et dépenses** avec workflow brouillon → soumis → approuvé / rejeté
- **Comptabilisation des coûts et revenus** : coût réel = temps approuvés × coût horaire + dépenses ; revenu reconnu en régie (temps facturables + refacturation majorée) ou au **forfait à l'avancement par les coûts**
- **Facturation** : en régie (génération automatique de la facture depuis les temps/dépenses non facturés) ou au **forfait par jalons**
- **Rentabilité et indicateurs** : en-cours non facturé (WIP), marge, taux facturable, **valeur acquise (PV, EV, CPI, SPI, EAC)**, santé du projet
- Tableau de bord + **exports CSV** compatibles Excel / **Power BI**

### Transverse
- Multi-sociétés (SaaS multi-tenant, isolation des données par société)
- Rôles : administrateur, chef de projet, comptable, RH, collaborateur
- Journal d'audit, endpoint de supervision `/api/health`

---

## Architecture

```
Next.js 16 (App Router, Server Components, Server Actions) + TypeScript
├── src/lib/tax/invoice.ts       Moteur fiscal facturation (pur, testé)
├── src/lib/tax/payroll.ts       Moteur de paie tunisien (pur, testé)
├── src/lib/project/…            Indicateurs projet / EVM (pur, testé)
├── src/server/*.ts              Services métier (règles, workflows, RBAC, multi-tenant)
├── src/db/schema.ts             Schéma Drizzle ORM (PostgreSQL)
├── src/app/                     Pages et Server Actions
└── tests/                       unit · integration (PGlite) · e2e (Playwright)
```

| Couche | Choix | Pourquoi |
|---|---|---|
| Base de données | **PostgreSQL – Neon** (offre gratuite permanente) | PostgreSQL complet, serverless, branches, pas d'expiration |
| Local / tests | **PGlite** (PostgreSQL en WebAssembly) | zéro installation, même moteur que la prod |
| ORM | Drizzle | typé, migrations SQL versionnées |
| Hébergement | **Vercel** (offre Hobby gratuite permanente) | natif Next.js, HTTPS, déploiement à chaque push |

---

## Démarrage local

```bash
npm install
npm run db:seed      # crée la base locale (.data/) et la démo
npm run dev          # http://localhost:3000
```

Sans `DATABASE_URL`, l'application utilise automatiquement PGlite (aucun serveur PostgreSQL requis).

## Tests

```bash
npm test             # 149 tests unitaires et d'intégration (Vitest + PGlite)
npm run test:e2e     # 10 scénarios de bout en bout (Playwright, navigateur réel)
```

Scénarios couverts : barème IRPP et taux effectifs, cas de référence PwC (2 000 TND → net 1 544,727 TND), CSS 2026/2027, CNSS, déductions familiales, absences, heures sup, primes, simulateur inverse ; TVA multi-taux, FODEC, timbre, retenues, arrondis au millime, montant en lettres ; cycle devis → facture → règlement → avoir, numérotation, plafonds, droits d'accès, isolation multi-sociétés ; paie mensuelle, validation, déclarations CNSS/IRPP ; projets en régie et au forfait, workflow d'approbation, facturation, EVM, clôture ; tableau de bord ; parcours UI complets.

## Déploiement (gratuit)

1. **Neon** : créer un projet PostgreSQL (région Europe) → copier la chaîne de connexion.
2. **Vercel** : importer le dépôt GitHub, ajouter les variables :
   - `DATABASE_URL` = chaîne Neon (`postgresql://…?sslmode=require`)
   - `AUTH_SECRET` (optionnel) : sinon un secret aléatoire est généré au premier démarrage et stocké en base
   - `SEED_DEMO` = `false` pour ne pas créer le compte de démo (optionnel)
3. Le build (`vercel-build`) applique les migrations puis construit l'application.

## Avertissement

Les taux légaux sont paramétrables et à jour de la LF 2026 à la date de publication ; faites valider vos paramètres par votre expert-comptable. L'envoi des factures électroniques via **TTN (El Fatoora)** nécessite une signature électronique et un raccordement agréé, non inclus dans cette version.

## Licence

MIT
