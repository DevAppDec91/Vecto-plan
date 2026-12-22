/* Outils de dessin et d'édition : sélection / transformation, nœuds (façon Inkscape), rectangle, cercle, ellipse,
   courbes de Bézier, texte, miniatures ; vue (zoom, déplacement, pincement) ; accroche aux nœuds */
'use strict';
const Outils = {
  outil: 'select',
  sel: new Set(),            // objets sélectionnés
  nsel: new Set(),           // nœuds sélectionnés : "idObjet|sous-chemin|nœud"
  drag: null,
  pointeurs: new Map(),
  espace: false,
  segMode: 'deplacer',       // glisser un segment : déplacer ou courber
  accroche: true,
  fermetureAuto: true,       // Bézier : fermeture si on termine près du départ
  miniChoisie: null,
  pen: null,
  texteDefaut: { taille: 10, couleur: '#111827', rot: 0, police: 'Arial', gras: false },
  rectRayon: 0,
  survol: null,

  init() {
    const s = View.svg;
    s.addEventListener('pointerdown', e => this.down(e));
    s.addEventListener('pointermove', e => this.move(e));
    s.addEventListener('pointerup', e => this.up(e));
    s.addEventListener('pointercancel', e => this.up(e, true));
    s.addEventListener('wheel', e => { e.preventDefault(); const f = Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015)); View.zoomA(f, e.clientX, e.clientY); }, { passive: false });
    s.addEventListener('contextmenu', e => e.preventDefault());
    s.addEventListener('pointerleave', () => { if (this.posGomme) { this.posGomme = null; this.overlay(); } });
    // glisser-déposer d'une miniature depuis le panneau
    const zone = $('#zone');
    zone.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('text/vp-mini')) e.preventDefault(); });
    zone.addEventListener('drop', e => {
      const id = e.dataTransfer.getData('text/vp-mini'); if (!id || !Doc.d) return;
      e.preventDefault(); const p = View.versDoc(e.clientX, e.clientY); this.insererMini(id, p[0], p[1]);
    });
    $$('#outils [data-outil]').forEach(b => b.addEventListener('click', () => this.choisir(b.dataset.outil)));
    this.choisir('select');
  },

  /* ---------- sélection ---------- */
  objets() { return [...this.sel].map(id => Doc.objet(id)).filter(Boolean); },
  selectionner(ids, ajouter = false) {
    if (!ajouter) this.sel.clear();
    for (const id of ids) this.sel.add(id);
    this.nsel.clear();
    this.changementSel();
  },
  basculer(id) { if (this.sel.has(id)) this.sel.delete(id); else this.sel.add(id); this.changementSel(); },
  vider() { this.sel.clear(); this.nsel.clear(); this.changementSel(); },
  changementSel() {
    for (const id of [...this.sel]) if (!Doc.objet(id)) this.sel.delete(id);
    this.overlay(); this.contexte();
    if (typeof Panneaux !== 'undefined') { Panneaux.props(); if (Panneaux.marquerSel) Panneaux.marquerSel(); }
    const n = this.sel.size;
    $('#e-sel').textContent = n ? (n === 1 ? (this.objets()[0].nom || this.libelle(this.objets()[0])) + ' sélectionné' : n + ' objets sélectionnés') : '';
  },
  libelle(o) {
    return { path: 'Chemin', rect: 'Rectangle', ellipse: 'Ellipse', text: 'Texte « ' + String(o.texte || '').slice(0, 20) + ' »', mini: 'Miniature ' + ((Doc.d.minis[o.mini] || {}).nom || ''), image: 'Image' }[o.type] || o.type;
  },

  choisir(outil) {
    if (this.pen && outil !== 'bezier') this.finirPen();
    this.outil = outil;
    $$('#outils [data-outil]').forEach(b => b.classList.toggle('actif', b.dataset.outil === outil));
    View.svg.setAttribute('class', 'outil-' + outil);
    if (outil === 'noeuds') {
      // les rectangles et ellipses sélectionnés deviennent des chemins pour l'édition des nœuds
      const conv = this.objets().filter(o => (o.type === 'rect' || o.type === 'ellipse') && Doc.modifiable(o));
      if (conv.length) { Doc.tx('Objet en chemin', () => conv.forEach(o => this.enChemin(o))); UI.toast('Forme convertie en chemin pour l\'édition des nœuds.', 'info'); }
    }
    if (outil === 'mini' && !this.miniChoisie) { Panneaux.onglet('equip'); UI.toast('Choisissez une miniature dans l\'onglet Équipements (pictogrammes).', 'info'); }
    const aides = {
      select: 'Clic : sélectionner · Maj+clic : ajouter · glisser : déplacer · poignées : redimensionner (Maj = proportions) / tourner · double-clic : nœuds',
      noeuds: 'Clic sur un nœud ou un segment · glisser : déplacer (Alt : courber le segment) · double-clic sur un segment : ajouter un nœud · Suppr : supprimer',
      rect: 'Glisser pour tracer un rectangle · Maj : carré', cercle: 'Glisser depuis le centre', ellipse: 'Glisser pour tracer une ellipse · Maj : cercle',
      bezier: 'Clic : angle · clic-glisser : courbe · clic sur le 1er nœud : fermer · Entrée / double-clic : terminer · Retour arrière : annuler le dernier nœud',
      texte: 'Clic pour placer un texte',
      pot: 'Clic dans une forme pour la remplir, ou dans une zone fermée par des traits pour créer une forme remplie · Maj+clic : couleur du contour',
      crayon: 'Dessinez à main levée : le tracé est lissé selon la finesse choisie',
      gomme: 'Glissez sur les traits à effacer (ou sur les objets à supprimer selon le mode)', mini: 'Clic pour insérer la miniature choisie (nom automatique) · Échap pour arrêter', main: 'Glisser pour déplacer la vue · molette : zoom'
    };
    $('#e-aide').textContent = aides[outil] || '';
    this.overlay(); this.contexte();
  },

  /* ---------- évènements pointeur ---------- */
  pos(e) { return View.versDoc(e.clientX, e.clientY); },
  down(e) {
    if (!Doc.d) return;
    this.fermerSaisie();
    View.svg.setPointerCapture(e.pointerId);
    this.pointeurs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointeurs.size === 2) {   // deux doigts : pincement / déplacement
      if (this.drag && this.drag.annuler) this.drag.annuler();
      const [a, b] = [...this.pointeurs.values()];
      this.drag = { type: 'pince', d0: Math.hypot(a.x - b.x, a.y - b.y), m0: [(a.x + b.x) / 2, (a.y + b.y) / 2], z0: View.z, tx0: View.tx, ty0: View.ty };
      return;
    }
    if (this.pointeurs.size > 2) return;
    if (e.button === 1 || (e.button === 0 && (this.espace || this.outil === 'main'))) { this.debutPan(e); return; }
    if (e.button === 2) return;
    // double-clic / double-tape détecté ici (l'évènement dblclick n'est pas fiable au doigt ni quand la couche de dessus est redessinée)
    const t = performance.now(), dc = this._dernier;
    this.double = !!(dc && t - dc.t < 450 && Math.hypot(e.clientX - dc.x, e.clientY - dc.y) < 8);
    this._dernier = this.double ? null : { t, x: e.clientX, y: e.clientY };
    if (this.double && (this.outil === 'select' || this.outil === 'noeuds' || this.outil === 'texte')) { this.dbl(e); return; }
    const p = this.pos(e);
    const h = this['down_' + this.outil]; if (h) h.call(this, e, p);
  },
  move(e) {
    if (!Doc.d) return;
    if (this.pointeurs.has(e.pointerId)) this.pointeurs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const p = this.pos(e);
    const ech = Doc.d.echelle || 100;
    $('#e-pos').textContent = `X ${UI.nombre(p[0] / MM)} mm · Y ${UI.nombre(p[1] / MM)} mm  (réel ${UI.nombre(p[0] / MM * ech / 1000, 2)} m ; ${UI.nombre(p[1] / MM * ech / 1000, 2)} m)`;
    const d = this.drag;
    if (d && d.type === 'pince') {
      if (this.pointeurs.size < 2) return;
      const [a, b] = [...this.pointeurs.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y), m = [(a.x + b.x) / 2, (a.y + b.y) / 2];
      const r = View.svg.getBoundingClientRect();
      const nz = Math.max(0.02, Math.min(200, d.z0 * dist / d.d0));
      const mx0 = d.m0[0] - r.left, my0 = d.m0[1] - r.top;
      View.z = nz; View.tx = m[0] - r.left - (mx0 - d.tx0) * nz / d.z0; View.ty = m[1] - r.top - (my0 - d.ty0) * nz / d.z0;
      View.appliquerVue(); return;
    }
    if (d && d.move) { d.move(e, p); return; }
    if (this.outil === 'bezier' && this.pen) this.apercuPen(p, e);
    if (this.outil === 'gomme') { this.posGomme = p; this.overlay(); }
  },
  up(e, annule) {
    this.pointeurs.delete(e.pointerId);
    const d = this.drag;
    if (d && d.type === 'pince') { if (this.pointeurs.size === 0) this.drag = null; return; }
    this.drag = null;
    if (d && d.up) { if (annule && d.annuler) d.annuler(); else d.up(e, this.pos(e)); }
    View.svg.classList.remove('glisse');
  },
  dbl(e) {
    if (!Doc.d) return;
    const p = this.pos(e);
    if (this.outil === 'bezier' && this.pen) { this.finirPen(false, true); return; }
    if (this.outil === 'select') {
      const o = View.objetSous(p[0], p[1]);
      if (!o) return;
      if (o.type === 'text') { this.editerTexte(o); return; }
      if (o.type === 'path' || o.type === 'rect' || o.type === 'ellipse') { this.selectionner([o.id]); this.choisir('noeuds'); }
      return;
    }
    if (this.outil === 'noeuds') {
      const h = this.segmentSous(p);
      if (h) {
        const o = Doc.objet(h.id);
        Doc.tx('Ajouter un nœud', () => { Doc.touch(o); const j = Geom.insertNode(o.path.sub[h.sub], h.seg, h.t); this.nsel.clear(); this.nsel.add(o.id + '|' + h.sub + '|' + j); });
        UI.toast('Nœud ajouté', 'ok', 1200);
      }
    }
  },
  debutPan(e) {
    const x0 = e.clientX, y0 = e.clientY, tx0 = View.tx, ty0 = View.ty;
    View.svg.classList.add('glisse');
    this.drag = { move: (ev) => { View.tx = tx0 + ev.clientX - x0; View.ty = ty0 + ev.clientY - y0; View.appliquerVue(); }, up: () => {} };
  },

  /* ---------- accroche aux nœuds ---------- */
  indexAccroche(exclure) {
    const v = Doc.version || 0;
    if (!this._idx || this._idx.v !== v || this._idx.excl !== exclure) {
      const cell = 20, grid = new Map(), add = (x, y) => { const k = Math.floor(x / cell) + ':' + Math.floor(y / cell); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push([x, y]); };
      let n = 0;
      for (const o of Doc.d.objets) {
        if (exclure && exclure.has(o.id)) continue;
        const c = Doc.calque(o.calque); if (!c || c.visible === false || o.type === 'image') continue;
        if (o.type === 'path') { for (const s of o.path.sub) for (const nd of s.n) { add(nd.x, nd.y); if (++n > 400000) break; } }
        else if (o.type === 'ellipse') { add(o.cx, o.cy); }
        else { const k = View.coins(o); if (k) k.forEach(p => add(p[0], p[1])); }
      }
      this._idx = { v, excl: exclure, grid, cell };
    }
    return this._idx;
  },
  accrocher(p, exclure, ignorer) {
    if (!this.accroche || !Doc.d) return p;
    const I = this.indexAccroche(exclure), r = 8 / View.z, c = I.cell;
    let best = null, bd = r;
    const span = Math.ceil(r / c);
    const cx = Math.floor(p[0] / c), cy = Math.floor(p[1] / c);
    for (let i = -span; i <= span; i++) for (let j = -span; j <= span; j++) {
      for (const q of I.grid.get((cx + i) + ':' + (cy + j)) || []) {
        if (ignorer && ignorer(q)) continue;
        const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < bd) { bd = d; best = q; }
      }
    }
    this.marqueAccroche = best;
    return best ? [best[0], best[1]] : p;
  },

  /* ---------- outil Sélection ---------- */
  down_select(e, p) {
    const h = e.target.dataset && e.target.dataset.h;
    const objs = this.objets().filter(o => Doc.modifiable(o));
    if (h && objs.length) { this.debutTransfo(h, p, objs, e); return; }
    const o = View.objetSous(p[0], p[1]);
    if (o) {
      if (e.shiftKey) { this.basculer(o.id); return; }
      if (!this.sel.has(o.id)) this.selectionner([o.id]);
      this.debutDeplacement(p, e);
      return;
    }
    if (!e.shiftKey) this.vider();
    this.debutElastique(p, e);
  },
  debutElastique(p0, e) {
    const r = UI.svg('rect', { class: 'ov-elastique' }, View.ov), ajout = e.shiftKey;
    this.drag = {
      move: (ev, p) => {
        const a = View.versEcran(p0[0], p0[1]), b = View.versEcran(p[0], p[1]);
        r.setAttribute('x', Math.min(a[0], b[0])); r.setAttribute('y', Math.min(a[1], b[1]));
        r.setAttribute('width', Math.abs(b[0] - a[0])); r.setAttribute('height', Math.abs(b[1] - a[1]));
      },
      up: (ev, p) => {
        r.remove();
        const x0 = Math.min(p0[0], p[0]), x1 = Math.max(p0[0], p[0]), y0 = Math.min(p0[1], p[1]), y1 = Math.max(p0[1], p[1]);
        if ((x1 - x0) * View.z < 3 && (y1 - y0) * View.z < 3) { this.overlay(); return; }
        const ids = Doc.d.objets.filter(o => Doc.modifiable(o)).filter(o => { const bb = View.bbox(o); return bb.x >= x0 && bb.y >= y0 && bb.x + bb.w <= x1 && bb.y + bb.h <= y1; }).map(o => o.id);
        this.selectionner(ids, ajout);
      },
      annuler: () => r.remove()
    };
  },
  debutDeplacement(p0, e) {
    const objs = this.objets().filter(o => Doc.modifiable(o));
    if (!objs.length) return;
    let commence = false, depart = null;
    const excl = new Set(objs.map(o => o.id));
    const bb0 = View.bboxDe(objs);
    this.drag = {
      move: (ev, p) => {
        let dx = p[0] - p0[0], dy = p[1] - p0[1];
        if (!commence) { if (Math.hypot(dx, dy) * View.z < 3) return; commence = true; Doc.debut('Déplacer'); objs.forEach(o => Doc.touch(o)); depart = objs.map(o => Doc.clone(o)); }
        if (ev.ctrlKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        if (this.accroche && !ev.altKey) {
          // accroche du coin haut-gauche ou du centre de la sélection
          const cands = [[bb0.x, bb0.y], [bb0.x + bb0.w / 2, bb0.y + bb0.h / 2], [bb0.x + bb0.w, bb0.y + bb0.h]];
          for (const c of cands) { const q = this.accrocher([c[0] + dx, c[1] + dy], excl); if (this.marqueAccroche) { dx = q[0] - c[0]; dy = q[1] - c[1]; break; } }
        }
        objs.forEach((o, i) => this.transformer(depart[i], o, Geom.tr(dx, dy), {}));
        objs.forEach(o => View.dessiner(o)); this.overlay();
      },
      up: () => { if (commence) Doc.fin(); this.marqueAccroche = null; this.overlay(); },
      annuler: () => { if (commence) Doc.abandon(); }
    };
  },
  /* applique une transformation affine à un objet (o0 : état de départ, o : objet modifié) */
  transformer(o0, o, M, { rot = 0, sx = 1, sy = 1 } = {}) {
    if (o.type === 'path') { o.path = Geom.transformPath(Geom.clonePath(o0.path), M); return; }
    if (o.type === 'point') { const a = Geom.ap(M, o0.x, o0.y), b = Geom.ap(M, o0.lx, o0.ly); o.x = a[0]; o.y = a[1]; o.lx = b[0]; o.ly = b[1]; return; }
    if (o.type === 'text') {
      const a = Geom.ap(M, o0.x, o0.y); o.x = a[0]; o.y = a[1];
      o.taille = Math.max(0.5, o0.taille * Math.sqrt(Math.abs(sx * sy)));
      o.rot = ((o0.rot || 0) + rot) % 360; return;
    }
    let cx, cy;
    if (o.type === 'ellipse') { cx = o0.cx; cy = o0.cy; } else { cx = o0.x + o0.w / 2; cy = o0.y + o0.h / 2; }
    const c = Geom.ap(M, cx, cy);
    const r = (o0.rot || 0) * Math.PI / 180;
    let fx = Math.hypot(sx * Math.cos(r), sy * Math.sin(r)), fy = Math.hypot(sx * Math.sin(r), sy * Math.cos(r));
    if (o.type === 'mini') fx = fy = Math.sqrt(fx * fy);
    o.rot = (((o0.rot || 0) + rot) % 360 + 360) % 360; if (o.rot > 180) o.rot -= 360;
    if (o.type === 'ellipse') { o.cx = c[0]; o.cy = c[1]; o.rx = o0.rx * fx; o.ry = o0.ry * fy; }
    else { o.w = o0.w * fx; o.h = o0.h * fy; o.x = c[0] - o.w / 2; o.y = c[1] - o.h / 2; }
  },
  debutTransfo(h, p0, objs, e) {
    Doc.debut(h === 'rot' ? 'Rotation' : 'Redimensionner');
    objs.forEach(o => Doc.touch(o));
    const depart = objs.map(o => Doc.clone(o));
    const b = View.bboxDe(objs);
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    const a0 = Math.atan2(p0[1] - cy, p0[0] - cx);
    this.drag = {
      move: (ev, p) => {
        let M, opt;
        if (h === 'rot') {
          let a = (Math.atan2(p[1] - cy, p[0] - cx) - a0) * 180 / Math.PI;
          if (ev.ctrlKey || ev.shiftKey) a = Math.round(a / 15) * 15;
          M = Geom.rot(a, cx, cy); opt = { rot: a };
          $('#e-aide').textContent = 'Rotation : ' + UI.nombre(a, 1) + '°';
        } else {
          const ax = h.includes('w') ? b.x + b.w : h.includes('e') ? b.x : cx;
          const ay = h.includes('n') ? b.y + b.h : h.includes('s') ? b.y : cy;
          let sx = h.includes('e') || h.includes('w') ? (p[0] - ax) / ((h.includes('w') ? b.x : b.x + b.w) - ax || 1) : 1;
          let sy = h.includes('n') || h.includes('s') ? (p[1] - ay) / ((h.includes('n') ? b.y : b.y + b.h) - ay || 1) : 1;
          if (ev.shiftKey || objs.every(o => o.type === 'mini' || o.type === 'text')) { const s = h.length === 2 ? Math.max(Math.abs(sx), Math.abs(sy)) : (sx !== 1 ? Math.abs(sx) : Math.abs(sy)); sx = Math.sign(sx || 1) * s; sy = Math.sign(sy || 1) * s; }
          if (Math.abs(sx) < 1e-3) sx = 1e-3; if (Math.abs(sy) < 1e-3) sy = 1e-3;
          M = Geom.sc(sx, sy, ax, ay); opt = { sx, sy };
          $('#e-aide').textContent = 'Échelle : ' + UI.nombre(sx * 100, 0) + ' % × ' + UI.nombre(sy * 100, 0) + ' %';
        }
        objs.forEach((o, i) => this.transformer(depart[i], o, M, opt));
        objs.forEach(o => View.dessiner(o)); this.overlay();
      },
      up: () => { Doc.fin(); this.choisir(this.outil); },
      annuler: () => Doc.abandon()
    };
  },

  /* ---------- outil Nœuds ---------- */
  chemins() { return this.objets().filter(o => o.type === 'path'); },
  cle(id, s, i) { return id + '|' + s + '|' + i; },
  decode(k) { const [id, s, i] = k.split('|'); return { id, s: +s, i: +i }; },
  noeudsVisibles() {   // nœuds à afficher (dans la vue, 5 000 au plus)
    const r = View.svg.getBoundingClientRect();
    const [x0, y0] = View.versDoc(r.left, r.top), [x1, y1] = View.versDoc(r.right, r.bottom);
    const out = []; let trop = false;
    for (const o of this.chemins()) o.path.sub.forEach((s, si) => s.n.forEach((n, i) => {
      if (n.x < x0 || n.x > x1 || n.y < y0 || n.y > y1) return;
      if (out.length >= 5000) { trop = true; return; }
      out.push({ o, si, i, n, s });
    }));
    this.tropDeNoeuds = trop;
    return out;
  },
  segmentSous(p) {
    const tol = 6 / View.z;
    let best = null;
    for (const o of this.chemins()) { if (!Doc.modifiable(o)) continue; const h = Geom.hitPath(o.path, p[0], p[1], tol); if (h && (!best || h.d < best.d)) best = Object.assign(h, { id: o.id }); }
    return best;
  },
  down_noeuds(e, p) {
    const t = e.target.dataset || {};
    if (t.nk) {   // nœud
      const k = t.nk;
      if (e.shiftKey) { if (this.nsel.has(k)) this.nsel.delete(k); else this.nsel.add(k); this.overlay(); this.contexte(); return; }
      if (!this.nsel.has(k)) { this.nsel.clear(); this.nsel.add(k); }
      this.debutDragNoeuds(p, k); this.contexte(); return;
    }
    if (t.hk) { this.debutDragPoignee(t.hk, t.hw); return; }
    const seg = this.segmentSous(p);
    if (seg) {
      const o = Doc.objet(seg.id), s = o.path.sub[seg.sub];
      const ka = this.cle(o.id, seg.sub, seg.seg), kb = this.cle(o.id, seg.sub, (seg.seg + 1) % s.n.length);
      if (!e.shiftKey) this.nsel.clear();
      this.nsel.add(ka); this.nsel.add(kb);
      const courber = (this.segMode === 'courber') !== e.altKey;
      if (courber) this.debutCourbure(o, seg, p); else this.debutDragNoeuds(p, ka, [ka, kb]);
      this.contexte(); return;
    }
    const o = View.objetSous(p[0], p[1]);
    if (o && o.type !== 'path' && (o.type === 'rect' || o.type === 'ellipse') && Doc.modifiable(o)) {
      Doc.tx('Objet en chemin', () => this.enChemin(o)); this.selectionner([o.id], e.shiftKey); return;
    }
    if (o && o.type === 'path') { if (!this.sel.has(o.id)) this.selectionner([o.id], e.shiftKey); return; }
    if (!e.shiftKey) this.nsel.clear();
    // élastique : sélection des nœuds dans le rectangle
    const r = UI.svg('rect', { class: 'ov-elastique' }, View.ov);
    this.drag = {
      move: (ev, q) => { const a = View.versEcran(p[0], p[1]), b = View.versEcran(q[0], q[1]); r.setAttribute('x', Math.min(a[0], b[0])); r.setAttribute('y', Math.min(a[1], b[1])); r.setAttribute('width', Math.abs(b[0] - a[0])); r.setAttribute('height', Math.abs(b[1] - a[1])); },
      up: (ev, q) => {
        r.remove();
        const x0 = Math.min(p[0], q[0]), x1 = Math.max(p[0], q[0]), y0 = Math.min(p[1], q[1]), y1 = Math.max(p[1], q[1]);
        if ((x1 - x0) * View.z < 3 && (y1 - y0) * View.z < 3) { if (!e.shiftKey && !o) this.vider(); this.overlay(); this.contexte(); return; }
        for (const ob of this.chemins()) ob.path.sub.forEach((s, si) => s.n.forEach((n, i) => { if (n.x >= x0 && n.x <= x1 && n.y >= y0 && n.y <= y1) this.nsel.add(this.cle(ob.id, si, i)); }));
        this.overlay(); this.contexte();
      }
    };
  },
  debutDragNoeuds(p0, kSaisi, cles) {
    const keys = cles || [...this.nsel];
    const parObj = new Map();
    for (const k of keys) { const d = this.decode(k); const o = Doc.objet(d.id); if (!o || !Doc.modifiable(o)) continue; if (!parObj.has(o)) parObj.set(o, []); parObj.get(o).push(d); }
    if (!parObj.size) return;
    let commence = false, depart = null;
    const saisi = this.decode(kSaisi), oS = Doc.objet(saisi.id), nS = oS.path.sub[saisi.s].n[saisi.i];
    const x0 = nS.x, y0 = nS.y;
    const mobiles = new Set(keys.map(k => { const d = this.decode(k); const o = Doc.objet(d.id); const n = o && o.path.sub[d.s] && o.path.sub[d.s].n[d.i]; return n ? n.x + ',' + n.y : ''; }));
    this.drag = {
      move: (ev, p) => {
        let dx = p[0] - p0[0], dy = p[1] - p0[1];
        if (!commence) { if (Math.hypot(dx, dy) * View.z < 2) return; commence = true; Doc.debut('Déplacer des nœuds'); for (const o of parObj.keys()) Doc.touch(o); depart = new Map([...parObj.keys()].map(o => [o, Geom.clonePath(o.path)])); }
        if (ev.ctrlKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        if (!ev.altKey) { const q = this.accrocher([x0 + dx, y0 + dy], null, pt => mobiles.has(pt[0] + ',' + pt[1])); dx = q[0] - x0; dy = q[1] - y0; }
        for (const [o, L] of parObj) {
          o.path = Geom.clonePath(depart.get(o));
          for (const d of L) { const n = o.path.sub[d.s] && o.path.sub[d.s].n[d.i]; if (n) Geom.moveNode(n, dx, dy); }
          View.dessiner(o);
        }
        this.overlay();
      },
      up: () => { if (commence) Doc.fin(); this.marqueAccroche = null; this.overlay(); },
      annuler: () => { if (commence) Doc.abandon(); }
    };
  },
  debutDragPoignee(hk, which) {
    const d = this.decode(hk), o = Doc.objet(d.id); if (!o || !Doc.modifiable(o)) return;
    Doc.debut('Modifier une poignée'); Doc.touch(o);
    this.drag = {
      move: (ev, p) => {
        const n = o.path.sub[d.s].n[d.i];
        if (ev.ctrlKey) { const a = Math.atan2(p[1] - n.y, p[0] - n.x), L = Math.hypot(p[0] - n.x, p[1] - n.y), r = Math.round(a / (Math.PI / 12)) * Math.PI / 12; p = [n.x + L * Math.cos(r), n.y + L * Math.sin(r)]; }
        Geom.moveHandle(n, which, p[0], p[1]);
        View.dessiner(o); this.overlay();
      },
      up: () => { Doc.fin(); this.overlay(); },
      annuler: () => Doc.abandon()
    };
  },
  debutCourbure(o, seg, p0) {
    if (!Doc.modifiable(o)) return;
    let last = p0, commence = false;
    this.drag = {
      move: (ev, p) => {
        if (!commence) { if (Math.hypot(p[0] - p0[0], p[1] - p0[1]) * View.z < 2) return; commence = true; Doc.debut('Courber un segment'); Doc.touch(o); }
        Geom.bendSeg(o.path.sub[seg.sub], seg.seg, seg.t, p[0] - last[0], p[1] - last[1]); last = p;
        View.dessiner(o); this.overlay();
      },
      up: () => { if (commence) Doc.fin(); this.overlay(); },
      annuler: () => { if (commence) Doc.abandon(); }
    };
  },
  /* sélection de nœuds groupée par objet et sous-chemin : Map(objet → Map(sous-chemin → [indices])) */
  groupeNoeuds() {
    const g = new Map();
    for (const k of this.nsel) {
      const d = this.decode(k), o = Doc.objet(d.id); if (!o || o.type !== 'path' || !o.path.sub[d.s] || !Doc.modifiable(o)) continue;
      if (!g.has(o)) g.set(o, new Map()); const m = g.get(o); if (!m.has(d.s)) m.set(d.s, []); m.get(d.s).push(d.i);
    }
    return g;
  },
  segmentsSel() {   // segments dont les deux nœuds sont sélectionnés
    const out = [];
    for (const [o, m] of this.groupeNoeuds()) for (const [si, L] of m) {
      const s = o.path.sub[si], set = new Set(L);
      for (let j = 0; j < Geom.segCount(s); j++) if (set.has(j) && set.has((j + 1) % s.n.length)) out.push({ o, si, j });
    }
    return out;
  },
  opNoeuds(label, fn) {
    const g = this.groupeNoeuds(); if (!g.size) { UI.toast('Sélectionnez d\'abord des nœuds (outil Nœuds).', 'info'); return; }
    Doc.tx(label, () => { for (const o of g.keys()) Doc.touch(o); fn(g); this.nettoyerChemins([...g.keys()]); });
    this.overlay(); this.contexte();
  },
  nettoyerChemins(objs) {
    for (const o of objs) {
      o.path.sub = o.path.sub.filter(s => s.n.length > 1);
      if (!o.path.sub.length) { Doc.supprimer([o.id]); this.sel.delete(o.id); }
    }
  },
  ajouterNoeuds() {
    const segs = this.segmentsSel();
    if (!segs.length) { UI.toast('Sélectionnez deux nœuds voisins (ou cliquez sur un segment), ou double-cliquez sur un segment.', 'info'); return; }
    Doc.tx('Ajouter des nœuds', () => {
      segs.sort((a, b) => b.j - a.j);
      this.nsel.clear();
      for (const { o, si, j } of segs) { Doc.touch(o); const k = Geom.insertNode(o.path.sub[si], j, 0.5); this.nsel.add(this.cle(o.id, si, k)); }
    });
    this.overlay(); this.contexte();
  },
  supprimerNoeuds() {
    this.opNoeuds('Supprimer des nœuds', g => { for (const [o, m] of g) for (const [si, L] of m) Geom.deleteNodes(o.path.sub[si], L); this.nsel.clear(); });
  },
  typeNoeuds(k) { this.opNoeuds('Type de nœud', g => { for (const [o, m] of g) for (const [si, L] of m) for (const i of L) Geom.setNodeType(o.path.sub[si], i, k); }); },
  segmentsEn(type) {
    const segs = this.segmentsSel(); if (!segs.length) { UI.toast('Sélectionnez un segment (ses deux nœuds).', 'info'); return; }
    Doc.tx(type === 'courbe' ? 'Segment en courbe' : 'Segment en droite', () => { for (const { o, si, j } of segs) { Doc.touch(o); if (type === 'courbe') Geom.segToCurve(o.path.sub[si], j); else Geom.segToLine(o.path.sub[si], j); } });
    this.overlay();
  },
  briser() {
    this.opNoeuds('Briser au nœud', g => {
      for (const [o, m] of g) {
        const subs = [];
        o.path.sub.forEach((s, si) => {
          const L = m.get(si);
          if (!L || !L.length) { subs.push(s); return; }
          let cur = s, idx = [...L];
          const n = s.n.length;
          if (s.closed) { const i0 = idx[0]; cur = Geom.breakAt(s, i0)[0]; idx = idx.slice(1).map(k => (k - i0 + n) % n); }
          idx = idx.filter(k => k > 0 && k < cur.n.length - 1).sort((a, b) => b - a);
          const parts = []; let reste = cur;
          for (const k of idx) { const r = Geom.breakAt(reste, k); parts.unshift(r[1]); reste = r[0]; }
          parts.unshift(reste); subs.push(...parts);
        });
        o.path.sub = subs;
      }
      this.nsel.clear();
    });
  },
  relier() {
    const keys = [...this.nsel].map(k => this.decode(k));
    if (keys.length !== 2) { UI.toast('Sélectionnez exactement deux extrémités à relier.', 'info'); return; }
    const [a, b] = keys, oa = Doc.objet(a.id), ob = Doc.objet(b.id);
    const sa = oa.path.sub[a.s], sb = ob.path.sub[b.s];
    const bout = (s, i) => !s.closed && (i === 0 || i === s.n.length - 1);
    if (!bout(sa, a.i) || !bout(sb, b.i)) { UI.toast('Les deux nœuds doivent être des extrémités de chemins ouverts.', 'info'); return; }
    Doc.tx('Relier', () => {
      Doc.touch(oa); Doc.touch(ob);
      if (oa === ob && a.s === b.s) { sa.closed = true; }
      else {
        if (a.i === 0) Geom.reverseSub(sa);
        if (b.i !== 0) Geom.reverseSub(sb);
        const na = sa.n[sa.n.length - 1], nb = sb.n[0];
        let suite = sb.n;
        if (Math.hypot(na.x - nb.x, na.y - nb.y) < 0.01) { if (Geom.hasOut(nb)) { na.ox = nb.ox; na.oy = nb.oy; } suite = sb.n.slice(1); }
        sa.n.push(...suite);
        if (oa === ob) oa.path.sub.splice(b.s, 1);
        else { ob.path.sub.splice(b.s, 1); this.nettoyerChemins([ob]); }
      }
      this.nsel.clear();
    });
    this.overlay(); this.contexte();
  },
  ouvrirFermer() {
    this.opNoeuds('Fermer / ouvrir le chemin', g => { for (const [o, m] of g) for (const si of m.keys()) { const s = o.path.sub[si]; if (s.closed) { const r = Geom.breakAt(s, m.get(si)[0]); o.path.sub.splice(si, 1, ...r); } else if (s.n.length > 2) s.closed = true; } this.nsel.clear(); });
  },

  /* ---------- formes ---------- */
  styleNouveau(type, ferme = true) {
    const c = Doc.calqueActif();
    const st = Doc.styleCalque(c, type === 'path' && ferme ? 'rect' : type);
    if (st.fillOpacity === undefined) delete st.fillOpacity;
    return st;
  },
  verifierCalque() {
    const c = Doc.calqueActif();
    if (!c) { UI.toast('Aucun calque actif.', 'erreur'); return false; }
    if (c.verrou || c.visible === false) { UI.toast(`Le calque « ${c.nom} » est ${c.verrou ? 'verrouillé' : 'masqué'} : choisissez un autre calque.`, 'erreur'); return false; }
    return true;
  },
  debutForme(type, p0, e) {
    if (!this.verifierCalque()) return;
    p0 = this.accrocher(p0);
    const ap = UI.svg(type === 'rect' ? 'rect' : 'ellipse', { class: 'ap-trace' }, View.apercu);
    const geo = (p, ev) => {
      let x0 = p0[0], y0 = p0[1], x1 = p[0], y1 = p[1];
      if (type === 'cercle') { const r = Math.hypot(x1 - x0, y1 - y0); return { cx: x0, cy: y0, rx: r, ry: r }; }
      if (ev.shiftKey) { const s = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); x1 = x0 + Math.sign(x1 - x0 || 1) * s; y1 = y0 + Math.sign(y1 - y0 || 1) * s; }
      const x = Math.min(x0, x1), y = Math.min(y0, y1), w = Math.abs(x1 - x0), h = Math.abs(y1 - y0);
      return type === 'rect' ? { x, y, w, h } : { cx: x + w / 2, cy: y + h / 2, rx: w / 2, ry: h / 2 };
    };
    this.drag = {
      move: (ev, p) => {
        p = ev.altKey ? p : this.accrocher(p);
        const g = geo(p, ev);
        if (type === 'rect') { ap.setAttribute('x', g.x); ap.setAttribute('y', g.y); ap.setAttribute('width', g.w); ap.setAttribute('height', g.h); }
        else { ap.setAttribute('cx', g.cx); ap.setAttribute('cy', g.cy); ap.setAttribute('rx', g.rx); ap.setAttribute('ry', g.ry); }
        const ech = Doc.d.echelle || 100, m = v => UI.nombre(v / MM * ech / 1000, 2) + ' m';
        $('#e-aide').textContent = type === 'rect' ? `${m(g.w)} × ${m(g.h)}` : type === 'cercle' ? `rayon ${m(g.rx)}` : `${m(2 * g.rx)} × ${m(2 * g.ry)}`;
      },
      up: (ev, p) => {
        ap.remove(); this.marqueAccroche = null;
        p = ev.altKey ? p : this.accrocher(p);
        const g = geo(p, ev);
        const taille = type === 'rect' ? Math.min(g.w, g.h) : Math.min(g.rx, g.ry);
        if (taille * View.z < 2) { this.overlay(); return; }
        const o = Doc.tx('Nouvelle forme', () => Doc.ajouter(type === 'rect'
          ? { type: 'rect', x: g.x, y: g.y, w: g.w, h: g.h, rx: this.rectRayon || 0, rot: 0, style: this.styleNouveau('rect') }
          : { type: 'ellipse', cx: g.cx, cy: g.cy, rx: g.rx, ry: g.ry, rot: 0, style: this.styleNouveau('ellipse') }));
        this.selectionner([o.id]);
        if (o.nom) UI.toast('Nommé automatiquement : ' + o.nom, 'ok', 1800);
      },
      annuler: () => ap.remove()
    };
  },
  down_rect(e, p) { this.debutForme('rect', p, e); },
  down_ellipse(e, p) { this.debutForme('ellipse', p, e); },
  down_cercle(e, p) { this.debutForme('cercle', p, e); },

  /* ---------- Bézier ---------- */
  down_bezier(e, p) {
    if (!this.pen && !this.verifierCalque()) return;
    p = e.altKey ? p : this.accrocher(p);
    if (!this.pen) this.pen = { n: [] };
    const N = this.pen.n;
    if (N.length >= 2 && Math.hypot(p[0] - N[0].x, p[1] - N[0].y) * View.z < 9) { this.finirPen(true); return; }
    if (this.double && N.length >= 2) { this.finirPen(false, true); return; }   // double-clic : terminer
    const n = Geom.node(p[0], p[1]); N.push(n);
    const p0 = p;
    this.drag = {
      move: (ev, q) => {
        if (Math.hypot(q[0] - p0[0], q[1] - p0[1]) * View.z < 3) { delete n.ox; delete n.oy; delete n.ix; delete n.iy; n.k = 'c'; }
        else { n.ox = q[0]; n.oy = q[1]; if (N.length > 1) { n.ix = 2 * n.x - q[0]; n.iy = 2 * n.y - q[1]; } n.k = 'y'; }
        this.apercuPen(null);
      },
      up: () => this.apercuPen(null)
    };
    this.apercuPen(null);
  },
  apercuPen(p, e) {
    View.apercu.textContent = '';
    if (!this.pen) return;
    if (p && !(e && e.altKey)) p = this.accrocher(p);
    const N = this.pen.n; if (!N.length) return;
    const tmp = { sub: [{ closed: false, n: N.map(n => Object.assign({}, n)) }] };
    if (p) tmp.sub[0].n.push(Geom.node(p[0], p[1]));
    UI.svg('path', { d: Geom.pathToD(tmp, 3), class: 'ap-trace' }, View.apercu);
    const s = 4 / View.z;
    for (const n of N) UI.svg('rect', { x: n.x - s, y: n.y - s, width: 2 * s, height: 2 * s, fill: '#fff', stroke: '#0ea5e9', 'stroke-width': 1 / View.z }, View.apercu);
    if (this.marqueAccroche) this.overlay();
  },
  finirPen(fermer = false, dbl = false) {
    const pen = this.pen; this.pen = null; View.apercu.textContent = '';
    if (!pen) return;
    const N = pen.n;
    if (N.length < 2) { this.overlay(); return; }
    let closed = fermer;
    if (!closed && this.fermetureAuto && N.length > 2) {
      const a = N[0], b = N[N.length - 1];
      const tol = Vectorize.metresEnPt((Doc.cfg.import || {}).largeurPorte || 1.4, Doc.d.echelle);
      if (Math.hypot(a.x - b.x, a.y - b.y) <= Math.min(tol, 25 / View.z)) { closed = true; if (Math.hypot(a.x - b.x, a.y - b.y) * View.z < 3) { if (Geom.hasIn(b)) { a.ix = b.ix; a.iy = b.iy; } N.pop(); } }
    }
    if (closed) { const a = N[0], b = N[N.length - 1]; if (Math.hypot(a.x - b.x, a.y - b.y) < 1e-6 && N.length > 2) { if (Geom.hasIn(b)) { a.ix = b.ix; a.iy = b.iy; } N.pop(); } }
    const st = this.styleNouveau('path', closed);
    if (!closed) st.fill = 'none';
    const o = Doc.tx('Tracé de Bézier', () => Doc.ajouter({ type: 'path', path: { sub: [{ closed, n: N }] }, style: st }));
    this.selectionner([o.id]);
    UI.toast((closed ? 'Forme fermée' : 'Tracé terminé') + (o.nom ? ' — ' + o.nom : ''), 'ok', 1500);
  },

  /* ---------- texte ---------- */
  down_texte(e, p) {
    const o = View.objetSous(p[0], p[1]);
    if (o && o.type === 'text') { this.selectionner([o.id]); this.editerTexte(o); return; }
    if (!this.verifierCalque()) return;
    this.saisieTexte(p, '', (txt) => {
      if (!txt.trim()) return;
      const t = this.texteDefaut;
      const ob = Doc.tx('Nouveau texte', () => Doc.ajouter({ type: 'text', x: p[0], y: p[1], texte: txt, taille: t.taille, rot: t.rot, police: t.police, gras: t.gras, style: { fill: t.couleur, stroke: 'none', sw: 0 } }));
      this.selectionner([ob.id]);
    });
  },
  editerTexte(o) {
    if (!Doc.modifiable(o)) return;
    this.saisieTexte([o.x, o.y], o.texte, (txt) => {
      if (txt === o.texte) return;
      if (!txt.trim()) { Doc.tx('Supprimer le texte', () => Doc.supprimer([o.id])); this.vider(); return; }
      Doc.tx('Modifier le texte', () => { Doc.touch(o); o.texte = txt; });
      Panneaux.props();
    }, o);
  },
  saisieTexte(p, val, fin, o) {
    this.fermerSaisie();
    const [sx, sy] = View.versEcran(p[0], p[1]);
    const ta = document.createElement('textarea'); ta.className = 'saisie-texte'; ta.value = val;
    const t = o || this.texteDefaut;
    ta.style.left = sx + 'px'; ta.style.top = (sy - Math.max(14, (t.taille || 10) * View.z)) + 'px';
    ta.style.fontSize = Math.max(12, Math.min(40, (t.taille || 10) * View.z)) + 'px';
    $('#zone').appendChild(ta);
    // le focus est donné après le traitement du clic (sinon le clic sur le plan le reprend aussitôt)
    setTimeout(() => { ta.focus(); ta.select(); ta.addEventListener('blur', () => setTimeout(valider, 0)); }, 30);
    let fini = false;
    const valider = () => { if (fini) return; fini = true; ta.remove(); this.saisie = null; fin(ta.value); };
    ta.placeholder = 'Texte… (Entrée : valider, Maj+Entrée : nouvelle ligne)';
    ta.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); valider(); } if (ev.key === 'Escape') { fini = true; ta.remove(); this.saisie = null; } });
    this.saisie = { valider };
  },
  fermerSaisie() { if (this.saisie) this.saisie.valider(); },

  /* ---------- miniatures ---------- */
  choisirMini(id) { this.miniChoisie = id; this.choisir('mini'); Panneaux.minis(); },
  down_mini(e, p) {
    if (!this.miniChoisie) { UI.toast('Choisissez une miniature dans l\'onglet Équipements (pictogrammes).', 'info'); Panneaux.onglet('equip'); return; }
    this.insererMini(this.miniChoisie, p[0], p[1]);
  },
  ratioMini: {},
  insererMini(id, x, y) {
    const m = Doc.cfg.miniatures.find(k => k.id === id) || Doc.d.minis[id];
    if (!m) return;
    let o;
    Doc.tx('Insérer ' + m.nom, () => {
      if (!Doc.d.minis[id]) Doc.d.minis[id] = { id, nom: m.nom, groupe: m.groupe, largeur: m.largeur, image: m.image, motif: m.motif || '' };
      // calque = groupe de la miniature (ajouté au plan d'après la configuration si besoin)
      let cal = m.groupe ? Doc.calqueParCfg(m.groupe) : null;
      if (!cal && m.groupe) { cal = Doc.ajouterCalqueCfg(m.groupe); if (cal) UI.toast(`Calque « ${cal.nom} » ajouté au plan`, 'info'); }
      if (!cal) cal = Doc.calqueActif();
      if (cal.verrou || cal.visible === false) { cal.verrou = false; cal.visible = true; }
      const w = (+m.largeur || 8) * MM, r = this.ratioMini[id] || 1, h = w * r;
      o = Doc.ajouter({ type: 'mini', mini: id, calque: cal.id, x: x - w / 2, y: y - h / 2, w, h, rot: 0 });
    });
    this.selectionner([o.id]);
    UI.toast(`${m.nom} inséré${o.nom ? ' : ' + o.nom : ''}`, 'ok', 1600);
    return o;
  },
  /* proportions des images de miniatures (chargées une fois) */
  chargerRatios() {
    for (const m of Doc.cfg.miniatures) {
      if (this.ratioMini[m.id]) continue;
      const im = new Image();
      im.onload = () => { if (im.naturalWidth && im.naturalHeight) this.ratioMini[m.id] = im.naturalHeight / im.naturalWidth; };
      im.src = m.image;
    }
  },

  /* ---------- commandes sur la sélection ---------- */
  supprimer() {
    if (this.outil === 'noeuds' && this.nsel.size) { this.supprimerNoeuds(); return; }
    const objs = this.objets().filter(o => Doc.modifiable(o)); if (!objs.length) return;
    Doc.tx('Supprimer', () => Doc.supprimer(objs.map(o => o.id)));
    this.vider();
  },
  dupliquer() {
    const objs = this.objets().filter(o => Doc.modifiable(o)); if (!objs.length) return;
    const ids = [];
    Doc.tx('Dupliquer', () => {
      for (const o of objs) {
        const c = Doc.clone(o); c.id = Doc.uid(); delete c.nom; delete c.auto; c.cree = new Date().toISOString();
        const d = 10 / View.z; this.transformer(o, c, Geom.tr(d, d), {});
        Doc.ajouter(c); ids.push(c.id);
      }
    });
    this.selectionner(ids);
  },
  deplacerClavier(dx, dy) {
    if (this.outil === 'noeuds' && this.nsel.size) {
      this.opNoeuds('Déplacer des nœuds', g => { for (const [o, m] of g) for (const [si, L] of m) for (const i of L) Geom.moveNode(o.path.sub[si].n[i], dx, dy); });
      return;
    }
    const objs = this.objets().filter(o => Doc.modifiable(o)); if (!objs.length) return;
    Doc.tx('Déplacer', () => objs.forEach(o => { Doc.touch(o); this.transformer(Doc.clone(o), o, Geom.tr(dx, dy), {}); }));
  },
  pivoter(a) {
    const objs = this.objets().filter(o => Doc.modifiable(o)); if (!objs.length) return;
    const b = View.bboxDe(objs), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    Doc.tx('Rotation', () => objs.forEach(o => { Doc.touch(o); this.transformer(Doc.clone(o), o, Geom.rot(a, cx, cy), { rot: a }); }));
  },
  miroir(axe) {
    const objs = this.objets().filter(o => Doc.modifiable(o)); if (!objs.length) return;
    const b = View.bboxDe(objs), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    Doc.tx('Miroir', () => objs.forEach(o => {
      Doc.touch(o);
      if (o.type === 'rect' || o.type === 'ellipse') this.enChemin(o);
      const M = axe === 'h' ? Geom.sc(-1, 1, cx, cy) : Geom.sc(1, -1, cx, cy);
      if (o.type === 'path') o.path = Geom.transformPath(o.path, M);
      else { const c0 = Doc.clone(o); this.transformer(c0, o, M, {}); o.rot = -(c0.rot || 0); }
    }));
  },
  ordre(sens) { const ids = this.objets().map(o => o.id); if (!ids.length) return; Doc.tx('Ordre', () => Doc.ordre(ids, sens)); },
  versCalque(cid) {
    const objs = this.objets().filter(o => Doc.modifiable(o)); if (!objs.length) return;
    Doc.tx('Changer de calque', () => objs.forEach(o => { Doc.touch(o); o.calque = cid; }));
    this.changementSel();
  },
  enChemin(o) {
    Doc.touch(o);
    let p;
    if (o.type === 'rect') { p = Geom.rectPath(o.x, o.y, o.w, o.h, o.rx || 0); if (o.rot) Geom.transformPath(p, Geom.rot(o.rot, o.x + o.w / 2, o.y + o.h / 2)); }
    else if (o.type === 'ellipse') { p = Geom.ellipsePath(o.cx, o.cy, o.rx, o.ry); if (o.rot) Geom.transformPath(p, Geom.rot(o.rot, o.cx, o.cy)); }
    else return;
    for (const k of ['x', 'y', 'w', 'h', 'rx', 'ry', 'cx', 'cy', 'rot']) delete o[k];
    o.type = 'path'; o.path = p;
  },
  objetsEnChemins() {
    const objs = this.objets().filter(o => (o.type === 'rect' || o.type === 'ellipse') && Doc.modifiable(o)); if (!objs.length) return;
    Doc.tx('Objet en chemin', () => objs.forEach(o => this.enChemin(o))); this.changementSel();
  },
  separer() {
    const objs = this.objets().filter(o => o.type === 'path' && o.path.sub.length > 1 && Doc.modifiable(o)); if (!objs.length) { UI.toast('Sélectionnez un chemin composé de plusieurs parties.', 'info'); return; }
    const ids = [];
    Doc.tx('Séparer', () => {
      for (const o of objs) {
        const i = Doc.d.objets.indexOf(o);
        const parts = o.path.sub.map(s => Object.assign(Doc.clone(o), { id: Doc.uid(), path: { sub: [s] }, nom: undefined, auto: undefined }));
        Doc.supprimer([o.id]);
        parts.forEach(p => { delete p.nom; delete p.auto; ids.push(p.id); if (Doc.cur) Doc.cur.avant.set(p.id, null); });
        Doc.d.objets.splice(Math.min(i, Doc.d.objets.length), 0, ...parts);
      }
    });
    this.selectionner(ids);
    UI.toast(ids.length + ' chemins séparés', 'ok');
  },
  combiner() {
    const objs = this.objets().filter(o => (o.type === 'path' || o.type === 'rect' || o.type === 'ellipse') && Doc.modifiable(o)); if (objs.length < 2) { UI.toast('Sélectionnez au moins deux chemins.', 'info'); return; }
    Doc.tx('Combiner', () => {
      objs.forEach(o => { if (o.type !== 'path') this.enChemin(o); });
      const base = objs[0]; Doc.touch(base);
      for (const o of objs.slice(1)) base.path.sub.push(...o.path.sub);
      Doc.supprimer(objs.slice(1).map(o => o.id));
    });
    this.selectionner([objs[0].id]);
  },
  /* fermeture des ouvertures sur la sélection (ou tout le plan) */
  async fermerFormes() {
    if (!Doc.d) return;
    const tous = !this.sel.size;
    const objs = (tous ? Doc.d.objets : this.objets()).filter(o => o.type === 'path' && Doc.modifiable(o) && o.role !== 'portes' && o.role !== 'textes' && o.origine !== 'fermeture');
    const ech = Doc.d.echelle || 100, cfg = Doc.cfg.import;
    const html = `<p>${tous ? 'Tout le plan' : objs.length + ' chemin(s) sélectionné(s)'} : les ouvertures (portes, passages) plus étroites que la largeur indiquée sont fermées par un trait dans le calque « Fermetures ».</p>
      <div class="champ"><span>Largeur max.</span><span><input id="f-l" type="number" step="0.1" min="0.1" value="${cfg.largeurPorte}"> m réels (échelle 1:${ech})</span></div>
      <div class="champ"><span></span><label><input id="f-a" type="checkbox" ${cfg.alignement ? 'checked' : ''}> seulement dans le prolongement des murs (recommandé)</label></div>
      <div class="champ"><span></span><label><input id="f-z" type="checkbox" checked> fermer aussi le tracé lui-même quand ses deux bouts se rejoignent</label></div>`;
    let opts;
    const r = await UI.modale({ titre: '🚪 Fermeture automatique des formes', html, petite: true, boutons: [{ id: 'non', texte: 'Annuler' }, { id: 'ok', texte: 'Fermer les ouvertures', primaire: true, avant: (m) => { opts = { l: +$('#f-l', m).value, a: $('#f-a', m).checked, z: $('#f-z', m).checked }; } }] });
    if (r !== 'ok' || !objs.length) { if (r === 'ok') UI.toast('Aucun tracé à traiter.', 'info'); return; }
    let res;
    Doc.tx('Fermer les formes', () => {
      objs.forEach(o => Doc.touch(o));
      const subs = []; for (const o of objs) subs.push(...o.path.sub);
      const avant = subs.map(s => s.closed);
      res = Geom.closeGaps(subs, { tol: Vectorize.metresEnPt(opts.l, ech), align: opts.a, minGap: 1e-3, fermerFormes: opts.z });
      if (!opts.z) subs.forEach((s, i) => { s.closed = avant[i]; });
      if (res.closures.length) {
        const cal = Doc.calquePourRole('fermetures') || Doc.calqueActif();
        Doc.ajouter({ type: 'path', calque: cal.id, origine: 'fermeture', role: 'fermetures', style: { stroke: cal.couleur || '#dc2626', fill: 'none', sw: cal.epaisseur || 0.8 },
          path: { sub: res.closures.map(c => ({ closed: false, n: [Geom.node(c[0], c[1]), Geom.node(c[2], c[3])] })) } }, { nommer: false });
      }
    });
    UI.toast(`${res.closures.length} ouverture(s) fermée(s), ${res.fermes} forme(s) refermée(s).`, res.closures.length ? 'ok' : 'info', 4000);
  },

  /* ---------- couche de dessus ---------- */
  overlay() {
    const ov = View.ov; if (!ov) return;
    ov.textContent = '';
    if (!Doc.d) return;
    const objs = this.objets();
    if (this.outil === 'noeuds') this.overlayNoeuds(ov);
    else if (objs.length) {
      const b = View.bboxDe(objs); if (!b) return;
      const [x0, y0] = View.versEcran(b.x, b.y), [x1, y1] = View.versEcran(b.x + b.w, b.y + b.h);
      UI.svg('rect', { class: 'ov-boite', x: x0 - 2, y: y0 - 2, width: x1 - x0 + 4, height: y1 - y0 + 4 }, ov);
      if (objs.some(o => Doc.modifiable(o)) && (this.outil === 'select' || (this.outil === 'symbole' && objs.every(o => o.sym)))) {
        const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, s = 5;
        const pts = { nw: [x0, y0], n: [mx, y0], ne: [x1, y0], e: [x1, my], se: [x1, y1], s: [mx, y1], sw: [x0, y1], w: [x0, my] };
        for (const k in pts) { if ((k === 'n' || k === 's') && x1 - x0 < 24) continue; if ((k === 'e' || k === 'w') && y1 - y0 < 24) continue; UI.svg('rect', { class: 'ov-poignee', 'data-h': k, x: pts[k][0] - s, y: pts[k][1] - s, width: 2 * s, height: 2 * s }, ov); }
        UI.svg('line', { class: 'ov-lien', x1: mx, y1: y0, x2: mx, y2: y0 - 24 }, ov);
        UI.svg('circle', { class: 'ov-rot', 'data-h': 'rot', cx: mx, cy: y0 - 28, r: 6 }, ov);
      }
    }
    if (this.marqueAccroche) { const [x, y] = View.versEcran(this.marqueAccroche[0], this.marqueAccroche[1]); UI.svg('circle', { class: 'ov-accroche', cx: x, cy: y, r: 7 }, ov); }
    if (this.curseurGomme) this.curseurGomme(ov);
  },
  overlayNoeuds(ov) {
    const chemins = this.chemins();
    if (!chemins.length) return;
    const g = UI.svg('g', { transform: `matrix(${View.z},0,0,${View.z},${View.tx},${View.ty})` }, ov);
    for (const o of chemins) UI.svg('path', { class: 'ov-chemin', d: Geom.pathToD(o.path, 3), 'vector-effect': 'non-scaling-stroke' }, g);
    // segments sélectionnés
    for (const { o, si, j } of this.segmentsSel()) {
      const sg = Geom.seg(o.path.sub[si], j);
      const d = sg.curve ? `M${sg.p0}C${sg.c1} ${sg.c2} ${sg.p3}` : `M${sg.p0}L${sg.p3}`;
      UI.svg('path', { class: 'ov-seg', d, 'vector-effect': 'non-scaling-stroke' }, g);
    }
    const s = 4.5;
    const vis = this.noeudsVisibles();
    const bras = (n, x, y, kk, w) => {
      const [a, b] = View.versEcran(n.x, n.y), [c, d] = View.versEcran(x, y);
      UI.svg('line', { class: 'ov-bras', x1: a, y1: b, x2: c, y2: d }, ov);
      UI.svg('circle', { class: 'ov-poignee-n', cx: c, cy: d, r: 4, 'data-hk': kk, 'data-hw': w }, ov);
    };
    for (const v of vis) {
      const k = this.cle(v.o.id, v.si, v.i), selk = this.nsel.has(k);
      if (selk) {
        if (Geom.hasIn(v.n)) bras(v.n, v.n.ix, v.n.iy, k, 'i');
        if (Geom.hasOut(v.n)) bras(v.n, v.n.ox, v.n.oy, k, 'o');
      }
    }
    for (const v of vis) {
      const k = this.cle(v.o.id, v.si, v.i), [x, y] = View.versEcran(v.n.x, v.n.y);
      const bout = !v.s.closed && (v.i === 0 || v.i === v.s.n.length - 1);
      const cls = 'ov-noeud' + (this.nsel.has(k) ? ' sel' : '') + (bout ? ' bout' : '');
      if (v.n.k === 's' || v.n.k === 'y') UI.svg('circle', { class: cls, cx: x, cy: y, r: s, 'data-nk': k }, ov);
      else UI.svg('rect', { class: cls, x: x - s, y: y - s, width: 2 * s, height: 2 * s, 'data-nk': k, transform: `rotate(45 ${x} ${y})` }, ov);
    }
    if (this.tropDeNoeuds) $('#e-aide').textContent = 'Beaucoup de nœuds : seuls 5 000 sont affichés, zoomez sur la zone à modifier (ou « Séparer » le chemin).';
  },

  /* ---------- barre de contexte ---------- */
  contexte() {
    const bar = $('#contexte'); if (!bar) return;
    const objs = this.objets(), mod = objs.filter(o => Doc.d && Doc.modifiable(o));
    const c = Doc.d ? Doc.calqueActif() : null;
    const accro = `<label title="Accrocher aux nœuds et aux coins (Alt pour ignorer)"><input type="checkbox" id="cx-accro" ${this.accroche ? 'checked' : ''}> 🧲 Accroche</label>`;
    const cal = c ? `<span class="note">Calque actif : <b style="color:${esc(c.couleur)}">${esc(c.nom)}</b>${Doc.cfg && Doc.cfg.nommageAuto && c.nommage && c.motif ? ' · nommage ' + esc(c.motif) : ''}</span>` : '';
    let h = '';
    switch (this.outil) {
      case 'select':
        h = `<span class="titre">Sélection</span>` + (mod.length ? `
          <button data-c="dupliquer" title="Ctrl+D">⧉ Dupliquer</button><button data-c="supprimer" title="Suppr">🗑 Supprimer</button><span class="sep"></span>
          <button data-c="rot-90" title="Rotation -90°">⟲ 90°</button><button data-c="rot90" title="Rotation +90°">⟳ 90°</button>
          <button data-c="miroir-h" title="Miroir horizontal">⇋</button><button data-c="miroir-v" title="Miroir vertical">⇵</button><span class="sep"></span>
          <button data-c="haut" title="Premier plan (Origine)">⤒ Devant</button><button data-c="bas" title="Arrière-plan (Fin)">⤓ Derrière</button><span class="sep"></span>
          ${objs.some(o => o.type === 'rect' || o.type === 'ellipse') ? '<button data-c="chemin" title="Convertir en chemin (édition des nœuds)">◇ En chemin</button>' : ''}
          ${objs.some(o => o.type === 'path' && o.path.sub.length > 1) ? '<button data-c="separer" title="Une forme par partie">✂ Séparer</button>' : ''}
          ${objs.length > 1 ? '<button data-c="combiner" title="Réunir en un seul chemin">⊕ Combiner</button>' : ''}
          ${objs.some(o => o.type === 'path') ? '<button data-c="fermer" title="Fermer les ouvertures (portes)">🚪 Fermer</button>' : ''}` : `<span class="note">Cliquez sur un objet ou tracez un cadre. Double-clic sur un chemin : édition des nœuds.</span>`);
        break;
      case 'noeuds': {
        const n = this.nsel.size;
        h = `<span class="titre">Nœuds</span><span class="note">${n} nœud(s)</span>
          <button data-c="n-ajout" title="Ajouter un nœud au milieu des segments sélectionnés (ou double-clic sur un segment)">＋ Nœud</button>
          <button data-c="n-suppr" title="Supprimer les nœuds (Suppr)">－ Nœud</button><span class="sep"></span>
          <button data-c="n-angle" title="Nœud anguleux (poignées indépendantes)">◆ Angle</button><button data-c="n-lisse" title="Nœud lisse">● Lisse</button><button data-c="n-sym" title="Nœud symétrique">◉ Symétrique</button><span class="sep"></span>
          <button data-c="s-droite" title="Rendre droit le segment">╱ Droit</button><button data-c="s-courbe" title="Rendre courbe le segment">◠ Courbe</button><span class="sep"></span>
          <button data-c="n-briser" title="Couper le chemin aux nœuds sélectionnés">✂ Briser</button><button data-c="n-relier" title="Relier deux extrémités">⛓ Relier</button><button data-c="n-fermer" title="Fermer / ouvrir le chemin">◯ Fermer/ouvrir</button><span class="sep"></span>
          <span class="note">Glisser un segment :</span><button data-c="m-dep" aria-pressed="${this.segMode === 'deplacer'}">✥ Déplacer</button><button data-c="m-cour" aria-pressed="${this.segMode === 'courber'}">◠ Courber</button>`;
        break;
      }
      case 'rect': h = `<span class="titre">Rectangle</span><label>Arrondi <input id="cx-rayon" type="number" min="0" step="0.5" value="${this.rectRayon}"> pt</label>`; break;
      case 'cercle': case 'ellipse': h = `<span class="titre">${this.outil === 'cercle' ? 'Cercle' : 'Ellipse'}</span>`; break;
      case 'bezier': h = `<span class="titre">Bézier</span><label title="Ferme le tracé si on termine près du premier nœud"><input type="checkbox" id="cx-fauto" ${this.fermetureAuto ? 'checked' : ''}> Fermeture automatique</label>
        <button data-c="p-fin" title="Entrée">✔ Terminer</button><button data-c="p-ferme">◯ Terminer fermé</button><button data-c="p-annul" title="Échap">✖ Abandonner</button>`; break;
      case 'texte': { const t = this.texteDefaut; h = `<span class="titre">Texte</span><label>Taille <input id="cx-tt" type="number" min="1" step="0.5" value="${t.taille}"> pt</label>
        <label>Couleur <input id="cx-tc" type="color" value="${t.couleur}"></label><label>Orientation <input id="cx-tr" type="number" step="15" value="${t.rot}">°</label>
        <label>Police <select id="cx-tp">${['Arial', 'Calibri', 'Segoe UI', 'Times New Roman', 'Courier New'].map(f => `<option ${f === t.police ? 'selected' : ''}>${f}</option>`).join('')}</select></label><label><input type="checkbox" id="cx-tg" ${t.gras ? 'checked' : ''}> Gras</label>`; break; }
      case 'mini': { const m = this.miniChoisie && Doc.cfg && Doc.cfg.miniatures.find(k => k.id === this.miniChoisie); h = `<span class="titre">Miniature</span>` + (m ? `<img src="${esc(m.image)}" style="width:24px;height:24px;object-fit:contain"> <b>${esc(m.nom)}</b> <span class="note">→ calque « ${esc((Doc.cfg.calques.find(k => k.id === m.groupe) || {}).nom || 'actif')} »</span>` : '<span class="note">Choisissez une miniature dans l\'onglet Équipements (pictogrammes).</span>'); break; }
      case 'pot': case 'crayon': case 'gomme': h = this.contexteOutil2(); break;
      case 'main': h = `<span class="titre">Vue</span><button data-c="z-plus">＋</button><button data-c="z-moins">－</button><button data-c="z-100">100 %</button><button data-c="z-ajust">⤢ Page</button><button data-c="z-sel">⌖ Sélection</button>`; break;
    }
    bar.innerHTML = h + '<span class="espace"></span>' + cal + '<span class="sep"></span>' + accro;
    bar.querySelectorAll('[data-c]').forEach(b => b.addEventListener('click', () => this.cmd(b.dataset.c)));
    const on = (id, ev, fn) => { const e = $('#' + id); if (e) e.addEventListener(ev, fn); };
    on('cx-accro', 'change', e => { this.accroche = e.target.checked; });
    on('cx-rayon', 'change', e => { this.rectRayon = Math.max(0, +e.target.value || 0); });
    on('cx-fauto', 'change', e => { this.fermetureAuto = e.target.checked; });
    on('cx-tt', 'change', e => { this.texteDefaut.taille = Math.max(0.5, +e.target.value || 10); });
    on('cx-tc', 'input', e => { this.texteDefaut.couleur = e.target.value; });
    on('cx-tr', 'change', e => { this.texteDefaut.rot = +e.target.value || 0; });
    on('cx-tp', 'change', e => { this.texteDefaut.police = e.target.value; });
    on('cx-tg', 'change', e => { this.texteDefaut.gras = e.target.checked; });
    if (this.lierOutil2) this.lierOutil2(bar);
  },
  cmd(c) {
    const a = {
      dupliquer: () => this.dupliquer(), supprimer: () => this.supprimer(), 'rot-90': () => this.pivoter(-90), rot90: () => this.pivoter(90),
      'miroir-h': () => this.miroir('h'), 'miroir-v': () => this.miroir('v'), haut: () => this.ordre('haut'), bas: () => this.ordre('bas'),
      chemin: () => this.objetsEnChemins(), separer: () => this.separer(), combiner: () => this.combiner(), fermer: () => this.fermerFormes(),
      'n-ajout': () => this.ajouterNoeuds(), 'n-suppr': () => this.supprimerNoeuds(), 'n-angle': () => this.typeNoeuds('c'), 'n-lisse': () => this.typeNoeuds('s'), 'n-sym': () => this.typeNoeuds('y'),
      's-droite': () => this.segmentsEn('droite'), 's-courbe': () => this.segmentsEn('courbe'), 'n-briser': () => this.briser(), 'n-relier': () => this.relier(), 'n-fermer': () => this.ouvrirFermer(),
      'm-dep': () => { this.segMode = 'deplacer'; this.contexte(); }, 'm-cour': () => { this.segMode = 'courber'; this.contexte(); },
      'p-fin': () => this.finirPen(false), 'p-ferme': () => this.finirPen(true), 'p-annul': () => { this.pen = null; View.apercu.textContent = ''; },
      'z-plus': () => View.zoomA(1.25), 'z-moins': () => View.zoomA(0.8), 'z-100': () => View.zoomA(1 / View.z), 'z-ajust': () => View.ajuster(), 'z-sel': () => { const b = View.bboxDe(this.objets()); if (b) View.ajuster(b); }
    }[c];
    if (a) a();
  }
};
