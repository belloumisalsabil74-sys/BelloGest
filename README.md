# BelloGes v0.1 — gestion commerciale hors ligne

PWA en JavaScript pur (aucun framework, aucune dépendance, aucun serveur de données).
Même principe que GestPro : vos données restent dans un dossier que vous choisissez.

## Lancer
Rien à installer : double-cliquez sur index.html (s'ouvre dans Chrome ou Edge). Les données et le choix de dossier fonctionnent directement.

Pour une vraie installation comme une application (icône, fenêtre à part, mises à jour pour tous les postes) :
déposez le dossier sur un hébergement statique gratuit (GitHub Pages, Netlify, Cloudflare Pages), ouvrez l'adresse
dans Chrome/Edge et cliquez « Installer » dans la barre d'adresse. Windows, macOS, Linux, ChromeOS et Android.
Sur iPhone/iPad (Safari), le mode « Ce navigateur » fonctionne, pas le mode dossier.

## Fichiers
- index.html : page + styles (écran et impression A4)
- app.js : toute l'application
- sw.js : service worker (fonctionne hors ligne après la première visite)
- manifest.webmanifest, icon.svg : installation comme une app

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
- Deux postes qui valident une facture exactement en même temps peuvent obtenir le même numéro : l'app l'affiche en rouge.
- Les numéros sont attribués par année et par préfixe.

## Prochaines étapes proposées
1. Commandes clients (voir GAP.md pour la liste complète comparée à la référence)
3. Stock multi-dépôts, mouvements, inventaires, CMUP
4. Trésorerie : caisses, banques, chèques et traites
5. Facture électronique TEIF (El Fatoora), comptabilité, paie CNSS/IRPP
6. Import Excel, modèles d'impression personnalisables, licence signée Ed25519
