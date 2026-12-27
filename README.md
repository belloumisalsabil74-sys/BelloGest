# BelloGes v0.5 — gestion commerciale hors ligne

PWA en JavaScript pur (aucun framework, aucune dépendance, aucun serveur de données).
Même principe que GestPro : vos données restent dans un dossier que vous choisissez.

## Lancer
Rien à installer : ouvrez l'adresse du site dans Chrome ou Edge, ou double-cliquez sur index.html (ou app.html) dans le dossier
téléchargé. En double-clic (file://), le chargeur ouvre directement app.html : pas de mise à jour automatique ni de service worker
dans ce mode, mais les données, le choix de dossier et la licence fonctionnent.

Pour une vraie installation comme une application (icône, fenêtre à part, mises à jour pour tous les postes) :
déposez le dossier sur un hébergement statique gratuit (GitHub Pages, Netlify, Cloudflare Pages), ouvrez l'adresse
dans Chrome/Edge et cliquez « Installer » dans la barre d'adresse. Windows, macOS, Linux, ChromeOS et Android.
Sur iPhone/iPad (Safari), le mode « Ce navigateur » fonctionne, pas le mode dossier.

## Fichiers
Site publié (contenu de `dist/` et du zip) :
- index.html : chargeur (démarre la dernière version gardée, cherche les mises à jour signées)
- app.html : toute l'application en un seul fichier (CSS, JS minifié, icône intégrés)
- release.json : version, SHA-256 et signature Ed25519 de app.html
- sw.js : service worker (tout fonctionne hors ligne après la première visite)
- manifest.webmanifest, icon.svg : installation comme une app

Sources (non publiées) : app.js (l'application), app-src.html (page + styles, ouvre app.js directement pour développer),
build/build.py (construit dist/). Outils vendeur dans `<projet>/.deploy/` (jamais publiés).

## Distribution (v0.5)
### Publier une nouvelle version
1. Modifier app.js et incrémenter `APP_VERSION` (ex. '0.5.1'). Une version déjà publiée ne peut pas être republiée.
2. `python3 belloges/build/build.py --notes "ce qui change" --zip` → `belloges/dist/` (+ zip). Le script minifie (esbuild,
   sinon terser), intègre tout dans app.html, calcule le SHA-256 et le signe avec la clé privée du vendeur.
3. Supabase (tous les postes en ligne reçoivent la version au prochain démarrage) :
   `SUPABASE_SECRET='sb_secret_…' python3 .deploy/publish_release.py` (vérifie empreinte + signature avant l'envoi ;
   `--dry-run` pour tester, `--draft` pour envoyer sans publier, `--set-published 0.5.1 false` pour retirer une version).
4. GitHub Pages (repli pour les nouveaux postes et si Supabase est injoignable) : copier le contenu de `dist/` à la racine du
   dépôt (supprimer l'ancien app.js), commit, push. Incrémenter `CACHE` dans sw.js à chaque changement du chargeur ou de sw.js.

Comportement du chargeur : démarrage immédiat sur la version gardée dans IndexedDB (base `belloges-loader`, distincte des
données) ; en arrière-plan, lecture de la dernière version publiée du canal `stable` et de release.json ; la plus récente est
téléchargée, vérifiée (SHA-256 du HTML = valeur annoncée, et signature Ed25519 de cette valeur avec la clé publique intégrée),
gardée pour le prochain démarrage, puis la bannière « Nouvelle version x disponible — Recharger » s'affiche. Jamais de
changement en cours de session. Une version refusée est ignorée (message dans la console). Le repli app.html ne fait jamais
revenir à une version plus ancienne ; pour revenir en arrière volontairement, retirer la version fautive
(`--set-published X false`) : la dernière publiée sur Supabase redevient la référence. Le plus simple reste de publier un
correctif avec un numéro supérieur.

### Table Supabase
```sql
create table if not exists public.releases (
  id         bigint generated always as identity primary key,
  version    text not null unique,
  channel    text not null default 'stable',
  html       text not null,
  sha256     text not null,
  sig        text not null,          -- base64, Ed25519 de la chaîne hexadécimale sha256
  notes      text,
  published  boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.releases enable row level security;
drop policy if exists "releases: lecture des versions publiées" on public.releases;
create policy "releases: lecture des versions publiées" on public.releases
  for select to anon, authenticated using (published);
grant select on public.releases to anon, authenticated;
create index if not exists releases_channel_created on public.releases (channel, created_at desc) where published;
```
Aucune politique insert/update/delete : seule la clé secrète (publish_release.py) écrit. La clé publiable intégrée au chargeur
ne permet que de lire les versions publiées.

### Émettre une licence
- En ligne de commande : `python3 .deploy/licence.py --societe "Client SARL" --mf 1234567A --postes 2 [--expire 2027-12-31]`
  (sans `--expire` = licence à vie ; sans `--mf` = non liée à un matricule). Vérifier : `--verify <clé>`.
- Sans Python : ouvrir `.deploy/generateur-licence.html` (hors ligne) dans Chrome/Edge, coller la clé privée
  (`.deploy/licence_private.pkcs8.b64`), remplir, « Générer la clé ». La page indique si la clé privée correspond à BelloGes.
- Le client colle la clé dans Paramètres › Licence (administrateur). Elle est enregistrée dans le journal (événement
  `licence.set`) : tous les postes du dossier la voient.
- Clé = base64url(JSON) + '.' + base64url(signature Ed25519 du JSON). Payload :
  `{v:1, id, societe, mf|null, postes, emis, expire|null}`.

### Règles de licence dans l'app
- Sans licence valide (ou licence expirée) : essai de 20 factures de vente validées (toutes postes confondus). La 21e validation
  est bloquée avec un lien vers Paramètres › Licence. Tout le reste fonctionne ; rien n'est verrouillé (lecture, impression, export).
- MF : si la licence porte un MF, il doit correspondre au MF de la société (7 chiffres + lettre).
- Postes : nombre de postes distincts ayant écrit dans le journal, classés par date de leur premier événement. Au-delà du nombre
  autorisé : bandeau d'avertissement partout ; les postes en surnombre (les derniers arrivés) ne peuvent pas valider de factures.
- L'écran Licence affiche le statut, les postes et l'ID du poste à communiquer au vendeur.

### Sécurité
- La clé privée Ed25519 (`.deploy/licence_private.pem`, `.pkcs8.b64`, chmod 600) ne doit jamais être publiée, commitée ni envoyée :
  elle signe les licences ET les versions. build.py refuse de construire si elle apparaît dans dist/. Faites-en une copie hors ligne
  (clé USB) : la perdre empêche d'émettre des licences et de publier des versions acceptées par les postes existants.
- Seule la clé publique est intégrée (app.js, index.html, générateur). Une version modifiée sur Supabase ou en transit est refusée.
- La licence est un contrôle hors ligne côté navigateur : un utilisateur technique peut modifier sa copie locale du code. C'est le
  même compromis que les logiciels comparables ; la signature empêche de fabriquer des clés, pas de patcher le programme.
- `SUPABASE_SECRET` : seulement en variable d'environnement sur le poste du vendeur.

## Architecture des données
- Chaque action = un événement {id, d (poste), s (n° de séquence), t (date ISO), u (utilisateur), type, p (données)}.
- Mode dossier (File System Access API, Chrome/Edge) : chaque poste écrit dans `BelloGes/journal/<poste>.jsonl`
  (ajout en fin de fichier uniquement). Les autres postes relisent toutes les 4 s et fusionnent.
  Avec Google Drive pour ordinateur, plusieurs postes partagent le même dossier sans serveur.
- Mode navigateur : mêmes événements dans IndexedDB (un seul poste).
- L'état affiché = rejeu de tous les événements triés par date (fonction `replay`).
- Le journal d'audit est simplement la liste des événements.
- Sauvegarde : export JSON de tous les événements ; la restauration fusionne sans doublon.

## Fonctions
### v0.5
- **Licence** signée Ed25519 vérifiée hors ligne (Paramètres › Licence, menu Administration › Licence), essai de 20 factures,
  nombre de postes, MF, expiration ; pastille « Essai x/20 » et bandeau en cas de dépassement de postes. Nouvel événement `licence.set`.
- **Distribution** : app.html en un fichier + chargeur avec mises à jour signées depuis Supabase, repli GitHub Pages, hors ligne.
- Version affichée (`APP_VERSION`) dans le menu, l'aide (F1), Paramètres et l'écran Licence.

### v0.4
- **Numérotation par poste** (Paramètres > Numérotation) : format à jetons par type de document — {P} préfixe, {S} série du poste,
  {AAAA}/{AA} année, {MM} mois, {N} compteur — nombre de chiffres, remise à zéro (année / mois / jamais), n° de départ (pour
  continuer la numérotation d'un autre logiciel), aperçu du prochain numéro. Format par défaut `{P}-{S}-{AAAA}-{N}`
  (ex. FAC-A-2026-0001). Chaque poste reçoit une série unique (A, B, C…) à sa première validation, enregistrée par un
  événement `device.series` que tous les postes voient ; modifiable dans Paramètres > Données, postes et sauvegarde.
  Les documents déjà numérotés (FAC-2026-0001…) gardent leur numéro. L'alerte « Numéros en double » reste en filet de sécurité.
- **Règlements répartis sur plusieurs factures** : « + Règlement » depuis la fiche client/fournisseur, la liste des clients/
  fournisseurs ou la liste des règlements (Alt+R). Choix du tiers, factures ouvertes affichées de la plus ancienne à la plus
  récente, imputation automatique modifiable par facture, excédent conservé en avance sur le compte. Modes : espèces, chèque,
  virement, traite, carte, autre ; banque émettrice ; reçu (ou avis de règlement côté fournisseur) imprimable, numéroté
  REC-série-année-N. Côté fournisseur, une retenue à la source par facture imputée (proposée selon le seuil) : un certificat et
  une ligne TEJ par facture. Le règlement d'une seule facture depuis la facture fonctionne comme avant.
- **Commandes clients** (préfixe CMD) : devis → commande → BL / facture, sans mouvement de stock.
- **Échéance** sur les factures (auto = date + délai du tiers, modifiable), **référence client** sur les documents de vente ;
  colonnes Échéance, Reste et Paiement (Payée / Partielle / Impayée / Échue) dans les listes de factures.
- **Dupliquer** un document (nouveau brouillon) ; **annuler un document validé** (événement `doc.cancel` avec motif) : le numéro
  est conservé, le document est marqué « Annulé » (aussi à l'impression), le stock est remis (mouvement inverse visible), le solde
  n'est plus impacté, le document d'origine redevient transformable. Annulation refusée tant qu'un règlement ou un avoir validé y est lié.
- **Fiche tiers** : remise habituelle appliquée aux nouvelles lignes, réf. et validité de l'attestation d'exonération (imprimées),
  liste des règlements ; **archiver** clients, fournisseurs et articles (masqués des listes de choix, case « Afficher les archivés »).
- Nouveaux événements : `device.series`, `doc.cancel` ; `payment.add` accepte `allocs` (répartition). Les journaux v0.3 se
  rejouent à l'identique (règlement à facture unique `docId`, mêmes numéros de certificats TEJ).

### v0.3
Déclaration TEJ (Achats > Déclaration TEJ) : fichier XML des certificats de retenue à la source, schéma officiel
TEJDeclarationRS v1.0 (jibaya.tn), un fichier par mois de paiement, nommé MF-AAAA-MM-acte.xml, acte initial ou rectificatif.
Montants en millimes, codes d'opération TEJ par type de retenue (Paramètres > Retenues), contrôle avant export
(matricule fiscal 7 chiffres + lettre, e-mail, adresse, CIN/passeport avec date de naissance) qui bloque l'export
tant qu'une fiche est incomplète. Fiche fournisseur : type d'identifiant, catégorie PM/PP, résident, activité.
Certificats numérotés 0001/AAAA (même numéro sur le papier et dans le XML), impression groupée du mois.
Testé : le XML généré passe la validation XSD 1.1 sans erreur (le fichier officiel TEJISOPaysDevises.xsd contient une
balise en trop ligne 1580, corrigée localement pour le test seulement).
Note : MontantHT = TTC − TVA (le timbre éventuel reste dans le HT déclaré).

### v0.2
Bons de livraison (sortie de stock), facturation de plusieurs BL en une facture, avoirs clients (avec ou sans retour en stock),
achats : bons de commande, réceptions (entrée en stock), factures et avoirs fournisseurs, fournisseurs,
règlements fournisseurs avec retenue à la source (taux paramétrables) et certificat imprimable, mouvements de stock,
numérotation par type, menu mobile, raccourcis F4 (BL) et F6 (facture fournisseur).

### v0.1
Création société + administrateur (PIN haché SHA-256), multi-utilisateurs, clients, articles (FODEC, stock, code-barres),
devis, factures (brouillon → validation avec numéro définitif FAC-AAAA-0001, non modifiable ensuite),
devis → facture, lignes avec remise, TVA 19/13/7/0, remise globale, FODEC, droit de timbre, exonération,
montant en lettres, impression / PDF, règlements (espèces, chèque, virement, traite), solde clients,
tableau de bord, journal d'audit, export CSV, recherche Ctrl+K, raccourcis F2/F3/F8/F9/Ctrl+S/Ctrl+Entrée/Ctrl+P, FR/AR (RTL).

## Limites connues
- Vérification Ed25519 par WebCrypto : Chrome/Edge 137+, Firefox 129+, Safari 17+. Sur un navigateur plus ancien, l'écran Licence
  l'indique, une licence ne peut pas être vérifiée (l'essai reste actif) et le chargeur n'accepte que la version livrée à côté
  (vérifiée par SHA-256 seul), pas les versions Supabase.
- Un dossier v0.4 qui a déjà plus de 20 factures de vente validées passe directement en « essai terminé » : il faut une licence
  pour valider de nouvelles factures (les données restent accessibles).
- Les postes sont comptés d'après le journal : un poste qui n'a jamais rien enregistré n'est pas compté ; un poste retiré reste compté
  (son journal existe toujours).
- Pas encore de mention « version d'essai » imprimée sur les factures.
- Numérotation : deux postes qui n'ont jamais été synchronisés et qui valident pour la première fois au même moment peuvent
  réclamer la même série. Le premier dans le journal la garde, l'autre reçoit une nouvelle série à sa validation suivante ;
  ses premiers numéros peuvent être en double (l'app les affiche en rouge). Un format sans {S} réintroduit le risque de doublon.
- Passage de v0.3 à v0.4 : le format par défaut ajoute la série (FAC-2026-0005 puis FAC-A-2026-0001). Pour garder l'ancienne
  suite sur un poste unique, mettez le format `{P}-{AAAA}-{N}` dans Paramètres > Numérotation.
- Le n° de reçu est fixé à la création (un reçu supprimé laisse un trou). Le n° de certificat de retenue suit l'ordre des
  paiements de l'année (comme en v0.3) : supprimer un règlement avec retenue décale les numéros suivants.
- La retenue à la source se calcule sur le TTC total de la facture, au premier règlement qui la porte.
- Pas encore : retenue subie côté client, tarifs par client, caisses/banques et portefeuille de chèques (v0.6).

## Prochaines étapes proposées
1. Voir GAP.md pour la liste complète comparée à la référence
3. Stock multi-dépôts, mouvements, inventaires, CMUP
4. Trésorerie : caisses, banques, chèques et traites
5. Facture électronique TEIF (El Fatoora), comptabilité, paie CNSS/IRPP
6. Import Excel, modèles d'impression personnalisables, licence signée Ed25519
