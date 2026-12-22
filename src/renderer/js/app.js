/* Démarrage, fichiers (nouveau, ouvrir, enregistrer en SVG Inkscape), allègement, raccourcis clavier */
'use strict';
const App = {
  version: '',
  async init() {
    Doc.cfg = await api.getConfig();
    const info = await api.info(); this.version = info.version;
    View.init(); Outils.init(); Panneaux.init();
    if (typeof Vues !== 'undefined') { Vues.init(); ZPlan.init(); }
    if (typeof ZModele !== 'undefined') await ZModele.initialiser();
    if (typeof ZPoints !== 'undefined') { ZPoints.init(); await ZPoints.initialiser(); }
    if (typeof ZSouris !== 'undefined') ZSouris.init();
    if (typeof ZAide !== 'undefined') ZAide.init();
    Outils.suggestionsCouleurs();
    Outils.chargerRatios();
    Doc.on(ev => {
      if (ev.type === 'charge') { View.toutRedessiner(); Outils.vider(); if (Outils.outil !== 'select') Outils.choisir('select'); Panneaux.tout(); this.titre(); $('#vide').hidden = true; requestAnimationFrame(() => View.ajuster()); }
      else { View.maj(ev); Panneaux.calques(); if (!Outils.drag) Panneaux.props(); this.titre(); }
      this.poids();
    });
    const b = (id, fn) => $('#' + id).addEventListener('click', fn);
    b('b-import', () => ImportPdf.lancer()); b('v-import', () => ImportPdf.lancer());
    b('b-nouveau', () => this.nouveau()); b('v-nouveau', () => this.nouveau());
    b('b-ouvrir', () => this.ouvrir()); b('v-ouvrir', () => this.ouvrir());
    b('b-enreg', () => this.enregistrer(false)); b('b-enreg-sous', () => this.enregistrer(true));
    b('b-annuler', () => this.annuler()); b('b-refaire', () => this.retablir());
    b('b-alleger', () => this.alleger()); b('b-fermer', () => Outils.fermerFormes());
    b('b-recap', () => Recap.ouvrir()); b('b-config', () => Config.ouvrir());
    b('b-quitter', () => this.quitter()); b('b-ajuster', () => View.ajuster());
    document.addEventListener('keydown', e => this.clavier(e));
    document.addEventListener('keyup', e => { if (e.code === 'Space') { Outils.espace = false; View.svg.classList.remove('glisse'); } });
    api.on('fermeture-demandee', () => this.quitter());
    api.on('maj-dispo', r => UI.toast(`🆕 Vecto Plans ${r.dispo.version} est disponible : ⚙ Configuration → Mise à jour.`, 'info', 9000));
    window.addEventListener('error', e => api.log('Erreur interface : ' + e.message));
    Panneaux.tout(); Outils.contexte(); this.titre();
    api.pret();
  },
  titre() {
    const d = Doc.d;
    $('#titre-doc').textContent = d ? (Doc.modifie ? '● ' : '') + (Doc.fichier ? Doc.fichier.nom : d.plan ? '🗄 ' + d.plan.plan_name + ' (base de zonage)' : (d.nom || 'Sans titre') + ' (non enregistré)') : '';
    document.title = (d ? (d.nom || 'Plan') + ' — ' : '') + 'Vecto Plans';
    $('#b-annuler').disabled = !Doc.undo.length; $('#b-refaire').disabled = !Doc.redo.length;
    $('#b-annuler').title = Doc.undo.length ? 'Annuler : ' + Doc.undo[Doc.undo.length - 1].label + ' (Ctrl+Z)' : 'Annuler (Ctrl+Z)';
  },
  poids() {
    clearTimeout(this._tp);
    this._tp = setTimeout(() => { if (!Doc.d) { $('#e-poids').textContent = ''; return; } $('#e-poids').textContent = Doc.d.objets.length + ' objets · ≈ ' + UI.ko(Vectorize.poids(Doc.d.objets)); }, 400);
  },
  /* surface réelle (m²) d'une forme fermée */
  surface(o) {
    const ech = (Doc.d && Doc.d.echelle) || 100, k = Math.pow(ech / 1000 / MM, 2);
    if (o.type === 'rect') return o.w * o.h * k;
    if (o.type === 'ellipse') return Math.PI * o.rx * o.ry * k;
    if (o.type === 'path') return Geom.pathArea(o.path) * k;
    return 0;
  },
  async confirmerPerte(extra = '') {
    const r = await UI.choix('Modifications non enregistrées', `Le plan « ${esc(Doc.d.nom)} » a été modifié. ${extra}`, [
      { id: 'annuler', texte: 'Annuler' }, { id: 'perdre', texte: 'Ne pas enregistrer' }, { id: 'enreg', texte: '💾 Enregistrer', primaire: true }]);
    if (r === 'enreg') return await this.enregistrer(false);
    return r === 'perdre';
  },
  async nouveau() {
    if (Doc.d && Doc.modifie && !await this.confirmerPerte()) return;
    const formats = { A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594], A0: [1189, 841] };
    let v;
    const r = await UI.modale({ titre: '🗋 Nouveau plan', petite: true, html: `
      <div class="champ"><span>Nom</span><input id="n-nom" value="Nouveau plan"></div>
      <div class="champ"><span>Format</span><select id="n-f">${Object.keys(formats).map(k => `<option ${k === 'A3' ? 'selected' : ''}>${k}</option>`).join('')}</select></div>
      <div class="champ"><span>Orientation</span><select id="n-o"><option value="p">Paysage</option><option value="v">Portrait</option></select></div>
      <div class="champ"><span>Échelle</span><span>1 : <input id="n-e" type="number" min="1" value="${Doc.cfg.import.echelle || 100}"></span></div>`,
    boutons: [{ id: 'non', texte: 'Annuler' }, { id: 'ok', texte: 'Créer', primaire: true, avant: m => { v = { nom: $('#n-nom', m).value || 'Nouveau plan', f: formats[$('#n-f', m).value], o: $('#n-o', m).value, e: +$('#n-e', m).value || 100 }; } }] });
    if (r !== 'ok') return;
    const [W, H] = v.o === 'p' ? v.f : [v.f[1], v.f[0]];
    Doc.charger(Doc.vierge({ largeur: W * MM, hauteur: H * MM, nom: v.nom, echelle: v.e }));
  },
  async ouvrir() {
    if (Doc.d && Doc.modifie && !await this.confirmerPerte()) return;
    try {
      const f = await api.openSvg(); if (!f) return;
      const xml = new DOMParser().parseFromString(f.texte, 'image/svg+xml');
      const d = SvgIO.importSvg(xml, { nomFichier: f.nom });
      Doc.charger(d, { chemin: f.chemin, nom: f.nom });
      UI.toast(`${f.nom} : ${d.objets.length} objets, ${d.calques.length} calques`, 'ok');
    } catch (e) { UI.erreur(e); }
  },
  async enregistrer(sous) {
    if (!Doc.d) return false;
    Outils.fermerSaisie(); if (Outils.pen) Outils.finirPen();
    try {
      const nom = Doc.fichier ? Doc.fichier.nom : (Doc.d.nom || 'plan') + '.svg';
      const contenu = SvgIO.exportSvg(Doc.d, { version: this.version, nomFichier: nom });
      const r = await api.saveSvg({ contenu, nom: (Doc.d.nom || 'plan').replace(/[\\/:*?"<>|]/g, '_'), chemin: Doc.fichier && Doc.fichier.chemin, sous });
      if (!r) return false;
      Doc.fichier = { chemin: r.chemin, nom: r.nom }; Doc.modifie = false; this.titre();
      UI.toast(`Enregistré : ${r.nom} (${UI.ko(r.taille)})`, 'ok');
      return true;
    } catch (e) { UI.erreur(e); return false; }
  },
  annuler() { const l = Doc.annuler(); if (l) { Outils.changementSel(); UI.toast('Annulé : ' + l, '', 1200); } },
  retablir() { const l = Doc.retablir(); if (l) { Outils.changementSel(); UI.toast('Rétabli : ' + l, '', 1200); } },
  async quitter() {
    if (Doc.d && Doc.modifie && !await this.confirmerPerte('L\'application va se fermer.')) return;
    api.quitter();
  },

  /* ---------- allègement du fichier ---------- */
  async alleger() {
    if (!Doc.d) return;
    const o = Doc.cfg.import, aFond = Doc.d.objets.some(x => x.type === 'image');
    const avant = Vectorize.poids(Doc.d.objets);
    let v;
    const r = await UI.modale({ titre: '🪶 Alléger le fichier', petite: true, html: `
      <p>Taille estimée actuelle : <b>${UI.ko(avant)}</b> (${Doc.d.objets.length} objets).</p>
      <div class="champ"><span>Précision</span><select id="a-p">${[0, 1, 2, 3].map(p => `<option value="${p}" ${+o.precision === p ? 'selected' : ''}>${p} décimale(s)</option>`).join('')}</select></div>
      <div class="champ"><span>Simplification</span><span><input id="a-s" type="number" min="0" step="0.05" value="${o.toleranceSimplif}"> pt</span></div>
      <div class="champ"><span>Micro-segments</span><span>&lt; <input id="a-m" type="number" min="0" step="0.1" value="${o.microSegment}"> pt</span></div>
      <div class="champ"><span></span><label><input id="a-r" type="checkbox"> Fusionner les tracés importés non nommés par calque et par style (formes non séparées)</label></div>
      <div class="champ"><span></span><label><input id="a-v" type="checkbox" checked> Supprimer les calques vides</label></div>
      ${aFond ? '<div class="champ"><span></span><label><input id="a-f" type="checkbox"> Supprimer l\'image de fond du PDF</label></div>' : ''}
      <p class="note">Les formes dessinées et les objets nommés ne sont ni fusionnés ni déplacés. Annulable (Ctrl+Z).</p>`,
    boutons: [{ id: 'non', texte: 'Annuler' }, { id: 'ok', texte: 'Alléger', primaire: true, avant: m => { v = { precision: +$('#a-p', m).value, toleranceSimplif: +$('#a-s', m).value || 0, microSegment: +$('#a-m', m).value || 0, regrouper: $('#a-r', m).checked, vides: $('#a-v', m).checked, fond: $('#a-f', m) ? $('#a-f', m).checked : false }; } }] });
    if (r !== 'ok') return;
    let st;
    Doc.tx('Alléger', () => {
      for (const x of Doc.d.objets) Doc.touch(x);
      let objs = Doc.d.objets;
      if (v.fond) objs = objs.filter(x => x.type !== 'image');
      const res = Vectorize.allegerDoc(objs, v); st = res.stats;
      const garde = new Set(res.objets.map(x => x.id));
      for (const x of Doc.d.objets) if (!garde.has(x.id) && Doc.cur && !Doc.cur.avant.has(x.id)) Doc.touch(x);
      Doc.d.objets = res.objets;
      // miniatures plus utilisées
      const utilisees = new Set(Doc.d.objets.filter(x => x.type === 'mini').map(x => x.mini));
      for (const k of Object.keys(Doc.d.minis)) if (!utilisees.has(k)) delete Doc.d.minis[k];
      if (v.vides) { const pleins = new Set(Doc.d.objets.map(x => x.calque)); const restants = Doc.d.calques.filter(c => pleins.has(c.id) || c.id === Doc.d.actif); if (restants.length) Doc.d.calques = restants; }
    });
    Outils.vider();
    const apres = Vectorize.poids(Doc.d.objets);
    UI.modale({ titre: '🪶 Fichier allégé', petite: true, html: `<div class="stats" style="grid-template-columns:1fr 1fr"><div><b>${UI.ko(avant)} → ${UI.ko(apres)}</b>taille estimée (−${Math.max(0, Math.round((1 - apres / avant) * 100))} %)</div>
      <div><b>${st.objetsAvant} → ${Doc.d.objets.length}</b>objets</div><div><b>${st.segmentsAvant.toLocaleString('fr-FR')} → ${st.segmentsApres.toLocaleString('fr-FR')}</b>segments</div><div><b>${st.doublons}</b>doublons supprimés</div></div>` });
  },

  /* ---------- clavier ---------- */
  clavier(e) {
    if (UI.modaleOuverte) return;
    const k = e.key, ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && k.toLowerCase() === 's') { e.preventDefault(); this.enregistrer(e.shiftKey); return; }
    if (ctrl && k.toLowerCase() === 'o') { e.preventDefault(); this.ouvrir(); return; }
    if (ctrl && k.toLowerCase() === 'i') { e.preventDefault(); ImportPdf.lancer(); return; }
    if (UI.enFocus()) return;
    if (!Doc.d) return;
    if (ctrl && k.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) this.retablir(); else this.annuler(); return; }
    if (ctrl && k.toLowerCase() === 'y') { e.preventDefault(); this.retablir(); return; }
    if (ctrl && k.toLowerCase() === 'd') { e.preventDefault(); Outils.dupliquer(); return; }
    if (ctrl && k.toLowerCase() === 'a') {
      e.preventDefault();
      if (Outils.outil === 'noeuds') { for (const o of Outils.chemins()) o.path.sub.forEach((s, si) => s.n.forEach((n, i) => Outils.nsel.add(Outils.cle(o.id, si, i)))); Outils.overlay(); Outils.contexte(); }
      else Outils.selectionner(Doc.d.objets.filter(o => Doc.modifiable(o)).map(o => o.id));
      return;
    }
    if (k === ' ' || e.code === 'Space') { Outils.espace = true; e.preventDefault(); return; }
    if (k === 'Escape') {
      if (Outils.drag && Outils.drag.annuler) { Outils.drag.annuler(); Outils.drag = null; return; }
      if (Outils.pen) { Outils.finirPen(); return; }
      if (Outils.outil !== 'select') { Outils.choisir('select'); return; }
      Outils.vider(); return;
    }
    if (k === 'Enter' && Outils.pen) { Outils.finirPen(); return; }
    if (k === 'Backspace' && Outils.pen) { Outils.pen.n.pop(); if (!Outils.pen.n.length) Outils.pen = null; Outils.apercuPen(null); e.preventDefault(); return; }
    if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); Outils.supprimer(); return; }
    if (k.startsWith('Arrow')) {
      e.preventDefault();
      const pas = (e.shiftKey ? 10 : 1) / View.z * (e.altKey ? 0.2 : 2);
      Outils.deplacerClavier(k === 'ArrowLeft' ? -pas : k === 'ArrowRight' ? pas : 0, k === 'ArrowUp' ? -pas : k === 'ArrowDown' ? pas : 0); return;
    }
    if (k === 'Home') { Outils.ordre('haut'); return; }
    if (k === 'End') { Outils.ordre('bas'); return; }
    if (ctrl) return;
    const raccourcis = { s: 'select', n: 'noeuds', r: 'rect', c: 'cercle', e: 'ellipse', b: 'bezier', t: 'texte', m: 'mini', h: 'main', p: 'crayon', g: 'pot', x: 'gomme', F2: 'noeuds' };
    if (raccourcis[k] || raccourcis[k.toLowerCase()]) { Outils.choisir(raccourcis[k] || raccourcis[k.toLowerCase()]); return; }
    if (k === '5') View.ajuster();
    else if (k === '1') View.zoomA(1 / View.z);
    else if (k === '+' || k === '=') View.zoomA(1.25);
    else if (k === '-') View.zoomA(0.8);
    else if (k === '3') { const b = View.bboxDe(Outils.objets()); if (b) View.ajuster(b); }
  }
};
App.init().catch(e => { console.error(e); UI.erreur(e); });
