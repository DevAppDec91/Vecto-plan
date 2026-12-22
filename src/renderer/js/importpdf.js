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

  async lancer(fichier, preset = {}) {
    let f;
    try { f = fichier || await api.openPdf(); } catch (e) { UI.erreur(e); return; }
    if (!f) return;
    let pdf;
    try { pdf = await this.ouvrirDocument(new Uint8Array(f.data)); } catch (e) { UI.erreur(new Error('PDF illisible : ' + e.message)); return; }
    const o = Object.assign({}, Doc.cfg.import, preset.multiPages ? { multiPages: preset.multiPages } : {});
    const pages = pdf.numPages;
    const coche0 = i => (preset.toutCocher ? true : i === 0);
    const html = `
      <div class="grille2">
        <div>
          <div class="encart"><b>${esc(f.nom)}</b><br><span class="note">${UI.ko(f.taille)} · ${pages} page(s)</span></div>
          ${pages > 1 ? `<div class="champ"><span>Pages à numériser</span><span><b id="i-nbsel">1</b> / ${pages} cochée(s) <button id="i-tout" type="button" class="petit">Tout cocher</button> <button id="i-aucune" type="button" class="petit">Aucune</button></span></div>
          <div class="pages-pdf" id="i-pages"></div>
          <div id="i-multi" hidden class="encart"><h4>📚 Plusieurs pages cochées</h4>
            <div class="champ"><span>Résultat</span><select id="i-disp">
              <option value="horiz" ${o.multiPages === 'horiz' ? 'selected' : ''}>Un seul plan : pages côte à côte</option>
              <option value="vert" ${o.multiPages === 'vert' ? 'selected' : ''}>Un seul plan : pages l'une sous l'autre</option>
              <option value="fichiers" ${o.multiPages === 'fichiers' ? 'selected' : ''}>Un fichier par page dans un dossier</option></select></div>
            <div id="i-fich" class="champ"><span>Formats</span><span><label><input id="i-fsvg" type="checkbox" checked> SVG</label> <label><input id="i-fdxf" type="checkbox"> DXF</label></span></div></div>` : ''}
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
          ${ZModele.actif() ? `<div class="champ"><span></span><label><input id="i-mod" type="checkbox" ${o.appliquerModele !== false ? 'checked' : ''}> Appliquer le modèle « ${esc(Doc.cfg.modele.nom)} » (plan dans « Locaux », calques et légende VLT)</label></div>` : ''}
          <div class="champ"><span></span><label><input id="i-redr" type="checkbox" ${o.redresser !== false ? 'checked' : ''}> Redresser automatiquement le plan (à l'horizontale)</label></div>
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
    const coches = (m) => (pages > 1 ? $$('#i-pages input[type=checkbox]:checked', m).map(c => +c.dataset.p) : [1]);
    const lireOpts = (m) => ({
      pages: coches(m), page: coches(m)[0] || 1, multiPages: pages > 1 ? $('#i-disp', m).value : 'horiz', fichiersSvg: pages > 1 && $('#i-fsvg', m).checked, fichiersDxf: pages > 1 && $('#i-fdxf', m).checked, mode: $('#i-mode', m).value, echelle: Math.max(1, +$('#i-ech', m).value || 100),
      redresser: $('#i-redr', m).checked, appliquerModele: $('#i-mod', m) ? $('#i-mod', m).checked : false, calquesAuto: $('#i-cal', m).checked, textes: $('#i-txt', m).checked, fondPdf: $('#i-fond', m).checked,
      fermeture: $('#i-ferm', m).checked, largeurPorte: Math.max(0.1, +$('#i-porte', m).value || 1.4), alignement: $('#i-align', m).checked,
      allegement: $('#i-all', m).checked, precision: +$('#i-prec', m).value, toleranceSimplif: Math.max(0, +$('#i-simp', m).value || 0), regrouper: !$('#i-sep', m).checked, nommerImport: $('#i-nom', m).checked,
      seuilImage: +$('#i-seuil', m).value, resolutionImage: +$('#i-res', m).value, microSegment: o.microSegment
    });
    const r = await UI.modale({ titre: '📄 Importer et vectoriser un plan PDF', html, fermable: true,
      boutons: [{ id: 'non', texte: 'Annuler' }, { id: 'ok', texte: '⚡ Vectoriser', primaire: true, avant: async (m) => {
        opts = lireOpts(m);
        if (!opts.pages.length) { UI.toast('Cochez au moins une page à numériser.', 'erreur'); return false; }
        const multi = opts.pages.length > 1;
        if (multi && opts.multiPages === 'fichiers' && !opts.fichiersSvg && !opts.fichiersDxf) { UI.toast('Choisissez au moins un format (SVG ou DXF).', 'erreur'); return false; }
        let dossier = null;
        if (multi && opts.multiPages === 'fichiers') { dossier = await api.z('choisirDossier', 'Dossier des plans vectorisés (un fichier par page)'); if (!dossier) return false; }
        m.querySelectorAll('footer button').forEach(b => { b.disabled = true; });
        $('#i-prog', m).hidden = false;
        const prog = (pc, txt) => { $('.progres > div', m).style.width = pc + '%'; $('#i-etape', m).textContent = txt; };
        try {
          if (!multi) this.resultat = await this.vectoriser(pdf, f, opts, prog);
          else if (dossier) { this.rapport = await ZExport.executerLot(pdf, f, { pages: opts.pages, svg: opts.fichiersSvg, dxf: opts.fichiersDxf, echelle: opts.echelle }, dossier, prog, opts); this.rapport.dossier = dossier; this.resultat = null; }
          else {
            const lots = [];
            for (let i = 0; i < opts.pages.length; i++) {
              const n = opts.pages[i], a = Math.round(100 * i / opts.pages.length), b = Math.round(100 * (i + 1) / opts.pages.length);
              const res = await this.vectoriser(pdf, f, Object.assign({}, opts, { page: n }), (pc, txt) => prog(a + Math.round((b - a) * pc / 100), `Page ${n} (${i + 1} / ${opts.pages.length}) — ${txt}`));
              lots.push({ n, res });
            }
            this.resultat = this.assembler(lots, opts.multiPages);
          }
        } catch (e) { m.querySelectorAll('footer button').forEach(b => { b.disabled = false; }); $('#i-prog', m).hidden = true; UI.erreur(e); return false; }
        return true;
      } }],
      onOpen: (m) => {
        let courante = 1;
        const apercu = async () => {
          const n = courante;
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
          } catch (e) { if (!e || e.name !== 'RenderingCancelledException') console.error(e); }   // aperçu annulé quand la fenêtre se ferme
        };
        if (pages > 1) {
          const box = $('#i-pages', m);
          box.innerHTML = Array.from({ length: pages }, (_, i) => `<label class="page-pdf ${i ? '' : 'actif'}" data-p="${i + 1}" title="Clic sur la vignette : aperçu ; case : page à numériser">
            <canvas></canvas><span><input type="checkbox" data-p="${i + 1}" ${coche0(i) ? 'checked' : ''}> Page ${i + 1}</span></label>`).join('');
          const maj = () => {
            const n = coches(m).length;
            $('#i-nbsel', m).textContent = n;
            $('#i-multi', m).hidden = n < 2;
            $('#i-fich', m).style.display = $('#i-disp', m).value === 'fichiers' ? '' : 'none';
            const bouton = m.querySelector('footer [data-r=ok]'); if (bouton) bouton.textContent = n > 1 ? `⚡ Vectoriser ${n} pages` : '⚡ Vectoriser';
          };
          $$('input[type=checkbox]', box).forEach(c => c.addEventListener('change', maj));
          $$('.page-pdf', box).forEach(l => l.addEventListener('click', e => {
            if (e.target.tagName === 'INPUT') return;
            e.preventDefault();
            courante = +l.dataset.p; $$('.page-pdf', box).forEach(x => x.classList.toggle('actif', x === l)); apercu();
          }));
          $('#i-tout', m).addEventListener('click', () => { $$('input[type=checkbox]', box).forEach(c => { c.checked = true; }); maj(); });
          $('#i-aucune', m).addEventListener('click', () => { $$('input[type=checkbox]', box).forEach(c => { c.checked = false; }); maj(); });
          $('#i-disp', m).addEventListener('change', maj);
          maj();
          // vignettes rendues l'une après l'autre (sans bloquer la fenêtre)
          (async () => {
            for (let i = 1; i <= pages; i++) {
              const cv = $(`.page-pdf[data-p="${i}"] canvas`, box); if (!cv || !document.body.contains(cv)) return;
              try {
                const page = await pdf.getPage(i), vp = page.getViewport({ scale: 1 }), sc = Math.min(110 / vp.width, 80 / vp.height), v2 = page.getViewport({ scale: sc });
                cv.width = Math.round(v2.width); cv.height = Math.round(v2.height);
                await page.render({ canvasContext: cv.getContext('2d'), viewport: v2, canvas: cv }).promise;
              } catch (e) { return; }
            }
          })();
        }
        $('#i-mode', m).addEventListener('change', () => { $('#i-img', m).style.opacity = $('#i-mode', m).value === 'vecteur' ? 0.5 : 1; });
        apercu();
      } });
    if (r === 'ok' && this.rapport) {
      const rap = this.rapport; this.rapport = null;
      try { const t = pdf.loadingTask || pdf; if (typeof t.destroy === 'function') t.destroy(); } catch (e) { /* */ }
      Object.assign(Doc.cfg.import, { multiPages: opts.multiPages });
      api.setConfig(Doc.cfg).then(c => { Doc.cfg = c; }).catch(() => {});
      const c = await UI.choix('📚 Pages vectorisées', `${rap.fichiers.length} fichier(s) écrit(s) pour ${rap.pages} page(s).${rap.erreurs.length ? '<br>' + rap.erreurs.map(esc).join('<br>') : ''}`, [{ id: 'non', texte: 'Fermer' }, { id: 'ouvrir', texte: '📂 Ouvrir le dossier', primaire: true }]);
      if (c === 'ouvrir') api.z('ouvrirDossier', rap.dossier).catch(() => {});
      return;
    }
    const liberer = () => { try { const t = pdf.loadingTask || pdf; if (typeof t.destroy === 'function') t.destroy(); else if (typeof pdf.cleanup === 'function') pdf.cleanup(); } catch (e) {} };
    if (r !== 'ok' || !this.resultat) { liberer(); return; }
    const res = this.resultat; this.resultat = null;
    liberer();
    // mémorise les options pour le prochain import
    Object.assign(Doc.cfg.import, { multiPages: opts.multiPages, redresser: opts.redresser, appliquerModele: opts.appliquerModele !== false, mode: opts.mode, echelle: opts.echelle, calquesAuto: opts.calquesAuto, textes: opts.textes, fondPdf: opts.fondPdf, fermeture: opts.fermeture, largeurPorte: opts.largeurPorte,
      alignement: opts.alignement, allegement: opts.allegement, precision: opts.precision, toleranceSimplif: opts.toleranceSimplif, regrouper: opts.regrouper, nommerImport: opts.nommerImport, seuilImage: opts.seuilImage, resolutionImage: opts.resolutionImage });
    api.setConfig(Doc.cfg).then(c => { Doc.cfg = c; }).catch(() => {});
    await this.integrer(res, f, opts);
  },

  /* page tournée d'un angle (degrés, sens horaire) : nouveau canevas recadré, fond blanc */
  pivoter(cv, deg) {
    if (!deg) return cv;
    const r = Redressement.matrice(cv.width, cv.height, deg);
    const out = document.createElement('canvas'); out.width = Math.max(1, Math.round(r.largeur)); out.height = Math.max(1, Math.round(r.hauteur));
    const ctx = out.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, out.width, out.height);
    ctx.setTransform(r.m[0], r.m[1], r.m[2], r.m[3], r.m[4], r.m[5]);
    ctx.drawImage(cv, 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    return out;
  },
  /* redressement des données extraites (traits, textes) par la matrice de rotation de la page */
  redresserExtraction(ext, deg) {
    const r = Redressement.matrice(ext.largeur, ext.hauteur, deg);
    for (const it of ext.items) Geom.transformPath({ sub: it.sub }, r.m);
    for (const t of ext.texts) { const p = Geom.ap(r.m, t.x, t.y); t.x = p[0]; t.y = p[1]; t.angle = Redressement.norm((t.angle || 0) + deg); }
    ext.largeur = r.largeur; ext.hauteur = r.hauteur;
  },
  async rendrePage(page, sc) {
    const vp = page.getViewport({ scale: sc });
    const cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
    await page.render({ canvasContext: ctx, viewport: vp, canvas: cv }).promise;
    return cv;
  },
  async vectoriser(pdf, f, opts, prog) {
    prog(5, 'Lecture de la page ' + opts.page + '…');
    const page = await pdf.getPage(opts.page);
    const ext = await PdfExtract.extractPage(this.pdfjs, page, { textes: opts.textes });
    prog(30, `${ext.nbSeg.toLocaleString('fr-FR')} segments lus, ${ext.texts.length} textes`);
    let mode = opts.mode;
    if (mode === 'auto') mode = PdfExtract.estScan(ext) ? 'image' : 'vecteur';
    const res = { largeur: ext.largeur, hauteur: ext.hauteur, mode, ext, fond: null, trace: null, redressement: null };
    // orientation des textes (pour le quart de tour), même si les textes ne sont pas importés
    let textesOrientation = ext.texts;
    if (opts.redresser !== false && !opts.textes) { try { textesOrientation = (await PdfExtract.extractPage(this.pdfjs, page, { textes: true })).texts; } catch (e) { textesOrientation = []; } }
    let rot = { total: 0, quart: 0, fine: 0 };
    if (mode === 'image') {
      prog(35, 'Rendu de l\'image du plan…');
      let cv = await this.rendrePage(page, opts.resolutionImage);
      let ctx = cv.getContext('2d', { willReadFrequently: true });
      if (opts.redresser !== false) {
        prog(40, 'Recherche de l\'inclinaison du plan…');
        const d0 = ctx.getImageData(0, 0, cv.width, cv.height).data, g = new Uint8Array(cv.width * cv.height);
        for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (0.2126 * d0[i] + 0.7152 * d0[i + 1] + 0.0722 * d0[i + 2]) | 0;
        rot = Redressement.rotation({ textes: textesOrientation, largeur: ext.largeur, hauteur: ext.hauteur, fine: Redressement.angleImage(g, cv.width, cv.height, { seuil: opts.seuilImage }) });
        if (rot.total) { cv = this.pivoter(cv, rot.total); ctx = cv.getContext('2d', { willReadFrequently: true }); this.redresserExtraction(ext, rot.total); }
      }
      const imgd = ctx.getImageData(0, 0, cv.width, cv.height), px = imgd.data, s = opts.seuilImage;
      for (let i = 0; i < px.length; i += 4) { const l = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]; const v = l < s ? 0 : 255; px[i] = px[i + 1] = px[i + 2] = v; px[i + 3] = 255; }
      prog(50, `Tracé de l'image (${cv.width} × ${cv.height} px)… cela peut prendre une minute`);
      const tOpts = { ltres: 1, qtres: 1, pathomit: 8, rightangleenhance: true, colorsampling: 0, numberofcolors: 2, mincolorratio: 0, colorquantcycles: 1,
        pal: [{ r: 0, g: 0, b: 0, a: 255 }, { r: 255, g: 255, b: 255, a: 255 }], blurradius: 0, blurdelta: 20, strokewidth: 0, linefilter: true, scale: 1 / opts.resolutionImage, roundcoords: 2, viewbox: false, desc: false, layering: 0 };
      res.trace = await this.tracer(imgd, tOpts);
      prog(85, res.trace.length.toLocaleString('fr-FR') + ' contours tracés');
    } else if (opts.redresser !== false) {
      rot = Redressement.rotation({ textes: textesOrientation, largeur: ext.largeur, hauteur: ext.hauteur, fine: -Redressement.angleTraits([].concat(...ext.items.map(it => it.sub))) });
      if (rot.total) this.redresserExtraction(ext, rot.total);
    }
    res.largeur = ext.largeur; res.hauteur = ext.hauteur;
    if (rot.total) res.redressement = rot;
    if (opts.fondPdf) {
      prog(88, 'Image de fond…');
      const vp0 = page.getViewport({ scale: 1 });
      const cv = this.pivoter(await this.rendrePage(page, Math.min(2.5, 2400 / Math.max(vp0.width, vp0.height))), rot.total);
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

  /* plusieurs pages dans un seul plan : côte à côte ou l'une sous l'autre, avec un intervalle */
  assembler(lots, disposition) {
    const gap = Math.max(...lots.map(l => Math.max(l.res.largeur, l.res.hauteur))) * 0.05;
    let x = 0, y = 0, W = 0, H = 0;
    for (const l of lots) {
      l.dx = x; l.dy = y;
      if (disposition === 'vert') { y += l.res.hauteur + gap; W = Math.max(W, l.res.largeur); H = y - gap; }
      else { x += l.res.largeur + gap; H = Math.max(H, l.res.hauteur); W = x - gap; }
    }
    return { largeur: W, hauteur: H, mode: lots[0].res.mode, lots, pages: lots.map(l => l.n) };
  },
  deplacer(o, dx, dy) {
    if (!dx && !dy) return;
    if (o.path) Geom.transformPath(o.path, Geom.tr(dx, dy));
    if (o.type === 'ellipse') { o.cx += dx; o.cy += dy; } else if (o.x !== undefined) { o.x += dx; o.y += dy; }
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
    const modele = opts.appliquerModele !== false && ZModele.actif();
    if (nouveau) {
      const d = Doc.vierge({ largeur: res.largeur, hauteur: res.hauteur, nom: f.nom.replace(/\.pdf$/i, ''), echelle: opts.echelle });
      d.source = f.nom;
      if (modele) ZModele.calquesPlan(d, opts.fondPdf);
      Doc.charger(d, null);
      Doc.modifie = true;
    }
    if (modele) {
      const loc = Doc.calqueParCfg(Doc.cfg.modele.locaux);
      if (loc) opts = Object.assign({}, opts, { calqueUnique: loc.id });
    }
    const lots = res.lots || [{ n: opts.page, res, dx: 0, dy: 0 }];
    const multi = lots.length > 1;
    const tous = [];
    Doc.tx(multi ? `Import PDF (${lots.length} pages)` : 'Import PDF', () => {
      if (!nouveau) { Doc.d.largeur = Math.max(Doc.d.largeur, res.largeur); Doc.d.hauteur = Math.max(Doc.d.hauteur, res.hauteur); }
      for (const lot of lots) {
        const st = this.integrerPage(lot.res, opts, lot.dx, lot.dy);
        tous.push(st);
        if (multi) {
          const c = Doc.calquePourRole('textes') || Doc.calqueActif(), t = Math.max(10, lot.res.hauteur / 40);
          Doc.ajouter({ type: 'text', calque: c.id, x: lot.dx, y: lot.dy - t * 0.4, taille: t, gras: true, texte: `Page ${lot.n}`, police: 'Arial', style: { fill: '#0e7490', stroke: 'none', sw: 0 }, origine: 'pdf' }, { nommer: false });
          Doc.ajouter({ type: 'rect', calque: c.id, x: lot.dx, y: lot.dy, w: lot.res.largeur, h: lot.res.hauteur, style: { fill: 'none', stroke: '#94a3b8', sw: 0.5, dash: '6 4' }, origine: 'pdf' }, { nommer: false });
        }
      }
      if (modele && nouveau) ZModele.ajouterLegende();
      // le calque actif devient « Locaux » s'il existe (pour dessiner les pièces)
      const loc = Doc.calqueParCfg((modele && Doc.cfg.modele.locaux) || 'c_locaux'); if (loc) Doc.d.actif = loc.id;
    });
    if (multi && Doc.d) Doc.d.pagesPdf = lots.map(l => l.n);
    View.ajuster();
    Outils.vider();
    this.bilan(this.cumuler(tous), f, multi ? lots.map(l => l.n) : null, lots.filter(l => l.res.redressement).map(l => ({ n: l.n, r: l.res.redressement })));
  },
  cumuler(L) {
    if (L.length === 1) return L[0];
    const cles = ['contours', 'segmentsApres', 'poidsApres', 'objets', 'textes', 'elementsAvant', 'segmentsAvant', 'poidsAvant', 'doublons', 'portes', 'fermetures'];
    const out = { mode: L.every(s => s.mode === 'image') ? 'image' : 'vecteur' };
    for (const k of cles) out[k] = L.reduce((t, s) => t + (+s[k] || 0), 0);
    return out;
  },
  integrerPage(res, opts, dx, dy) {
    let stats;
    {
      const roles = {};
      if (opts.calqueUnique) for (const r of ['murs', 'cloisons', 'portes', 'textes', 'hachures', 'fermetures', 'defaut']) roles[r] = opts.calqueUnique;   // modèle : tout dans « Locaux »
      else for (const r of ['murs', 'cloisons', 'portes', 'textes', 'hachures', 'fermetures']) { const c = opts.calquesAuto ? Doc.calquePourRole(r) : null; if (c) roles[r] = c.id; }
      if (!opts.calqueUnique && (!opts.calquesAuto || !roles.murs)) {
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
        if (opts.calquesAuto && !opts.calqueUnique && c && o.type === 'path' && (o.role === 'murs' || o.role === 'cloisons' || o.role === 'portes') && o.style.stroke !== 'none') o.style.stroke = c.couleur || o.style.stroke;
        if (c && o.role === 'fermetures') { o.style.stroke = opts.calqueUnique ? '#dc2626' : (c.couleur || '#dc2626'); o.style.sw = c.epaisseur || 0.8; }
        this.deplacer(o, dx, dy);
        Doc.ajouter(o, { nommer: !opts.calqueUnique && opts.nommerImport && o.type === 'path' && Doc.cfg.nommageAuto });
      }
      if (res.fond) {
        const c = Doc.calquePourRole('fond') || Doc.calqueActif();
        c.verrou = true;
        Doc.ajouter({ type: 'image', calque: c.id, x: dx, y: dy, w: res.largeur, h: res.hauteur, href: res.fond, opacite: 0.45, origine: 'fond' }, { nommer: false });
      }
    }
    return stats;
  },
  bilan(s, f, pagesImportees, redr = []) {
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
    const txtRedr = redr.length ? `<div class="encart">📐 Plan redressé à l'horizontale : ${redr.map(x => `${pagesImportees ? 'page ' + x.n + ' : ' : ''}rotation de ${UI.nombre(x.r.total, 2)}°${x.r.quart ? ` (quart de tour ${x.r.quart}°${x.r.fine ? `, inclinaison ${UI.nombre(x.r.fine, 2)}°` : ''})` : ''}`).join(' · ')}.</div>` : '';
    UI.modale({ titre: '✅ Vectorisation terminée', html: txtRedr + (pagesImportees ? `<div class="encart">📚 ${pagesImportees.length} pages assemblées dans ce plan : ${pagesImportees.map(n => 'page ' + n).join(', ')} (repérées par un cadre et leur numéro).</div>` : '') + html, petite: false });
  }
};
