/* Détection automatique des pièces et des ouvertures (porte / fenêtre / baie) du plan ouvert :
   rendu des murs en image, segmentation dans un Worker, étiquettes par les textes du plan ou par OCR (Tesseract intégré),
   création des pièces (calque Pièces) et des ouvertures (calque Ouvertures). */
'use strict';
const ZDetect = {
  /* rendu d'une partie du plan en niveaux de gris (calques filtrés), à `res` pixels par point */
  async rendre(filtre, res, avecFond, filtreObjet = () => true) {
    const d = Doc.d;
    const calques = d.calques.filter(c => c.visible !== false && filtre(c));
    const ids = new Set(calques.map(c => c.id));
    const sous = Object.assign({}, d, { calques: calques.map(c => Object.assign({}, c, { visible: true })), objets: d.objets.filter(o => ids.has(o.calque) && filtreObjet(o)).map(o => {
      // traits trop fins : au moins un pixel à cette résolution
      if ((o.type === 'path' || o.type === 'rect' || o.type === 'ellipse') && o.style) { const s = Object.assign({}, o.style); if (s.stroke && s.stroke !== 'none') s.sw = Math.max(s.sw || 0, 1 / res); else if (!s.fill || s.fill === 'none') { s.stroke = '#000'; s.sw = 1 / res; } delete s.hachure; return Object.assign({}, o, { style: s }); }
      return o;
    }) });
    const svg = SvgIO.exportSvg(sous, { avecFond });
    const W = Math.round(d.largeur * res), H = Math.round(d.hauteur * res);
    if (W * H > 60e6) throw new Error(`Image trop grande (${W} × ${H} px) : baissez la résolution de détection.`);
    const url = URL.createObjectURL(new Blob([svg.replace(/<svg width="[^"]*" height="[^"]*"/, `<svg width="${W}" height="${H}"`)], { type: 'image/svg+xml' }));
    try {
      const img = new Image();
      await new Promise((ok, ko) => { img.onload = ok; img.onerror = () => ko(new Error('rendu du plan impossible')); img.src = url; });
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const ctx = cv.getContext('2d', { willReadFrequently: true });
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
      ctx.drawImage(img, 0, 0, W, H);
      return cv;
    } finally { URL.revokeObjectURL(url); }
  },
  gris(cv) {
    const px = cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, cv.width, cv.height).data, g = new Uint8Array(cv.width * cv.height);
    for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114) | 0;
    return g;
  },
  segmenter(gray, w, h, p) {
    return new Promise((ok, ko) => {
      const wk = new Worker('js/segworker.js');
      const t = setTimeout(() => { wk.terminate(); ko(new Error('détection trop longue : baissez la résolution')); }, 300000);
      wk.onmessage = e => { clearTimeout(t); wk.terminate(); if (e.data.ok) ok(e.data); else ko(new Error(e.data.erreur)); };
      wk.onerror = e => { clearTimeout(t); wk.terminate(); ko(new Error('détection impossible : ' + (e.message || 'erreur'))); };
      wk.postMessage({ gray, w, h, p }, [gray.buffer]);
    });
  },
  /* OCR intégré (Tesseract, anglais, chiffres et lettres des numéros de locaux) */
  async ocr() {
    if (this._ocr) return this._ocr;
    if (!window.Tesseract) await new Promise((ok, ko) => { const s = document.createElement('script'); s.src = 'vendor/tesseract/tesseract.min.js'; s.onload = ok; s.onerror = () => ko(new Error('OCR indisponible')); document.head.appendChild(s); });
    const base = new URL('vendor/', location.href).href;
    this._ocr = await window.Tesseract.createWorker('eng', 1, { workerPath: base + 'tesseract/worker.min.js', corePath: base + 'tesseract-core/', langPath: base + 'tesseract-eng', workerBlobURL: false, gzip: true, cacheMethod: 'none' });
    await this._ocr.setParameters({ tessedit_pageseg_mode: '11', user_defined_dpi: '300', tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._/' });
    return this._ocr;
  },
  async lireEtiquette(cv, pts, res) {
    const xs = pts.map(p => p[0] * res), ys = pts.map(p => p[1] * res);
    const x0 = Math.max(0, Math.floor(Math.min(...xs))), y0 = Math.max(0, Math.floor(Math.min(...ys))), x1 = Math.min(cv.width, Math.ceil(Math.max(...xs))), y1 = Math.min(cv.height, Math.ceil(Math.max(...ys)));
    if (x1 - x0 < 10 || y1 - y0 < 10) return null;
    const c = document.createElement('canvas'); c.width = x1 - x0; c.height = y1 - y0;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    // seul l'intérieur de la pièce (légèrement rétréci) est lu : les murs sont exclus
    ctx.save(); ctx.beginPath(); pts.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](p[0] * res - x0, p[1] * res - y0)); ctx.closePath(); ctx.clip();
    ctx.drawImage(cv, x0, y0, c.width, c.height, 0, 0, c.width, c.height); ctx.restore();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(4, Math.min(c.width, c.height) * 0.04); ctx.beginPath(); pts.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](p[0] * res - x0, p[1] * res - y0)); ctx.closePath(); ctx.stroke();
    const w = await this.ocr();
    const r = await w.recognize(c, {}, { blocks: true });
    const mots = [];
    for (const b of (r.data.blocks || [])) for (const pa of b.paragraphs || []) for (const l of pa.lines || []) for (const m of l.words || []) {
      mots.push({ texte: m.text, x0: (m.bbox.x0 + x0) / res, y0: (m.bbox.y0 + y0) / res, x1: (m.bbox.x1 + x0) / res, y1: (m.bbox.y1 + y0) / res, confiance: m.confidence });
    }
    return Segmentation.etiquette(pts, mots.filter(m => m.confiance >= 25));
  },
  textesDuPlan() {
    return Doc.d.objets.filter(o => o.type === 'text' && Doc.calque(o.calque) && Doc.calque(o.calque).visible !== false).map(o => {
      const b = View.bbox(o);
      return { texte: String(o.texte || '').trim(), x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h, confiance: 100 };
    }).filter(t => t.texte);
  },

  async lancer() {
    if (!Doc.d) { UI.toast('Ouvrez ou importez un plan d\'abord.', 'info'); return; }
    if (!window.Segmentation) await new Promise((ok, ko) => { const s = document.createElement('script'); s.src = 'shared/segmentation.js'; s.onload = ok; s.onerror = ko; document.head.appendChild(s); });
    const o = Object.assign({}, Defaults.DETECTION, Doc.cfg.detection || {});
    const aFond = Doc.d.objets.some(x => x.type === 'image');
    const aVect = Doc.d.objets.some(x => x.type === 'path' && ['murs', 'cloisons', 'portes', 'fermetures', ''].includes((Doc.calque(x.calque) || {}).role || '') && x.origine !== 'remplissage' && !x.piece);
    let v;
    const r = await UI.modale({ titre: '⬠ Détecter les pièces et les ouvertures', html: `
      <p class="note">Les murs du plan (calques visibles : murs, cloisons, portes, fermetures${aFond ? ', fond PDF' : ''}) sont analysés : les ouvertures dans l'alignement des murs sont repérées (porte / fenêtre / baie) et fermées, puis chaque zone fermée devient une pièce du calque « Pièces », nommée par le numéro de local écrit dedans (textes du plan, sinon lecture OCR).</p>
      <div class="grille2"><div>
        <div class="champ"><span>Source</span><select id="d-src"><option value="vect" ${aVect ? 'selected' : ''}>Tracés du plan</option><option value="fond" ${!aVect && aFond ? 'selected' : ''} ${aFond ? '' : 'disabled'}>Image de fond (plan scanné)</option><option value="tout">Tout ce qui est visible</option></select></div>
        <div class="champ"><span>Résolution</span><select id="d-res">${[1.5, 2, 3, 4].map(x => `<option value="${x}" ${+o.resolution === x ? 'selected' : ''}>×${x} (${Math.round(72 * x)} dpi)</option>`).join('')}</select></div>
        <div class="champ"><span>Fermeture des murs</span><span><input id="d-ferm" type="number" min="0.5" step="0.5" value="${o.fermeture}"> pt</span></div>
        <div class="champ"><span>Surface minimale</span><span><input id="d-surf" type="number" min="0.1" step="0.5" value="${o.surfaceMin}"> m² réels</span></div>
        <div class="champ"><span>Simplification</span><span><input id="d-eps" type="number" min="0.1" step="0.1" value="${o.epsilon}"> pt</span></div>
        <div class="champ"><span>Épaississement murs</span><span><input id="d-ep" type="number" min="0" step="0.5" value="${o.epaissir || 0}"> pt</span></div>
        <div class="champ"><span>Biais du seuil</span><span><input id="d-biais" type="number" min="-80" max="80" step="5" value="${o.seuilBiais || 0}"> (plan pâle : +)</span></div>
      </div><div>
        <div class="champ"><span></span><label><input id="d-ouv" type="checkbox" ${o.ouvertures ? 'checked' : ''}> Détecter les ouvertures</label></div>
        <div class="champ"><span></span><label><input id="d-fouv" type="checkbox" ${o.fermerOuvertures ? 'checked' : ''}> Fermer les ouvertures pour séparer les pièces</label></div>
        <div class="champ"><span>Porte jusqu'à</span><span><input id="d-porte" type="number" min="0.4" step="0.1" value="${o.porteMax}"> m (fenêtre ≤ 2,5 m, baie au-delà)</span></div>
        <div class="champ"><span>Rigueur</span><span><input id="d-rig" type="range" min="0" max="100" value="${o.rigueur}"> <b id="d-rig-v">${o.rigueur}</b></span></div>
        <div class="champ"><span></span><label><input id="d-ocr" type="checkbox" ${o.ocr ? 'checked' : ''}> Lire les numéros de local par OCR si aucun texte</label></div>
        <div class="champ"><span></span><label><input id="d-rempl" type="checkbox" ${o.remplacer ? 'checked' : ''}> Remplacer les pièces et ouvertures détectées précédemment</label></div>
      </div></div>
      <div id="d-prog" hidden><div class="progres"><div></div></div><p class="note" id="d-etape"></p></div>`,
    boutons: [{ id: 'non', texte: 'Annuler' }, { id: 'ok', texte: '⚡ Détecter', primaire: true, avant: async m => {
      v = { source: $('#d-src', m).value, resolution: +$('#d-res', m).value, fermeture: Math.max(0.5, +$('#d-ferm', m).value || 4), surfaceMin: Math.max(0.1, +$('#d-surf', m).value || 3), epsilon: Math.max(0.1, +$('#d-eps', m).value || 0.6),
        ouvertures: $('#d-ouv', m).checked, fermerOuvertures: $('#d-fouv', m).checked, porteMax: +$('#d-porte', m).value || 1.2, rigueur: +$('#d-rig', m).value, ocr: $('#d-ocr', m).checked, remplacer: $('#d-rempl', m).checked, epaissir: Math.max(0, +$('#d-ep', m).value || 0), seuilBiais: +$('#d-biais', m).value || 0 };
      m.querySelectorAll('footer button').forEach(b => { b.disabled = true; });
      $('#d-prog', m).hidden = false;
      const prog = (pc, t) => { $('.progres > div', m).style.width = pc + '%'; $('#d-etape', m).textContent = t; };
      try { this.res = await this.executer(v, prog); } catch (e) { m.querySelectorAll('footer button').forEach(b => { b.disabled = false; }); UI.erreur(e); return false; }
    } }],
    onOpen: m => { $('#d-rig', m).addEventListener('input', e => { $('#d-rig-v', m).textContent = e.target.value; }); } });
    if (r !== 'ok' || !this.res) return;
    Doc.cfg.detection = Object.assign({}, o, v); delete Doc.cfg.detection.source;
    api.setConfig(Doc.cfg).then(c => { Doc.cfg = c; }).catch(() => {});
    const res = this.res; this.res = null;
    this.integrer(res, v);
  },
  async executer(v, prog) {
    const d = Doc.d, ech = d.echelle || 100, res = v.resolution;
    const ptParM = MM * 1000 / ech;   // points du plan pour 1 m réel
    prog(5, 'Rendu des murs du plan…');
    // les fermetures automatiques de l'import sont ignorées quand les ouvertures sont détectées (elles sont refermées ici)
    const exclus = new Set(['pieces', 'textes', 'ouvertures', 'equipements', 'legende', 'hachures', 'fichier'].concat(v.ouvertures ? ['fermetures'] : []));
    const filtre = v.source === 'fond' ? (c => c.role === 'fond') : v.source === 'tout' ? (c => !['pieces', 'ouvertures', 'equipements', 'legende', 'fichier'].includes(c.role)) : (c => !exclus.has(c.role) && c.role !== 'fond');
    // objets exclus d'après leur nature (plan vectorisé avec le modèle : tout est dans « Locaux ») ; légende et équipements jamais pris
    const filtreObjet = o => o.type !== 'point' && !(o.piece || o.sym || o.ouverture || o.origine === 'modele' || o.origine === 'legende' || o.origine === 'hachure') &&
      (v.source !== 'vect' || (o.type !== 'text' && o.type !== 'mini' && o.type !== 'image' && o.type !== 'point' && !exclus.has(o.role || '')));
    const cv = await this.rendre(filtre, res, v.source !== 'vect', filtreObjet);
    const textes = this.textesDuPlan();
    prog(20, `Analyse de l'image (${cv.width} × ${cv.height} px)…`);
    const gray = this.gris(cv);
    const p = { fermeture: Math.max(1, Math.round(v.fermeture * res)), surfaceMin: v.surfaceMin * ptParM * ptParM * res * res, epsilon: v.epsilon * res,
      textes: v.source === 'vect' ? [] : textes.map(t => [t.x0 * res, t.y0 * res, t.x1 * res, t.y1 * res]),
      ouvertures: v.ouvertures, fermerOuvertures: v.fermerOuvertures, rigueur: v.rigueur, largeurMin: 0.6 * ptParM * res, epaissir: Math.round(v.epaissir * res), seuilBiais: v.seuilBiais,
      segMin: Math.max(8, Math.round(0.3 * ptParM * res)), gapMin: Math.max(3, Math.round(0.5 * ptParM * res)), gapMax: Math.round(4 * ptParM * res), tol: Math.max(2, Math.round(0.6 * res)), epMax: Math.max(4, Math.round(0.6 * ptParM * res)) };
    const r = await this.segmenter(gray, cv.width, cv.height, p);
    prog(60, `${r.pieces.length} pièce(s), ${r.ouvertures.length} ouverture(s) — étiquettes…`);
    const portes = d.objets.filter(o => (o.role === 'portes' || (Doc.calque(o.calque) || {}).role === 'portes')).map(o => View.bbox(o));
    const pieces = r.pieces.map(pc => ({ contour: pc.contour.map(q => [q[0] / res, q[1] / res]) }));
    for (const pc of pieces) { pc.libelle = Segmentation.etiquette(pc.contour, textes); pc.duTexte = !!pc.libelle; }
    const sans = pieces.filter(x => !x.libelle);
    if (v.ocr && sans.length) {
      let cvT = cv;
      try {
        prog(65, 'Lecture OCR des numéros de local…');
        cvT = v.source === 'vect' ? await this.rendre(c => c.role !== 'pieces' && c.role !== 'legende', res, true, o => !(o.piece || o.sym || o.origine === 'modele' || o.origine === 'legende')) : cv;
        let k = 0;
        for (const pc of sans.slice(0, 200)) {
          pc.libelle = await this.lireEtiquette(cvT, pc.contour, res);
          prog(65 + Math.round(30 * ++k / Math.min(200, sans.length)), `OCR ${k} / ${Math.min(200, sans.length)}…`);
        }
      } catch (e) { UI.toast('OCR indisponible : ' + e.message, 'erreur', 5000); }
    }
    const ouvertures = r.ouvertures.map(o => {
      const x1 = o.x1 / res, y1 = o.y1 / res, x2 = o.x2 / res, y2 = o.y2 / res, L = Math.hypot(x2 - x1, y2 - y1);
      const bx = { x: Math.min(x1, x2) - 6, y: Math.min(y1, y2) - 6, w: Math.abs(x2 - x1) + 12, h: Math.abs(y2 - y1) + 12 };
      const battant = portes.some(b => b.x < bx.x + bx.w && b.x + b.w > bx.x && b.y < bx.y + bx.h && b.y + b.h > bx.y);
      return { x1, y1, x2, y2, largeur: L / ptParM, type: Segmentation.typeOuverture(L / ptParM, battant, v.porteMax), battant };
    });
    prog(100, 'Terminé.');
    return { pieces, ouvertures };
  },
  integrer(res, v) {
    const d = Doc.d;
    let calP, calO, n = 0, m = 0;
    Doc.tx('Détection des pièces', () => {
      calP = Doc.calquePourRole('pieces') || Doc.calqueActif();
      calO = Doc.calquePourRole('ouvertures') || calP;
      calP.visible = true; calP.verrou = false;
      if (v.remplacer) Doc.supprimer(d.objets.filter(o => (o.piece && o.piece.detectee) || (o.ouverture && o.ouverture.detectee)).map(o => o.id));
      for (const pc of res.pieces) {
        const path = { sub: [{ closed: true, n: pc.contour.map(q => Geom.node(Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100)) }] };
        Doc.ajouter({ type: 'path', calque: calP.id, path, style: { fill: calP.remplissage && calP.remplissage !== 'none' ? calP.remplissage : '#bfbfbf', fillOpacity: 0.45, stroke: calP.couleur || '#4a4a4a', sw: calP.epaisseur || 0.8 },
          piece: Object.assign({ roomId: Doc.uid('piece_'), libelle: pc.libelle || '', detectee: true }, pc.duTexte ? { afficher: false } : {}), origine: 'detection' });
        n++;
      }
      if (v.ouvertures) {
        const coul = { porte: '#2563eb', fenetre: '#0ea5e9', baie: '#7c3aed' };
        calO.visible = true;
        for (const o of res.ouvertures) {
          Doc.ajouter({ type: 'path', calque: calO.id, path: { sub: [{ closed: false, n: [Geom.node(o.x1, o.y1), Geom.node(o.x2, o.y2)] }] }, style: { stroke: coul[o.type], sw: 1.2, fill: 'none', dash: o.type === 'porte' ? undefined : '3 2' },
            ouverture: { type: o.type, largeur: Math.round(o.largeur * 100) / 100, detectee: true }, origine: 'detection' });
          m++;
        }
      }
      d.actif = calP.id;
    });
    Outils.vider();
    ZPlan.panneauPieces();
    const nl = res.pieces.filter(p => p.libelle).length, types = {};
    for (const o of res.ouvertures) types[o.type] = (types[o.type] || 0) + 1;
    UI.modale({ titre: '⬠ Détection terminée', petite: true, html: `<div class="stats" style="grid-template-columns:1fr 1fr"><div><b>${n}</b>pièce(s) (calque « ${esc(calP.nom)} »)</div><div><b>${nl}</b>nommée(s) par leur numéro</div>
      <div><b>${m}</b>ouverture(s)</div><div><b>${types.porte || 0} / ${types.fenetre || 0} / ${types.baie || 0}</b>portes / fenêtres / baies</div></div>
      <p class="note">Vérifiez les pièces (onglet Pièces) : double-clic pour corriger le contour, outil ⬠ Pièce pour en ajouter. Enregistrez ensuite le plan dans la base (🗄 Plans base) pour les associer au tableau de zonage.</p>` });
  }
};
