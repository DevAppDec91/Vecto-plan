/* Import d'un plan PDF : choix de la page et des options, vectorisation (tracés du PDF ou tracé de l'image pour un plan scanné),
   rangement dans les calques prédéfinis, fermeture des portes et allègement en fin d'import */
'use strict';
const ImportPdf = {
  pdfjs: null,
  async lib() {
    if (this.pdfjs) return this.pdfjs;
    const m = await import('../vendor/pdfjs/pdf.min.mjs');
    m.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', location.href).href;
    this.pdfjs = m; return m;
  },
  async ouvrirDocument(data) {
    const pdfjs = await this.lib();
    const base = new URL('../vendor/', location.href).href;
    return pdfjs.getDocument({ data, isEvalSupported: false, wasmUrl: base + 'pdfjs-wasm/', standardFontDataUrl: base + 'pdfjs-fonts/', cMapUrl: base + 'pdfjs-cmaps/', cMapPacked: true, iccUrl: base + 'pdfjs-icc/', useSystemFonts: false, verbosity: 0 }).promise;
  },

  async lancer(fichier) {
    let f;
    try { f = fichier || await api.openPdf(); } catch (e) { UI.erreur(e); return; }
    if (!f) return;
    let pdf;
    try { pdf = await this.ouvrirDocument(new Uint8Array(f.data)); } catch (e) { UI.erreur(new Error('PDF illisible : ' + e.message)); return; }
    const o = Object.assign({}, Doc.cfg.import);
    const pages = pdf.numPages;
    const html = `
      <div class="grille2">
        <div>
          <div class="encart"><b>${esc(f.nom)}</b><br><span class="note">${UI.ko(f.taille)} · ${pages} page(s)</span></div>
          <div class="champ"><span>Page</span><span><input id="i-page" type="number" min="1" max="${pages}" value="1"> / ${pages}</span></div>
          <canvas id="apercu-pdf"></canvas>
          <p class="note" id="i-diag"></p>
        </div>
        <div>
          <div class="champ"><span>Méthode</span><select id="i-mode">
            <option value="auto" ${o.mode === 'auto' ? 'selected' : ''}>Automatique</option>
            <option value="vecteur" ${o.mode === 'vecteur' ? 'selected' : ''}>Tracés du PDF (plan DAO / vectoriel)</option>
            <option value="image" ${o.mode === 'image' ? 'selected' : ''}>Tracé de l'image (plan scanné)</option></select></div>
          <div class="champ"><span>Échelle du plan</span><span>1 : <input id="i-ech" type="number" min="1" step="1" value="${o.echelle}"></span></div>
          <div class="champ"><span></span><label><input id="i-cal" type="checkbox" ${o.calquesAuto ? 'checked' : ''}> Ranger dans les calques prédéfinis (murs, cloisons, portes, textes, hachures)</label></div>
          <div class="champ"><span></span><label><input id="i-txt" type="checkbox" ${o.textes ? 'checked' : ''}> Importer les textes du plan</label></div>
          <div class="champ"><span></span><label><input id="i-fond" type="checkbox" ${o.fondPdf ? 'checked' : ''}> Garder l'image du PDF en fond (calque verrouillé)</label></div>
          <div class="encart"><h4>🚪 Fermeture automatique des formes (portes)</h4>
            <label><input id="i-ferm" type="checkbox" ${o.fermeture ? 'checked' : ''}> Fermer les ouvertures jusqu'à</label> <input id="i-porte" type="number" min="0.2" step="0.1" value="${o.largeurPorte}"> m réels
            <br><label><input id="i-align" type="checkbox" ${o.alignement ? 'checked' : ''}> seulement dans le prolongement des murs</label></div>
          <div class="encart"><h4>🪶 Allègement en fin d'import</h4>
            <label><input id="i-all" type="checkbox" ${o.allegement !== false ? 'checked' : ''}> Alléger automatiquement : doublons, micro-segments, traits reliés, simplification (recommandé)</label>
            <div class="champ"><span>Précision</span><select id="i-prec">${[0, 1, 2, 3].map(p => `<option value="${p}" ${+o.precision === p ? 'selected' : ''}>${p} décimale(s) (${[1, 0.1, 0.01, 0.001][p]} pt)</option>`).join('')}</select></div>
            <div class="champ"><span>Simplification</span><span><input id="i-simp" type="number" min="0" step="0.05" value="${o.toleranceSimplif}"> pt</span></div>
            <label><input id="i-sep" type="checkbox" ${!o.regrouper ? 'checked' : ''}> Séparer toutes les formes dès l'import (un objet par tracé, modifiable seul)</label>
            <br><label><input id="i-nom" type="checkbox" ${o.nommerImport !== false ? 'checked' : ''}> Nommer les formes importées selon le motif de chaque calque</label></div>
          <div class="encart" id="i-img"><h4>🖼 Plan scanné</h4>
            <div class="champ"><span>Seuil noir/blanc</span><input id="i-seuil" type="range" min="40" max="240" value="${o.seuilImage}"></div>
            <div class="champ"><span>Résolution</span><select id="i-res">${[1.5, 2, 3, 4].map(r => `<option value="${r}" ${+o.resolutionImage === r ? 'selected' : ''}>×${r} (${Math.round(72 * r)} dpi)</option>`).join('')}</select></div></div>
          <div id="i-prog" hidden><div class="progres"><div></div></div><p class="note" id="i-etape"></p></div>
        </div>
      </div>`;
    let opts = null;
    const lireOpts = (m) => ({
      page: Math.min(pages, Math.max(1, +$('#i-page', m).value || 1)), mode: $('#i-mode', m).value, echelle: Math.max(1, +$('#i-ech', m).value || 100),
      calquesAuto: $('#i-cal', m).checked, textes: $('#i-txt', m).checked, fondPdf: $('#i-fond', m).checked,
      fermeture: $('#i-ferm', m).checked, largeurPorte: Math.max(0.1, +$('#i-porte', m).value || 1.4), alignement: $('#i-align', m).checked,
      allegement: $('#i-all', m).checked, precision: +$('#i-prec', m).value, toleranceSimplif: Math.max(0, +$('#i-simp', m).value || 0), regrouper: !$('#i-sep', m).checked, nommerImport: $('#i-nom', m).checked,
      seuilImage: +$('#i-seuil', m).value, resolutionImage: +$('#i-res', m).value, microSegment: o.microSegment
    });
    const r = await UI.modale({ titre: '📄 Importer et vectoriser un plan PDF', html, fermable: true,
      boutons: [{ id: 'non', texte: 'Annuler' }, { id: 'ok', texte: '⚡ Vectoriser', primaire: true, avant: async (m) => {
        opts = lireOpts(m);
        m.querySelectorAll('footer button').forEach(b => { b.disabled = true; });
        $('#i-prog', m).hidden = false;
        try { this.resultat = await this.vectoriser(pdf, f, opts, (pc, txt) => { $('.progres > div', m).style.width = pc + '%'; $('#i-etape', m).textContent = txt; }); }
        catch (e) { m.querySelectorAll('footer button').forEach(b => { b.disabled = false; }); $('#i-prog', m).hidden = true; UI.erreur(e); return false; }
        return true;
      } }],
      onOpen: (m) => {
        const apercu = async () => {
          const n = Math.min(pages, Math.max(1, +$('#i-page', m).value || 1));
          try {
            const page = await pdf.getPage(n), vp = page.getViewport({ scale: 1 });
            const sc = Math.min(420 / vp.width, 300 / vp.height), v2 = page.getViewport({ scale: sc });
            const cv = $('#apercu-pdf', m); if (!cv) return;
            cv.width = v2.width; cv.height = v2.height;
            await page.render({ canvasContext: cv.getContext('2d'), viewport: v2, canvas: cv }).promise;
            const ext = await PdfExtract.extractPage(this.pdfjs, page, { textes: false });
            const scan = PdfExtract.estScan(ext);
            const d = $('#i-diag', m); if (d) d.textContent = `${UI.nombre(vp.width / MM, 0)} × ${UI.nombre(vp.height / MM, 0)} mm · ${ext.nbSeg.toLocaleString('fr-FR')} segments vectoriels · ${ext.images} image(s) → ${scan ? 'plan scanné : tracé de l\'image conseillé' : 'plan vectoriel : tracés du PDF'}`;
            $('#i-img', m).style.opacity = scan || $('#i-mode', m).value === 'image' ? 1 : 0.5;
          } catch (e) { console.error(e); }
        };
        $('#i-page', m).addEventListener('change', apercu);
        $('#i-mode', m).addEventListener('change', () => { $('#i-img', m).style.opacity = $('#i-mode', m).value === 'vecteur' ? 0.5 : 1; });
        apercu();
      } });
    const liberer = () => { try { const t = pdf.loadingTask || pdf; if (typeof t.destroy === 'function') t.destroy(); else if (typeof pdf.cleanup === 'function') pdf.cleanup(); } catch (e) {} };
    if (r !== 'ok' || !this.resultat) { liberer(); return; }
    const res = this.resultat; this.resultat = null;
    liberer();
    // mémorise les options pour le prochain import
    Object.assign(Doc.cfg.import, { mode: opts.mode, echelle: opts.echelle, calquesAuto: opts.calquesAuto, textes: opts.textes, fondPdf: opts.fondPdf, fermeture: opts.fermeture, largeurPorte: opts.largeurPorte,
      alignement: opts.alignement, allegement: opts.allegement, precision: opts.precision, toleranceSimplif: opts.toleranceSimplif, regrouper: opts.regrouper, nommerImport: opts.nommerImport, seuilImage: opts.seuilImage, resolutionImage: opts.resolutionImage });
    api.setConfig(Doc.cfg).then(c => { Doc.cfg = c; }).catch(() => {});
    await this.integrer(res, f, opts);
  },

  async vectoriser(pdf, f, opts, prog) {
    prog(5, 'Lecture de la page ' + opts.page + '…');
    const page = await pdf.getPage(opts.page);
    const ext = await PdfExtract.extractPage(this.pdfjs, page, { textes: opts.textes });
    prog(30, `${ext.nbSeg.toLocaleString('fr-FR')} segments lus, ${ext.texts.length} textes`);
    let mode = opts.mode;
    if (mode === 'auto') mode = PdfExtract.estScan(ext) ? 'image' : 'vecteur';
    const res = { largeur: ext.largeur, hauteur: ext.hauteur, mode, ext, fond: null, trace: null };
    if (mode === 'image') {
      prog(35, 'Rendu de l\'image du plan…');
      const vp = page.getViewport({ scale: opts.resolutionImage });
      const cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
      const ctx = cv.getContext('2d', { willReadFrequently: true });
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
      await page.render({ canvasContext: ctx, viewport: vp, canvas: cv }).promise;
      const imgd = ctx.getImageData(0, 0, cv.width, cv.height), px = imgd.data, s = opts.seuilImage;
      for (let i = 0; i < px.length; i += 4) { const l = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]; const v = l < s ? 0 : 255; px[i] = px[i + 1] = px[i + 2] = v; px[i + 3] = 255; }
      prog(50, `Tracé de l'image (${cv.width} × ${cv.height} px)… cela peut prendre une minute`);
      const tOpts = { ltres: 1, qtres: 1, pathomit: 8, rightangleenhance: true, colorsampling: 0, numberofcolors: 2, mincolorratio: 0, colorquantcycles: 1,
        pal: [{ r: 0, g: 0, b: 0, a: 255 }, { r: 255, g: 255, b: 255, a: 255 }], blurradius: 0, blurdelta: 20, strokewidth: 0, linefilter: true, scale: 1 / opts.resolutionImage, roundcoords: 2, viewbox: false, desc: false, layering: 0 };
      res.trace = await this.tracer(imgd, tOpts);
      prog(85, res.trace.length.toLocaleString('fr-FR') + ' contours tracés');
    }
    if (opts.fondPdf) {
      prog(88, 'Image de fond…');
      const sc = Math.min(2.5, 2400 / Math.max(ext.largeur, ext.hauteur));
      const vp = page.getViewport({ scale: sc });
      const cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
      const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
      await page.render({ canvasContext: ctx, viewport: vp, canvas: cv }).promise;
      res.fond = cv.toDataURL('image/jpeg', 0.7);
    }
    prog(95, 'Rangement dans les calques, fermeture des portes, allègement…');
    return res;
  },
  tracer(imgd, opts) {
    return new Promise((resolve, reject) => {
      let w;
      try { w = new Worker('js/traceworker.js'); } catch (e) { reject(new Error('tracé impossible : ' + e.message)); return; }
      const t = setTimeout(() => { w.terminate(); reject(new Error('tracé trop long (plus de 5 minutes) : baisser la résolution')); }, 300000);
      w.onmessage = (e) => { clearTimeout(t); w.terminate(); if (e.data.ok) resolve(e.data.paths); else reject(new Error(e.data.erreur)); };
      w.onerror = (e) => { clearTimeout(t); w.terminate(); reject(new Error('tracé impossible : ' + (e.message || 'erreur'))); };
      w.postMessage({ imgd, opts }, [imgd.data.buffer]);
    });
  },

  async integrer(res, f, opts) {
    // nouveau plan ou ajout au plan ouvert
    let nouveau = true;
    if (Doc.d && Doc.d.objets.length) {
      const c = await UI.choix('Plan ouvert', `Un plan est déjà ouvert (« ${esc(Doc.d.nom)} »). Où placer la page vectorisée ?`, [
        { id: 'ajout', texte: 'Ajouter au plan ouvert' }, { id: 'nouveau', texte: 'Nouveau plan', primaire: true }]);
      if (!c) return;
      nouveau = c === 'nouveau';
      if (nouveau && Doc.modifie && !await App.confirmerPerte()) return;
    }
    if (nouveau) {
      const d = Doc.vierge({ largeur: res.largeur, hauteur: res.hauteur, nom: f.nom.replace(/\.pdf$/i, ''), echelle: opts.echelle });
      d.source = f.nom;
      Doc.charger(d, null);
      Doc.modifie = true;
    }
    let stats;
    Doc.tx('Import PDF', () => {
      const roles = {};
      for (const r of ['murs', 'cloisons', 'portes', 'textes', 'hachures', 'fermetures']) { const c = opts.calquesAuto ? Doc.calquePourRole(r) : null; if (c) roles[r] = c.id; }
      if (!opts.calquesAuto || !roles.murs) {
        const c = Doc.calquePourRole('murs') || Doc.calqueActif();
        roles.defaut = c.id; if (!roles.murs) roles.murs = c.id;
      }
      let objets;
      if (res.mode === 'image') {
        objets = Vectorize.depuisTrace(res.trace || [], roles.murs, opts);
        if (opts.textes && res.ext.texts.length) objets.push(...Vectorize.construire({ items: [], texts: res.ext.texts }, roles, opts).objets);
        const seg = objets.reduce((t, o) => t + (o.path ? o.path.sub.reduce((u, s) => u + Geom.segCount(s), 0) : 0), 0);
        stats = { mode: 'image', contours: (res.trace || []).length, segmentsApres: seg, poidsApres: Vectorize.poids(objets, opts.precision), objets: objets.length, textes: res.ext.texts.length };
      } else {
        const r = Vectorize.construire(res.ext, roles, opts);
        objets = r.objets; stats = Object.assign({ mode: 'vecteur' }, r.stats);
      }
      // couleurs des calques pour les tracés rangés automatiquement
      for (const o of objets) {
        const c = Doc.calque(o.calque);
        if (opts.calquesAuto && c && o.type === 'path' && (o.role === 'murs' || o.role === 'cloisons' || o.role === 'portes') && o.style.stroke !== 'none') o.style.stroke = c.couleur || o.style.stroke;
        if (c && o.role === 'fermetures') { o.style.stroke = c.couleur || '#dc2626'; o.style.sw = c.epaisseur || 0.8; }
        Doc.ajouter(o, { nommer: opts.nommerImport && o.type === 'path' && Doc.cfg.nommageAuto });
      }
      if (res.fond) {
        const c = Doc.calquePourRole('fond') || Doc.calqueActif();
        c.verrou = true;
        Doc.ajouter({ type: 'image', calque: c.id, x: 0, y: 0, w: res.largeur, h: res.hauteur, href: res.fond, opacite: 0.45, origine: 'fond' }, { nommer: false });
      }
      // le calque actif devient « Locaux » s'il existe (pour dessiner les pièces)
      const loc = Doc.calqueParCfg('c_locaux'); if (loc) Doc.d.actif = loc.id;
    });
    View.ajuster();
    Outils.vider();
    this.bilan(stats, f);
  },
  bilan(s, f) {
    const pc = s.poidsAvant ? Math.round((1 - s.poidsApres / s.poidsAvant) * 100) : null;
    const html = s.mode === 'image' ? `
      <p>Plan scanné « ${esc(f.nom)} » : l'image a été tracée en contours vectoriels.</p>
      <div class="stats"><div><b>${s.contours.toLocaleString('fr-FR')}</b>contours</div><div><b>${s.segmentsApres.toLocaleString('fr-FR')}</b>segments</div><div><b>${s.textes}</b>textes</div><div><b>${UI.ko(s.poidsApres)}</b>taille estimée</div></div>
      <p class="note">Les murs d'un plan scanné sont tracés comme des surfaces pleines. Dessinez les locaux par-dessus (calque Locaux) avec les outils Rectangle ou Bézier.</p>` : `
      <p>Plan vectoriel « ${esc(f.nom)} » importé.</p>
      <div class="stats">
        <div><b>${s.elementsAvant.toLocaleString('fr-FR')}</b>tracés dans le PDF</div><div><b>${s.objets.toLocaleString('fr-FR')}</b>objets après import</div>
        <div><b>${s.segmentsAvant.toLocaleString('fr-FR')} → ${s.segmentsApres.toLocaleString('fr-FR')}</b>segments</div><div><b>${UI.ko(s.poidsAvant)} → ${UI.ko(s.poidsApres)}</b>taille SVG${pc !== null && pc > 0 ? ' (−' + pc + ' %)' : ''}</div>
        <div><b>${s.doublons.toLocaleString('fr-FR')}</b>doublons supprimés</div><div><b>${s.portes}</b>battants de porte</div><div><b>${s.fermetures}</b>ouvertures fermées</div><div><b>${s.textes}</b>textes</div></div>
      <p class="note">Les traits de fermeture sont dans le calque « Fermetures » (en rouge) : supprimez ceux qui ne conviennent pas, ou ajoutez-en avec 🚪 Fermer les formes.</p>`;
    UI.modale({ titre: '✅ Vectorisation terminée', html, petite: false });
  }
};
