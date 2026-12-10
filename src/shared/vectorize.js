/* Vectorisation : classement des tracés extraits du PDF dans les calques prédéfinis, allègement, fermeture des portes.
   Sans DOM : testé dans Node. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./geom'));
  else root.Vectorize = factory(root.Geom);
})(typeof self !== 'undefined' ? self : this, function (G) {
  'use strict';
  const MM = 72 / 25.4;   // points par millimètre
  let seq = 0;
  const uid = (p = 'o') => p + Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 5);

  /* mètres réels → points sur le papier pour une échelle 1:N */
  const metresEnPt = (m, echelle) => m * 1000 / (echelle || 100) * MM;
  function lum(hex) {
    if (!hex) return 1;
    const v = parseInt(hex.slice(1), 16), r = (v >> 16) & 255, g = (v >> 8) & 255, b = v & 255;
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  }
  function nbSeg(subs) { return subs.reduce((t, s) => t + G.segCount(s), 0); }
  /* taille estimée du SVG produit (octets) */
  function poids(objs, prec = 3) {
    let t = 0;
    for (const o of objs) {
      t += 90 + (o.nom ? o.nom.length * 2 : 0);
      if (o.type === 'path') t += G.pathToD(o.path, prec).length;
      else if (o.type === 'image') t += (o.href || '').length;
      else if (o.type === 'text') t += 80 + (o.texte || '').length;
      else t += 60;
    }
    return t;
  }

  /* épaisseur à partir de laquelle un trait est un mur : 60 % de la plus forte épaisseur bien représentée */
  function seuilMurs(items) {
    const L = new Map(); let tot = 0;
    for (const it of items) if (it.stroke) { const w = Math.round(it.sw * 100) / 100, l = it.sub.reduce((t, s) => t + G.subLen(s), 0); L.set(w, (L.get(w) || 0) + l); tot += l; }
    const ws = [...L.keys()].sort((a, b) => b - a);
    if (!ws.length) return Infinity;
    if (ws[0] / ws[ws.length - 1] < 1.3) return 0;        // une seule épaisseur : tout est mur
    const big = ws.find(w => L.get(w) >= 0.05 * tot) || ws[0];
    return big * 0.6;
  }

  /* Allègement d'une liste de sous-chemins de même style */
  function allegerSubs(subs, o, stats) {
    const prec = o.precision ?? 2, avant = nbSeg(subs);
    let out = subs.map(s => ({ closed: s.closed, n: s.n.map(n => Object.assign({}, n)) }));
    // micro-segments et sous-chemins minuscules
    if (o.microSegment > 0) out = out.filter(s => G.subLen(s) >= o.microSegment || (s.closed && s.n.length > 2));
    // doublons (même tracé, dans un sens ou dans l'autre)
    const vus = new Set(), sansDoublon = [];
    for (const s of out) { const k = G.subKey(s, Math.max(1, prec)); if (vus.has(k)) { stats.doublons++; continue; } vus.add(k); sansDoublon.push(s); }
    out = sansDoublon;
    // chaînage bout à bout
    if (o.chainer !== false) out = G.joinSubs(out, Math.max(0.02, Math.pow(10, -prec)));
    // points alignés / simplification
    for (const s of out) G.simplifySub(s, o.toleranceSimplif || 0);
    for (const s of out) G.roundPath({ sub: [s] }, prec);
    out = out.filter(s => s.n.length > 1);
    stats.segmentsAvant += avant; stats.segmentsApres += nbSeg(out);
    return out;
  }

  /* Construit les objets du document à partir de l'extraction PDF.
     roles : { murs: idCalque, cloisons: …, portes, textes, hachures, fermetures } ; opts : options d'import */
  function construire(ext, roles, opts) {
    const o = Object.assign({ precision: 2, microSegment: 0.3, toleranceSimplif: 0.15, regrouper: true, allegement: true, fermeture: true, largeurPorte: 1.4, echelle: 100, alignement: true, calquesAuto: true }, opts);
    const stats = { elementsAvant: ext.items.length, segmentsAvant: 0, segmentsApres: 0, doublons: 0, fermetures: 0, fermes: 0, portes: 0, textes: 0, objets: 0, poidsAvant: 0, poidsApres: 0 };
    const calqueDe = r => (o.calquesAuto ? roles[r] : null) || roles.defaut || roles.murs;
    const seuil = seuilMurs(ext.items);
    const doorMax = metresEnPt(Math.max(1.4, o.largeurPorte) * 1.2, o.echelle), doorMin = metresEnPt(0.4, o.echelle);
    // regroupement par calque + style
    const groupes = new Map();
    const ajouter = (role, style, s) => {
      const cal = calqueDe(role), k = cal + '|' + role + '|' + (style.stroke || '-') + '|' + (style.fill || '-') + '|' + (Math.round(style.sw * 100) / 100);
      let g = groupes.get(k); if (!g) groupes.set(k, g = { calque: cal, role, style, subs: [] });
      g.subs.push(s);
    };
    // poids « brut » : chaque élément du PDF exporté tel quel
    stats.poidsAvant = ext.items.reduce((t, it) => t + 90 + G.pathToD({ sub: it.sub }, 3).length, 0) + ext.texts.length * 100;
    for (const it of ext.items) {
      const style = { stroke: it.stroke, fill: it.fill, sw: it.stroke ? Math.round(it.sw * 100) / 100 : 0 };
      if (it.fill && !it.stroke) {
        const l = lum(it.fill);
        if (l > 0.97) continue;                               // masques blancs : inutiles
        for (const s of it.sub) ajouter(l < 0.35 ? 'murs' : 'hachures', style, s);
        continue;
      }
      if (it.stroke && lum(it.stroke) > 0.97 && !it.fill) continue;   // traits blancs
      for (const s of it.sub) {
        if (G.isDoorArc(s, doorMin, doorMax)) { stats.portes++; ajouter('portes', style, s); }
        else ajouter(it.sw >= seuil ? 'murs' : 'cloisons', style, s);
      }
    }
    const objets = [];
    const aFermer = [];
    for (const g of groupes.values()) {
      let subs = g.subs;
      if (o.allegement) subs = allegerSubs(subs, o, stats);
      else { stats.segmentsAvant += nbSeg(subs); stats.segmentsApres += nbSeg(subs); }
      if (g.role === 'murs' || g.role === 'cloisons') aFermer.push(...subs.filter(s => !s.closed && s.n.length > 1));
      g.subs = subs;
    }
    // fermeture automatique des ouvertures (portes)
    let fermetures = [];
    if (o.fermeture && aFermer.length) {
      const r = G.closeGaps(aFermer, { tol: metresEnPt(o.largeurPorte, o.echelle), align: o.alignement, minGap: Math.pow(10, -(o.precision ?? 2)) });
      stats.fermes = r.fermes; stats.fermetures = r.closures.length;
      fermetures = r.closures;
    }
    for (const g of groupes.values()) {
      if (!g.subs.length) continue;
      const style = { stroke: g.style.stroke || 'none', fill: g.style.fill || 'none', sw: g.style.sw || 0 };
      if (o.regrouper) objets.push({ id: uid(), type: 'path', calque: g.calque, style, path: { sub: g.subs }, origine: 'pdf', role: g.role });
      else for (const s of g.subs) objets.push({ id: uid(), type: 'path', calque: g.calque, style, path: { sub: [s] }, origine: 'pdf', role: g.role });
    }
    if (fermetures.length) {
      const subs = fermetures.map(c => ({ closed: false, n: [G.node(c[0], c[1]), G.node(c[2], c[3])] }));
      for (const s of subs) G.roundPath({ sub: [s] }, o.precision ?? 2);
      const style = { stroke: '#dc2626', fill: 'none', sw: 0.8 };
      if (o.regrouper) objets.push({ id: uid(), type: 'path', calque: calqueDe('fermetures'), style, path: { sub: subs }, origine: 'fermeture', role: 'fermetures' });
      else for (const s of subs) objets.push({ id: uid(), type: 'path', calque: calqueDe('fermetures'), style, path: { sub: [s] }, origine: 'fermeture', role: 'fermetures' });
    }
    for (const t of ext.texts || []) {
      stats.textes++;
      const f = Math.pow(10, o.precision ?? 2), r = v => Math.round(v * f) / f;
      objets.push({ id: uid(), type: 'text', calque: calqueDe('textes'), style: { fill: '#111827', stroke: 'none', sw: 0 }, x: r(t.x), y: r(t.y), taille: r(t.size), rot: t.angle || 0, texte: t.str, origine: 'pdf', role: 'textes' });
    }
    stats.objets = objets.length;
    stats.poidsApres = poids(objets, o.precision ?? 2);
    return { objets, stats, seuilMurs: seuil };
  }

  /* Allègement d'un document existant (bouton « Alléger ») : chemins regroupés par calque et style, arrondis, simplifiés */
  function allegerDoc(objets, opts) {
    const o = Object.assign({ precision: 2, microSegment: 0.3, toleranceSimplif: 0.15, regrouper: true }, opts);
    const stats = { segmentsAvant: 0, segmentsApres: 0, doublons: 0, objetsAvant: objets.length, objetsApres: 0, poidsAvant: poids(objets, 3), poidsApres: 0 };
    const res = [], groupes = new Map();
    for (const ob of objets) {
      // seuls les chemins importés et non nommés sont fusionnés ; les formes dessinées et nommées restent séparées
      if (ob.type !== 'path' || ob.nom || !o.regrouper || ob.origine === undefined) {
        if (ob.type === 'path') { const subs = allegerSubs(ob.path.sub, Object.assign({}, o, { chainer: ob.origine !== undefined }), stats); if (subs.length) res.push(Object.assign({}, ob, { path: { sub: subs } })); }
        else if (ob.type === 'text') { const f = Math.pow(10, o.precision); res.push(Object.assign({}, ob, { x: Math.round(ob.x * f) / f, y: Math.round(ob.y * f) / f })); }
        else res.push(ob);
        continue;
      }
      const k = ob.calque + '|' + ob.style.stroke + '|' + ob.style.fill + '|' + ob.style.sw;
      let g = groupes.get(k); if (!g) { groupes.set(k, g = { base: ob, subs: [] }); res.push(g); }
      g.subs.push(...ob.path.sub);
    }
    const out = [];
    for (const r of res) {
      if (r.base) { const subs = allegerSubs(r.subs, o, stats); if (subs.length) out.push(Object.assign({}, r.base, { path: { sub: subs } })); }
      else out.push(r);
    }
    stats.objetsApres = out.length; stats.poidsApres = poids(out, o.precision);
    return { objets: out, stats };
  }

  /* Fermeture des formes ouvertes d'une sélection (commande du menu) */
  function fermerObjets(objets, { tol, align = true }) {
    const subs = [];
    for (const ob of objets) if (ob.type === 'path') subs.push(...ob.path.sub);
    const r = G.closeGaps(subs, { tol, align, minGap: 1e-3 });
    return r;
  }

  /* Tracé d'une image (plan scanné) : chemins remplis issus d'ImageTracer → objets du calque « murs » */
  function depuisTrace(paths, calque, opts) {
    const o = Object.assign({ precision: 2, toleranceSimplif: 0.15, regrouper: true }, opts);
    const formes = [];   // une forme = un contour et ses trous
    for (const d of paths) {
      const p = G.pathFromD(d), subs = [];
      for (const s of p.sub) { s.closed = true; G.simplifySub(s, o.toleranceSimplif); G.roundPath({ sub: [s] }, o.precision); if (s.n.length > 2) subs.push(s); }
      if (subs.length) formes.push(subs);
    }
    const style = { stroke: 'none', fill: '#111827', sw: 0, evenodd: true };
    if (o.regrouper) return [{ id: uid(), type: 'path', calque, style, path: { sub: [].concat(...formes) }, origine: 'trace', role: 'murs' }];
    return formes.map(subs => ({ id: uid(), type: 'path', calque, style: Object.assign({}, style), path: { sub: subs }, origine: 'trace', role: 'murs' }));
  }

  return { construire, allegerDoc, allegerSubs, fermerObjets, depuisTrace, seuilMurs, metresEnPt, poids, lum, uid, MM };
});
