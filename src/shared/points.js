/* Points repérés (modèle « Modele2 ») : repère rond de la couleur du calque, étiquette encadrée portant le nom
   (RG1-1, F1-3, M1-12…) en gras, flèche rouge de l'étiquette vers le repère, commentaire facultatif.
   Objet : { type: 'point', x, y (centre du repère), lx, ly (centre de l'étiquette), nom, texte, pt: style (mm) }.
   Toutes les dimensions du style sont en mm ; les coordonnées en points du plan. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Points = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const MM = 72 / 25.4;
  /* étiquette du modèle : cadre 11,68 × 5,006 mm, texte gras 3,6 mm sans empattement, repère de 1,4 mm de rayon */
  const STYLE = { couleur: '#b8deff', w: 11.68, h: 5.006, taille: 3.6, police: 'sans-serif', gras: true, texteCouleur: '#000000',
    cadreTrait: '#000000', swCadre: 0.26, r: 1.4, markerTrait: '#000000', swMarker: 0.3, fleche: '#ff0000', swFleche: 0.26,
    pointeL: 2.4, pointeW: 1.8, tailleTexte: 3.2, dx: -18, dy: -8 };
  const style = o => Object.assign({}, STYLE, (o && o.pt) || {});
  /* largeur du texte estimée (gras, sans empattement) : le cadre s'élargit pour les noms longs */
  const largeurTexte = (t, taille) => String(t || '').split('').reduce((s, c) => s + (/[A-Z]/.test(c) ? 0.72 : /[0-9a-z]/.test(c) ? 0.58 : 0.36), 0) * taille;
  const cadre = o => {
    const s = style(o), w = Math.max(s.w, largeurTexte(o.nom, s.taille) + 1) * MM, h = s.h * MM;
    return { x: o.lx - w / 2, y: o.ly - h / 2, w, h };
  };
  /* géométrie complète : cadre, texte, repère, flèche et pointe (null si le repère touche l'étiquette) */
  function primitives(o) {
    const s = style(o), c = cadre(o), r = s.r * MM;
    const P = { s, cadre: c, nom: { x: o.lx, y: c.y + c.h * 0.7497, taille: s.taille * MM }, marker: { cx: o.x, cy: o.y, r }, fleche: null, pointe: null, texte: null };
    const dx = o.x - o.lx, dy = o.y - o.ly, L = Math.hypot(dx, dy);
    if (L > 1e-6) {
      const ux = dx / L, uy = dy / L;
      const t = Math.min(Math.abs(ux) > 1e-9 ? (c.w / 2) / Math.abs(ux) : Infinity, Math.abs(uy) > 1e-9 ? (c.h / 2) / Math.abs(uy) : Infinity) + 0.15 * MM;
      const tip = [o.x - ux * r, o.y - uy * r], pl = s.pointeL * MM, pw = s.pointeW * MM / 2;
      if (L - r - t > pl * 0.8) {
        const base = [tip[0] - ux * pl, tip[1] - uy * pl];
        P.fleche = [o.lx + ux * t, o.ly + uy * t, base[0], base[1]];
        P.pointe = [tip, [base[0] - uy * pw, base[1] + ux * pw], [base[0] + uy * pw, base[1] - ux * pw]];
      }
    }
    if (o.texte) P.texte = { x: o.x + 2 * MM, y: o.y - 1.6 * MM, taille: s.tailleTexte * MM };
    return P;
  }
  function bbox(o) {
    const P = primitives(o), c = P.cadre, m = P.marker;
    let x0 = Math.min(c.x, m.cx - m.r), y0 = Math.min(c.y, m.cy - m.r), x1 = Math.max(c.x + c.w, m.cx + m.r), y1 = Math.max(c.y + c.h, m.cy + m.r);
    if (P.texte) { x1 = Math.max(x1, P.texte.x + largeurTexte(o.texte, P.s.tailleTexte) * MM); y0 = Math.min(y0, P.texte.y - P.texte.taille); }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  /* partie touchée : 'etiquette', 'repere', 'fleche' ou null */
  function touche(o, x, y, tol = 0) {
    const P = primitives(o), c = P.cadre;
    if (x >= c.x - tol && x <= c.x + c.w + tol && y >= c.y - tol && y <= c.y + c.h + tol) return 'etiquette';
    if (Math.hypot(x - o.x, y - o.y) <= P.marker.r + tol) return 'repere';
    if (P.fleche) {
      const [ax, ay, bx, by] = P.fleche, vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / l2));
      if (Math.hypot(x - ax - t * vx, y - ay - t * vy) <= tol + P.s.swFleche * MM) return 'fleche';
    }
    return null;
  }
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const f = (v, p = 3) => { const k = Math.pow(10, p); return String(Math.round(v * k) / k); };
  /* enfants SVG du groupe (même structure que le modèle Inkscape : -fleche, -pointe, -cadre, -nom, -marker, -text) */
  function svgEnfants(o, id) {
    const P = primitives(o), s = P.s, c = P.cadre, L = [];
    if (P.fleche) {
      L.push(`<path id="${id}-fleche" d="M ${f(P.fleche[0])},${f(P.fleche[1])} ${f(P.fleche[2])},${f(P.fleche[3])}" style="fill:none;stroke:${s.fleche};stroke-width:${f(s.swFleche * MM)}" />`);
      L.push(`<path id="${id}-pointe" d="M ${P.pointe.map(p => f(p[0]) + ',' + f(p[1])).join(' ')} z" style="fill:${s.fleche};stroke:${s.fleche};stroke-width:${f(0.1 * MM)};stroke-linejoin:round" />`);
    }
    L.push(`<rect id="${id}-cadre" x="${f(c.x)}" y="${f(c.y)}" width="${f(c.w)}" height="${f(c.h)}" style="fill:${s.couleur};stroke:${s.cadreTrait};stroke-width:${f(s.swCadre * MM)}" />`);
    L.push(`<text id="${id}-nom" xml:space="preserve" x="${f(P.nom.x)}" y="${f(P.nom.y)}" style="${s.gras ? 'font-weight:bold;' : ''}font-size:${f(P.nom.taille)}px;font-family:${esc(s.police)};text-anchor:middle;fill:${s.texteCouleur}"><tspan x="${f(P.nom.x)}" y="${f(P.nom.y)}">${esc(o.nom)}</tspan></text>`);
    L.push(`<circle id="${id}-marker" cx="${f(o.x)}" cy="${f(o.y)}" r="${f(P.marker.r)}" style="fill:${s.couleur};fill-opacity:1;stroke:${s.markerTrait};stroke-width:${f(s.swMarker * MM)}" />`);
    if (P.texte) L.push(`<text id="${id}-text" xml:space="preserve" x="${f(P.texte.x)}" y="${f(P.texte.y)}" style="font-weight:bold;font-size:${f(P.texte.taille)}px;font-family:${esc(s.police)};fill:#000000;stroke:#ffffff;stroke-width:${f(0.7 * MM)};stroke-linejoin:round;paint-order:stroke fill"><tspan x="${f(P.texte.x)}" y="${f(P.texte.y)}">${esc(o.texte)}</tspan></text>`);
    return L;
  }
  /* motif de nommage d'après les noms du modèle : « RG1-4 » → « RG1-{n} » */
  function motifDe(noms) {
    const cpt = {};
    for (const n of noms) { const m = /^(.*?)-(\d+)(?:-\d+)?$/.exec(String(n || '').trim()); if (m) cpt[m[1]] = (cpt[m[1]] || 0) + 1; }
    const best = Object.keys(cpt).sort((a, b) => cpt[b] - cpt[a])[0];
    return best ? best + '-{n}' : '';
  }
  return { STYLE, MM, style, cadre, primitives, bbox, touche, svgEnfants, motifDe, largeurTexte };
});
