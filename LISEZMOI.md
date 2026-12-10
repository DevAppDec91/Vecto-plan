# Vecto Plans 1.1.0

Application Electron portable pour Windows : vectorisation de plans de locaux au format PDF, dessin et annotation (formes, courbes de Bézier, textes, miniatures), calques prédéfinis avec nommage automatique, tableau récapitulatif, export en SVG type Inkscape.

## Nouveautés de la 1.1.0

- **Supprimer un calque** directement depuis le panneau Calques (bouton 🗑, annulable avec Ctrl+Z).
- **Nommage automatique par calque** : chaque calque a sa coche **N**. Tous les calques ont un motif par défaut : MUR-001, CL-001, P-001, F-001, LOC-001… La coche générale reste l'interrupteur principal.
- **Import** :
  - l'allègement est automatique ;
  - **toutes les formes sont séparées dès le début** (un objet par tracé, modifiable seul) ;
  - les formes importées sont nommées selon le motif de leur calque.
- **Pot de peinture** (G) :
  - clic dans une forme : elle prend la couleur choisie ;
  - clic dans une zone fermée par des traits (une pièce entre ses murs et ses portes fermées) : une forme remplie et nommée est créée, avec sa surface ;
  - Maj+clic : couleur du contour.
- **Palette** de 20 couleurs, personnalisable : ＋ dans la barre de l'outil, clic droit pour retirer une couleur, ou ⚙ Configuration → Palette.
- **Transparence par curseur** : dans la barre du pot de peinture et du crayon, et dans Propriétés (opacité de l'objet et du remplissage), avec aperçu en direct.
- **Crayon** (P) : tracé à main levée lissé, avec couleur, **taille**, **finesse** (de précis à très lisse) et **opacité**. La forme se ferme si l'on revient au point de départ.
- **Gomme** (X) : efface la partie des traits sous la gomme (les tracés sont coupés), ou supprime les objets touchés. La taille se règle, et l'effacement peut être limité au calque actif.

Une configuration créée avec la 1.0.0 est mise à niveau au premier démarrage : motifs ajoutés, nommage activé, formes séparées, palette.

## Installation (version portable, sans installateur)

Vecto Plans est compilé et publié comme SPRE Terrain : par GitHub Actions sur une machine Windows, dans le dépôt https://github.com/decmike91/suivi-tache (dossier `vecto-plans/`). Les versions se téléchargent dans les **Releases** dont le nom commence par « Vecto Plans » (tag `plans-vX.Y.Z`).

Comme pour SPRE Terrain depuis la 1.0.2, l'application est livrée en **dossier zippé** et non en `.exe` autoextractible : c'est ce format qui évite la mise en quarantaine par Norton.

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
npm test             # géométrie, vectorisation, allègement, fermeture, nommage, SVG Inkscape, mises à jour
npm run test:ui      # test d'interface de bout en bout (Electron sous Xvfb)
node tools/make_fixture.js   # régénère les PDF de test (plan vectoriel et plan scanné)
```

- `src/shared/` : code sans interface, testé dans Node.
  - `geom.js` : chemins, nœuds, Bézier, allègement, fermeture des ouvertures.
  - `pdfextract.js` : lecture des tracés d'une page avec pdf.js.
  - `vectorize.js` : classement dans les calques, allègement, fermeture.
  - `svgio.js` : SVG Inkscape (export et relecture).
  - `nommage.js` : nommage et récapitulatif.
  - `defaults.js` : calques et miniatures d'origine.
- `src/renderer/` : interface.
  - `tools.js` : outils et édition des nœuds.
  - `importpdf.js` : fenêtre d'import et tracé des plans scannés (ImageTracer, dans un worker).
- `src/main/` : processus principal (fichiers, configuration, mise à jour par zip).

## Publier une nouvelle version

1. Changez `version` dans `vecto-plans/package.json`.
2. Poussez le tag `plans-vX.Y.Z`, ou lancez le workflow **Vecto Plans — build et release** (Actions → Run workflow) avec ce tag.

Le workflow lance ESLint, les tests et le test d'interface sous Xvfb, puis le test réel du script d'installation sous Windows. Il compile ensuite sous Windows (electron-builder, dossier portable, icône et informations de version intégrées à l'exe). Enfin, il publie `Vecto_Plans-x.y.z-windows-x64.zip`, `Vecto_Plans-x.y.z-mise-a-jour.zip` et leurs `.sha256`.
