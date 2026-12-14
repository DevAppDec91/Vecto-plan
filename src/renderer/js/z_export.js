/* Exports du plan : PDF (A4 à A0, cartouche, légende du zonage, légende des équipements, pages de listing),
   DXF (R12, mm réels), import DXF, vectorisation par lot de plusieurs pages d'un PDF (SVG et DXF par page). */
'use strict';
const ZExport = {
  FORMATS: { A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594], A0: [1189, 841] },

  async pdf() {
    if (!Doc.d) return;
    const d = Doc.d, p = d.plan || {};
    const mem = JSON.parse(localStorage.getItem('vp_pdf') || '{}');
    const fmt0 = mem.format || (d.largeur / MM > 600 ? 'A1' : 'A3');
    let v = null;
    const r = await UI.modale({ titre: '📄 Exporter le plan en PDF', html: `
      <div class="grille2"><div>
        <div class="champ"><span>Format</span><select id="xp-f">${Object.keys(this.FORMATS).map(k => `<option ${k === fmt0 ? 'selected' : ''}>${k}</option>`).join('')}</select></div>
        <div class="champ"><span>Orientation</span><select id="xp-o"><option value="p" ${mem.o !== 'v' ? 'selected' : ''}>Paysage</option><option value="v" ${mem.o === 'v' ? 'selected' : ''}>Portrait</option></select></div>
        <div class="champ"><span></span><label><input id="xp-cart" type="checkbox" ${mem.cart !== false ? 'checked' : ''}> Cartouche</label></div>
        <div class="champ"><span></span><label><input id="xp-lz" type="checkbox" ${mem.lz !== false ? 'checked' : ''}> Légende du zonage</label></div>
        <div class="champ"><span></span><label><input id="xp-le" type="checkbox" ${mem.le !== false ? 'checked' : ''}> Légende des équipements</label></div>
        <div class="champ"><span></span><label><input id="xp-li" type="checkbox" ${mem.li !== false ? 'checked' : ''}> Pages de listing des équipements</label></div>
        <div class="champ"><span></span><label><input id="xp-lp" type="checkbox" ${mem.lp ? 'checked' : ''}> Page de liste des pièces et zonages</label></div>
      </div><div>
        <h4>Cartouche</h4>
        <div class="champ"><span>Titre</span><input id="xc-titre" value="${esc(mem.titre || d.nom || '')}"></div>
        <div class="champ"><span>Bâtiment</span><input id="xc-bat" value="${esc(p.batiment || mem.bat || '')}"></div>
        <div class="champ"><span>Niveau</span><input id="xc-niv" value="${esc(p.niveau || mem.niv || '')}"></div>
        <div class="champ"><span>Société / service</span><input id="xc-soc" value="${esc(mem.soc || '')}"></div>
        <div class="champ"><span>Auteur</span><input id="xc-aut" value="${esc(mem.aut || '')}"></div>
        <div class="champ"><span>Indice</span><input id="xc-ind" value="${esc(mem.ind || 'A')}"></div>
        <div class="champ"><span>Date</span><input id="xc-date" value="${new Date().toLocaleDateString('fr-FR')}"></div>
      </div></div>
      <p class="note">Calques masqués non imprimés. L'échelle indiquée dans le cartouche est celle de l'impression sur le format choisi.</p>`,
    boutons: [{ id: 'non', texte: 'Annuler' }, { id: 'ok', texte: '📄 Exporter', primaire: true, avant: m => {
      v = { format: $('#xp-f', m).value, o: $('#xp-o', m).value, cart: $('#xp-cart', m).checked, lz: $('#xp-lz', m).checked, le: $('#xp-le', m).checked, li: $('#xp-li', m).checked, lp: $('#xp-lp', m).checked,
        titre: $('#xc-titre', m).value, bat: $('#xc-bat', m).value, niv: $('#xc-niv', m).value, soc: $('#xc-soc', m).value, aut: $('#xc-aut', m).value, ind: $('#xc-ind', m).value, date: $('#xc-date', m).value };
    } }] });
    if (r !== 'ok') return;
    localStorage.setItem('vp_pdf', JSON.stringify(Object.assign({}, v, { date: undefined })));
    try {
      const html = await this.htmlPdf(v);
      const f = await ZB.call('exportPdf', { html, format: v.format, paysage: v.o === 'p', nom: v.titre || d.nom });
      if (f) UI.toast('PDF exporté : ' + f, 'ok', 6000);
    } catch (e) { UI.erreur(e); }
  },
  async htmlPdf(v) {
    const d = Doc.d, [a, b] = this.FORMATS[v.format], W = v.o === 'p' ? a : b, H = v.o === 'p' ? b : a;   // mm
    const marge = 10, cartH = v.cart ? 28 : 0;
    const zoneW = W - 2 * marge, zoneH = H - 2 * marge - cartH;
    const k = Math.min(zoneW / (d.largeur / MM), zoneH / (d.hauteur / MM));   // mm imprimés par mm du plan
    const echImp = Math.round((d.echelle || 100) / k);
    const visibles = Object.assign({}, d, { calques: d.calques.filter(c => c.visible !== false), objets: d.objets.filter(o => { const c = Doc.calque(o.calque); return c && c.visible !== false; }) });
    let svg = SvgIO.exportSvg(visibles, { version: App.version }).replace(/^<\?xml[^>]*>\s*/, '').replace(/<!--[^]*?-->/, '');
    svg = svg.replace(/<svg width="[^"]*" height="[^"]*"/, `<svg width="${(d.largeur / MM * k).toFixed(2)}mm" height="${(d.hauteur / MM * k).toFixed(2)}mm"`);
    const L = ['<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><style>',
      `@page { size: ${W}mm ${H}mm; margin: 0 } body { margin: 0; font-family: Arial, sans-serif; color: #111 } .page { width: ${W}mm; height: ${H}mm; position: relative; overflow: hidden; page-break-after: always; box-sizing: border-box }`,
      `.cadre { position: absolute; left: ${marge}mm; top: ${marge}mm; width: ${zoneW}mm; height: ${zoneH + cartH}mm; border: 0.4mm solid #111; box-sizing: border-box }`,
      `.plan { position: absolute; left: ${marge}mm; top: ${marge}mm; width: ${zoneW}mm; height: ${zoneH}mm; display: flex; align-items: center; justify-content: center }`,
      `.cart { position: absolute; right: ${marge}mm; bottom: ${marge}mm; width: ${Math.min(190, zoneW)}mm; height: ${cartH}mm; border-collapse: collapse; font-size: 3mm }`,
      '.cart td { border: 0.3mm solid #111; padding: 0.8mm 1.5mm; vertical-align: top } .cart .t { font-size: 4.5mm; font-weight: bold } .cart small { display: block; font-size: 2.2mm; color: #555 }',
      '.leg { position: absolute; background: #fff; border: 0.3mm solid #111; padding: 2mm 3mm; font-size: 3mm } .leg h4 { margin: 0 0 1.5mm; font-size: 3.4mm } .leg div { display: flex; align-items: center; gap: 2mm; margin: 0.8mm 0 }',
      '.leg i { display: inline-block; width: 6mm; height: 4mm; border: 0.2mm solid #444 } .leg img { width: 5mm; height: 5mm; object-fit: contain }',
      'h2 { font-size: 5mm; margin: 0 0 3mm } table.lst { border-collapse: collapse; width: 100%; font-size: 2.8mm } table.lst th, table.lst td { border: 0.2mm solid #555; padding: 0.8mm 1.2mm; text-align: left } table.lst th { background: #e8edf2 } tr { page-break-inside: avoid }',
      '.lst-page { padding: 12mm; box-sizing: border-box; height: auto; min-height: 0 }',
      '</style></head><body>'];
    L.push(`<div class="page"><div class="cadre"></div><div class="plan">${svg}</div>`);
    if (v.cart) {
      L.push(`<table class="cart"><tr><td colspan="3" class="t">${esc(v.titre)}<small>${esc(v.soc)}</small></td><td rowspan="2" style="width:22mm;text-align:center"><small>Échelle</small><b style="font-size:4mm">1:${echImp}</b><small>${esc(v.format)}</small></td></tr>
        <tr><td><small>Bâtiment</small>${esc(v.bat)}</td><td><small>Niveau</small>${esc(v.niv)}</td><td><small>Auteur · date · indice</small>${esc(v.aut)} · ${esc(v.date)} · ${esc(v.ind)}</td></tr></table>`);
    }
    let bas = marge + cartH + 3;
    if (v.lz) {
      const codes = [...new Set(ZPlan.pieces().map(o => o.piece.zonage).filter(Boolean))];
      const liste = codes.length ? ['ZND', 'ZS', 'ZCV', 'ZCJ', 'ZCO', 'ZCR'].filter(c => codes.includes(c)) : ['ZND', 'ZS', 'ZCV', 'ZCJ', 'ZCO', 'ZCR'];
      L.push(`<div class="leg" style="left:${marge + 3}mm;bottom:${bas}mm"><h4>Zonage radioprotection</h4>${liste.map(c => `<div><i style="background:${ZB.couleurZonage(c) || '#e5e7eb'}"></i>${c} — ${esc(Z.ZONAGE_LABELS[c])}</div>`).join('')}</div>`);
    }
    const syms = ZPlan.symboles();
    if (v.le && syms.length) {
      const types = await ZPlan.types(), cpt = {};
      for (const o of syms) cpt[o.sym.type_code] = (cpt[o.sym.type_code] || 0) + 1;
      L.push(`<div class="leg" style="left:${marge + (v.lz ? 75 : 3)}mm;bottom:${bas}mm"><h4>Équipements</h4>${types.filter(t => cpt[t.code]).map(t => `<div><img src="${ZPlan.icones[t.code]}">${esc(t.prefix)} — ${esc(t.label)} (${cpt[t.code]})</div>`).join('')}</div>`);
    }
    L.push('</div>');
    if (v.li && syms.length) {
      const types = await ZPlan.types(), noms = [];
      for (const o of syms) for (const c of o.sym.coefficients || []) if (!noms.includes(c.nom)) noms.push(c.nom);
      const tri = syms.slice().sort((x, y) => (x.sym.numero || 0) - (y.sym.numero || 0));
      L.push(`<div class="page lst-page"><h2>Listing des équipements — ${esc(v.titre)}</h2><table class="lst"><thead><tr><th>Repère</th><th>Type</th><th>Description</th><th>Lieu</th><th>Fréquence de relevé</th><th>Critère de conformité</th><th>Commentaires</th>${noms.map(n => `<th>${esc(n)}</th>`).join('')}</tr></thead><tbody>
        ${tri.map(o => { const vals = Object.fromEntries((o.sym.coefficients || []).map(c => [c.nom, c.valeur])); return `<tr><td><b>${esc(o.sym.repere)}</b></td><td>${esc((types.find(t => t.code === o.sym.type_code) || {}).label || o.sym.type_code)}</td><td>${esc(o.sym.description)}</td><td>${esc(o.sym.lieu)}</td><td>${esc(o.sym.frequence_releve)}</td><td>${esc(o.sym.critere_conformite)}</td><td>${esc(o.sym.commentaires)}</td>${noms.map(n => `<td>${esc(vals[n] ?? '')}</td>`).join('')}</tr>`; }).join('')}
        </tbody></table></div>`);
    }
    if (v.lp && ZPlan.pieces().length) {
      const tri = ZPlan.pieces().slice().sort((x, y) => String(x.piece.libelle).localeCompare(String(y.piece.libelle), 'fr', { numeric: true }));
      L.push(`<div class="page lst-page"><h2>Pièces et zonage — ${esc(v.titre)}</h2><table class="lst"><thead><tr><th>Local</th><th>Description</th><th>Surface (m²)</th><th>Zonage</th></tr></thead><tbody>
        ${tri.map(o => `<tr><td><b>${esc(o.piece.libelle)}</b></td><td>${esc(o.piece.description || '')}</td><td>${UI.nombre(App.surface(o), 2)}</td><td style="background:${ZB.couleurZonage(o.piece.zonage) || '#fff'};color:${ZB.texteSur(ZB.couleurZonage(o.piece.zonage))}">${esc(o.piece.zonage || '')}</td></tr>`).join('')}</tbody></table></div>`);
    }
    L.push('</body></html>');
    return L.join('\n').replace(/page-break-after: always; box-sizing: border-box }/, 'page-break-after: always; box-sizing: border-box } .page:last-child { page-break-after: auto }');
  },

  async dxf() {
    if (!Doc.d) return;
    const r = await UI.choix('📐 Exporter en DXF', `Coordonnées du DXF :`, [{ id: 'papier', texte: 'mm du papier' }, { id: 'reel', texte: `mm réels (échelle 1:${Doc.d.echelle || 100})`, primaire: true }]);
    if (!r) return;
    const e = Dxf.exporter(Doc.d, { reel: r === 'reel' });
    const f = await ZB.run('saveText', { contenu: e.texte, nom: (Doc.d.nom || 'plan').replace(/[\\/:*?"<>|]/g, '_') + '.dxf', titre: 'Exporter le plan en DXF', ext: 'dxf' });
    if (f) UI.toast(`DXF exporté (${e.entites} entités) : ${f}`, 'ok', 6000);
  },
  async importerDxf() {
    const f = await ZB.run('openText', { titre: 'Importer un plan DXF', ext: 'dxf' });
    if (!f) return;
    let nouveau = !Doc.d;
    if (Doc.d && Doc.d.objets.length) {
      const c = await UI.choix('Importer un DXF', `Un plan est ouvert (« ${esc(Doc.d.nom)} »). Où placer le DXF ?`, [{ id: 'ajout', texte: 'Ajouter au plan ouvert' }, { id: 'nouveau', texte: 'Nouveau plan', primaire: true }]);
      if (!c) return;
      nouveau = c === 'nouveau';
      if (nouveau && Doc.modifie && !await App.confirmerPerte()) return;
    }
    try {
      if (nouveau) Doc.charger(Doc.vierge({ largeur: 1190.55, hauteur: 841.89, nom: f.nom.replace(/\.dxf$/i, '') }), null);
      const r = Dxf.versObjets(f.texte, { largeur: Doc.d.largeur, hauteur: Doc.d.hauteur, echelle: Doc.d.echelle || 100, uid: () => Doc.uid() });
      if (!r.objets.length) { UI.toast('Aucune entité lisible dans ce DXF.', 'erreur'); return; }
      Doc.tx('Import DXF', () => {
        const cal = {};
        for (const n of r.calques) {
          const nom = 'DXF ' + n;
          let c = Doc.d.calques.find(x => x.nom === nom);
          if (!c) { c = { id: Doc.uid('l'), nom, couleur: '#374151', visible: true, verrou: false, motif: '', nommage: false, role: '', epaisseur: 0.35, remplissage: 'none' }; Doc.d.calques.push(c); }
          cal[n] = c.id;
        }
        for (const o of r.objets) { o.calque = cal[o.calqueDxf]; delete o.calqueDxf; Doc.ajouter(o, { nommer: false }); }
      });
      Doc.modifie = true;
      View.ajuster();
      UI.toast(`${f.nom} : ${r.objets.length} objets, ${r.calques.length} calque(s)${r.absolu ? '' : ' (ajusté à la page)'}`, 'ok', 5000);
    } catch (e) { UI.erreur(e); }
  },

  /* vectorisation de plusieurs pages d'un PDF, un SVG (et un DXF) par page, sans ouvrir les plans */
  async lot() {
    let f;
    try { f = await api.openPdf(); } catch (e) { UI.erreur(e); return; }
    if (!f) return;
    let pdf;
    try { pdf = await ImportPdf.ouvrirDocument(new Uint8Array(f.data)); } catch (e) { UI.erreur(new Error('PDF illisible : ' + e.message)); return; }
    const n = pdf.numPages;
    let v = null, rapport = null;
    const r = await UI.modale({ titre: '📚 Vectoriser plusieurs pages', petite: true, html: `
      <p><b>${esc(f.nom)}</b> — ${n} page(s). Chaque page est vectorisée avec les réglages d'import (calques, fermeture des portes, allègement) et enregistrée dans un dossier.</p>
      <div class="champ"><span>Pages</span><input id="lo-p" value="1-${n}" placeholder="ex. 1-3,5"></div>
      <div class="champ"><span></span><label><input id="lo-svg" type="checkbox" checked> SVG (type Inkscape)</label></div>
      <div class="champ"><span></span><label><input id="lo-dxf" type="checkbox" checked> DXF (mm réels)</label></div>
      <div class="champ"><span>Échelle</span><span>1 : <input id="lo-e" type="number" min="1" value="${Doc.cfg.import.echelle || 100}"></span></div>
      <div id="lo-prog" hidden><div class="progres"><div></div></div><p class="note" id="lo-et"></p></div>`,
    boutons: [{ id: 'non', texte: 'Annuler' }, { id: 'ok', texte: 'Choisir le dossier et lancer', primaire: true, avant: async m => {
      const pages = this.pages($('#lo-p', m).value, n);
      if (!pages.length) { UI.toast('Pages invalides.', 'erreur'); return false; }
      v = { pages, svg: $('#lo-svg', m).checked, dxf: $('#lo-dxf', m).checked, echelle: +$('#lo-e', m).value || 100 };
      if (!v.svg && !v.dxf) { UI.toast('Choisissez au moins un format.', 'erreur'); return false; }
      const dossier = await ZB.call('choisirDossier', 'Dossier des plans vectorisés'); if (!dossier) return false;
      m.querySelectorAll('footer button').forEach(b => { b.disabled = true; }); $('#lo-prog', m).hidden = false;
      try { rapport = await this.executerLot(pdf, f, v, dossier, (pc, t) => { $('.progres > div', m).style.width = pc + '%'; $('#lo-et', m).textContent = t; }); rapport.dossier = dossier; }
      catch (e) { UI.erreur(e); m.querySelectorAll('footer button').forEach(b => { b.disabled = false; }); return false; }
    } }] });
    try { pdf.loadingTask.destroy(); } catch (e) { /* */ }
    if (r !== 'ok' || !rapport) return;
    const o = await UI.choix('📚 Lot terminé', `${rapport.fichiers.length} fichier(s) écrit(s) pour ${rapport.pages} page(s).${rapport.erreurs.length ? '<br>' + rapport.erreurs.map(esc).join('<br>') : ''}`, [{ id: 'non', texte: 'Fermer' }, { id: 'ouvrir', texte: '📂 Ouvrir le dossier', primaire: true }]);
    if (o === 'ouvrir') ZB.run('ouvrirDossier', rapport.dossier);
  },
  pages(txt, n) {
    const out = new Set();
    for (const part of String(txt).split(/[,;\s]+/).filter(Boolean)) {
      const m = /^(\d+)(?:-(\d+))?$/.exec(part); if (!m) return [];
      for (let i = +m[1]; i <= +(m[2] || m[1]); i++) if (i >= 1 && i <= n) out.add(i);
    }
    return [...out].sort((a, b) => a - b);
  },
  async executerLot(pdf, f, v, dossier, prog) {
    const opts = Object.assign({}, Doc.cfg.import, { echelle: v.echelle, fondPdf: false });
    const base = f.nom.replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|]/g, '_');
    const fichiers = [], erreurs = [];
    // documents construits hors de l'écran : le plan ouvert et son historique sont mis de côté
    const sauve = { d: Doc.d, fichier: Doc.fichier, modifie: Doc.modifie, undo: Doc.undo, redo: Doc.redo, ec: Doc.ecouteurs };
    try {
      for (let i = 0; i < v.pages.length; i++) {
        const pg = v.pages[i];
        prog(Math.round(100 * i / v.pages.length), `Page ${pg} (${i + 1} / ${v.pages.length})…`);
        try {
          const res = await ImportPdf.vectoriser(pdf, f, Object.assign({}, opts, { page: pg }), () => {});
          Doc.ecouteurs = []; Doc.undo = []; Doc.redo = [];
          Doc.d = Doc.vierge({ largeur: res.largeur, hauteur: res.hauteur, nom: `${base}_page_${String(pg).padStart(3, '0')}`, echelle: v.echelle });
          Doc.d.source = f.nom;
          Doc.tx('lot', () => {
            const roles = {};
            for (const ro of ['murs', 'cloisons', 'portes', 'textes', 'hachures', 'fermetures']) { const c = opts.calquesAuto ? Doc.calquePourRole(ro) : null; if (c) roles[ro] = c.id; }
            if (!roles.murs) roles.murs = roles.defaut = Doc.calqueActif().id;
            const objets = res.mode === 'image' ? Vectorize.depuisTrace(res.trace || [], roles.murs, opts).concat(opts.textes && res.ext.texts.length ? Vectorize.construire({ items: [], texts: res.ext.texts }, roles, opts).objets : []) : Vectorize.construire(res.ext, roles, opts).objets;
            for (const o of objets) Doc.ajouter(o, { nommer: opts.nommerImport && o.type === 'path' && Doc.cfg.nommageAuto });
          });
          const nom = Doc.d.nom, out = [];
          if (v.svg) out.push({ nom: nom + '.svg', contenu: SvgIO.exportSvg(Doc.d, { version: App.version, nomFichier: nom + '.svg' }) });
          if (v.dxf) out.push({ nom: nom + '.dxf', contenu: Dxf.exporter(Doc.d).texte });
          fichiers.push(...await ZB.call('ecrireFichiers', dossier, out));
        } catch (e) { erreurs.push(`Page ${pg} : ${e.message}`); }
      }
    } finally { Object.assign(Doc, { d: sauve.d, fichier: sauve.fichier, modifie: sauve.modifie, undo: sauve.undo, redo: sauve.redo, ecouteurs: sauve.ec }); }
    prog(100, 'Terminé.');
    return { fichiers, erreurs, pages: v.pages.length };
  }
};
