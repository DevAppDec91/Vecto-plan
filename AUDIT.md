# Audit du code de Vecto Plans — version 2.6.0 (22/12/2026)

Relecture de l'application (≈ 11 000 lignes : processus principal, mise à jour, base de zonage, modules partagés, interface),
avec les tests automatiques (npm test, ui_smoke, ui_zonage, tests Windows de la CI).

## Erreurs corrigées

| # | Gravité | Problème | Correction |
|---|---------|----------|------------|
| 1 | Haute | **Dupliquer un équipement** (Ctrl+D) copiait son numéro et son identifiant de base : deux équipements identiques, le second écrasait le premier à l'enregistrement dans la base. | Numéro et repère suivants, lien à la base retiré ; une seule annulation. |
| 2 | Moyenne | Dupliquer un **point repéré** lui retirait son nom : étiquette vide. | Nom suivant du calque (RG1-n, F1-n…). |
| 3 | Moyenne | Dupliquer une **pièce** gardait son identifiant de pièce (deux pièces liées à la même ligne du tableau). | Nouvel identifiant, libellé « (copie) ». |
| 4 | Moyenne | **Mise à jour par zip** : un zip de la même version ou plus ancien était installé sans avertissement. | Message « pas plus récente » et confirmation avant installation. |
| 5 | Moyenne | Mise à jour : avec un plan modifié, la question « enregistrer ? » remplaçait la fenêtre de configuration (deux fenêtres modales), qui restait bloquée. | Questions sans seconde fenêtre modale ; proposition d'enregistrer le plan avant le redémarrage. |
| 6 | Faible | Mise à jour : écouteur de progression ajouté à chaque ouverture de l'onglet ; messages d'erreur avec le préfixe technique « Error invoking remote method ». | Un seul écouteur ; messages nettoyés partout. |
| 7 | Faible | Recherche GitHub limitée aux 40 dernières releases du dépôt (partagé avec d'autres applications). | 100 releases. |
| 8 | Faible | **F1** sélectionnait l'outil Sélection au lieu d'ouvrir l'aide. | F1 = aide à la page de l'outil en cours. |
| 9 | Faible | Mise à jour : un zip choisi mais pas installé (même version, abandon) laissait une copie d'app.asar (≈ 45 Mo) dans le dossier de données. | Fichiers préparés et non installés supprimés au démarrage. |
| 10 | Faible | Erreur « RenderingCancelledException » dans la console quand la fenêtre d'import se fermait pendant l'aperçu. | Ignorée (annulation normale). |

## Ergonomie ajoutée

- **Clic droit : menu contextuel** sur un objet (fiche, nom, texte, nœuds selon l'objet, renommer, propriétés, dupliquer, supprimer, rotations, miroirs, ordre, déplacer vers un calque, sélectionner le calque, séparer, combiner, centrer, exporter la sélection) ou sur le vide (annuler, rétablir, tout sélectionner, placer un point / équipement / texte ici, zooms), avec **chaque raccourci affiché** et tous les outils avec leur lettre. Aussi touche Menu ou Maj+F10.
- **Clic gauche** : Alt+clic = objet du dessous (clics successifs), Ctrl+clic = ajouter / retirer, double-clic sur un pictogramme = propriétés ; liste complète dans l'aide « Souris et raccourcis ».
- **Aide** : fichier Windows `VectoPlans.chm` (F1, sommaire, index, recherche plein texte) et la même aide dans l'application (bouton ❓) ; 14 rubriques, 6 tutoriels illustrés par des captures de l'application.

## Mise à jour par fichier zip : vérification

- Relecture du mécanisme : lecture du zip (méthodes stockée / deflate, séparateurs `\` des zips Windows), contrôle d'app.asar, du nom, du moteur Electron et de l'empreinte SHA-256, script d'installation invisible avec copie de secours, relance, retour automatique si la nouvelle version ne démarre pas.
- Nouveau **test de bout en bout sur Windows** (CI, après chaque compilation) : le zip publié est relu et contrôlé ; une copie de l'application réelle installe un zip « version suivante » (même format que la release), se ferme, est mise à jour, relancée, écrit son marqueur de démarrage, garde `app.asar.bak` et ne se réinstalle pas en boucle ; le `.chm` est relu par `hh.exe`.
- Tests ajoutés : zip au format Windows PowerShell 5, même version signalée ; dans l'interface : zip de même version, zip modifié (SHA-256 différent) refusé, zip plus récent prêt à installer.

## Points à surveiller (non bloquants)

- L'image d'un équipement ajoutée au catalogue est enregistrée dans la base partagée : PDF Room Vectorizer, qui lit la même base, affichera un disque de couleur à la place.
- Le calque choisi pour chaque type d'équipement est un réglage du poste (pas de la base partagée).
- Le panneau Calques déplié liste 400 éléments au plus par calque (calque « Locaux » de plusieurs milliers de tracés) ; au-delà, sélectionner sur le plan.
- Renuméroter les équipements remplace les noms personnalisés par les repères automatiques.
- Le fichier `src/main/main.js` contient un crochet de test (`VECTO_TEST_MAJ_ZIP`) utilisé uniquement par la CI ; sans cette variable d'environnement il n'a aucun effet.
