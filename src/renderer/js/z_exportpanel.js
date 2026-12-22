/* Onglet « Export » du panneau de droite : choix de la partie du plan à exporter (plan entier, calques choisis,
   sélection, zone tracée à la souris) et du format (PDF, SVG Inkscape, DXF, PNG, JPEG), avec aperçu. */
'use strict';
const ZExportPanneau = {
  PARTIES: [['tout', '🗺 Plan entier', 'Tous les calques visibles'], ['calques', '🗂 Calques choisis', 'Cochez les calques à exporter'],
    ['sel', '⬚ Sélection', 'Objets sélectionnés sur le plan'], ['zone', '✂ Zone', 'Rectangle tracé à la souris']],
  FORMATS: [['pdf', '📄 PDF', 'Format A4 à A0, cartouche, légendes'], ['svg', '✒ SVG', 'Inkscape, calques conservés'], ['dxf', '📐 DXF', 'AutoCAD, R12'],
    ['png', '🖼 PNG', 'Image, fond transparent'], ['jpg', '🖼 JPEG', 'Image, fond blanc']],
  v: null,

  reglages() {
    if (!this.v) {
      let m = {}; try { m = JSON.parse(localStorage.getItem('vp_export') || '{}'); } catch (e) { m = {}; }
      this.v = Object.assign({ partie: 'tout', format: 'pdf', calques: null, recadrer: true, marge: 5, dpi: 200, zone: null }, m, { zone: null });
    }
    return this.v;
  },
  sauver() { const v = Object.assign({}, this.v, { zone: undefined, calques: undefined, doc: undefined }); try { localStorage.setItem('vp_export', JSON.stringify(v)); } catch (e) { /* stockage indisponible */ } },

  rendre() {
    const box = $('#o-export'); if (!box) return;
    if (!Doc.d) { box.innerHTML = '<p class="note">Aucun plan ouvert.</p>'; return; }
    const v = this.reglages(), d = Doc.d;
    if (!v.calques || v.doc !== d) { v.calques = d.calques.filter(c => c.visible !== false).map(c => c.id); v.doc = d; v.zone = null; }
    const choix = (nom, liste, cur) => `<div class="choix">${liste.map(([id, t, aide]) => `<label title="${esc(aide)}"><input type="radio" name="${nom}" value="${id}" ${id === cur ? 'checked' : ''}> ${t}</label>`).join('')}</div>`;
    const nsel = Outils.objets().length;
    box.innerHTML = `
      <h3>Partie à exporter</h3>
      ${choix('xp-partie', this.PARTIES, v.partie)}
      ${v.partie === 'calques' ? `<div class="liste-calques">${[...d.calques].reverse().map(c => `<label><input type="checkbox" data-cal="${c.id}" ${v.calques.includes(c.id) ? 'checked' : ''}> <span class="pastille" style="background:${esc(c.couleur || '#ccc')}"></span> ${esc(c.nom)} <small class="note">${d.objets.filter(o => o.calque === c.id).length}</small></label>`).join('')}</div>
        <div class="boutons"><button data-x="cal-vis">Calques visibles</button><button data-x="cal-tous">Tous</button><button data-x="cal-aucun">Aucun</button></div>` : ''}
      ${v.partie === 'sel' ? `<p class="note">${nsel ? nsel + ' objet(s) sélectionné(s).' : 'Sélectionnez des objets sur le plan (outil Sélection), puis ↻ Aperçu.'}</p>` : ''}
      ${v.partie === 'zone' ? `<div class="boutons"><button data-x="zone" class="primaire">✂ Tracer la zone sur le plan</button></div><p class="note">${v.zone ? `Zone de ${UI.nombre(v.zone.w / MM, 0)} × ${UI.nombre(v.zone.h / MM, 0)} mm.` : 'Cliquez puis glissez sur le plan pour délimiter la zone (Échap : annuler).'}</p>` : ''}
      ${v.partie === 'tout' || v.partie === 'calques' ? `<label><input type="checkbox" id="xp-rec" ${v.recadrer ? 'checked' : ''}> Recadrer sur le contenu</label>` : ''}
      ${v.partie !== 'zone' ? `<label style="display:block">Marge autour <input id="xp-marge" type="number" min="0" step="1" value="${v.marge}" style="width:56px"> mm</label>` : ''}
      <h3>Format</h3>
      ${choix('xp-format', this.FORMATS, v.format)}
      ${v.format === 'png' || v.format === 'jpg' ? `<label>Résolution <select id="xp-dpi">${[96, 150, 200, 300, 600].map(x => `<option ${x === +v.dpi ? 'selected' : ''}>${x}</option>`).join('')}</select> ppp</label>` : ''}
      <div class="apercu" id="xp-apercu"><span class="note">Aperçu…</span></div>
      <p class="note" id="xp-info"></p>
      <div class="boutons"><button data-x="apercu">↻ Aperçu</button><button data-x="exporter" class="primaire" style="flex:1">⬇ Exporter</button></div>`;
    $$('input[name=xp-partie]', box).forEach(i => i.addEventListener('change', () => { v.partie = i.value; this.sauver(); this.rendre(); if (v.partie === 'zone' && !v.zone) this.tracerZone(); }));
    $$('input[name=xp-format]', box).forEach(i => i.addEventListener('change', () => { v.format = i.value; this.sauver(); this.rendre(); }));
    $$('[data-cal]', box).forEach(i => i.addEventListener('change', () => { v.calques = $$('[data-cal]', box).filter(x => x.checked).map(x => x.dataset.cal); this.apercu(); }));
    const rec = $('#xp-rec', box); if (rec) rec.addEventListener('change', () => { v.recadrer = rec.checked; this.sauver(); this.apercu(); });
    const mg = $('#xp-marge', box); if (mg) mg.addEventListener('change', () => { v.marge = Math.max(0, +mg.value || 0); this.sauver(); this.apercu(); });
    const dpi = $('#xp-dpi', box); if (dpi) dpi.addEventListener('change', () => { v.dpi = +dpi.value; this.sauver(); this.apercu(); });
    $$('[data-x]', box).forEach(b => b.addEventListener('click', () => {
      const a = b.dataset.x;
      if (a === 'cal-vis') v.calques = d.calques.filter(c => c.visible !== false).map(c => c.id);
      else if (a === 'cal-tous') v.calques = d.calques.map(c => c.id);
      else if (a === 'cal-aucun') v.calques = [];
      if (a.startsWith('cal-')) { this.rendre(); return; }
      if (a === 'zone') this.tracerZone();
      else if (a === 'apercu') this.apercu();
      else if (a === 'exporter') this.exporter();
    }));
    this.apercu();
  },

  /* document partiel et cadre de la partie choisie */
  partie() {
    const v = this.reglages(), d = Doc.d, marge = (+v.marge || 0) * MM;
    const visible = c => c && c.visible !== false;
    let objets, calques, cadre = null;
    if (v.partie === 'calques') {
      calques = d.calques.filter(c => v.calques.includes(c.id));
      const ids = new Set(calques.map(c => c.id)); objets = d.objets.filter(o => ids.has(o.calque));
    } else if (v.partie === 'sel') {
      const ids = new Set(Outils.objets().map(o => o.id)); objets = d.objets.filter(o => ids.has(o.id));
      const cids = new Set(objets.map(o => o.calque)); calques = d.calques.filter(c => cids.has(c.id));
    } else {
      calques = d.calques.filter(visible);
      const ids = new Set(calques.map(c => c.id)); objets = d.objets.filter(o => ids.has(o.calque));
      if (v.partie === 'zone') {
        if (!v.zone) return { vide: 'Tracez d\'abord la zone à exporter sur le plan.' };
        const z = v.zone;
        objets = objets.filter(o => { const b = View.bbox(o); return b.x <= z.x + z.w && b.x + b.w >= z.x && b.y <= z.y + z.h && b.y + b.h >= z.y; });
        cadre = Object.assign({}, z);
      }
    }
    if (!objets.length) return { vide: 'Rien à exporter dans cette partie du plan.' };
    if (!cadre && (v.partie === 'sel' || v.recadrer)) {
      const b = View.bboxDe(objets);
      cadre = { x: b.x - marge, y: b.y - marge, w: b.w + 2 * marge, h: b.h + 2 * marge };
    }
    if (cadre) {
      const x0 = Math.max(0, cadre.x), y0 = Math.max(0, cadre.y), x1 = Math.min(d.largeur, cadre.x + cadre.w), y1 = Math.min(d.hauteur, cadre.y + cadre.h);
      cadre = x1 - x0 > 1 && y1 - y0 > 1 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
    }
    const sous = Object.assign({}, d, { calques: calques.map(c => Object.assign({}, c, { visible: true })), objets });
    const suffixe = { tout: '', calques: '_calques', sel: '_selection', zone: '_zone' }[v.partie];
    return { d: sous, cadre, nom: (d.nom || 'plan').replace(/[\\/:*?"<>|]/g, '_') + suffixe, nb: objets.length };
  },
  svg(p) {
    const s = SvgIO.exportSvg(p.d, { version: App.version, nomFichier: p.nom + '.svg' });
    return p.cadre ? ZExport.recadrer(s, p.cadre) : s;
  },

  async apercu() {
    const box = $('#xp-apercu'); if (!box) return;
    const p = this.partie(), info = $('#xp-info');
    if (p.vide) { box.innerHTML = `<span class="note">${esc(p.vide)}</span>`; if (info) info.textContent = ''; return; }
    const c = p.cadre || { w: Doc.d.largeur, h: Doc.d.hauteur };
    box.innerHTML = `<img alt="Aperçu de l'export" src="data:image/svg+xml;base64,${this.b64(this.svg(p))}">`;
    const v = this.reglages(), px = (v.format === 'png' || v.format === 'jpg') ? ` · ${Math.round(c.w / 72 * v.dpi)} × ${Math.round(c.h / 72 * v.dpi)} px` : '';
    if (info) info.textContent = `${p.nb} objet(s) · ${UI.nombre(c.w / MM, 0)} × ${UI.nombre(c.h / MM, 0)} mm${px}`;
  },
  b64(t) { const o = new TextEncoder().encode(t); let s = ''; for (let i = 0; i < o.length; i += 0x8000) s += String.fromCharCode.apply(null, o.subarray(i, i + 0x8000)); return btoa(s); },

  /* zone rectangulaire tracée sur le plan (un seul glisser, Échap pour annuler) */
  tracerZone() {
    const svg = View.svg; if (!svg) return;
    UI.toast('Glissez sur le plan pour délimiter la zone à exporter.', 'info', 3000);
    document.body.classList.add('trace-zone');
    let d0 = null, cadre = null;
    const fin = () => {
      window.removeEventListener('pointerdown', down, true); window.removeEventListener('pointermove', move, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('keydown', esc_, true);
      if (cadre) cadre.remove(); document.body.classList.remove('trace-zone');
    };
    const down = e => {
      if (e.button !== 0 || !svg.contains(e.target)) return;
      e.stopImmediatePropagation(); e.preventDefault();
      d0 = { cx: e.clientX, cy: e.clientY, p: View.versDoc(e.clientX, e.clientY) };
      cadre = document.createElement('div'); cadre.className = 'cadre-export'; document.body.appendChild(cadre); move(e);
    };
    const move = e => {
      if (!d0) return; e.stopImmediatePropagation();
      Object.assign(cadre.style, { left: Math.min(d0.cx, e.clientX) + 'px', top: Math.min(d0.cy, e.clientY) + 'px', width: Math.abs(e.clientX - d0.cx) + 'px', height: Math.abs(e.clientY - d0.cy) + 'px' });
    };
    const up = e => {
      if (!d0) return; e.stopImmediatePropagation();
      const p = View.versDoc(e.clientX, e.clientY);
      const z = { x: Math.min(d0.p[0], p[0]), y: Math.min(d0.p[1], p[1]), w: Math.abs(p[0] - d0.p[0]), h: Math.abs(p[1] - d0.p[1]) };
      fin();
      if (z.w < 2 || z.h < 2) { UI.toast('Zone trop petite.', 'info'); return; }
      Object.assign(this.reglages(), { zone: z, partie: 'zone' });
      Panneaux.onglet('export');
    };
    const esc_ = e => { if (e.key === 'Escape') { e.stopPropagation(); fin(); } };
    window.addEventListener('pointerdown', down, true); window.addEventListener('pointermove', move, true); window.addEventListener('pointerup', up, true); window.addEventListener('keydown', esc_, true);
  },

  async exporter() {
    const p = this.partie(), v = this.reglages();
    if (p.vide) { UI.toast(p.vide, 'info'); return; }
    try {
      if (v.format === 'pdf') return await ZExport.pdf(p);
      if (v.format === 'dxf') return await ZExport.dxf(p);
      if (v.format === 'svg') {
        const f = await ZB.run('saveText', { contenu: this.svg(p), nom: p.nom + '.svg', titre: 'Exporter en SVG (Inkscape)', ext: 'svg' });
        if (f) UI.toast('SVG exporté : ' + f, 'ok', 6000);
        return f;
      }
      const base64 = await this.image(p, v.format, +v.dpi || 200);
      const f = await ZB.run('saveBinary', { base64, nom: p.nom + '.' + v.format, titre: 'Exporter en image', ext: v.format });
      if (f) UI.toast('Image exportée : ' + f, 'ok', 6000);
      return f;
    } catch (e) { UI.erreur(e); }
  },
  /* rendu image (PNG transparent ou JPEG sur fond blanc) ; taille limitée à 12 000 px de côté */
  async image(p, format, dpi) {
    const c = p.cadre || { w: Doc.d.largeur, h: Doc.d.hauteur };
    let k = dpi / 72; const max = 12000;
    if (c.w * k > max || c.h * k > max) k = max / Math.max(c.w, c.h);
    const W = Math.max(1, Math.round(c.w * k)), H = Math.max(1, Math.round(c.h * k));
    const svg = this.svg(p).replace(/<svg width="[^"]*" height="[^"]*"/, `<svg width="${W}" height="${H}"`);
    const img = new Image();
    await new Promise((ok, ko) => { img.onload = ok; img.onerror = () => ko(new Error('Rendu de l\'image impossible.')); img.src = 'data:image/svg+xml;base64,' + this.b64(svg); });
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    if (format === 'jpg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H); }
    ctx.drawImage(img, 0, 0, W, H);
    return cv.toDataURL(format === 'jpg' ? 'image/jpeg' : 'image/png', 0.92).split(',')[1];
  }
};
