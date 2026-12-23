# Vecto Plans 2.6.1

Application Electron portable pour Windows : vectorisation de plans de locaux au format PDF, dessin et annotation (formes, courbes de Bézier, textes, miniatures), calques prédéfinis avec nommage automatique, tableau récapitulatif, export en SVG type Inkscape — et, depuis la 2.0, **toutes les fonctions de PDF Room Vectorizer V6.9** : tableau de zonage radioprotection, fiches Word, classeurs Excel, pièces, équipements numérotés et base réseau partagée.

## 2.6.1 : nouveau dépôt, mises à jour signées

- Le projet a son propre dépôt : **https://github.com/DevAppDec91/vecto-plan** ; l'application y cherche désormais ses mises à jour (releases `plans-vX.Y.Z`).
- **Mises à jour signées par le SPRE** (comme SPRE Terrain et APA Comptage) : `app.asar` est signé à la compilation (signature Ed25519 `app.asar.sig`, incluse dans les deux zips) ; l'application vérifie cette signature avant d'installer une mise à jour, par GitHub, dossier réseau ou fichier zip. Un zip non signé ou modifié est refusé.
- Les postes en 2.6.0 ou avant cherchent encore leurs mises à jour dans l'ancien dépôt : installez-leur cette version avec **📦 Installer depuis un fichier .zip** (`Vecto_Plans-2.6.1-mise-a-jour.zip`) ; les suivantes viendront du nouveau dépôt.

## 2.6.0 : aide complète (.chm) et tutoriels, menu contextuel, audit, mise à jour par zip vérifiée

- **Aide** : fichier d'aide Windows **VectoPlans.chm** (touche **F1**, ouvert à la page de l'outil en cours ; sommaire, index, recherche plein texte) et la même aide dans l'application (bouton **❓ Aide**) : 14 rubriques et **6 tutoriels** illustrés (vectoriser un plan, points de mesure, équipements, zones hachurées, export d'une partie, mise à jour par zip).
- **Clic droit : menu contextuel** avec les actions de l'objet cliqué (ou du plan) et leurs raccourcis, et tous les outils avec leur lettre (aussi touche Menu ou Maj+F10).
- **Clic gauche** : Alt+clic sélectionne l'objet du dessous, Ctrl+clic ajoute / retire de la sélection, double-clic sur un pictogramme ouvre ses propriétés.
- **Audit du code** (voir `AUDIT.md`) : un équipement ou un point dupliqué reçoit le numéro suivant (plus de doublon dans la base), mise à jour par zip plus sûre (version non plus récente signalée, plan proposé à l'enregistrement avant le redémarrage, messages clairs), F1 = aide.
- **Mise à jour par zip vérifiée** à chaque version par un test de bout en bout sous Windows : installation réelle d'un zip avec l'application, relance, version précédente conservée.

## 2.5.3 : rotation libre des équipements posés

Un équipement posé se sélectionne d'un clic, avec l'outil Sélection ou directement avec l'outil ⊕ Équipement (cliquer sur un équipement existant le sélectionne au lieu d'en poser un nouveau). Il se tourne alors **à n'importe quel angle** : poignée ronde au-dessus de la sélection (Maj : pas de 15°), ou barre « ⟳ Rotation » (curseur avec aperçu en direct, angle exact au dixième de degré, ↺ 15° / ↻ 15°, 0° pour le remettre droit). L'étiquette reste horizontale et lisible sous l'équipement. Ctrl+Z annule.

## 2.5.2 : nouveaux calques par défaut

Les calques **Frottis**, **Piaff**, **Balise CCAG** et **Barboteur** sont ajoutés aux calques par défaut : ils sont présents dans chaque nouveau plan, avec ou sans le modèle (sans doublon quand le modèle a déjà un calque du même nom). Ils sont ajoutés automatiquement à la configuration existante à la mise à jour, et réglables dans ⚙ Configuration → Calques (case « par défaut »). Les équipements BPIAFF, Balise CCAG et Barboteur s'y rangent automatiquement (sauf calque choisi dans le catalogue).

## 2.5.1 : calque de chaque équipement

Équipements → ⚙ Catalogue / ＋ Équipement… : nouvelle colonne **Calque** pour choisir le calque où chaque type d'équipement se place sur le plan (aussi pour un nouvel équipement). « Automatique » garde le comportement précédent (calque du modèle du même nom, sinon Équipements). Le calque choisi est rappelé dans l'infobulle de chaque équipement de l'onglet.

## 2.5.0 : calques dépliables, équipements nommés et illustrés, légende VLT personnalisable

- **Calques dépliables, comme dans Inkscape** : le triangle ▸ d'un calque affiche ses éléments (du dessus vers le dessous). Clic : sélectionner l'élément sur le plan (Maj : ajouter à la sélection) ; **double-clic sur le nom : renommer** ; ⌖ centre la vue sur l'élément, ✕ le supprime. Les éléments sélectionnés sur le plan sont surlignés dans la liste.
- **Onglet Miniatures supprimé** : tout se fait dans l'onglet **Équipements** (les autres pictogrammes sont dans la section repliable « ⚑ Autres pictogrammes »).
- **Étiquette d'un équipement = son nom dans le calque** : un équipement placé va dans le calque du modèle qui lui correspond (Balise Gamma, CMP, CCE, APA…) et son étiquette affiche son nom. Renommer l'équipement (liste des calques, Propriétés) change l'étiquette ; changer l'étiquette (double-clic sur l'équipement → « Nom (étiquette) ») renomme l'équipement.
- **Ajouter des équipements avec leur image** : Équipements → ⚙ Catalogue / ＋ Équipement… : image (PNG, JPEG, SVG…), libellé, préfixe du repère ; l'image d'un type existant peut aussi être changée (🖼). Le catalogue est enregistré dans la base partagée.
- **Légende VLT personnalisable** : Équipements → 🖋 Légende VLT… : couleur d'écriture (couleurs du zonage RP proposées), police, taille, gras, avec aperçu ; appliqué au plan ouvert et, au choix, aux prochains plans.

## 2.4.0 : éléments du modèle (Modele2) — points repérés, étiquettes, balises, pictogrammes

Le modèle des éléments (`Modele2.svg`, installé d'office) donne à chaque calque son élément type, repris pour tout ce qu'on y place :
- **points repérés** (calques DeD - radiamètre, Frottis, Mousseline) : repère rond de la couleur du calque (bleu clair, vert clair, rose), **étiquette encadrée de la même couleur portant le nom, toujours avec la même écriture** (sans empattement, gras, 3,6 mm, cadre 11,68 × 5,01 mm) et **flèche rouge** de l'étiquette vers le repère ; **nommage du modèle** : RG1-1, RG1-2… / F1-1… / M1-1… (numéro suivant automatique, sans doublon) ; commentaire facultatif à côté du repère ;
- **balises** (Balise Gamma, Balise aérosol) : rond rouge ou magenta semi-transparent à la taille du modèle ;
- **pictogrammes** (APA, CMP, CCE, RPL, Tapis piégeant, Mousseline) : miniature du calque à la taille du modèle.

Outil **📍 Point** (touche O) : choisissez le calque dans la barre de l'outil (le nom du prochain point est affiché), puis cliquez sur le plan ; pour un point, glissez du repère vers l'endroit où poser l'étiquette. Avec l'outil Sélection, glisser l'étiquette la déplace seule (la flèche suit), glisser le repère déplace le point ; double-clic : nom, commentaire, couleur. **↻ Harmoniser le calque** remet au modèle les éléments existants du calque (ronds dessinés à la main convertis en points repérés). Les points sont enregistrés dans le SVG avec la structure Inkscape du modèle (groupes `pt-RG1-1` : flèche, pointe, cadre, nom, repère), relus à l'ouverture, et exportés en PDF, PNG, JPEG et DXF. Configuration → 🧩 Modèle de plan montre les éléments de chaque calque et permet d'importer un autre modèle d'éléments.

## 2.3.0 : onglet Export, couleurs du zonage radioprotection

- **Onglet « Export »** (panneau de droite, à côté de Pièces) :
  - **partie à exporter** : plan entier (calques visibles), calques choisis (cases à cocher), sélection, ou zone rectangulaire tracée à la souris sur le plan ; recadrage sur le contenu et marge réglables ;
  - **format** : PDF (A4 à A0, cartouche, légendes), SVG Inkscape, DXF, PNG (fond transparent) ou JPEG (fond blanc) avec résolution au choix (96 à 600 ppp) ;
  - aperçu de ce qui sera exporté, avec ses dimensions (mm, pixels) avant de cliquer sur ⬇ Exporter.
- **Couleurs du zonage radioprotection** toujours à portée de clic : bleu (ZS), vert (ZCV), jaune (ZCJ), orange (ZCO), rouge (ZCR) et gris (ZND), en pastilles nommées en tête de la barre du pot de peinture, du crayon et des hachures (hachures : clic = couleur 1, clic droit = couleur 2). Elles sont aussi proposées dans **tous les sélecteurs de couleur** de l'application, avec votre palette. Configuration → 🎨 Palette les présente et peut les ajouter à votre palette.

## 2.2.0 : modèle de plan, redressement automatique, zones hachurées

- **Modèle de plan** (Configuration → 🧩 Modèle de plan) : le modèle fourni (`Modele.svg`) est installé d'office. Chaque plan vectorisé reprend ses 14 calques (Locaux, Tapis piegeant, RPL, APA, Balise aerosol, Balise Gamma, CMP, CCE, Legende VLT, Zonage RP, Point de collecte, DeD - radiamètre, Frottis, Mousseline) ; **le plan est placé dans le calque « Locaux »** et la légende VLT est recopiée dans le calque « Legende VLT ». Un autre modèle SVG Inkscape peut être importé, le modèle d'origine rétabli, ou le modèle désactivé (case dans la fenêtre d'import).
- **Pictogrammes de la légende VLT** : les 10 pictogrammes (contrôleur main-pied, contrôleur corps entier, point chaud, APA, balises gamma et aérosol, mousseline, dosimètre d'ambiance, tapis piégeant, VLT gamma) deviennent des miniatures (onglet Miniatures) à placer sur n'importe quel plan ; ceux qui ont un calque du même nom (APA, Balise Gamma, CMP, CCE…) s'y rangent tout seuls.
- **Redressement automatique** à la vectorisation (case cochée par défaut) : un plan tourné d'un quart de tour (page portrait, textes verticaux ou à l'envers) est remis à l'horizontale, et une légère inclinaison (scan de travers, plan dessiné de biais) est corrigée — murs droits, textes lisibles. Le bilan d'import indique la rotation appliquée.
- **Zone hachurée** (outil ▨ Hachure, touche Z) : cliquez dans une zone fermée du plan (ou sur une forme) pour la hachurer de **bandes de 2 couleurs au choix, de même largeur et de même inclinaison** (largeur en mm et angle réglables dans la barre de l'outil ; « ▨ Sélection » applique le réglage aux formes sélectionnées). Les hachures sont conservées à l'export SVG Inkscape et PDF.

La mise à jour se fait depuis l'application avec `Vecto_Plans-2.2.0-mise-a-jour.zip`.

## 2.1.1 : mise à jour par zip sans fenêtre « find »

La mise à jour depuis un fichier .zip ouvrait des fenêtres noires (« find "12345" ») impossibles à fermer pendant l'installation. Le script d'installation est maintenant lancé dans une console cachée (correction reprise de SPRE Terrain) : plus aucune fenêtre ne s'affiche, l'application se ferme, se met à jour et se relance seule.

**Pour installer la 2.1.1 depuis la 2.1.0 ou plus ancienne**, l'ancienne version contient encore le défaut : préférez la mise à jour à la main — quittez Vecto Plans, ouvrez `Vecto_Plans-2.1.1-mise-a-jour.zip`, copiez `Vecto_Plans\resources\app.asar` dans le dossier `resources` de votre installation en remplaçant l'ancien, relancez. Les mises à jour suivantes se feront sans fenêtre depuis l'application.

## 2.1.0 : PDF multipage, pages à cocher

À l'import d'un PDF de plusieurs pages, chaque page est présentée en **vignette avec une case à cocher** (page 1, page 2, page 3…). Cochez les pages à numériser (**Tout cocher** / **Aucune**) ; un clic sur une vignette affiche son aperçu sans changer la sélection. Quand plusieurs pages sont cochées, choisissez le résultat :
- **Un seul plan : pages côte à côte** ou **l'une sous l'autre** — chaque page est repérée par un cadre et son numéro ;
- **Un fichier par page dans un dossier** (SVG et/ou DXF), sans ouvrir les plans.

Mise à jour depuis la 2.0.1 : le zip de mise à jour (`app.asar` seul) suffit, le programme `Vecto_Plans.exe` ne change pas.

## 2.0.1 : plus de mise en quarantaine Norton (« Unproven.Insight »)

Comme SPRE Terrain, APA Comptage et DOSI Ambiance, `Vecto_Plans.exe` est désormais **le programme Electron officiel, non modifié** (ni icône, ni numéro de version, ni fusibles intégrés). C'est un fichier très répandu, connu de Norton, et **identique d'une version à l'autre** : une fois autorisé, il le reste. Seul `resources\app.asar` (le code de l'application) change à chaque version. L'icône du raccourci vient du fichier `Vecto_Plans.ico`.

**Pour passer de la 2.0.0 (ou 1.x) à la 2.0.1, remplacez une fois tout le dossier** : quittez l'application, supprimez le dossier `Vecto_Plans` (**gardez `Vecto_Plans_donnees`**, vos réglages et la base de zonage locale), puis décompressez `Vecto_Plans-2.0.1-windows-x64.zip` à la place. Les versions suivantes se mettront à jour par le seul `app.asar` (zip de mise à jour), sans nouveau programme à analyser.

## Nouveautés de la 2.0.0 : intégration de PDF Room Vectorizer V6.9

Vecto Plans lit et écrit **la même base SQLite que PDF Room Vectorizer V6.9** (même schéma, même fichier réseau). Les deux logiciels peuvent donc travailler en même temps sur la même base, et les postes équipés de l'un ou de l'autre voient les mêmes données.

Des onglets en haut de la fenêtre donnent accès aux nouvelles vues : 🗺 **Plan** · ☢ **Zonage** · 📑 **Fiches** · 🔗 **Correspondance** · 📟 **Équipements** · 🗄 **Base**.

### ☢ Tableau de zonage
- Une ligne par local, avec tous les champs de la V6.9 (identification, sources, doses, émission, incident, équipement, extrémités, radon).
- **Filtres** (bâtiment, niveau, local, type de zone, statut), **recherche**, **tri** par clic sur l'entête.
- **Colonnes** : afficher / masquer, figer, largeur à la souris, ajustement au contenu. L'affichage est mémorisé sur le poste.
- **Statut de ligne** (À modifier, À revoir, Validé, À supprimer) en couleur de fond.
- **Saisie d'un local** en 4 onglets, avec les **phases d'exploitation**.
- **Zonage calculé en direct** selon la règle V6.9 : dose totale = dose mensuelle (170 × DeD max) + Edmax incident + Σ phases. Les seuils sont < 80 ZND, < 1 250 ZS, < 4 000 ZCV ; au-delà, le DeD ambiant donne ZCJ, ZCO ou ZCR.
- Le zonage peut être **forcé manuellement** (✋).
- **Import Excel** : le format « Complet » et le format « Zonage RP » (une feuille par fiche + onglet Phases) sont reconnus automatiquement.
- **Export** dans le classeur d'origine (format Complet, formules conservées).
- Le panneau de droite affiche le **plan du niveau** et surligne les pièces des lignes sélectionnées.

### 📑 Fiches de zonage
- Pour chaque fiche : en-tête (N° BAT, installation, désignation des zones, pièces, situation de travail), **sources**, locaux.
- **Fiche Word F2-PR-026-K** générée depuis le modèle .dotm sans Word ni Excel. Elle reprend les mêmes tableaux, cases à cocher, couleurs de zonage, tampon « Sans Objet » et tableau des phases que la macro du modèle.
- Bouton **Générer toutes les fiches**.
- **Import / export au format Zonage RP**, avec les formules de zonage V6.9 et l'onglet Phases.

### 🗺 Plan : pièces, ouvertures, équipements
- **⚡ Détecter les pièces** : chaque zone fermée par les murs devient une pièce du calque **Pièces**.
  - Les ouvertures sont repérées dans l'alignement des murs et classées porte / fenêtre / baie (battant de porte, largeur réelle), puis refermées.
  - Chaque pièce est nommée par le numéro écrit dedans. À défaut de texte, ce numéro est lu par **OCR intégré** (Tesseract, sans installation).
  - Réglages : résolution, fermeture, surface minimale, simplification, épaississement des murs, biais du seuil, rigueur.
- **Outil ⬠ Pièce** (K) : clic dans une zone fermée, ou sur une forme fermée à déclarer comme pièce.
- **Outil ⊕ Équipement** (Q) : balises, contrôleurs, APA… (catalogue partagé avec la V6.9).
  - Numérotation automatique, repère préfixe + numéro (BG-01).
  - Pour chaque équipement : description, lieu, fréquence de relevé, critère de conformité, commentaires, **coefficients** (Kp, Kd, KR, RCA, S1, S2…).
  - **Renumérotation** et **légende**.
- **Hachures** (diagonale, croisée, horizontale, verticale, grille) à deux couleurs.
- **📏 Calibrer** (L) : deux clics sur une cote connue → échelle du plan recalculée.
- **Légende du zonage** et **grille** de repérage.
- **🗄 Plans base** :
  - enregistrer le plan dans la base (pièces, équipements, aperçu, SVG, DXF ; copie vers l'emplacement réseau des plans) ;
  - ouvrir un plan de la base, y compris un plan créé par PRV ;
  - **calques fichiers** (image, SVG, PDF, DXF superposés, opacité, position, échelle, rotation) ;
  - **export PDF** A4 à A0 avec cartouche, légendes, listing des équipements et liste des pièces ;
  - **export / import DXF** ;
  - **vectorisation par lot** de plusieurs pages d'un PDF (pages à cocher, un SVG et un DXF par page).

### 🔗 Correspondance
- Association **automatique** des pièces du plan aux lignes du tableau (code du local, étiquette, description), ou **manuelle**.
- Validation des liens : les liens manuels et validés sont conservés au recalcul.
- **Couleurs de zonage** appliquées aux pièces du plan, avec des **règles de couleur** modifiables.

### 📟 Équipements
- Listing de tous les équipements des plans (repère, type, bâtiment, niveau, plan, champs, une colonne par coefficient).
- Modification, suppression, renumérotation.
- **Export Excel**.
- **Catalogue des types** (libellé, préfixe, couleur, coefficients par défaut).

### 🗄 Base (locale, réseau, hors ligne)
- **Se connecter** à la base réseau existante de PDF Room Vectorizer, ou **créer** une base réseau à partir de la base actuelle.
- En cas de perte du réseau, bascule automatique sur une **copie locale (hors ligne)**. À la reconnexion :
  - les modifications sont renvoyées, avec une fusion ligne par ligne ;
  - si une ligne a été modifiée des deux côtés, la version réseau fait foi ;
  - la copie hors ligne est archivée en cas de conflit.
- **Mode hors ligne forcé**.
- **Emplacement réseau des plans** et copie automatique des fichiers des plans.
- Liste des plans enregistrés : ouvrir, resynchroniser, ouvrir le SVG local ou réseau, rattacher un SVG, supprimer.

### Nouveautés de la 1.1.0
- Suppression des calques.
- Nommage automatique par calque.
- Allègement automatique et formes séparées dès l'import.
- Pot de peinture et palette personnalisable.
- Transparence par curseur.
- Crayon et gomme.

## Installation (version portable, sans installateur)

Vecto Plans est compilé et publié comme SPRE Terrain : par GitHub Actions sur une machine Windows, dans le dépôt https://github.com/DevAppDec91/vecto-plan. Les versions se téléchargent dans les **Releases** dont le nom commence par « Vecto Plans » (tag `plans-vX.Y.Z`).

Comme pour SPRE Terrain, l'application est livrée en **dossier zippé** et non en `.exe` autoextractible, et `Vecto_Plans.exe` est l'electron.exe officiel non modifié (son empreinte SHA-256 est indiquée dans la release) : c'est ce qui évite la mise en quarantaine par Norton.

1. Créez un dossier, par exemple `C:\Outils\Vecto_Plans`, et **excluez-le de l'antivirus avant d'y mettre le zip** (Norton → Paramètres → Antivirus → Analyses et risques → Exclusions / Faibles risques → « Éléments à exclure de la détection Auto-Protect, … SONAR et Download Intelligence » → Ajouter des dossiers).
2. Téléchargez `Vecto_Plans-<version>-windows-x64.zip` dans ce dossier et décompressez-le sur place. Aucun droit administrateur n'est nécessaire.
3. Lancez `Vecto_Plans\Vecto_Plans.exe`, puis ⚙ Configuration → Général → **Créer un raccourci sur le Bureau**.
4. Le dossier `Vecto_Plans_donnees` est créé à côté de `Vecto_Plans.exe`. Il contient `config.json` (calques, miniatures, options) et le journal.

Si le fichier est déjà en quarantaine : Norton → Sécurité → Historique → Quarantaine → *Restaurer et exclure ce fichier*. SmartScreen : *Informations complémentaires* → *Exécuter quand même*.

## Mise à jour depuis l'application (fichier .zip)

⚙ Configuration → **Mise à jour** :

- **Installer depuis un fichier .zip…** : choisissez `Vecto_Plans-x.y.z-mise-a-jour.zip` (ou le zip complet `-windows-x64.zip`). Si le fichier `.sha256` publié est à côté du zip, l'empreinte est vérifiée. L'application contrôle que le zip contient bien Vecto Plans, son numéro de version et le même moteur Electron.
- **Rechercher une mise à jour** : sur GitHub (releases `plans-v…`) ou dans un **dossier réseau** contenant les zips de mise à jour, puis **Télécharger**. La recherche se fait aussi automatiquement au démarrage (désactivable).
- **Installer et redémarrer** : l'application se ferme, un petit script remplace `resources\app.asar` en gardant l'ancien (`app.asar.bak`) puis relance `Vecto_Plans.exe`. Le programme `.exe` n'est jamais remplacé, donc l'antivirus n'a pas de nouveau programme à analyser. Si la nouvelle version ne démarre pas dans les 2 minutes, l'ancienne est remise automatiquement.
- **Revenir à la version précédente** : restaure `app.asar.bak`.

Mise à jour à la main : quittez l'application, copiez `Vecto_Plans\resources\app.asar` du zip de mise à jour dans le dossier `resources` de l'installation, relancez. Vos plans, la configuration et l'exclusion Norton ne changent pas.

## Utilisation

### Importer et vectoriser un plan PDF
📄 **Importer PDF** (Ctrl+I) : choix de la page (aperçu), de la méthode et des options.

- **Tracés du PDF** (plans issus d'un logiciel de DAO) : les traits du PDF sont repris tels quels en vecteurs, avec leurs épaisseurs et couleurs.
- **Tracé de l'image** (plans scannés) : la page est rendue en noir et blanc (seuil réglable) puis ses contours sont tracés en chemins.
- **Automatique** : la méthode est choisie d'après le contenu de la page (diagnostic affiché sous l'aperçu).
- **Calques prédéfinis** : murs (traits épais, remplissages foncés), cloisons et détails (traits fins), portes (battants en arc), textes, hachures, fermetures. Le calque de chaque rôle se règle dans la configuration.
- **Image de fond** (facultatif) : l'image du PDF dans un calque verrouillé, pour décalquer.

### Alléger le fichier
L'allègement est appliqué en fin d'import, et à tout moment avec 🪶 **Alléger**. Il supprime les doublons, les micro-segments et les masques blancs, et relie bout à bout les traits découpés. Il fusionne aussi les points alignés, arrondit les coordonnées et regroupe les tracés importés en un chemin par calque et par style. Le bilan affiche la taille avant et après. Pour reprendre un mur seul, sélectionnez-le puis ✂ **Séparer**.

### Fermeture automatique des formes (portes)
À l'import, et avec 🚪 **Fermer les formes** (sur la sélection ou tout le plan), les ouvertures plus étroites que la largeur indiquée (1,4 m réel par défaut, selon l'échelle du plan) sont fermées par un trait rouge dans le calque « Fermetures ». Par défaut, seules les interruptions dans le prolongement d'un mur sont fermées : portes, passages, fenêtres. Les jonctions de travers dans l'épaisseur d'un mur ne le sont pas. Un tracé dont les deux bouts se rejoignent devient une forme fermée. L'outil Bézier ferme aussi la forme quand on termine près du premier nœud.

### Calques et nommage
Panneau **Calques** : calque actif (clic), afficher/masquer, verrouiller, ordre, propriétés (✎), **＋ Ajouter un calque** parmi la liste définie dans la configuration (ou un calque libre).

La coche **Prise en compte nommage automatique** nomme les formes et miniatures insérées selon le **motif** de leur calque : `LOC-{n:3}` → LOC-001, LOC-002… ; `{nom}-{n:2}` → Extincteur-01. Le numéro suivant est calculé d'après les noms déjà présents, donc jamais de doublon. Un nom se modifie dans Propriétés ou dans le récapitulatif ; ⟳ redonne un nom automatique.

### Dessin et édition (façon Inkscape)
| Outil | Touche | Usage |
|---|---|---|
| Sélection | S | clic, Maj+clic, cadre ; glisser pour déplacer ; poignées : redimensionner (Maj = proportions) et tourner (Ctrl = pas de 15°) |
| Nœuds | N | clic sur un nœud ou un **segment** ; glisser un segment le **déplace**, ou le **courbe** (bouton « Courber » ou Alt) ; double-clic sur un segment = **ajouter un nœud (angle)** ; nœuds angle / lisse / symétrique ; segment droit / courbe ; briser, relier, fermer |
| Rectangle | R | Maj = carré ; arrondi réglable |
| Cercle | C | depuis le centre |
| Ellipse | E | Maj = cercle |
| Bézier | B | clic = angle, clic-glisser = courbe, clic sur le 1er nœud = fermer, Entrée ou double-clic = terminer, Retour arrière = annuler le dernier nœud |
| Texte | T | taille, orientation, couleur, police, gras ; double-clic sur un texte pour le modifier |
| Crayon | P | main levée : couleur, taille, finesse, opacité |
| Pot de peinture | G | remplir une forme ou une zone fermée ; palette et transparence |
| Gomme | X | effacer des traits ou supprimer des objets |
| Miniature | M | clic pour insérer la miniature choisie, ou glisser-déposer depuis l'onglet Miniatures |

Aussi : 🧲 accroche aux nœuds et aux coins (Alt pour l'ignorer), Ctrl+Z / Ctrl+Y, Ctrl+D dupliquer, Suppr, flèches, Origine / Fin (devant / derrière), molette = zoom, clic molette ou Espace + glisser = déplacer la vue, deux doigts sur tablette, 5 = toute la page. Le panneau **Propriétés** donne la position et les dimensions en mm, la taille réelle en m et la surface en m² des formes fermées. Il permet aussi de changer l'orientation, les couleurs, l'épaisseur, les pointillés et le calque.

### Miniatures
Dans ⚙ Configuration → **Miniatures**, chaque miniature a un nom, un **groupe** (un calque de la liste) et une image PNG, JPG ou SVG. Une largeur sur le papier et un motif de nom propre sont facultatifs. À l'insertion, la miniature est rangée dans le calque de son groupe, ajouté au plan si besoin, et nommée automatiquement. Dans le SVG, l'image n'est stockée qu'une fois quel que soit le nombre d'insertions.

### Récapitulatif
📋 **Récapitulatif** : tableau des miniatures et objets nommés (nom modifiable, type, élément, calque/groupe, nommage auto ou manuel, position, surface réelle, date d'insertion) avec les totaux par groupe et par miniature. Un clic sur une ligne montre l'objet sur le plan. **Exporter en CSV** ouvre le tableau dans Excel.

### Enregistrer (SVG type Inkscape)
💾 **Enregistrer** (Ctrl+S) produit un SVG que l'on peut ouvrir et modifier dans Inkscape :

- dimensions en mm ;
- calques `inkscape:groupmode="layer"` avec leur nom, leur visibilité et leur verrouillage ;
- noms des objets en `inkscape:label` et en `id`.

Le même fichier se rouvre dans Vecto Plans (📂 **Ouvrir**) avec les calques, motifs, miniatures, noms et dates. Un SVG Inkscape quelconque peut aussi être ouvert.

### Zonage, fiches, base
Voir « Nouveautés de la 2.0.0 » ci-dessus. Les données de zonage sont dans `Vecto_Plans_donnees\zonage` (base locale, réglages réseau, fiches Word générées, sauvegardes et conflits).

### Configuration
⚙ **Configuration** :

- **Calques et nommage** : liste, couleurs, rôle à l'import, motif de nom, présence dans les nouveaux plans.
- **Miniatures**.
- **Import PDF** : valeurs par défaut.
- **Général** : nommage automatique, export/import de la configuration en .json pour la retrouver sur un autre poste, raccourci Bureau.
- **Mise à jour**.

## Développement

```
cd vecto-plans
npm install
npm start            # lancer l'application
npm run lint         # analyse ESLint
npm test             # géométrie, vectorisation, SVG Inkscape, mises à jour, base de zonage, Excel/Word, détection, DXF
npm run test:ui      # tests d'interface de bout en bout (Electron sous Xvfb) : dessin et zonage
node tools/make_fixture.js   # régénère les PDF de test (plan vectoriel et plan scanné)
```

- `src/shared/` : code sans interface, testé dans Node.
  - `geom.js` : chemins, nœuds, Bézier, allègement, fermeture des ouvertures.
  - `pdfextract.js` : lecture des tracés d'une page avec pdf.js.
  - `vectorize.js` : classement dans les calques, allègement, fermeture.
  - `svgio.js` : SVG Inkscape (export et relecture).
  - `nommage.js` : nommage et récapitulatif.
  - `defaults.js` : calques et miniatures d'origine.
  - `zonage.js` : champs de la base V6.9, règle de zonage.
  - `segmentation.js` : détection des pièces et des ouvertures.
  - `dxf.js` : lecture et écriture DXF.
- `src/renderer/` : interface.
  - `tools.js` : outils et édition des nœuds.
  - `importpdf.js` : fenêtre d'import et tracé des plans scannés (ImageTracer, dans un worker).
- `src/main/` : processus principal (fichiers, configuration, mise à jour par zip).
  - `src/main/zonage/` : base SQLite V6.9 (`node:sqlite`, schéma identique à PRV), dépôts, réseau et hors ligne (fusion à trois), Excel (exceljs), fiche Word (JSZip + xmldom), correspondances, modèles (.dotm, .xlsx).

## Publier une nouvelle version

1. Changez `version` dans `vecto-plans/package.json`.
2. Poussez le tag `plans-vX.Y.Z`, ou lancez le workflow **Vecto Plans — build et release** (Actions → Run workflow) avec ce tag.

Le workflow lance ESLint, les tests et le test d'interface sous Xvfb, puis le test réel du script d'installation sous Windows. Il compile ensuite sous Windows (electron-builder, dossier portable, icône et informations de version intégrées à l'exe). Enfin, il publie `Vecto_Plans-x.y.z-windows-x64.zip`, `Vecto_Plans-x.y.z-mise-a-jour.zip` et leurs `.sha256`.
