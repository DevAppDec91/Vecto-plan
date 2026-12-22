/* Affichage du plan (SVG), vue (zoom / déplacement), boîtes englobantes et recherche d'objet sous le pointeur */
'use strict';
const View = {
  z: 1, tx: 0, ty: 0,
  els: new Map(),          // id objet → élément SVG
  gCalques: new Map(),     // id calque → <g>
  bboxCache: new Map(),

  init() {
    this.svg = $('#canvas'); this.monde = $('#monde'); this.calques = $('#calques'); this.ov = $('#overlay'); this.apercu = $('#apercu'); this.defs = $('#vdefs');
    new ResizeObserver(() => this.redessinerOverlay()).observe(this.svg);
  },
  /* ---------- repères ---------- */
  appliquerVue() {
    this.monde.setAttribute('transform', `matrix(${this.z},0,0,${this.z},${this.tx},${this.ty})`);
    $('#e-zoom').textContent = Math.round(this.z * 100) + ' %';
    this.redessinerOverlay();
  },
  versDoc(cx, cy) { const r = this.svg.getBoundingClientRect(); return [(cx - r.left - this.tx) / this.z, (cy - r.top - this.ty) / this.z]; },
  versEcran(x, y) { return [x * this.z + this.tx, y * this.z + this.ty]; },
  zoomA(f, cx, cy) {
    const r = this.svg.getBoundingClientRect();
    const sx = cx === undefined ? r.width / 2 : cx - r.left, sy = cy === undefined ? r.height / 2 : cy - r.top;
    const nz = Math.max(0.02, Math.min(200, this.z * f));
    this.tx = sx - (sx - this.tx) * nz / this.z; this.ty = sy - (sy - this.ty) * nz / this.z; this.z = nz;
    this.appliquerVue();
  },
  ajuster(b) {
    const d = Doc.d; if (!d) return;
    b = b || { x: 0, y: 0, w: d.largeur, h: d.hauteur };
    const r = this.svg.getBoundingClientRect(); if (!r.width) return;
    const m = 30;
    this.z = Math.max(0.02, Math.min(200, Math.min((r.width - 2 * m) / Math.max(b.w, 1), (r.height - 2 * m) / Math.max(b.h, 1))));
    this.tx = (r.width - b.w * this.z) / 2 - b.x * this.z; this.ty = (r.height - b.h * this.z) / 2 - b.y * this.z;
    this.appliquerVue();
  },
  /* ---------- rendu ---------- */
  toutRedessiner() {
    const d = Doc.d;
    this.calques.textContent = ''; this.els.clear(); this.gCalques.clear(); this.bboxCache.clear(); this.defs.textContent = '';
    if (!d) return;
    $('#page').setAttribute('width', d.largeur); $('#page').setAttribute('height', d.hauteur);
    this.syncCalques();
    for (const o of d.objets) this.dessiner(o);
    this.redessinerOverlay();
  },
  syncCalques() {
    const d = Doc.d, vus = new Set();
    for (const c of d.calques) {
      let g = this.gCalques.get(c.id);
      if (!g) { g = UI.svg('g', { 'data-calque': c.id }); this.gCalques.set(c.id, g); }
      g.style.display = c.visible === false ? 'none' : '';
      g.classList.toggle('calque-verrou', !!c.verrou);
      this.calques.appendChild(g);   // ordre des calques
      vus.add(c.id);
    }
    for (const [id, g] of this.gCalques) if (!vus.has(id)) { g.remove(); this.gCalques.delete(id); }
  },
  defMini(id) {
    const m = Doc.d.minis[id]; if (!m) return null;
    const did = 'vm_' + id.replace(/[^\w-]/g, '_');
    let e = this.defs.querySelector('#' + did);
    if (!e) { e = UI.svg('image', { id: did, width: 1, height: 1, preserveAspectRatio: 'xMidYMid meet' }, this.defs); e.setAttribute('href', m.image); }
    return did;
  },
  styleAttrs(o) {
    const s = o.style || {};
    const a = { fill: s.fill && s.fill !== 'none' ? s.fill : 'none', stroke: s.stroke && s.stroke !== 'none' && s.sw > 0 ? s.stroke : 'none', 'stroke-width': s.sw || 0, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' };
    if (s.fillOpacity !== undefined && s.fillOpacity < 1) a['fill-opacity'] = s.fillOpacity;
    if (s.opacity !== undefined && s.opacity < 1) a.opacity = s.opacity;
    if (s.dash) a['stroke-dasharray'] = s.dash;
    if (s.evenodd) a['fill-rule'] = 'evenodd';
    return a;
  },
  creerEl(o) {
    let e;
    const f = v => Geom.fmt(v, 3);
    switch (o.type) {
      case 'path': e = UI.svg('path', Object.assign({ d: Geom.pathToD(o.path, 3) }, this.styleAttrs(o))); break;
      case 'rect': e = UI.svg('rect', Object.assign({ x: o.x, y: o.y, width: Math.max(0, o.w), height: Math.max(0, o.h), rx: o.rx || undefined, transform: o.rot ? `rotate(${o.rot} ${o.x + o.w / 2} ${o.y + o.h / 2})` : undefined }, this.styleAttrs(o))); break;
      case 'ellipse': e = UI.svg('ellipse', Object.assign({ cx: o.cx, cy: o.cy, rx: Math.max(0, o.rx), ry: Math.max(0, o.ry), transform: o.rot ? `rotate(${o.rot} ${o.cx} ${o.cy})` : undefined }, this.styleAttrs(o))); break;
      case 'text': {
        e = UI.svg('text', { x: o.x, y: o.y, 'font-size': o.taille, 'font-family': o.police || 'Arial', 'font-weight': o.gras ? 'bold' : undefined, fill: (o.style && o.style.fill) || '#000', transform: o.rot ? `rotate(${o.rot} ${o.x} ${o.y})` : undefined, 'xml:space': 'preserve' });
        String(o.texte || '').split('\n').forEach((t, i) => { const s = UI.svg('tspan', { x: o.x, y: o.y + i * o.taille * 1.25 }, e); s.textContent = t || ' '; });
        break;
      }
      case 'mini': {
        const did = this.defMini(o.mini);
        const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
        e = UI.svg('use', { transform: `${o.rot ? `rotate(${o.rot} ${f(cx)} ${f(cy)}) ` : ''}matrix(${f(o.w)},0,0,${f(o.h)},${f(o.x)},${f(o.y)})` });
        if (did) e.setAttribute('href', '#' + did);
        break;
      }
      case 'point': {
        const P = Points.primitives(o), st = P.s, c = P.cadre;
        e = UI.svg('g', { class: 'point-repere' });
        if (P.fleche) {
          UI.svg('path', { d: `M ${f(P.fleche[0])} ${f(P.fleche[1])} L ${f(P.fleche[2])} ${f(P.fleche[3])}`, fill: 'none', stroke: st.fleche, 'stroke-width': st.swFleche * MM }, e);
          UI.svg('path', { d: 'M ' + P.pointe.map(q => f(q[0]) + ' ' + f(q[1])).join(' L ') + ' Z', fill: st.fleche, stroke: st.fleche, 'stroke-width': 0.1 * MM, 'stroke-linejoin': 'round' }, e);
        }
        UI.svg('rect', { x: c.x, y: c.y, width: c.w, height: c.h, fill: st.couleur, stroke: st.cadreTrait, 'stroke-width': st.swCadre * MM }, e);
        const t = UI.svg('text', { x: P.nom.x, y: P.nom.y, 'font-size': P.nom.taille, 'font-family': st.police, 'font-weight': st.gras ? 'bold' : undefined, 'text-anchor': 'middle', fill: st.texteCouleur }, e);
        t.textContent = o.nom || '';
        UI.svg('circle', { cx: o.x, cy: o.y, r: P.marker.r, fill: st.couleur, stroke: st.markerTrait, 'stroke-width': st.swMarker * MM }, e);
        if (P.texte) { const c2 = UI.svg('text', { x: P.texte.x, y: P.texte.y, 'font-size': P.texte.taille, 'font-family': st.police, 'font-weight': 'bold', fill: '#000', stroke: '#fff', 'stroke-width': 0.7 * MM, 'stroke-linejoin': 'round', 'paint-order': 'stroke fill' }, e); c2.textContent = o.texte; }
        break;
      }
      case 'image': e = UI.svg('image', { x: o.x, y: o.y, width: o.w, height: o.h, preserveAspectRatio: 'none', opacity: o.opacite !== undefined ? o.opacite : undefined }); e.setAttribute('href', o.href); break;
      default: e = UI.svg('g');
    }
    if (o.type !== 'image' && o.style && o.style.opacity !== undefined && o.style.opacity < 1) e.setAttribute('opacity', o.style.opacity);
    e.dataset.id = o.id;
    return e;
  },
  dessiner(o) {
    const g = this.gCalques.get(o.calque); if (!g) return;
    const e = this.creerEl(o);
    const old = this.els.get(o.id);
    if (old) old.replaceWith(e);
    this.els.set(o.id, e); this.bboxCache.delete(o.id);
    if (!old || e.parentNode !== g) g.appendChild(e);
  },
  /* mise à jour après une modification : objets touchés ; ordre et calques si besoin */
  maj(ev) {
    const d = Doc.d; if (!d) return;
    if (ev.calques) this.syncCalques();
    const ids = new Set(ev.ids || []);
    for (const id of ids) {
      const o = Doc.objet(id), e = this.els.get(id);
      if (!o) { if (e) e.remove(); this.els.delete(id); this.bboxCache.delete(id); continue; }
      this.dessiner(o);
    }
    if (ev.calques || ev.ordre) {
      // replace les éléments dans le bon calque et le bon ordre
      for (const o of d.objets) { const e = this.els.get(o.id), g = this.gCalques.get(o.calque); if (e && g) g.appendChild(e); }
    }
    this.redessinerOverlay();
  },
  /* ---------- géométrie des objets ---------- */
  coins(o) {   // 4 coins de la boîte de l'objet (tournée)
    let x, y, w, h, m = Geom.I;
    if (o.type === 'rect' || o.type === 'mini' || o.type === 'image') { x = o.x; y = o.y; w = o.w; h = o.h; if (o.rot) m = Geom.rot(o.rot, x + w / 2, y + h / 2); }
    else if (o.type === 'ellipse') { x = o.cx - o.rx; y = o.cy - o.ry; w = 2 * o.rx; h = 2 * o.ry; if (o.rot) m = Geom.rot(o.rot, o.cx, o.cy); }
    else if (o.type === 'text') { const b = this.boiteTexte(o); x = b.x; y = b.y; w = b.w; h = b.h; if (o.rot) m = Geom.rot(o.rot, o.x, o.y); }
    else if (o.type === 'point') { const b = Points.bbox(o); x = b.x; y = b.y; w = b.w; h = b.h; }
    else return null;
    return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(p => Geom.ap(m, p[0], p[1]));
  },
  boiteTexte(o) {
    const e = this.els.get(o.id);
    if (e && e.isConnected) {
      try {
        const r = o.rot; if (r) e.removeAttribute('transform');
        const b = e.getBBox(); if (r) e.setAttribute('transform', `rotate(${o.rot} ${o.x} ${o.y})`);
        if (b.width || b.height) return { x: b.x, y: b.y, w: b.width, h: b.height };
      } catch (err) {}
    }
    const lignes = String(o.texte || '').split('\n');
    return { x: o.x, y: o.y - o.taille * 0.8, w: Math.max(...lignes.map(l => l.length)) * o.taille * 0.55, h: o.taille * 1.25 * lignes.length };
  },
  bbox(o) {
    if (o.type !== 'text' && this.bboxCache.has(o.id)) return this.bboxCache.get(o.id);
    let b;
    if (o.type === 'path') b = Geom.bbox(o.path) || { x: 0, y: 0, w: 0, h: 0 };
    else {
      const c = this.coins(o); const xs = c.map(p => p[0]), ys = c.map(p => p[1]);
      b = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
    }
    if (o.type !== 'text') this.bboxCache.set(o.id, b);
    return b;
  },
  bboxDe(objs) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const o of objs) { const b = this.bbox(o); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); }
    return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  },
  /* objet sous le point (coordonnées document) : calques visibles et déverrouillés, du dessus vers le dessous */
  objetSous(x, y, { tous = false } = {}) {
    const d = Doc.d, tol = 5 / this.z;
    // du calque du dessus vers celui du dessous, et dans chaque calque du dernier objet au premier
    const parCal = new Map(); for (const o of d.objets) { if (!parCal.has(o.calque)) parCal.set(o.calque, []); parCal.get(o.calque).push(o); }
    for (const c of [...d.calques].reverse()) {
      if (c.visible === false || (!tous && c.verrou)) continue;
      const L = parCal.get(c.id) || [];
      for (let i = L.length - 1; i >= 0; i--) if (this.touche(L[i], x, y, tol)) return L[i];
    }
    return null;
  },
  touche(o, x, y, tol) {
    const b = this.bbox(o);
    if (x < b.x - tol || x > b.x + b.w + tol || y < b.y - tol || y > b.y + b.h + tol) return false;
    const plein = o.style && o.style.fill && o.style.fill !== 'none';
    if (o.type === 'path') {
      if (Geom.hitPath(o.path, x, y, tol + (o.style && o.style.sw ? o.style.sw / 2 : 0))) return true;
      return plein && Geom.pointInPath(o.path, x, y);
    }
    if (o.type === 'point') return !!Points.touche(o, x, y, tol);
    if (o.type === 'text' || o.type === 'mini' || o.type === 'image') { const c = this.coins(o); return Geom.pointInPoly(c, x, y); }
    if (o.type === 'rect' || o.type === 'ellipse') {
      const p = o.type === 'rect' ? Geom.rectPath(o.x, o.y, o.w, o.h, o.rx) : Geom.ellipsePath(o.cx, o.cy, o.rx, o.ry);
      if (o.rot) Geom.transformPath(p, o.type === 'rect' ? Geom.rot(o.rot, o.x + o.w / 2, o.y + o.h / 2) : Geom.rot(o.rot, o.cx, o.cy));
      if (Geom.hitPath(p, x, y, tol + (o.style.sw || 0) / 2)) return true;
      return plein && Geom.pointInPath(p, x, y);
    }
    return false;
  },
  /* ---------- couche de dessus (sélection, poignées, nœuds) ---------- */
  redessinerOverlay() { if (typeof Outils !== 'undefined') Outils.overlay(); }
};
