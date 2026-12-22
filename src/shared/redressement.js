/* Redressement automatique d'un plan à la vectorisation : le plan doit être à l'horizontale.
   - quart de tour : d'après l'orientation dominante des textes (plan tourné de 90° / 180°), sinon page en portrait → paysage ;
   - inclinaison fine : angle dominant des traits (plan vectoriel) ou profil de projection de l'image (plan scanné).
   Les angles sont en degrés, sens horaire positif (repère y vers le bas, comme Geom.rot). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./geom'));
  else root.Redressement = factory(root.Geom);
})(typeof self !== 'undefined' ? self : this, function (G) {
  'use strict';
  const norm = a => { a = ((a % 360) + 360) % 360; return a > 180 ? a - 360 : a; };

  /* quart de tour dominant des textes : 0, 90, 180 ou -90 (angle des lignes de base), null si trop peu de textes */
  function quartTextes(textes) {
    const poids = { 0: 0, 90: 0, 180: 0, '-90': 0 };
    let total = 0;
    for (const t of textes || []) {
      const a = norm(t.angle || 0), q = Math.round(a / 90) * 90, qn = q === -180 ? 180 : q;
      if (Math.abs(a - q) > 15 && Math.abs(a - q) < 345) continue;
      const w = Math.max(1, t.largeur || String(t.str || t.texte || '').length * (t.size || 8) * 0.5);
      poids[qn] += w; total += w;
    }
    if (total < 30) return null;
    const [q, w] = Object.entries(poids).sort((a, b) => b[1] - a[1])[0];
    return w / total >= 0.6 ? +q : null;
  }

  /* inclinaison dominante des traits rectilignes, ramenée dans [-45°, 45°[ (pondérée par la longueur) */
  function angleTraits(subs, { pas = 0.05, max = 20 } = {}) {
    const n = Math.round(90 / pas), h = new Float64Array(n);
    let total = 0;
    for (const s of subs) {
      const pts = s.n; if (!pts || pts.length < 2) continue;
      const k = s.closed ? pts.length : pts.length - 1;
      for (let i = 0; i < k; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        if (a.ox !== undefined && (a.ox !== a.x || a.oy !== a.y)) continue;   // segments courbes ignorés
        const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy);
        if (L < 2) continue;
        let ang = Math.atan2(dy, dx) * 180 / Math.PI;
        ang = ((ang % 90) + 90 + 45) % 90 - 45;   // [-45, 45[
        h[Math.min(n - 1, Math.floor((ang + 45) / pas))] += L; total += L;
      }
    }
    if (!total) return 0;
    // lissage sur ±0,25° puis pic
    const r = Math.max(1, Math.round(0.25 / pas));
    let best = -1, bi = 0;
    for (let i = 0; i < n; i++) { let s = 0; for (let j = -r; j <= r; j++) s += h[(i + j + n) % n]; if (s > best) { best = s; bi = i; } }
    if (best / total < 0.15) return 0;
    // centre de gravité autour du pic
    let sw = 0, sa = 0;
    for (let j = -r; j <= r; j++) { const i = (bi + j + n) % n, a = -45 + (bi + j + 0.5) * pas; sw += h[i]; sa += h[i] * a; }
    const ang = sw ? sa / sw : 0;
    return Math.abs(ang) <= max ? ang : 0;
  }

  /* inclinaison d'une image (pixels sombres) par profil de projection : rotation qui rend les lignes les plus nettes.
     Renvoie la rotation à appliquer (degrés) pour redresser. */
  function angleImage(gray, w, h, { seuil = 128, max = 10 } = {}) {
    const pts = [];
    const pasEch = Math.max(1, Math.round(Math.sqrt((w * h) / 400000)));
    for (let y = 0; y < h; y += pasEch) for (let x = 0; x < w; x += pasEch) if (gray[y * w + x] < seuil) pts.push(x, y);
    if (pts.length < 200) return 0;
    const diag = Math.ceil(Math.hypot(w, h)) + 2;
    const score = deg => {
      const a = deg * Math.PI / 180, s = Math.sin(a), c = Math.cos(a), bins = new Float64Array(2 * diag);
      for (let i = 0; i < pts.length; i += 2) bins[Math.round(s * pts[i] + c * pts[i + 1]) + diag]++;
      let t = 0; for (let i = 0; i < bins.length; i++) t += bins[i] * bins[i];
      return t;
    };
    let best = 0, bs = score(0);
    for (let a = -max; a <= max; a += 0.5) { const sc = score(a); if (sc > bs * 1.0001) { bs = sc; best = a; } }
    for (let a = best - 0.5; a <= best + 0.5; a += 0.05) { const sc = score(a); if (sc > bs * 1.0001) { bs = sc; best = a; } }
    const s0 = score(0);
    return bs > s0 * 1.02 ? Math.round(best * 100) / 100 : 0;
  }

  /* rotation totale à appliquer : quart de tour (textes ou portrait → paysage) + inclinaison fine */
  function rotation({ textes, largeur, hauteur, fine = 0, seuilFin = 0.2 }) {
    const q = quartTextes(textes);
    let quart = 0;
    if (q !== null) quart = -q;
    else if (hauteur > largeur * 1.1) quart = -90;   // page en portrait sans textes orientés : mise en paysage
    const f = Math.abs(fine) >= seuilFin ? fine : 0;
    return { quart: norm(quart), fine: f, total: norm(quart + f) };
  }

  /* matrice de redressement et nouvelles dimensions de la page (page tournée autour de l'origine puis recadrée) */
  function matrice(largeur, hauteur, deg) {
    if (!deg) return { m: G.I.slice(), largeur, hauteur };
    const r = G.rot(deg), coins = [[0, 0], [largeur, 0], [largeur, hauteur], [0, hauteur]].map(p => G.ap(r, p[0], p[1]));
    const xs = coins.map(p => p[0]), ys = coins.map(p => p[1]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys);
    const W = Math.max(...xs) - x0, H = Math.max(...ys) - y0;
    const nett = v => (Math.abs(v - Math.round(v)) < 1e-6 ? Math.round(v) : v);
    return { m: G.mul(G.tr(-x0, -y0), r), largeur: nett(W), hauteur: nett(H) };
  }

  return { quartTextes, angleTraits, angleImage, rotation, matrice, norm };
});
