# Mizan ERP — ميزان

**ERP SaaS tunisien** qui réunit **facturation**, **paie** et **gestion de projets** (inspiré de Dynamics 365 Project Operations), avec les règles fiscales et sociales tunisiennes en vigueur (Loi de finances 2026).

> En ligne : https://mizan-erp-ashy.vercel.app — démo : `demo@mizan.tn` / `Demo2026!` (chef de projet : `manager@mizan.tn` / `Demo2026!`)

---

## Trois applications indépendantes, synchronisées

Après connexion, l'utilisateur choisit son application dans le **lanceur** (`/apps`). Chaque application a son propre menu, ses couleurs et peut être activée ou désactivée par l'administrateur ; elles partagent la même société, les mêmes utilisateurs et sont reliées par **9 liens de synchronisation** paramétrables (`/synchronisation`).

### Mizan Facture (`/facture`) — menus de Facture Tunisie
- **Accueil** : tableau de bord (CA, encaissements, créances, TVA à payer, valeur du stock, retards, top clients), historique des mises à jour.
- **Données** : fiche d'entreprise et logo, mise en page des documents (couleur, QR, montant en lettres, RIB, pied de page), paramètres fiscaux et préfixes, TVA active (19/13/7/0), unités, numéros initiaux, compteur de documents (quota), clôture / réouverture de l'année commerciale.
- **Catalogue** : catégories, produits et services (prix d'achat, stock minimum, code-barres, FODEC).
- **Achat** : fournisseurs, bons d'entrée (entrée en stock au CMUP, TVA déductible), certificats de retenue à la source (manuels ou générés depuis un bon d'entrée).
- **Vente** : clients, devis (→ BL ou facture), bons de sortie, bons de livraison (sortie de stock, facturation groupée de plusieurs BL), factures, notes d'honoraires (RS sur honoraires), avoirs, journal de vente ventilé par taux de TVA (export CSV), règlements (chèques/traites à échéance, banque).
- **Stock** : état du stock valorisé, mouvements, inventaires avec écarts.
- **Mon compte** : abonnement (offre gratuite, quotas), utilisateurs.

### Mizan Paie (`/paie`) — menus de Paie Tunisie (règles 2026)
- **Données** : fiche employeur, salariés (contrat, situation familiale, mode de paiement, solde de congé), primes et indemnités, avantages en nature, paramètres de paie (CNSS 9,68/17,07 %, AT, TFP, FOPROLOS, CSS, acquisition des congés).
- **Paie** : calcul mensuel (IRPP barème LF 2025, frais pro 10 % plafonnés, déductions familiales, CSS 0,5 % en 2026), variables (absences, heures sup., primes, avances), journal de paie, journal avancé par rubrique, virements bancaires (ordre imprimable + CSV), état de caisse, simulateur brut ↔ net.
- **CNSS** : état trimestriel, bordereau de déclaration, fichier de télédéclaration.
- **Documents** : état de congé (demandes, approbations, soldes), certificats de retenue d'impôt, export des salariés, déclaration d'employeur (Annexe I) et fichiers DGI `ANXEMP_1_AA_1` (399 car.) et `DECEMP_AA` (38 car.).
- **Mon compte** : identification (matricule fiscal décomposé, contrôles avant déclaration), abonnement, utilisateurs.

### Mizan Projets (`/projets`) — fonctionnalités de Dynamics 365 Project Operations
- **Ventes** : opportunités et pipeline pondéré, devis projet (lignes régie/forfait, estimations par rôle, coût, marge), devis gagné → **contrat**, projets, budget, jalons 30/70 et demandes de ressources créés automatiquement.
- **Projets** : cycle de vie, planification WBS avec prédécesseurs et **diagramme de Gantt**, budget prévisionnel vs réel, EVM (CPI, SPI, EAC), santé du projet, rentabilité (export CSV Power BI / Excel).
- **Ressources** : rôles, compétences (niveaux 1–5), capacité, demandes de ressources avec recherche par score (rôle + compétence + disponibilité), réservations, planning d'occupation (heatmap).
- **Temps & dépenses** : feuille de temps hebdomadaire, dépenses par catégorie (majoration, refacturable, remboursable sur la paie), approbations.
- **Finance** : listes de prix coût/vente par rôle, catégories de dépenses, **réels** (coût, vente non facturée, vente facturée — comme le journal de Project Operations), propositions de facture envoyées dans Mizan Facture.

### Synchronisation entre les applications
| Lien | De → vers | Effet |
|---|---|---|
| Clients partagés | Facture → Projets | un seul fichier clients |
| Salariés = ressources | Paie → Projets | les salariés actifs sont réservables |
| Coût horaire réel | Paie → Projets | coût employeur du dernier bulletin validé ÷ heures mensuelles |
| Coût réel de la paie | Paie → Projets | écart coût réel − standard imputé aux projets au prorata des heures |
| Factures projet | Projets → Facture | propositions de facture créées en brouillon |
| Ventes facturées | Facture → Projets | facture validée : extourne du non facturé, vente facturée (avoir : négatif) |
| Heures supplémentaires | Projets → Paie | heures approuvées au-delà de l'horaire mensuel |
| Notes de frais | Projets → Paie | remboursement non imposable sur le bulletin |
| Congés sans solde | RH → Paie | jours d'absence pré-remplis |

Le lanceur et la page **Alertes** signalent ce qui demande une action : factures en retard, BL non facturés, stock bas, fins de CDD, congés à valider, paie non validée, approbations, demandes de ressources ouvertes, non facturé ancien, projets en dérive.

## Architecture

```
Next.js 16 (App Router, Server Components, Server Actions) + TypeScript
├── src/lib/tax/invoice.ts       Moteur fiscal facturation (pur, testé)
├── src/lib/tax/payroll.ts       Moteur de paie tunisien (pur, testé)
├── src/lib/project/…            Indicateurs projet / EVM (pur, testé)
├── src/server/*.ts              Services métier (règles, workflows, RBAC, multi-tenant)
├── src/db/schema.ts             Schéma Drizzle ORM (PostgreSQL)
├── src/app/apps                 Lanceur des 3 applications, alertes, synchronisation
├── src/app/facture|paie|projets Les 3 applications (une mise en page et un menu chacune)
├── src/app/api/export           Exports CSV et fichiers de télédéclaration (CNSS, DGI)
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
npm test             # 205 tests unitaires et d'intégration (Vitest + PGlite)
npm run test:e2e     # 17 scénarios de bout en bout (Playwright, navigateur réel) — dont la visite de toutes les pages des 3 applications
```

Scénarios couverts : barème IRPP et taux effectifs, cas de référence PwC (2 000 TND → net 1 544,727 TND), CSS 2026/2027, CNSS, déductions familiales, absences, heures sup, primes, simulateur inverse ; TVA multi-taux, FODEC, timbre, retenues, arrondis au millime, montant en lettres ; cycle devis → facture → règlement → avoir, numérotation, plafonds, droits d'accès, isolation multi-sociétés ; paie mensuelle, validation, déclarations CNSS/IRPP ; projets en régie et au forfait, workflow d'approbation, facturation, EVM, clôture ; tableau de bord ; parcours UI complets.

## Déploiement (gratuit)

1. **Neon** : créer un projet PostgreSQL (région Europe) → copier la chaîne de connexion.
2. **Vercel** : importer le dépôt GitHub, ajouter les variables :
   - `DATABASE_URL` = chaîne Neon (`postgresql://…?sslmode=require`)
   - `AUTH_SECRET` (optionnel) : sinon un secret aléatoire est généré au premier démarrage et stocké en base
   - `SEED_DEMO` = `false` pour ne pas créer le compte de démo (optionnel)
3. Le build (`vercel-build`) applique les migrations, crée ou met à jour la démo (versionnée), puis construit l'application.

## Avertissement

Les taux légaux sont paramétrables et à jour de la LF 2026 à la date de publication ; faites valider vos paramètres par votre expert-comptable. L'envoi des factures électroniques via **TTN (El Fatoora)** nécessite une signature électronique et un raccordement agréé, non inclus dans cette version.

## Licence

MIT
