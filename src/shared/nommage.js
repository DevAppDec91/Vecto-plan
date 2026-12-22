/* Nommage automatique et tableau récapitulatif des insertions.
   Motif : texte libre avec {n} (numéro), {n:3} (numéro sur 3 chiffres), {calque}, {nom} (nom de la miniature), {groupe}, {date}.
   Le numéro suivant est calculé d'après les noms déjà présents dans le plan : jamais de doublon, même après suppression ou renommage. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Nommage = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const MM = 72 / 25.4;

  function remplir(motif, ctx) {
    return String(motif || '').replace(/\{(calque|nom|groupe|date)\}/g, (m, k) => {
      if (k === 'date') return new Date().toISOString().slice(0, 10);
      return ctx[k] || '';
    });
  }
  /* analyse d'un motif : partie fixe, et plus grand numéro déjà utilisé */
  function analyse(motif, ctx, nomsExistants) {
    const fixe = remplir(motif, ctx);
    const parts = fixe.split(/(\{n(?::\d+)?\})/);
    if (parts.length === 1) return { fixe, parts, pris: new Set(nomsExistants) };
    const re = new RegExp('^' + parts.map(p => /^\{n(?::\d+)?\}$/.test(p) ? '(\\d+)' : reEsc(p)).join('') + '$');
    let max = 0;
    for (const n of nomsExistants) { const m = re.exec(n || ''); if (m) max = Math.max(max, ...m.slice(1).map(Number)); }
    return { fixe, parts, max };
  }
  /* nom suivant d'après une analyse (la met à jour : appels successifs sans rescanner les noms) */
  function suivant(a) {
    if (a.parts.length === 1) {
      let nom = a.fixe, k = 2; while (a.pris.has(nom)) nom = a.fixe + ' (' + (k++) + ')';
      a.pris.add(nom); return nom;
    }
    const v = ++a.max;
    return a.parts.map(p => { const m = /^\{n(?::(\d+))?\}$/.exec(p); return m ? String(v).padStart(+(m[1] || 0), '0') : p; }).join('');
  }
  /* nom suivant pour ce motif, d'après les noms existants */
  function prochainNom(motif, ctx, nomsExistants) {
    if (!motif) return '';
    return suivant(analyse(motif, ctx, nomsExistants));
  }

  const TYPES = { path: 'Chemin', rect: 'Rectangle', ellipse: 'Ellipse', text: 'Texte', mini: 'Miniature', image: 'Image', point: 'Point repéré' };
  function centre(o) {
    if (o.type === 'rect' || o.type === 'mini' || o.type === 'image') return [o.x + o.w / 2, o.y + o.h / 2];
    if (o.type === 'ellipse') return [o.cx, o.cy];
    if (o.type === 'text' || o.type === 'point') return [o.x, o.y];
    if (o.type === 'path' && o.path) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const s of o.path.sub) for (const n of s.n) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y); }
      return isFinite(x0) ? [(x0 + x1) / 2, (y0 + y1) / 2] : [0, 0];
    }
    return [0, 0];
  }
  /* lignes du récapitulatif : objets nommés et toutes les miniatures */
  function recap(doc, { tous = false, importees = false, surface = null } = {}) {
    const cal = Object.fromEntries(doc.calques.map(c => [c.id, c]));
    const ordre = new Map(doc.calques.map((c, i) => [c.id, i]));
    const lignes = [];
    for (const o of doc.objets) {
      if (!tous && !o.nom && o.type !== 'mini') continue;
      if ((o.origine === 'pdf' || o.origine === 'fermeture' || o.origine === 'trace') && !importees) continue;
      const mi = o.type === 'mini' ? (doc.minis || {})[o.mini] || {} : null;
      const c = centre(o);
      lignes.push({
        id: o.id, nom: o.nom || '', type: mi ? 'Miniature' : TYPES[o.type] || o.type, element: mi ? mi.nom || '' : (o.type === 'text' ? o.texte : ''),
        calque: (cal[o.calque] || {}).nom || '', calqueId: o.calque, auto: !!o.auto, cree: o.cree || '',
        x: Math.round(c[0] / MM * 10) / 10, y: Math.round(c[1] / MM * 10) / 10,
        surface: surface && (o.type === 'path' || o.type === 'rect' || o.type === 'ellipse') ? surface(o) : null, note: o.note || ''
      });
    }
    lignes.sort((a, b) => (ordre.get(a.calqueId) - ordre.get(b.calqueId)) || a.nom.localeCompare(b.nom, 'fr', { numeric: true }));
    // totaux par calque (groupe) et par miniature
    const totaux = new Map();
    for (const l of lignes) {
      const k = l.calque + (l.type === 'Miniature' ? ' · ' + l.element : '');
      totaux.set(k, (totaux.get(k) || 0) + 1);
    }
    return { lignes, totaux: [...totaux.entries()].map(([k, n]) => ({ libelle: k, nombre: n })) };
  }
  function csv(r, { echelle } = {}) {
    const q = v => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const out = [['N°', 'Nom', 'Type', 'Élément', 'Calque / groupe', 'Nommage', 'X (mm papier)', 'Y (mm papier)', 'Surface (m²)', 'Inséré le', 'Note'].join(';')];
    r.lignes.forEach((l, i) => out.push([i + 1, l.nom, l.type, l.element, l.calque, l.auto ? 'automatique' : 'manuel', String(l.x).replace('.', ','), String(l.y).replace('.', ','),
      l.surface === null ? '' : String(l.surface).replace('.', ','), l.cree ? new Date(l.cree).toLocaleString('fr-FR') : '', l.note].map(q).join(';')));
    out.push('');
    out.push('Totaux;Nombre');
    for (const t of r.totaux) out.push(q(t.libelle) + ';' + t.nombre);
    if (echelle) out.push('', 'Échelle du plan;1:' + echelle);
    return out.join('\r\n') + '\r\n';
  }
  return { prochainNom, analyse, suivant, remplir, recap, csv, centre };
});
