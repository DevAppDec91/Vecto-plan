/* Souris : menu contextuel (clic droit) avec les actions et leurs raccourcis, combinaisons du clic gauche
   (Maj / Ctrl : ajouter ou retirer de la sélection, Alt : sélectionner l'objet du dessous, double-clic : modifier),
   duplication sûre des équipements et des points repérés (nouveau numéro, pas de doublon dans la base). */
'use strict';
const ZSouris = {
  /* liste des actions du clic gauche (aide, menu « Souris et raccourcis ») */
  CLIC_GAUCHE: [
    ['Clic', 'Sélectionner l\'objet (outil Sélection) ou utiliser l\'outil actif'],
    ['Maj + clic', 'Ajouter / retirer l\'objet de la sélection'],
    ['Ctrl + clic', 'Ajouter / retirer l\'objet de la sélection'],
    ['Alt + clic', 'Sélectionner l\'objet situé dessous (clics successifs : on descend dans la pile)'],
    ['Glisser sur le vide', 'Cadre de sélection (Maj : ajoute à la sélection)'],
    ['Glisser un objet', 'Déplacer (Ctrl : horizontal ou vertical seulement, Alt : sans accroche)'],
    ['Glisser une poignée carrée', 'Redimensionner (Maj : garder les proportions)'],
    ['Glisser la poignée ronde', 'Tourner librement (Maj ou Ctrl : par pas de 15°)'],
    ['Double-clic', 'Modifier : texte, nœuds d\'un chemin, fiche d\'un équipement, nom d\'un point'],
    ['Espace + glisser', 'Déplacer la vue (aussi : bouton du milieu, outil Main)'],
    ['Molette', 'Zoom autour du pointeur'],
    ['Clic droit', 'Menu contextuel : actions et raccourcis']
  ],

  init() {
    View.svg.addEventListener('contextmenu', e => { e.preventDefault(); if (Doc.d && !UI.modaleOuverte) this.menu(e); });
    // Alt+clic : objet du dessous ; Ctrl+clic : ajouter / retirer (outil Sélection)
    const sel = Outils.down_select.bind(Outils);
    Outils.down_select = function (e, p) {
      const h = e.target.dataset && e.target.dataset.h;
      if (!h && Doc.d && e.altKey) { ZSouris.dessous(p); return; }
      if (!h && Doc.d && (e.ctrlKey || e.metaKey) && !e.shiftKey) {
        const o = View.objetSous(p[0], p[1]);
        if (o) { this.basculer(o.id); return; }
      }
      sel(e, p);
    };
    // double-clic sur une miniature ou une image : propriétés
    const dbl = Outils.dbl.bind(Outils);
    Outils.dbl = function (e) {
      const o = Doc.d && this.outil === 'select' && View.objetSous(...this.pos(e));
      if (o && (o.type === 'mini' || o.type === 'image') && !o.sym) { this.selectionner([o.id]); Panneaux.onglet('props'); return; }
      dbl(e);
    };
    // duplication : un équipement ou un point dupliqué reçoit le numéro suivant (et n'est pas encore lié à la base)
    const dup = Outils.dupliquer.bind(Outils);
    Outils.dupliquer = function () {
      const avant = new Set(Doc.d ? Doc.d.objets.map(o => o.id) : []);
      dup();
      if (!Doc.d) return;
      const nouveaux = Doc.d.objets.filter(o => !avant.has(o.id) && (o.sym || o.type === 'point' || o.piece));
      if (!nouveaux.length) return;
      // fusionnée avec la duplication dans l'historique : une seule annulation
      const t = Doc.undo[Doc.undo.length - 1];
      for (const o of nouveaux) {
        const avantO = Doc.clone(o);
        if (o.sym) {
          const tp = (ZPlan.typesSymboles || []).find(x => x.code === o.sym.type_code) || { prefix: o.sym.prefix };
          const n = ZPlan.prochainNumero();
          o.sym = Object.assign({}, o.sym, { numero: n, repere: ZPlan.repere(tp, n) }); delete o.sym.symId;
          o.nom = o.sym.repere;
        } else if (o.type === 'point') {
          const cal = Doc.calque(o.calque), e = ZPoints.elementDe(cal);
          o.nom = ZPoints.prochainNom(cal, e) || ZSouris.copieNom(o, avantO);
        } else if (o.piece) {
          o.piece = Object.assign({}, o.piece, { roomId: Doc.uid('piece_'), libelle: (o.piece.libelle || '') + ' (copie)' });   // nouvelle pièce, pas encore liée au zonage
        }
        if (t && t.apres && t.apres.has(o.id)) t.apres.set(o.id, Doc.clone(o));
        View.dessiner(o);
      }
      Outils.changementSel();
    };
    const clavier = App.clavier.bind(App);
    App.clavier = function (e) {
      if (e.key === 'F1') { e.preventDefault(); ZAide.ouvrir(ZAide.sujetCourant()); return; }
      if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
        if (Doc.d && !UI.modaleOuverte) { e.preventDefault(); const r = View.svg.getBoundingClientRect(); ZSouris.menu({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, cible: Outils.objets()[0] || null }); return; }
      }
      clavier(e);
    };
  },
  copieNom(o) { return (o.nom || 'Point') + '-copie'; },

  /* Alt+clic : objet suivant sous le pointeur (du dessus vers le dessous, puis on recommence) */
  dessous(p) {
    const tol = 5 / View.z, L = [];
    const parCal = new Map(); for (const o of Doc.d.objets) { if (!parCal.has(o.calque)) parCal.set(o.calque, []); parCal.get(o.calque).push(o); }
    for (const c of [...Doc.d.calques].reverse()) {
      if (c.visible === false || c.verrou) continue;
      const objs = parCal.get(c.id) || [];
      for (let i = objs.length - 1; i >= 0; i--) if (View.touche(objs[i], p[0], p[1], tol)) L.push(objs[i]);
    }
    if (!L.length) { Outils.vider(); return; }
    const cur = Outils.sel.size === 1 ? [...Outils.sel][0] : null, i = L.findIndex(o => o.id === cur);
    const o = L[(i + 1) % L.length];
    Outils.selectionner([o.id]);
    UI.toast(`${o.nom || Outils.libelle(o)} (${(i + 1) % L.length + 1} / ${L.length} sous le pointeur)`, '', 1300);
  },

  /* ---------------------------------------------------------------- menu contextuel */
  menu(e) {
    $$('.menu-flottant').forEach(m => m.remove());
    let o = e.cible !== undefined ? e.cible : null;
    if (e.cible === undefined) { const p = View.versDoc(e.clientX, e.clientY); o = View.objetSous(p[0], p[1]); }
    if (o && !Outils.sel.has(o.id)) Outils.selectionner([o.id]);
    const objs = Outils.objets(), mod = objs.filter(x => Doc.modifiable(x)), un = objs.length === 1 ? objs[0] : null;
    const I = [];
    const it = (texte, raccourci, action, opts = {}) => I.push(Object.assign({ texte, raccourci, action }, opts));
    const sep = () => { if (I.length && !I[I.length - 1].sep) I.push({ sep: true }); };
    if (objs.length) {
      I.push({ titre: un ? (un.nom || Outils.libelle(un)) : objs.length + ' objets sélectionnés' });
      if (un && un.sym) { it('⊕ Fiche de l\'équipement…', 'Double-clic', () => ZPlan.editerSymbole(un)); it('⟳ Rotation libre…', 'poignée ronde', () => this.rotationLibre(un)); }
      if (un && un.type === 'point') it('📍 Nom et commentaire du point…', 'Double-clic', () => ZPoints.editer(un));
      if (un && un.type === 'text') it('T Modifier le texte', 'Double-clic', () => Outils.editerTexte(un));
      if (un && ['path', 'rect', 'ellipse'].includes(un.type)) it('◇ Éditer les nœuds', 'N / double-clic', () => { Outils.selectionner([un.id]); Outils.choisir('noeuds'); });
      it('✎ Renommer…', '', () => this.renommer(un || objs[0]), { off: !un });
      it('☰ Propriétés', '', () => Panneaux.onglet('props'));
      sep();
      it('⧉ Dupliquer', 'Ctrl+D', () => Outils.dupliquer(), { off: !mod.length });
      it('🗑 Supprimer', 'Suppr', () => Outils.supprimer(), { off: !mod.length });
      sep();
      it('⟲ Rotation −90°', '', () => Outils.pivoter(-90), { off: !mod.length });
      it('⟳ Rotation +90°', '', () => Outils.pivoter(90), { off: !mod.length });
      it('⇋ Miroir horizontal', '', () => Outils.miroir('h'), { off: !mod.length });
      it('⇵ Miroir vertical', '', () => Outils.miroir('v'), { off: !mod.length });
      sep();
      it('⤒ Premier plan', 'Origine', () => Outils.ordre('haut'));
      it('⤓ Arrière-plan', 'Fin', () => Outils.ordre('bas'));
      it('🗂 Déplacer vers le calque…', '', () => this.versCalque(), { off: !mod.length });
      it('☐ Sélectionner tout le calque', '', () => { const c = objs[0].calque; Outils.selectionner(Doc.d.objets.filter(x => x.calque === c && Doc.modifiable(x)).map(x => x.id)); });
      if (objs.some(x => x.type === 'path' && x.path.sub.length > 1)) it('✂ Séparer', '', () => Outils.separer());
      if (objs.length > 1) it('⊕ Combiner', '', () => Outils.combiner());
      sep();
      it('⌖ Centrer la vue sur la sélection', '3', () => { const b = View.bboxDe(objs); if (b) View.ajuster(b); });
      it('⬇ Exporter la sélection…', '', () => { ZExportPanneau.reglages().partie = 'sel'; Panneaux.onglet('export'); });
    } else {
      I.push({ titre: 'Plan' });
      it('↶ Annuler', 'Ctrl+Z', () => App.annuler(), { off: !Doc.undo.length });
      it('↷ Rétablir', 'Ctrl+Y', () => App.retablir(), { off: !Doc.redo.length });
      it('☐ Tout sélectionner', 'Ctrl+A', () => Outils.selectionner(Doc.d.objets.filter(x => Doc.modifiable(x)).map(x => x.id)));
      sep();
      const p = View.versDoc(e.clientX, e.clientY);
      it('📍 Placer un point ici', 'O', () => { Outils.choisir('point'); });
      it('⊕ Placer l\'équipement choisi ici', 'Q', () => { Outils.choisir('symbole'); ZPlan.placerSymbole(p[0], p[1]); }, { off: !ZPlan.typeCourant() });
      it('T Texte ici', 'T', () => { Outils.choisir('texte'); Outils.down_texte({}, p); });
      sep();
      it('⤢ Toute la page', '5', () => View.ajuster());
      it('1:1 Zoom 100 %', '1', () => View.zoomA(1 / View.z));
      it('＋ Zoom avant', '+', () => View.zoomA(1.25, e.clientX, e.clientY));
      it('－ Zoom arrière', '−', () => View.zoomA(0.8, e.clientX, e.clientY));
    }
    sep();
    I.push({ sousTitre: 'Outils' });
    for (const [o2, lib, k] of [['select', '↖ Sélection', 'S'], ['noeuds', '◇ Nœuds', 'N'], ['rect', '▭ Rectangle', 'R'], ['ellipse', '◯ Ellipse', 'E'], ['bezier', '✒ Bézier', 'B'], ['texte', 'T Texte', 'T'], ['crayon', '✏ Crayon', 'P'], ['pot', '🪣 Peinture', 'G'], ['hachure', '▨ Hachure', 'Z'], ['point', '📍 Point', 'O'], ['symbole', '⊕ Équipement', 'Q'], ['piece', '⬠ Pièce', 'K']]) {
      it(lib, k, () => Outils.choisir(o2), { coche: Outils.outil === o2, outil: true });
    }
    sep();
    it('❓ Aide', 'F1', () => ZAide.ouvrir(ZAide.sujetCourant()));
    it('🖱 Souris et raccourcis', '', () => ZAide.ouvrir('raccourcis'));
    this.afficher(I, e.clientX, e.clientY);
  },
  afficher(items, x, y) {
    const m = document.createElement('div'); m.className = 'menu-flottant menu-ctx'; m.setAttribute('role', 'menu');
    let blocOutils = null;
    for (const t of items) {
      if (t.sep) { m.appendChild(document.createElement('hr')); continue; }
      if (t.titre) { const h = document.createElement('div'); h.className = 'mc-titre'; h.textContent = t.titre; m.appendChild(h); continue; }
      if (t.sousTitre) { blocOutils = document.createElement('div'); blocOutils.className = 'mc-outils'; m.appendChild(blocOutils); continue; }
      const b = document.createElement('button'); b.setAttribute('role', 'menuitem');
      if (t.off) b.disabled = true;
      if (t.outil) { b.className = 'mc-outil' + (t.coche ? ' actif' : ''); b.title = t.texte.replace(/^\S+\s/, '') + ' (' + t.raccourci + ')'; b.innerHTML = `<span>${esc(t.texte.split(' ')[0])}</span><kbd>${esc(t.raccourci)}</kbd>`; }
      else b.innerHTML = `<span class="mc-lib">${esc(t.texte)}</span>${t.raccourci ? `<kbd>${esc(t.raccourci)}</kbd>` : ''}`;
      b.addEventListener('click', ev => { ev.stopPropagation(); m.remove(); t.action && t.action(); });
      (t.outil && blocOutils ? blocOutils : m).appendChild(b);
    }
    document.body.appendChild(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 6)) + 'px'; m.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 6)) + 'px';
    const fermer = ev => { if (ev.type === 'keydown' && ev.key !== 'Escape') return; if (ev.type === 'mousedown' && m.contains(ev.target)) return; m.remove(); document.removeEventListener('mousedown', fermer, true); document.removeEventListener('keydown', fermer, true); };
    setTimeout(() => { document.addEventListener('mousedown', fermer, true); document.addEventListener('keydown', fermer, true); }, 0);
    const premier = m.querySelector('button:not([disabled])'); if (premier) premier.focus();
    return m;
  },
  async renommer(o) {
    const v = await Panneaux.demander('Renommer', 'Nom', o.nom || '');
    if (v === null || v === undefined) return;
    Panneaux.renommer(o, String(v).trim());
  },
  versCalque() {
    const r = $('#e-pos').getBoundingClientRect();
    const items = Doc.d.calques.slice().reverse().map(c => ({ texte: c.nom + (c.visible === false ? ' (masqué)' : c.verrou ? ' (verrouillé)' : ''), action: () => Outils.versCalque(c.id) }));
    ZB.menu(Math.max(200, r.left + 200), Math.max(80, innerHeight / 3), items);
  },
  rotationLibre(o) {
    Outils.selectionner([o.id]);
    const n = $('#cz-rotn'); if (n) { n.focus(); n.select(); } else UI.toast('Glissez la poignée ronde au-dessus de l\'équipement pour le tourner.', 'info');
  }
};
