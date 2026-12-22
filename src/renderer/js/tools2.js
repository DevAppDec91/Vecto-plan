/* Outils de peinture : pot de peinture (remplissage de forme ou de zone fermée), crayon (main levée lissée), gomme ;
   palette de couleurs prédéfinie et personnalisable, réglages de transparence */
'use strict';
Object.assign(Outils, {
  reg() { return Doc.cfg.outils || (Doc.cfg.outils = Object.assign({}, Defaults.OUTILS)); },
  sauverReglages() {
    clearTimeout(this._tReg);
    this._tReg = setTimeout(() => api.setConfig(Doc.cfg).then(c => { Doc.cfg = c; }).catch(() => {}), 600);
  },

  /* ---------- palette (barre de contexte) ---------- */
  paletteHtml(cle) {
    const cur = String(this.reg()[cle]).toLowerCase(), pal = Doc.cfg.palette || Defaults.PALETTE;
    return `${this.pastillesRP(cur)}<span class="sep"></span><span class="palette" title="Ma palette">${pal.map(c => `<button class="pastille-c ${c.toLowerCase() === cur ? 'actif' : ''}" data-col="${esc(c)}" title="${esc(c)} (clic droit : retirer de la palette)" style="background:${esc(c)}"></button>`).join('')}</span>
      <input type="color" id="cx-coul" value="${esc(this.reg()[cle])}" title="Couleur personnalisée"><button data-c="pal-add" title="Ajouter la couleur choisie à la palette">＋</button>`;
  },
  /* couleurs du zonage radioprotection : pastilles nommées, toujours proposées en tête */
  pastillesRP(cur, aide) {
    return `<span class="palette-rp" title="Couleurs du zonage radioprotection">${Defaults.COULEURS_RP.map(r => `<button class="pastille-rp ${r.couleur.toLowerCase() === String(cur || '').toLowerCase() ? 'actif' : ''}" data-rp="${r.couleur}" title="${esc(r.nom)} ${r.couleur}${aide ? ' — ' + aide : ''}" style="background:${r.couleur};color:${ZB.texteSur(r.couleur)}">${r.code}</button>`).join('')}</span>`;
  },
  /* liste de suggestions de tous les sélecteurs de couleur de l'application : zonage RP puis palette */
  suggestionsCouleurs() {
    let dl = document.getElementById('couleurs-suggerees');
    if (!dl) { dl = document.createElement('datalist'); dl.id = 'couleurs-suggerees'; document.body.appendChild(dl); }
    const cols = [...new Set(Defaults.COULEURS_RP.map(r => r.couleur.toLowerCase()).concat(((Doc.cfg && Doc.cfg.palette) || Defaults.PALETTE).map(c => c.toLowerCase())))];
    dl.innerHTML = cols.map(c => `<option value="${esc(c)}"></option>`).join('');
    const lier = racine => racine.querySelectorAll && racine.querySelectorAll('input[type=color]:not([list])').forEach(i => i.setAttribute('list', 'couleurs-suggerees'));
    lier(document);
    if (!this._obsCouleurs) { this._obsCouleurs = new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) { if (n.matches('input[type=color]:not([list])')) n.setAttribute('list', 'couleurs-suggerees'); lier(n); } }); this._obsCouleurs.observe(document.body, { childList: true, subtree: true }); }
  },
  lierPalette(bar, cle) {
    bar.querySelectorAll('.pastille-rp').forEach(b => b.addEventListener('click', () => { this.reg()[cle] = b.dataset.rp; this.sauverReglages(); this.contexte(); }));
    bar.querySelectorAll('.pastille-c').forEach(b => {
      b.addEventListener('click', () => { this.reg()[cle] = b.dataset.col; this.sauverReglages(); this.contexte(); });
      b.addEventListener('contextmenu', e => {
        e.preventDefault();
        const pal = Doc.cfg.palette; const i = pal.indexOf(b.dataset.col); if (i >= 0 && pal.length > 1) { pal.splice(i, 1); this.sauverReglages(); this.contexte(); UI.toast('Couleur retirée de la palette', '', 1200); }
      });
    });
    const c = $('#cx-coul'); if (c) c.addEventListener('change', () => { this.reg()[cle] = c.value; this.sauverReglages(); this.contexte(); });
    const add = bar.querySelector('[data-c=pal-add]');
    if (add) add.addEventListener('click', () => {
      const v = ($('#cx-coul') || {}).value; if (!v) return;
      if (!Doc.cfg.palette.includes(v)) { Doc.cfg.palette.push(v); this.sauverReglages(); this.suggestionsCouleurs(); }
      this.reg()[cle] = v; this.contexte(); UI.toast('Couleur ajoutée à la palette', 'ok', 1200);
    });
  },
  curseurHtml(id, label, val, min, max, step, unite = '%', fmt) {
    const aff = fmt ? fmt(val) : Math.round(val * 100) + ' ' + unite;
    return `<label class="curseur">${label} <input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${val}"> <b id="${id}-v">${aff}</b></label>`;
  },
  lierCurseur(id, cle, fmt) {
    const e = $('#' + id); if (!e) return;
    e.addEventListener('input', () => { this.reg()[cle] = +e.value; const l = $('#' + id + '-v'); if (l) l.textContent = fmt ? fmt(+e.value) : Math.round(+e.value * 100) + ' %'; });
    e.addEventListener('change', () => this.sauverReglages());
  },
  contexteOutil2() {
    const r = this.reg();
    if (this.outil === 'pot') return `<span class="titre">Pot de peinture</span>${this.paletteHtml('couleur')}<span class="sep"></span>
      ${this.curseurHtml('cx-op', 'Transparence', r.opacite, 0.05, 1, 0.05)}
      <label title="Ajoute aussi un contour de la couleur du calque aux zones créées"><input type="checkbox" id="cx-cont" ${r.contour ? 'checked' : ''}> Contour</label>
      <span class="note">Clic dans une forme : la remplir · clic dans une zone fermée par des traits : créer la forme remplie · Maj+clic : couleur du contour</span>`;
    if (this.outil === 'crayon') {
      const pt = v => UI.nombre(v, 1) + ' pt';
      return `<span class="titre">Crayon</span>${this.paletteHtml('crayonCouleur')}<span class="sep"></span>
      ${this.curseurHtml('cx-ct', 'Taille', r.crayonTaille, 0.1, 12, 0.1, '', pt)}
      ${this.curseurHtml('cx-cf', 'Finesse (lissage)', r.crayonFinesse, 1, 10, 1, '', v => v + (v <= 2 ? ' précis' : v >= 8 ? ' très lisse' : ''))}
      ${this.curseurHtml('cx-co', 'Opacité', r.crayonOpacite, 0.05, 1, 0.05)}
      <label title="Ferme la forme si le tracé se termine près de son début"><input type="checkbox" id="cx-cfer" ${r.crayonFermer ? 'checked' : ''}> Fermer si on revient au départ</label>`;
    }
    if (this.outil === 'gomme') {
      return `<span class="titre">Gomme</span><span class="note">Mode :</span>
      <button data-c="g-couper" aria-pressed="${r.gommeMode === 'couper'}" title="Efface la partie des traits sous la gomme">✂ Effacer les traits</button>
      <button data-c="g-suppr" aria-pressed="${r.gommeMode === 'supprimer'}" title="Supprime les objets touchés en entier">🗑 Supprimer les objets</button><span class="sep"></span>
      ${this.curseurHtml('cx-gt', 'Taille', r.gommeTaille, 4, 120, 1, '', v => v + ' px')}
      <label><input type="checkbox" id="cx-gcal" ${r.gommeCalqueActif ? 'checked' : ''}> Seulement le calque actif</label>`;
    }
    return '';
  },
  lierOutil2(bar) {
    const r = this.reg();
    if (this.outil === 'pot') { this.lierPalette(bar, 'couleur'); this.lierCurseur('cx-op', 'opacite'); const c = $('#cx-cont'); if (c) c.addEventListener('change', () => { r.contour = c.checked; this.sauverReglages(); }); }
    if (this.outil === 'crayon') {
      this.lierPalette(bar, 'crayonCouleur');
      this.lierCurseur('cx-ct', 'crayonTaille', v => UI.nombre(v, 1) + ' pt');
      this.lierCurseur('cx-cf', 'crayonFinesse', v => v + (v <= 2 ? ' précis' : v >= 8 ? ' très lisse' : ''));
      this.lierCurseur('cx-co', 'crayonOpacite');
      const f = $('#cx-cfer'); if (f) f.addEventListener('change', () => { r.crayonFermer = f.checked; this.sauverReglages(); });
    }
    if (this.outil === 'gomme') {
      this.lierCurseur('cx-gt', 'gommeTaille', v => v + ' px');
      const c = $('#cx-gcal'); if (c) c.addEventListener('change', () => { r.gommeCalqueActif = c.checked; this.sauverReglages(); });
      bar.querySelectorAll('[data-c=g-couper],[data-c=g-suppr]').forEach(b => b.addEventListener('click', () => { r.gommeMode = b.dataset.c === 'g-suppr' ? 'supprimer' : 'couper'; this.sauverReglages(); this.contexte(); }));
    }
  },

  /* ---------- pot de peinture ---------- */
  formeFermeeSous(x, y) {
    const d = Doc.d;
    for (const c of [...d.calques].reverse()) {
      if (c.visible === false || c.verrou || c.role === 'fond') continue;
      const L = d.objets.filter(o => o.calque === c.id);
      for (let i = L.length - 1; i >= 0; i--) {
        const o = L[i];
        // les contours importés non remplis (murs, cloisons…) servent de limites, pas de formes à peindre
        const plein = o.style && o.style.fill && o.style.fill !== 'none';
        if (!plein && o.origine && o.origine !== 'crayon' && o.origine !== 'remplissage') continue;
        let p = null;
        if (o.type === 'rect') { p = Geom.rectPath(o.x, o.y, o.w, o.h, o.rx); if (o.rot) Geom.transformPath(p, Geom.rot(o.rot, o.x + o.w / 2, o.y + o.h / 2)); }
        else if (o.type === 'ellipse') { p = Geom.ellipsePath(o.cx, o.cy, o.rx, o.ry); if (o.rot) Geom.transformPath(p, Geom.rot(o.rot, o.cx, o.cy)); }
        else if (o.type === 'path' && o.path.sub.some(s => s.closed)) p = o.path;
        if (!p) continue;
        const b = View.bbox(o); if (x < b.x || x > b.x + b.w || y < b.y || y > b.y + b.h) continue;
        if (Geom.pointInPath(p, x, y)) return o;
      }
    }
    return null;
  },
  async down_pot(e, p) {
    const r = this.reg();
    const o = this.formeFermeeSous(p[0], p[1]);
    if (o) {
      Doc.tx(e.shiftKey ? 'Couleur du contour' : 'Remplissage', () => {
        Doc.touch(o); o.style = Object.assign({}, o.style);
        if (e.shiftKey) { o.style.stroke = r.couleur; if (!o.style.sw) o.style.sw = 1; }
        else { o.style.fill = r.couleur; if (r.opacite < 1) o.style.fillOpacity = r.opacite; else delete o.style.fillOpacity; }
      });
      this.selectionner([o.id]);
      return;
    }
    if (e.shiftKey) return;
    if (!this.verifierCalque()) return;
    try { await this.remplirZone(e, p); } catch (err) { UI.erreur(err); }
  },
  /* remplissage d'une zone fermée par les traits visibles (comme le pot de peinture d'Inkscape) :
     rendu des traits à l'écran, remplissage par diffusion depuis le clic, tracé du contour de la zone */
  async remplirZone(e) {
    const subs = await this.zoneSous(e);
    if (!subs) return;
    const r = this.reg(), c = Doc.calqueActif();
    const style = { fill: r.couleur, stroke: r.contour ? c.couleur || '#111827' : 'none', sw: r.contour ? (c.epaisseur || 0.8) : 0, evenodd: true };
    if (r.opacite < 1) style.fillOpacity = r.opacite;
    const o = Doc.tx('Pot de peinture', () => Doc.ajouter({ type: 'path', path: { sub: subs }, style, origine: 'remplissage' }));
    this.selectionner([o.id]);
    UI.toast(`Zone remplie${o.nom ? ' : ' + o.nom : ''} (${UI.nombre(App.surface(o), 2)} m²)`, 'ok', 2500);
    this.contexte(); $('#e-aide').textContent = '';
  },
  /* contour de la zone fermée sous le pointeur (sous-chemins fermés, coordonnées du plan) ; null si aucune zone */
  async zoneSous(e, { exclure = [] } = {}) {
    if (this._remplissage) return null;
    const rect = View.svg.getBoundingClientRect(), k = 2;
    const W = Math.round(rect.width * k), H = Math.round(rect.height * k);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.setTransform(View.z * k, 0, 0, View.z * k, View.tx * k, View.ty * k);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#000'; ctx.fillStyle = '#000';
    const min = 1.6 / (View.z * k);
    for (const c of Doc.d.calques) {
      if (c.visible === false || c.role === 'fond' || c.role === 'textes' || exclure.includes(c.role)) continue;
      for (const o of Doc.d.objets) {
        if (o.calque !== c.id) continue;
        let p = null;
        if (o.type === 'path') p = o.path;
        else if (o.type === 'rect') { p = Geom.rectPath(o.x, o.y, o.w, o.h, o.rx); if (o.rot) Geom.transformPath(p, Geom.rot(o.rot, o.x + o.w / 2, o.y + o.h / 2)); }
        else if (o.type === 'ellipse') { p = Geom.ellipsePath(o.cx, o.cy, o.rx, o.ry); if (o.rot) Geom.transformPath(p, Geom.rot(o.rot, o.cx, o.cy)); }
        if (!p) continue;
        const st = o.style || {}, p2 = new Path2D(Geom.pathToD(p, 3));
        // les murs pleins (plans scannés, murs remplis) font barrière ; les surfaces colorées (locaux) non
        if (st.fill && st.fill !== 'none' && (o.origine === 'trace' || o.role === 'murs')) ctx.fill(p2, st.evenodd ? 'evenodd' : 'nonzero');
        ctx.lineWidth = Math.max(st.stroke && st.stroke !== 'none' ? st.sw || 0 : 0, min);
        ctx.stroke(p2);
      }
    }
    const img = ctx.getImageData(0, 0, W, H).data;
    const sx = Math.round((e.clientX - rect.left) * k), sy = Math.round((e.clientY - rect.top) * k);
    const mur = i => img[i * 4 + 3] > 60;
    if (sx < 0 || sy < 0 || sx >= W || sy >= H || mur(sy * W + sx)) { UI.toast('Cliquez à l\'intérieur d\'une zone, pas sur un trait.', 'info'); return null; }
    // diffusion par lignes
    const masque = new Uint8Array(W * H), pile = [[sx, sy]];
    let x0 = sx, x1 = sx, y0 = sy, y1 = sy, bord = false, n = 0;
    while (pile.length) {
      const [px, py] = pile.pop();
      let l = px; while (l > 0 && !masque[py * W + l - 1] && !mur(py * W + l - 1)) l--;
      let r = px; while (r < W - 1 && !masque[py * W + r + 1] && !mur(py * W + r + 1)) r++;
      if (l === 0 || r === W - 1 || py === 0 || py === H - 1) bord = true;
      for (let x = l; x <= r; x++) masque[py * W + x] = 1;
      n += r - l + 1;
      x0 = Math.min(x0, l); x1 = Math.max(x1, r); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
      for (const ny of [py - 1, py + 1]) {
        if (ny < 0 || ny >= H) continue;
        let haut = false;
        for (let x = l; x <= r; x++) {
          const i = ny * W + x, libre = !masque[i] && !mur(i);
          if (libre && !haut) { pile.push([x, ny]); haut = true; } else if (!libre) haut = false;
        }
      }
      if (bord) break;
    }
    if (bord) { UI.toast('Zone ouverte : elle rejoint le bord de la vue. Fermez les ouvertures (🚪 Fermer les formes), complétez le contour ou dézoomez pour voir toute la zone.', 'erreur', 6000); return null; }
    if (n < 20) { UI.toast('Zone trop petite : zoomez davantage.', 'info'); return null; }
    // image noir et blanc de la zone (élargie d'un pixel pour rejoindre le milieu des traits)
    const m = 3, ox = Math.max(0, x0 - m), oy = Math.max(0, y0 - m), w = Math.min(W, x1 + m + 1) - ox, h = Math.min(H, y1 + m + 1) - oy;
    const imgd = new ImageData(w, h), px = imgd.data, d = Math.max(1, Math.round(k));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let on = false;
      for (let dy = -d; dy <= d && !on; dy++) for (let dx = -d; dx <= d && !on; dx++) { const X = x + ox + dx, Y = y + oy + dy; if (X >= 0 && Y >= 0 && X < W && Y < H && masque[Y * W + X]) on = true; }
      const i = (y * w + x) * 4, v = on ? 0 : 255; px[i] = px[i + 1] = px[i + 2] = v; px[i + 3] = 255;
    }
    this._remplissage = true;
    $('#e-aide').textContent = 'Remplissage de la zone…';
    let paths;
    try {
      paths = await ImportPdf.tracer(imgd, { ltres: 0.5, qtres: 0.5, pathomit: 4, rightangleenhance: true, colorsampling: 0, numberofcolors: 2, colorquantcycles: 1,
        pal: [{ r: 0, g: 0, b: 0, a: 255 }, { r: 255, g: 255, b: 255, a: 255 }], blurradius: 0, strokewidth: 0, linefilter: false, scale: 1, roundcoords: 2, viewbox: false, desc: false, layering: 0, mincolorratio: 0 });
    } finally { this._remplissage = false; }
    const zk = View.z * k, M = [1 / zk, 0, 0, 1 / zk, (ox / k - View.tx) / View.z, (oy / k - View.ty) / View.z];
    const subs = [];
    for (const dd of paths) { const p = Geom.transformPath(Geom.pathFromD(dd), M); for (const s of p.sub) { s.closed = true; Geom.simplifySub(s, 0.6 / zk); Geom.roundPath({ sub: [s] }, 2); if (s.n.length > 2) subs.push(s); } }
    if (!subs.length) { UI.toast('Aucune zone trouvée.', 'info'); return null; }
    return subs;
  },

  /* ---------- crayon ---------- */
  down_crayon(e, p0) {
    if (!this.verifierCalque()) return;
    const r = this.reg(), pts = [p0];
    const ap = UI.svg('path', { fill: 'none', stroke: r.crayonCouleur, 'stroke-width': r.crayonTaille, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: r.crayonOpacite }, View.apercu);
    const maj = () => ap.setAttribute('d', 'M' + pts.map(q => q[0].toFixed(2) + ' ' + q[1].toFixed(2)).join('L'));
    maj();
    this.drag = {
      move: (ev, p) => { const l = pts[pts.length - 1]; if (Math.hypot(p[0] - l[0], p[1] - l[1]) * View.z >= 1.5) { pts.push(p); maj(); } },
      up: (ev, p) => {
        ap.remove(); pts.push(p);
        const a = pts[0], b = pts[pts.length - 1];
        let long = 0; for (let i = 1; i < pts.length; i++) long += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        if (long * View.z < 3) return;
        const fermer = r.crayonFermer && pts.length > 8 && Math.hypot(a[0] - b[0], a[1] - b[1]) * View.z < 15 && long > 4 * Math.hypot(a[0] - b[0], a[1] - b[1]);
        const tol = (0.25 + (r.crayonFinesse - 1) * 0.6) / View.z;
        const sub = Geom.lisserTrace(pts, tol, fermer); if (!sub) return;
        Geom.roundPath({ sub: [sub] }, 2);
        const style = { stroke: r.crayonCouleur, sw: r.crayonTaille, fill: 'none' };
        if (r.crayonOpacite < 1) style.opacity = r.crayonOpacite;
        const o = Doc.tx('Crayon', () => Doc.ajouter({ type: 'path', path: { sub: [sub] }, style, origine: 'crayon' }));
        if (o.nom) $('#e-aide').textContent = 'Tracé ' + o.nom + (fermer ? ' (forme fermée)' : '');
      },
      annuler: () => ap.remove()
    };
  },

  /* ---------- gomme ---------- */
  down_gomme(e, p0) {
    const r = this.reg();
    let commence = false, last = null;
    const effacer = (p) => {
      const rad = r.gommeTaille / 2 / View.z;
      const pts = [];
      if (last) { const d = Math.hypot(p[0] - last[0], p[1] - last[1]), n = Math.ceil(d / (rad / 2)); for (let i = 1; i <= n; i++) pts.push([last[0] + (p[0] - last[0]) * i / n, last[1] + (p[1] - last[1]) * i / n]); }
      else pts.push(p);
      last = p;
      for (const q of pts) this.gommer(q[0], q[1], rad, r, () => { if (!commence) { commence = true; Doc.debut('Gomme'); } });
    };
    effacer(p0);
    this.drag = {
      move: (ev, p) => { this.posGomme = p; effacer(p); this.overlay(); },
      up: () => { if (commence) Doc.fin(); else UI.toast('Rien à effacer ici' + (r.gommeCalqueActif ? ' dans le calque actif' : '') + '.', '', 1200); },
      annuler: () => { if (commence) Doc.abandon(); }
    };
  },
  gommer(x, y, rad, r, debut) {
    const d = Doc.d;
    for (const o of [...d.objets]) {
      if (r.gommeCalqueActif && o.calque !== d.actif) continue;
      if (!Doc.modifiable(o)) continue;
      const b = View.bbox(o);
      if (x + rad < b.x || x - rad > b.x + b.w || y + rad < b.y || y - rad > b.y + b.h) continue;
      if (r.gommeMode === 'supprimer' || o.type === 'text' || o.type === 'mini' || o.type === 'image') {
        if (o.type === 'image') continue;   // le fond du PDF n'est jamais gommé
        if (r.gommeMode !== 'supprimer') continue;
        if (!View.touche(o, x, y, rad)) continue;
        debut(); Doc.supprimer([o.id]); this.sel.delete(o.id);
        const el = View.els.get(o.id); if (el) el.remove(); View.els.delete(o.id);
        continue;
      }
      let p = o.path;
      if (o.type === 'rect' || o.type === 'ellipse') {
        p = o.type === 'rect' ? Geom.rectPath(o.x, o.y, o.w, o.h, o.rx) : Geom.ellipsePath(o.cx, o.cy, o.rx, o.ry);
        if (o.rot) Geom.transformPath(p, o.type === 'rect' ? Geom.rot(o.rot, o.x + o.w / 2, o.y + o.h / 2) : Geom.rot(o.rot, o.cx, o.cy));
      }
      const res = Geom.effacerDisque(p, x, y, rad);
      if (!res.change) continue;
      debut();
      if (o.type !== 'path') this.enChemin(o); else Doc.touch(o);
      if (!res.path.sub.length) { Doc.supprimer([o.id]); this.sel.delete(o.id); const el = View.els.get(o.id); if (el) el.remove(); View.els.delete(o.id); continue; }
      o.path = res.path;
      // un contour ouvert ne se remplit plus
      if (!o.path.sub.some(s => s.closed) && o.style && o.style.fill !== 'none') o.style = Object.assign({}, o.style, { fill: 'none' });
      View.dessiner(o);
    }
  },
  curseurGomme(ov) {
    if (this.outil !== 'gomme' || !this.posGomme) return;
    const [x, y] = View.versEcran(this.posGomme[0], this.posGomme[1]);
    UI.svg('circle', { class: 'ov-gomme', cx: x, cy: y, r: this.reg().gommeTaille / 2 }, ov);
  }
});
