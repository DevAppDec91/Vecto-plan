/* Détection des pièces et des ouvertures sur une image du plan (portage en JavaScript de la segmentation de
   PDF Room Vectorizer : masque des murs, détection des ouvertures dans l'alignement des murs, fermeture des ouvertures,
   fermeture morphologique, zones libres fermées = pièces, contour simplifié).
   Fonctions pures sur des tableaux d'octets : utilisées dans un Worker de l'interface et dans les tests Node. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Segmentation = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* seuil d'Otsu sur une image en niveaux de gris */
  function otsu(gray) {
    const hist = new Float64Array(256);
    for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
    const total = gray.length;
    let sum = 0; for (let t = 0; t < 256; t++) sum += t * hist[t];
    let sumB = 0, wB = 0, best = 0, seuil = 127;
    for (let t = 0; t < 256; t++) {
      wB += hist[t]; if (!wB) continue;
      const wF = total - wB; if (!wF) break;
      sumB += t * hist[t];
      const mB = sumB / wB, mF = (sum - sumB) / wF, v = wB * wF * (mB - mF) * (mB - mF);
      if (v > best) { best = v; seuil = t; }
    }
    return seuil;
  }

  /* morphologie binaire par noyau rectangulaire (séparable, sommes glissantes) : 1 = plein */
  function passe(src, w, h, k, horizontal, dilater) {
    const out = new Uint8Array(src.length);
    if (k <= 1) { out.set(src); return out; }
    const r = k >> 1;
    const L = horizontal ? w : h, N = horizontal ? h : w;
    for (let j = 0; j < N; j++) {
      let cnt = 0;
      const at = i => (horizontal ? j * w + i : i * w + j);
      // fenêtre [i - r, i + r] ; hors image = vide pour la dilatation, plein pour l'érosion (bords conservés)
      for (let i = -r; i <= r; i++) cnt += (i < 0 || i >= L) ? (dilater ? 0 : 1) : src[at(i)];
      for (let i = 0; i < L; i++) {
        out[at(i)] = dilater ? (cnt > 0 ? 1 : 0) : (cnt === k ? 1 : 0);
        const a = i - r, b = i + r + 1;
        cnt -= (a < 0 || a >= L) ? (dilater ? 0 : 1) : src[at(a)];
        cnt += (b < 0 || b >= L) ? (dilater ? 0 : 1) : src[at(b)];
      }
    }
    return out;
  }
  const impair = k => { k = Math.max(1, Math.round(k)); return k % 2 ? k : k + 1; };
  function dilate(m, w, h, kx, ky) { return passe(passe(m, w, h, impair(kx), true, true), w, h, impair(ky), false, true); }
  function erode(m, w, h, kx, ky) { return passe(passe(m, w, h, impair(kx), true, false), w, h, impair(ky), false, false); }
  const close = (m, w, h, kx, ky) => erode(dilate(m, w, h, kx, ky), w, h, kx, ky);
  const open = (m, w, h, kx, ky) => dilate(erode(m, w, h, kx, ky), w, h, kx, ky);

  /* tracé d'un segment épais dans un masque */
  function ligne(m, w, h, x1, y1, x2, y2, ep) {
    const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1))), r = Math.max(0, Math.floor(ep / 2));
    for (let s = 0; s <= n; s++) {
      const x = Math.round(x1 + (x2 - x1) * s / n), y = Math.round(y1 + (y2 - y1) * s / n);
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h) m[Y * w + X] = 1; }
    }
  }

  /* composantes connexes (4-connexité) d'un masque : étiquettes et statistiques */
  function composantes(m, w, h, valeur) {
    const lab = new Int32Array(w * h), stats = [null];
    const pile = new Int32Array(w * h);
    let n = 0;
    for (let i = 0; i < m.length; i++) {
      if (m[i] !== valeur || lab[i]) continue;
      n++;
      let sp = 0; pile[sp++] = i; lab[i] = n;
      let x0 = w, y0 = h, x1 = 0, y1 = 0, aire = 0;
      while (sp) {
        const p = pile[--sp], x = p % w, y = (p - x) / w;
        aire++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x > 0 && m[p - 1] === valeur && !lab[p - 1]) { lab[p - 1] = n; pile[sp++] = p - 1; }
        if (x < w - 1 && m[p + 1] === valeur && !lab[p + 1]) { lab[p + 1] = n; pile[sp++] = p + 1; }
        if (y > 0 && m[p - w] === valeur && !lab[p - w]) { lab[p - w] = n; pile[sp++] = p - w; }
        if (y < h - 1 && m[p + w] === valeur && !lab[p + w]) { lab[p + w] = n; pile[sp++] = p + w; }
      }
      stats.push({ id: n, x0, y0, x1, y1, aire, debut: i });
    }
    return { lab, stats };
  }

  /* contour extérieur d'une composante : suivi des arêtes des pixels, intérieur à droite ; sommets aux coins des pixels */
  function contour(lab, w, h, id, debut) {
    const dedans = (x, y) => x >= 0 && y >= 0 && x < w && y < h && lab[y * w + x] === id;
    const sx = debut % w, sy = (debut - sx) / w;   // premier pixel en balayage : son coin haut-gauche est un angle saillant
    const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];  // est, sud, ouest, nord
    let x = sx, y = sy, d = 0;
    const pts = [[x, y]];
    const max = 4 * w * h + 8;
    for (let k = 0; k < max; k++) {
      x += DX[d]; y += DY[d];
      if (x === sx && y === sy) break;
      let L, R;
      if (d === 0) { L = dedans(x, y - 1); R = dedans(x, y); }
      else if (d === 1) { L = dedans(x, y); R = dedans(x - 1, y); }
      else if (d === 2) { L = dedans(x - 1, y); R = dedans(x - 1, y - 1); }
      else { L = dedans(x - 1, y - 1); R = dedans(x, y - 1); }
      const nd = R && L ? (d + 3) % 4 : R ? d : (d + 1) % 4;
      if (nd !== d) pts.push([x, y]);
      d = nd;
    }
    return pts;
  }

  /* simplification de Douglas-Peucker (polygone fermé) */
  function douglas(pts, eps) {
    if (pts.length < 4) return pts.slice();
    // point le plus éloigné du premier pour couper le polygone en deux chaînes
    let far = 0, dmax = -1;
    for (let i = 1; i < pts.length; i++) { const d = (pts[i][0] - pts[0][0]) ** 2 + (pts[i][1] - pts[0][1]) ** 2; if (d > dmax) { dmax = d; far = i; } }
    const chaine = (a) => {
      if (a.length < 3) return a;
      const garde = new Uint8Array(a.length); garde[0] = garde[a.length - 1] = 1;
      const pile = [[0, a.length - 1]];
      while (pile.length) {
        const [i, j] = pile.pop();
        const [x1, y1] = a[i], [x2, y2] = a[j], L = Math.hypot(x2 - x1, y2 - y1) || 1e-9;
        let k = -1, dm = eps;
        for (let t = i + 1; t < j; t++) { const d = Math.abs((x2 - x1) * (y1 - a[t][1]) - (x1 - a[t][0]) * (y2 - y1)) / L; if (d > dm) { dm = d; k = t; } }
        if (k >= 0) { garde[k] = 1; pile.push([i, k], [k, j]); }
      }
      return a.filter((_, i) => garde[i]);
    };
    const a = chaine(pts.slice(0, far + 1)), b = chaine(pts.slice(far).concat([pts[0]]));
    return a.concat(b.slice(1, -1));
  }
  function aire(pts) { let s = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; s += p[0] * q[1] - q[0] * p[1]; } return s / 2; }
  function dansPolygone(pts, x, y) {
    let c = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) c = !c;
    }
    return c;
  }
  function centroide(pts) {
    let a = 0, cx = 0, cy = 0;
    for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length], k = p[0] * q[1] - q[0] * p[1]; a += k; cx += (p[0] + q[0]) * k; cy += (p[1] + q[1]) * k; }
    if (Math.abs(a) < 1e-9) { const n = pts.length || 1; return [pts.reduce((s, p) => s + p[0], 0) / n, pts.reduce((s, p) => s + p[1], 0) / n]; }
    return [cx / (3 * a), cy / (3 * a)];
  }

  /* segments de murs alignés (traits horizontaux / verticaux longs) et ouvertures entre deux segments alignés */
  function segmentsAxe(walls, w, h, lmin, horizontal) {
    const L = horizontal ? open(walls, w, h, lmin, 1) : open(walls, w, h, 1, lmin);
    const { stats } = composantes(L, w, h, 1);
    const segs = [];
    for (let i = 1; i < stats.length; i++) {
      const s = stats[i];
      if (horizontal) segs.push({ a: s.x0, b: s.x1 + 1, c: (s.y0 + s.y1 + 1) / 2, ep: s.y1 - s.y0 + 1 });
      else segs.push({ a: s.y0, b: s.y1 + 1, c: (s.x0 + s.x1 + 1) / 2, ep: s.x1 - s.x0 + 1 });
    }
    return segs;
  }
  function ouvertures(walls, w, h, p) {
    const out = [];
    for (const horizontal of [true, false]) {
      const segs = segmentsAxe(walls, w, h, p.segMin, horizontal).filter(s => s.ep <= p.epMax);
      segs.sort((s, t) => s.c - t.c || s.a - t.a);
      // regroupement par alignement (tolérance)
      const groupes = [];
      for (const s of segs) {
        const g = groupes.find(x => Math.abs(x.c - s.c) <= p.tol);
        if (g) { g.segs.push(s); g.c = (g.c * (g.segs.length - 1) + s.c) / g.segs.length; } else groupes.push({ c: s.c, segs: [s] });
      }
      for (const g of groupes) {
        const L = g.segs.slice().sort((s, t) => s.a - t.a);
        for (let i = 0; i + 1 < L.length; i++) {
          const s = L[i], t = L[i + 1], gap = t.a - s.b;
          if (gap < p.gapMin || gap > p.gapMax) continue;
          // pas d'ouverture si un autre segment recouvre le trou
          if (L.some(u => u !== s && u !== t && u.a < t.a && u.b > s.b)) continue;
          const c = (s.c + t.c) / 2, ep = Math.max(s.ep, t.ep);
          out.push(horizontal ? { x1: s.b, y1: c, x2: t.a, y2: c, long: gap, ep } : { x1: c, y1: s.b, x2: c, y2: t.a, long: gap, ep });
        }
      }
    }
    // doublons
    const res = [];
    for (const o of out) if (!res.some(r => Math.abs(r.x1 - o.x1) < 4 && Math.abs(r.y1 - o.y1) < 4 && Math.abs(r.x2 - o.x2) < 4 && Math.abs(r.y2 - o.y2) < 4)) res.push(o);
    return res;
  }

  /* analyse complète.
     gray : Uint8Array (w × h) ; p : { scale (px par pt), fermeture, surfaceMin (px²), epsilon (px), seuilBiais,
       textes: [[x0,y0,x1,y1]...] px, ouvertures: bool, fermerOuvertures: bool, gapMin, gapMax, segMin, tol, epMax, rigueur } */
  function analyser(gray, w, h, p) {
    // seuil d'Otsu : classe sombre = valeurs ≤ seuil ; biais positif pour les plans pâles
    const seuil = Math.max(0, Math.min(254, (p.seuil ?? otsu(gray)) + (p.seuilBiais || 0)));
    let walls = new Uint8Array(w * h);
    for (let i = 0; i < gray.length; i++) walls[i] = gray[i] <= seuil ? 1 : 0;
    const pad = Math.max(0, Math.round(p.margeTexte || 2));
    for (const t of p.textes || []) {
      const x0 = Math.max(0, Math.floor(t[0]) - pad), y0 = Math.max(0, Math.floor(t[1]) - pad), x1 = Math.min(w, Math.ceil(t[2]) + pad), y1 = Math.min(h, Math.ceil(t[3]) + pad);
      for (let y = y0; y < y1; y++) walls.fill(0, y * w + x0, y * w + x1);
    }
    const b = Math.max(1, p.bord || 2);
    for (let y = 0; y < h; y++) { if (y < b || y >= h - b) walls.fill(1, y * w, (y + 1) * w); else { walls.fill(1, y * w, y * w + b); walls.fill(1, (y + 1) * w - b, (y + 1) * w); } }
    let ouv = [];
    if (p.ouvertures !== false) {
      ouv = ouvertures(walls, w, h, { segMin: p.segMin || 20, tol: p.tol || 4, gapMin: p.gapMin || 6, gapMax: p.gapMax || 60, epMax: p.epMax || 40 });
      if (p.fermerOuvertures !== false) for (const o of ouv) ligne(walls, w, h, o.x1, o.y1, o.x2, o.y2, Math.max(2, Math.min(o.ep, 2 + (p.rigueur || 60) / 20)));
    }
    if (p.epaissir > 0) walls = dilate(walls, w, h, 2 * p.epaissir + 1, 2 * p.epaissir + 1);
    const k = Math.max(1, p.fermeture || 7);
    const strict = Math.max(0, Math.min(1, (p.rigueur ?? 60) / 100));
    const pont = Math.max(k + 2, Math.round(k * (1.5 + strict * 3)));
    walls = close(walls, w, h, k, 1); walls = close(walls, w, h, 1, k);
    walls = close(walls, w, h, pont, 1); walls = close(walls, w, h, 1, pont);
    walls = close(walls, w, h, k, k);
    const { lab, stats } = composantes(walls, w, h, 0);
    const pieces = [];
    const aMin = p.surfaceMin || 8000;
    for (let i = 1; i < stats.length; i++) {
      const s = stats[i];
      if (s.aire < aMin) continue;
      if (s.x0 <= 0 || s.y0 <= 0 || s.x1 >= w - 1 || s.y1 >= h - 1) continue;
      if ((s.x1 - s.x0) >= w * 0.92 && (s.y1 - s.y0) >= h * 0.92) continue;
      if (s.aire >= w * h * 0.8) continue;
      let pts = contour(lab, w, h, s.id, s.debut);
      if (pts.length < 3) continue;
      pts = douglas(pts, Math.max(0.5, p.epsilon || 2));
      const A = Math.abs(aire(pts));
      if (pts.length < 3 || A < aMin * 0.5) continue;
      // vides entre les deux traits d'un mur (anneaux, couloirs de quelques centimètres) : pas des pièces
      if (s.aire / A < 0.5) continue;
      let per = 0; for (let j = 0; j < pts.length; j++) { const a = pts[j], b = pts[(j + 1) % pts.length]; per += Math.hypot(b[0] - a[0], b[1] - a[1]); }
      if (p.largeurMin && 2 * s.aire / per < p.largeurMin) continue;
      pieces.push({ contour: pts, aire: s.aire, bbox: [s.x0, s.y0, s.x1 - s.x0 + 1, s.y1 - s.y0 + 1] });
    }
    pieces.sort((a, c) => a.bbox[1] - c.bbox[1] || a.bbox[0] - c.bbox[0]);
    return { pieces, ouvertures: ouv, seuil };
  }

  const LABEL_RE = /^[A-Za-z0-9._/-]{1,24}$/;
  const LABEL_LARGE = /^[\p{L}\p{N} ._/'-]{1,40}$/u;
  /* étiquette : texte (de l'extraction PDF ou de l'OCR) dans le polygone, le plus proche du centroïde ;
     un code sans espace (ex. B12) est préféré à un libellé (ex. « Bureau 1 ») */
  function etiquette(pts, textes) {
    const c = centroide(pts);
    let best = null;
    for (const t of textes) {
      const s = String(t.texte || '').trim().replace(/\s+/g, ' ');
      const code = LABEL_RE.test(s);
      if (!code && !LABEL_LARGE.test(s)) continue;
      const mx = (t.x0 + t.x1) / 2, my = (t.y0 + t.y1) / 2;
      if (!dansPolygone(pts, mx, my)) continue;
      const d = Math.hypot(mx - c[0], my - c[1]) - (t.confiance || 100) * 0.3 + (code ? 0 : 1e6);
      if (!best || d < best[0]) best = [d, s];
    }
    return best ? best[1] : null;
  }
  /* type d'ouverture selon sa largeur réelle (m) et la présence d'un battant de porte */
  function typeOuverture(largeurM, battant, porteMax = 1.2) {
    if (battant || largeurM <= porteMax) return 'porte';
    if (largeurM <= 2.5) return 'fenetre';
    return 'baie';
  }

  return { otsu, dilate, erode, close, open, composantes, contour, douglas, aire, dansPolygone, centroide, ouvertures, analyser, etiquette, typeOuverture, LABEL_RE };
});
