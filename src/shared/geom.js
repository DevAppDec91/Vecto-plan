/* Géométrie de Vecto Plans (sans DOM : utilisée par l'interface et par les tests)
   Modèle de chemin : { sub: [ { closed, n: [ {x, y, ix, iy, ox, oy, k} ] } ] }
     - ix/iy : poignée entrante (absolue), ox/oy : poignée sortante ; absentes (undefined) = segment droit de ce côté
     - k : type de nœud 'c' angle, 's' lisse, 'y' symétrique
   Le segment i relie n[i] (poignée sortante) à n[i+1] (poignée entrante) ; si closed, le dernier relie n[last] à n[0]. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Geom = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const K = 0.5522847498;

  /* ---------- matrices [a b c d e f] ---------- */
  const I = [1, 0, 0, 1, 0, 0];
  function mul(m, n) {   // m ∘ n : n appliquée d'abord
    return [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
      m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  }
  function ap(m, x, y) { return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; }
  function inv(m) {
    const d = m[0] * m[3] - m[1] * m[2]; if (!d) return I.slice();
    return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d];
  }
  const tr = (x, y) => [1, 0, 0, 1, x, y];
  const sc = (sx, sy, cx = 0, cy = 0) => [sx, 0, 0, sy, cx - sx * cx, cy - sy * cy];
  function rot(deg, cx = 0, cy = 0) {
    const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    return [c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy];
  }
  const scaleOf = m => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;

  /* ---------- nœuds et chemins ---------- */
  const node = (x, y, k = 'c') => ({ x, y, k });
  const hasOut = n => n.ox !== undefined && n.ox !== null;
  const hasIn = n => n.ix !== undefined && n.ix !== null;
  function clonePath(p) { return { sub: p.sub.map(s => ({ closed: !!s.closed, n: s.n.map(n => Object.assign({}, n)) })) }; }

  function segCount(s) { return s.n.length < 2 ? 0 : (s.closed ? s.n.length : s.n.length - 1); }
  /* segment j d'un sous-chemin : p0, c1, c2, p3, courbe ? */
  function seg(s, j) {
    const a = s.n[j], b = s.n[(j + 1) % s.n.length];
    const curve = hasOut(a) || hasIn(b);
    return { a, b, curve, p0: [a.x, a.y], c1: hasOut(a) ? [a.ox, a.oy] : [a.x, a.y], c2: hasIn(b) ? [b.ix, b.iy] : [b.x, b.y], p3: [b.x, b.y] };
  }
  function bez(g, t) {
    const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    return [a * g.p0[0] + b * g.c1[0] + c * g.c2[0] + d * g.p3[0], a * g.p0[1] + b * g.c1[1] + c * g.c2[1] + d * g.p3[1]];
  }
  /* découpe de Casteljau : renvoie les points de contrôle des deux moitiés */
  function splitBez(g, t) {
    const l = (p, q) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    const p01 = l(g.p0, g.c1), p12 = l(g.c1, g.c2), p23 = l(g.c2, g.p3), p012 = l(p01, p12), p123 = l(p12, p23), m = l(p012, p123);
    return { left: [g.p0, p01, p012, m], right: [m, p123, p23, g.p3], m };
  }
  function flattenSeg(g, steps) {
    if (!g.curve) return [g.p0, g.p3];
    const out = []; for (let i = 0; i <= steps; i++) out.push(bez(g, i / steps)); return out;
  }
  function stepsFor(g) {
    if (!g.curve) return 1;
    const L = Math.hypot(g.c1[0] - g.p0[0], g.c1[1] - g.p0[1]) + Math.hypot(g.c2[0] - g.c1[0], g.c2[1] - g.c1[1]) + Math.hypot(g.p3[0] - g.c2[0], g.p3[1] - g.c2[1]);
    return Math.max(12, Math.min(64, Math.ceil(L / 2)));
  }
  /* polyligne d'un sous-chemin (courbes aplaties) */
  function flattenSub(s) {
    const out = []; if (!s.n.length) return out;
    out.push([s.n[0].x, s.n[0].y]);
    for (let j = 0; j < segCount(s); j++) { const g = seg(s, j); const pts = flattenSeg(g, stepsFor(g)); for (let i = 1; i < pts.length; i++) out.push(pts[i]); }
    return out;
  }

  function bbox(p) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const add = (x, y) => { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; };
    for (const s of p.sub) {
      if (s.n.length === 1) add(s.n[0].x, s.n[0].y);
      for (let j = 0; j < segCount(s); j++) {
        const g = seg(s, j);
        add(g.p0[0], g.p0[1]); add(g.p3[0], g.p3[1]);
        if (g.curve) for (let i = 1; i < 8; i++) { const q = bez(g, i / 8); add(q[0], q[1]); }
      }
    }
    return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  function transformPath(p, m) {
    for (const s of p.sub) for (const n of s.n) {
      [n.x, n.y] = ap(m, n.x, n.y);
      if (hasIn(n)) [n.ix, n.iy] = ap(m, n.ix, n.iy);
      if (hasOut(n)) [n.ox, n.oy] = ap(m, n.ox, n.oy);
    }
    return p;
  }

  /* ---------- sérialisation SVG ---------- */
  function fmt(v, prec) {
    const f = Math.pow(10, prec); let r = Math.round(v * f) / f;
    if (Object.is(r, -0)) r = 0;
    return String(r);
  }
  function pathToD(p, prec = 3) {
    const f = v => fmt(v, prec), out = [];
    for (const s of p.sub) {
      if (!s.n.length) continue;
      out.push('M' + f(s.n[0].x) + ' ' + f(s.n[0].y));
      const nseg = segCount(s);
      for (let j = 0; j < nseg; j++) {
        const g = seg(s, j);
        if (s.closed && j === nseg - 1 && !g.curve) break;   // le Z ferme le dernier segment droit
        if (g.curve) out.push('C' + f(g.c1[0]) + ' ' + f(g.c1[1]) + ' ' + f(g.c2[0]) + ' ' + f(g.c2[1]) + ' ' + f(g.p3[0]) + ' ' + f(g.p3[1]));
        else out.push('L' + f(g.p3[0]) + ' ' + f(g.p3[1]));
      }
      if (s.closed) out.push('Z');
    }
    return out.join('');
  }

  /* arc SVG → courbes de Bézier cubiques (algorithme de la recommandation SVG) */
  function arcToCubics(x1, y1, rx, ry, phi, fa, fs, x2, y2) {
    if (!rx || !ry) return [[x1, y1, x2, y2, x2, y2]];
    rx = Math.abs(rx); ry = Math.abs(ry);
    const p = phi * Math.PI / 180, cp = Math.cos(p), spp = Math.sin(p);
    const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
    const x1p = cp * dx + spp * dy, y1p = -spp * dx + cp * dy;
    let lam = x1p * x1p / (rx * rx) + y1p * y1p / (ry * ry);
    if (lam > 1) { lam = Math.sqrt(lam); rx *= lam; ry *= lam; }
    const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p, den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
    let co = Math.sqrt(Math.max(0, num / den)); if (fa === fs) co = -co;
    const cxp = co * rx * y1p / ry, cyp = -co * ry * x1p / rx;
    const cx = cp * cxp - spp * cyp + (x1 + x2) / 2, cy = spp * cxp + cp * cyp + (y1 + y2) / 2;
    const ang = (ux, uy, vx, vy) => { const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy); return a; };
    const t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
    let dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
    if (!fs && dt > 0) dt -= 2 * Math.PI; else if (fs && dt < 0) dt += 2 * Math.PI;
    const nseg = Math.ceil(Math.abs(dt) / (Math.PI / 2) - 1e-9), out = [];
    const d = dt / nseg, kk = 4 / 3 * Math.tan(d / 4);
    let t = t1;
    const pt = a => [cx + rx * Math.cos(a) * cp - ry * Math.sin(a) * spp, cy + rx * Math.cos(a) * spp + ry * Math.sin(a) * cp];
    const dv = a => [-rx * Math.sin(a) * cp - ry * Math.cos(a) * spp, -rx * Math.sin(a) * spp + ry * Math.cos(a) * cp];
    for (let i = 0; i < nseg; i++) {
      const a = t, b = t + d, pa = pt(a), pb = pt(b), da = dv(a), db = dv(b);
      out.push([pa[0] + kk * da[0], pa[1] + kk * da[1], pb[0] - kk * db[0], pb[1] - kk * db[1], pb[0], pb[1]]);
      t = b;
    }
    return out;
  }

  function pathFromD(d) {
    const p = { sub: [] };
    const toks = String(d || '').match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) || [];
    let i = 0, cmd = '', cur = null, x = 0, y = 0, sx = 0, sy = 0, lc = null, lq = null, prev = '';
    const num = () => parseFloat(toks[i++]);
    const isNum = () => i < toks.length && !/^[a-zA-Z]$/.test(toks[i]);
    const start = (nx, ny) => { cur = { closed: false, n: [node(nx, ny)] }; p.sub.push(cur); x = sx = nx; y = sy = ny; };
    const lineTo = (nx, ny) => { if (!cur) start(x, y); cur.n.push(node(nx, ny)); x = nx; y = ny; };
    const curveTo = (x1, y1, x2, y2, nx, ny) => {
      if (!cur) start(x, y);
      const a = cur.n[cur.n.length - 1]; a.ox = x1; a.oy = y1;
      const b = node(nx, ny); b.ix = x2; b.iy = y2; cur.n.push(b); x = nx; y = ny;
    };
    while (i < toks.length) {
      if (/^[a-zA-Z]$/.test(toks[i])) cmd = toks[i++];
      else if (!cmd) { i++; continue; }
      const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase();
      const ox = rel ? x : 0, oy = rel ? y : 0;
      if (C === 'Z') {
        if (cur) {
          const f = cur.n[0], l = cur.n[cur.n.length - 1];
          if (cur.n.length > 1 && Math.abs(f.x - l.x) < 1e-9 && Math.abs(f.y - l.y) < 1e-9) { if (hasIn(l)) { f.ix = l.ix; f.iy = l.iy; } cur.n.pop(); }
          cur.closed = true; x = sx; y = sy; cur = null;
        }
        prev = 'Z'; continue;
      }
      if (!isNum()) { i++; continue; }
      switch (C) {
        case 'M': { const nx = num() + ox, ny = num() + oy; start(nx, ny); cmd = rel ? 'l' : 'L'; break; }
        case 'L': lineTo(num() + ox, num() + oy); break;
        case 'H': lineTo(num() + (rel ? x : 0), y); break;
        case 'V': lineTo(x, num() + (rel ? y : 0)); break;
        case 'C': { const a = num() + ox, b = num() + oy, c = num() + ox, e = num() + oy, f = num() + ox, g = num() + oy; curveTo(a, b, c, e, f, g); lc = [c, e]; break; }
        case 'S': {
          const r1 = (prev === 'C' || prev === 'S') && lc ? [2 * x - lc[0], 2 * y - lc[1]] : [x, y];
          const c = num() + ox, e = num() + oy, f = num() + ox, g = num() + oy; curveTo(r1[0], r1[1], c, e, f, g); lc = [c, e]; break;
        }
        case 'Q': case 'T': {
          let qx, qy;
          if (C === 'Q') { qx = num() + ox; qy = num() + oy; } else if ((prev === 'Q' || prev === 'T') && lq) { qx = 2 * x - lq[0]; qy = 2 * y - lq[1]; } else { qx = x; qy = y; }
          const nx = num() + ox, ny = num() + oy;
          curveTo(x + 2 / 3 * (qx - x), y + 2 / 3 * (qy - y), nx + 2 / 3 * (qx - nx), ny + 2 / 3 * (qy - ny), nx, ny); lq = [qx, qy]; break;
        }
        case 'A': {
          const rx = num(), ry = num(), ph = num(), fa = num(), fsw = num(), nx = num() + ox, ny = num() + oy;
          for (const c of arcToCubics(x, y, rx, ry, ph, !!fa, !!fsw, nx, ny)) curveTo(c[0], c[1], c[2], c[3], c[4], c[5]);
          break;
        }
        default: i++;
      }
      prev = C;
      if (C !== 'C' && C !== 'S') lc = null;
      if (C !== 'Q' && C !== 'T') lq = null;
    }
    p.sub = p.sub.filter(s => s.n.length > 0);
    return p;
  }

  /* ---------- formes simples → chemins ---------- */
  function rectPath(x, y, w, h, rx = 0) {
    if (rx > 0) {
      rx = Math.min(rx, w / 2, h / 2); const k = rx * K;
      const n = [
        { x: x + rx, y, k: 'c', ix: x + rx - k, iy: y }, { x: x + w - rx, y, k: 'c', ox: x + w - rx + k, oy: y },
        { x: x + w, y: y + rx, k: 'c', ix: x + w, iy: y + rx - k }, { x: x + w, y: y + h - rx, k: 'c', ox: x + w, oy: y + h - rx + k },
        { x: x + w - rx, y: y + h, k: 'c', ix: x + w - rx + k, iy: y + h }, { x: x + rx, y: y + h, k: 'c', ox: x + rx - k, oy: y + h },
        { x, y: y + h - rx, k: 'c', ix: x, iy: y + h - rx + k }, { x, y: y + rx, k: 'c', ox: x, oy: y + rx - k }];
      return { sub: [{ closed: true, n }] };
    }
    return { sub: [{ closed: true, n: [node(x, y), node(x + w, y), node(x + w, y + h), node(x, y + h)] }] };
  }
  function ellipsePath(cx, cy, rx, ry) {
    const kx = rx * K, ky = ry * K;
    return { sub: [{ closed: true, n: [
      { x: cx + rx, y: cy, k: 's', ix: cx + rx, iy: cy - ky, ox: cx + rx, oy: cy + ky },
      { x: cx, y: cy + ry, k: 's', ix: cx + kx, iy: cy + ry, ox: cx - kx, oy: cy + ry },
      { x: cx - rx, y: cy, k: 's', ix: cx - rx, iy: cy + ky, ox: cx - rx, oy: cy - ky },
      { x: cx, y: cy - ry, k: 's', ix: cx - kx, iy: cy - ry, ox: cx + kx, oy: cy - ry }] }] };
  }

  /* ---------- distances et tests ---------- */
  function distSeg(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    let t = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0; t = Math.max(0, Math.min(1, t));
    const qx = ax + t * dx, qy = ay + t * dy;
    return { d: Math.hypot(px - qx, py - qy), t, x: qx, y: qy };
  }
  /* point le plus proche sur un segment (courbe comprise) : { d, t, x, y } */
  function nearestOnSeg(g, px, py) {
    if (!g.curve) return distSeg(px, py, g.p0[0], g.p0[1], g.p3[0], g.p3[1]);
    const N = stepsFor(g) * 2; let best = { d: Infinity };
    let prev = g.p0;
    for (let i = 1; i <= N; i++) {
      const q = bez(g, i / N), r = distSeg(px, py, prev[0], prev[1], q[0], q[1]);
      if (r.d < best.d) best = { d: r.d, t: (i - 1 + r.t) / N, x: r.x, y: r.y };
      prev = q;
    }
    return best;
  }
  /* segment le plus proche d'un point dans tout le chemin */
  function hitPath(p, px, py, tol) {
    let best = null;
    p.sub.forEach((s, si) => {
      for (let j = 0; j < segCount(s); j++) {
        const g = seg(s, j);
        // rejet rapide par boîte englobante des points de contrôle
        const xs = [g.p0[0], g.c1[0], g.c2[0], g.p3[0]], ys = [g.p0[1], g.c1[1], g.c2[1], g.p3[1]];
        if (px < Math.min(...xs) - tol || px > Math.max(...xs) + tol || py < Math.min(...ys) - tol || py > Math.max(...ys) + tol) continue;
        const r = nearestOnSeg(g, px, py);
        if (r.d <= tol && (!best || r.d < best.d)) best = { sub: si, seg: j, t: r.t, d: r.d, x: r.x, y: r.y };
      }
    });
    return best;
  }
  function pointInPoly(pts, x, y) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  function pointInPath(p, x, y) {   // règle pair-impair sur les sous-chemins fermés
    let c = 0; for (const s of p.sub) if (s.closed && s.n.length > 2 && pointInPoly(flattenSub(s), x, y)) c++;
    return c % 2 === 1;
  }
  function polyArea(pts) { let a = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] + pts[i][0]) * (pts[j][1] - pts[i][1]); return Math.abs(a / 2); }
  function pathArea(p) { let a = 0; for (const s of p.sub) if (s.closed) a += polyArea(flattenSub(s)); return a; }
  function pathLength(p) {
    let L = 0;
    for (const s of p.sub) { const f = flattenSub(s); for (let i = 1; i < f.length; i++) L += Math.hypot(f[i][0] - f[i - 1][0], f[i][1] - f[i - 1][1]); if (s.closed && f.length > 1) L += Math.hypot(f[0][0] - f[f.length - 1][0], f[0][1] - f[f.length - 1][1]); }
    return L;
  }

  /* ---------- édition de nœuds (façon Inkscape) ---------- */
  /* insère un nœud dans le segment j au paramètre t en conservant la forme */
  function insertNode(s, j, t = 0.5) {
    const g = seg(s, j), a = g.a, b = g.b;
    let nn;
    if (g.curve) {
      const sp = splitBez(g, t);
      a.ox = sp.left[1][0]; a.oy = sp.left[1][1];
      nn = { x: sp.m[0], y: sp.m[1], k: 's', ix: sp.left[2][0], iy: sp.left[2][1], ox: sp.right[1][0], oy: sp.right[1][1] };
      b.ix = sp.right[2][0]; b.iy = sp.right[2][1];
    } else nn = node(g.p0[0] + (g.p3[0] - g.p0[0]) * t, g.p0[1] + (g.p3[1] - g.p0[1]) * t);
    s.n.splice(j + 1, 0, nn);
    return j + 1;
  }
  /* segment → courbe (poignées au tiers) ou → droite */
  function segToCurve(s, j) {
    const g = seg(s, j); if (g.curve) return;
    g.a.ox = g.p0[0] + (g.p3[0] - g.p0[0]) / 3; g.a.oy = g.p0[1] + (g.p3[1] - g.p0[1]) / 3;
    g.b.ix = g.p0[0] + 2 * (g.p3[0] - g.p0[0]) / 3; g.b.iy = g.p0[1] + 2 * (g.p3[1] - g.p0[1]) / 3;
  }
  function segToLine(s, j) { const g = seg(s, j); delete g.a.ox; delete g.a.oy; delete g.b.ix; delete g.b.iy; }
  /* déformation d'un segment en le tirant au paramètre t (comme le glisser d'Inkscape) */
  function bendSeg(s, j, t, dx, dy) {
    segToCurve(s, j);
    const g = seg(s, j);
    t = Math.max(0.05, Math.min(0.95, t));
    const u = 1 - t, w1 = 3 * u * u * t, w2 = 3 * u * t * t;
    // répartition comme Inkscape : le point saisi suit le pointeur
    let f1, f2;
    if (t <= 1 / 6) { f1 = 1 / w1; f2 = 0; } else if (t >= 5 / 6) { f1 = 0; f2 = 1 / w2; } else { const wt = (t - 1 / 6) * 1.5; f1 = (1 - wt) / w1; f2 = wt / w2; }
    g.a.ox += dx * f1; g.a.oy += dy * f1;
    g.b.ix += dx * f2; g.b.iy += dy * f2;
  }
  function deleteNodes(s, idxs) {
    const set = new Set(idxs);
    s.n = s.n.filter((n, i) => !set.has(i));
    if (s.closed && s.n.length < 3) s.closed = s.n.length >= 3;
  }
  /* rend un nœud lisse : poignées alignées */
  function setNodeType(s, i, k) {
    const n = s.n[i]; n.k = k;
    if (k === 'c') return;
    const L = s.n.length, prev = s.n[(i - 1 + L) % L], next = s.n[(i + 1) % L];
    const hasPrev = s.closed || i > 0, hasNext = s.closed || i < L - 1;
    let vx, vy;
    if (hasPrev && hasNext) { vx = next.x - prev.x; vy = next.y - prev.y; } else if (hasNext) { vx = next.x - n.x; vy = next.y - n.y; } else { vx = n.x - prev.x; vy = n.y - prev.y; }
    const vl = Math.hypot(vx, vy) || 1; vx /= vl; vy /= vl;
    let li = hasIn(n) ? Math.hypot(n.ix - n.x, n.iy - n.y) : (hasPrev ? Math.hypot(prev.x - n.x, prev.y - n.y) / 3 : 0);
    let lo = hasOut(n) ? Math.hypot(n.ox - n.x, n.oy - n.y) : (hasNext ? Math.hypot(next.x - n.x, next.y - n.y) / 3 : 0);
    if (k === 'y') li = lo = (li + lo) / 2;
    if (hasPrev) { n.ix = n.x - vx * li; n.iy = n.y - vy * li; }
    if (hasNext) { n.ox = n.x + vx * lo; n.oy = n.y + vy * lo; }
  }
  /* déplacement d'une poignée en respectant le type du nœud */
  function moveHandle(n, which, x, y) {
    if (which === 'i') { n.ix = x; n.iy = y; } else { n.ox = x; n.oy = y; }
    if (n.k === 'c') return;
    const ox = which === 'i' ? 'ox' : 'ix', oy = which === 'i' ? 'oy' : 'iy';
    if (n[ox] === undefined) return;
    const vx = n.x - x, vy = n.y - y, vl = Math.hypot(vx, vy) || 1;
    const L = n.k === 'y' ? vl : Math.hypot(n[ox] - n.x, n[oy] - n.y);
    n[ox] = n.x + vx / vl * L; n[oy] = n.y + vy / vl * L;
  }
  function moveNode(n, dx, dy) {
    n.x += dx; n.y += dy;
    if (hasIn(n)) { n.ix += dx; n.iy += dy; }
    if (hasOut(n)) { n.ox += dx; n.oy += dy; }
  }
  /* coupe un sous-chemin au nœud i : renvoie la liste des sous-chemins obtenus */
  function breakAt(s, i) {
    if (s.closed) {
      const n = s.n.slice(i).concat(s.n.slice(0, i + 1).map(o => Object.assign({}, o)));
      const first = n[0], last = n[n.length - 1]; delete first.ix; delete first.iy; delete last.ox; delete last.oy;
      return [{ closed: false, n }];
    }
    if (i === 0 || i === s.n.length - 1) return [s];
    const a = s.n.slice(0, i + 1), b = s.n.slice(i).map(o => Object.assign({}, o));
    delete a[a.length - 1].ox; delete a[a.length - 1].oy; delete b[0].ix; delete b[0].iy;
    return [{ closed: false, n: a }, { closed: false, n: b }];
  }
  function reverseSub(s) {
    s.n.reverse();
    for (const n of s.n) { const ix = n.ix, iy = n.iy; n.ix = n.ox; n.iy = n.oy; n.ox = ix; n.oy = iy; if (n.ix === undefined) { delete n.ix; delete n.iy; } if (n.ox === undefined) { delete n.ox; delete n.oy; } }
    return s;
  }

  /* ---------- allègement ---------- */
  function roundPath(p, prec) {
    const f = Math.pow(10, prec), r = v => Math.round(v * f) / f;
    for (const s of p.sub) for (const n of s.n) {
      n.x = r(n.x); n.y = r(n.y);
      if (hasIn(n)) { n.ix = r(n.ix); n.iy = r(n.iy); if (n.ix === n.x && n.iy === n.y) { delete n.ix; delete n.iy; } }
      if (hasOut(n)) { n.ox = r(n.ox); n.oy = r(n.oy); if (n.ox === n.x && n.oy === n.y) { delete n.ox; delete n.oy; } }
    }
    return p;
  }
  const isPoly = s => s.n.every(n => !hasIn(n) && !hasOut(n));
  /* Douglas-Peucker sur une polyligne */
  function dp(pts, tol) {
    if (pts.length < 3) return pts;
    const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
    const stack = [[0, pts.length - 1]];
    while (stack.length) {
      const [a, b] = stack.pop(); let md = -1, mi = -1;
      for (let i = a + 1; i < b; i++) { const d = distSeg(pts[i].x, pts[i].y, pts[a].x, pts[a].y, pts[b].x, pts[b].y).d; if (d > md) { md = d; mi = i; } }
      if (md > tol) { keep[mi] = 1; stack.push([a, mi], [mi, b]); }
    }
    return pts.filter((p, i) => keep[i]);
  }
  /* suppression des points doubles, fusion des segments alignés, simplification */
  function simplifySub(s, tol) {
    // points doubles (consécutifs)
    const n = [];
    for (const o of s.n) { const l = n[n.length - 1]; if (l && Math.abs(l.x - o.x) < 1e-6 && Math.abs(l.y - o.y) < 1e-6 && !hasIn(o) && !hasOut(l)) { if (hasOut(o)) { l.ox = o.ox; l.oy = o.oy; } continue; } n.push(o); }
    if (s.closed && n.length > 1) { const f = n[0], l = n[n.length - 1]; if (Math.abs(f.x - l.x) < 1e-6 && Math.abs(f.y - l.y) < 1e-6 && !hasOut(l) && !hasIn(f)) n.pop(); }
    s.n = n;
    if (!isPoly(s) || tol <= 0 || s.n.length < 3) return s;
    if (s.closed) { const pts = dp(s.n.concat([s.n[0]]), tol); pts.pop(); if (pts.length >= 3) s.n = pts; }
    else s.n = dp(s.n, tol);
    return s;
  }
  function subLen(s) { let L = 0; for (let j = 0; j < segCount(s); j++) { const g = seg(s, j); L += Math.hypot(g.p3[0] - g.p0[0], g.p3[1] - g.p0[1]) + (g.curve ? Math.hypot(g.c1[0] - g.p0[0], g.c1[1] - g.p0[1]) : 0); } return L; }
  /* clé d'identité d'un sous-chemin (même tracé dans un sens ou l'autre) */
  function subKey(s, prec) {
    const f = v => fmt(v, prec);
    const enc = arr => arr.map(n => f(n.x) + ',' + f(n.y) + (hasIn(n) ? 'i' + f(n.ix) + ',' + f(n.iy) : '') + (hasOut(n) ? 'o' + f(n.ox) + ',' + f(n.oy) : '')).join(' ');
    const a = enc(s.n), b = enc(reverseSub({ closed: s.closed, n: s.n.map(o => Object.assign({}, o)) }).n);
    return (s.closed ? 'Z' : '') + (a < b ? a : b);
  }

  /* chaînage : relie bout à bout les sous-chemins ouverts dont les extrémités se touchent (exports DAO : un trait par segment) */
  function joinSubs(subs, eps) {
    const open = [], out = [];
    for (const s of subs) (s.closed || s.n.length < 2 ? out : open).push(s);
    const key = (x, y) => Math.round(x / eps) + ':' + Math.round(y / eps);
    const ends = new Map();   // clé → liste de {i, fin}
    const addEnd = (k, v) => { let l = ends.get(k); if (!l) ends.set(k, l = []); l.push(v); };
    open.forEach((s, i) => { const a = s.n[0], b = s.n[s.n.length - 1]; addEnd(key(a.x, a.y), { i, fin: 0 }); addEnd(key(b.x, b.y), { i, fin: 1 }); });
    const used = new Uint8Array(open.length);
    const takeAt = (x, y, self) => {
      const l = ends.get(key(x, y)); if (!l) return null;
      for (const e of l) if (!used[e.i] && e.i !== self) return e;
      return null;
    };
    // on démarre de préférence aux extrémités « libres » (degré 1) pour obtenir des chaînes longues
    const order = open.map((s, i) => i).sort((p, q) => {
      const deg = i => { const s = open[i], a = s.n[0]; return (ends.get(key(a.x, a.y)) || []).length; };
      return deg(p) - deg(q);
    });
    for (const i0 of order) {
      if (used[i0]) continue;
      used[i0] = 1;
      const chain = { closed: false, n: open[i0].n.map(o => Object.assign({}, o)) };
      for (let dir = 0; dir < 2; dir++) {
        for (;;) {
          const t = chain.n[chain.n.length - 1];
          const e = takeAt(t.x, t.y, -1); if (!e) break;
          used[e.i] = 1;
          let add = open[e.i].n.map(o => Object.assign({}, o));
          if (e.fin === 1) add = reverseSub({ n: add }).n;
          if (hasOut(add[0])) { t.ox = add[0].ox; t.oy = add[0].oy; }
          chain.n.push(...add.slice(1));
        }
        reverseSub(chain);
      }
      const f = chain.n[0], l = chain.n[chain.n.length - 1];
      if (chain.n.length > 2 && Math.hypot(f.x - l.x, f.y - l.y) <= eps) {
        if (hasIn(l)) { f.ix = l.ix; f.iy = l.iy; }
        chain.n.pop(); chain.closed = true;
      }
      out.push(chain);
    }
    return out;
  }

  /* direction sortante à une extrémité d'un sous-chemin ouvert (fin 0 = début, 1 = fin) */
  function endDir(s, fin) {
    const L = s.n.length, a = fin ? s.n[L - 1] : s.n[0];
    let bx, by;
    if (fin) { if (hasIn(a)) { bx = a.ix; by = a.iy; } else { bx = s.n[L - 2].x; by = s.n[L - 2].y; } }
    else { if (hasOut(a)) { bx = a.ox; by = a.oy; } else { bx = s.n[1].x; by = s.n[1].y; } }
    const vx = a.x - bx, vy = a.y - by, l = Math.hypot(vx, vy) || 1;
    return [vx / l, vy / l];
  }
  /* Fermeture automatique des ouvertures (portes, fenêtres) :
     on cherche les paires de nœuds A, B (extrémités libres ou angles) distants de moins de tol tels que le trait AB
     prolonge un trait qui arrive en A et un trait qui arrive en B : c'est une interruption dans l'alignement d'un mur.
     Les jonctions de travers (épaisseur de mur) et les nœuds pris au milieu d'une ligne droite sont écartés.
     Les paires sont retenues de la plus proche à la plus éloignée, chaque nœud une seule fois.
     Sans align, seules les extrémités libres sont reliées, sans contrainte de direction.
     Renvoie { closures: [[x1,y1,x2,y2]], fermes: sous-chemins fermés (extrémités presque confondues ou reliées entre elles) } */
  function closeGaps(subs, { tol, align = true, cosMin = 0.94, minGap = 0, fermerFormes = true } = {}) {
    const res = { closures: [], fermes: 0 };
    const pts = [];        // { si, ni, x, y, dirs: [[dx,dy]], bout }
    const unit = (x, y) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
    subs.forEach((s, si) => {
      const L = s.n.length; if (L < 2) return;
      if (!s.closed) {
        const a = s.n[0], b = s.n[L - 1], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (L > 2 && d <= Math.max(minGap, tol * 0.1) && subLen(s) > 3 * d) { s.closed = true; res.fermes++; if (d > minGap) res.closures.push([b.x, b.y, a.x, a.y]); }
      }
      for (let i = 0; i < L; i++) {
        const n = s.n[i], bout = !s.closed && (i === 0 || i === L - 1);
        if (!align && !bout) continue;
        const dirs = [];
        const hasPrev = s.closed || i > 0, hasNext = s.closed || i < L - 1;
        const prev = s.n[(i - 1 + L) % L], next = s.n[(i + 1) % L];
        // direction d'arrivée sur le nœud par chaque segment voisin (tangente si courbe)
        const dPrev = hasPrev ? unit(n.x - (hasIn(n) ? n.ix : (hasOut(prev) ? prev.ox : prev.x)), n.y - (hasIn(n) ? n.iy : (hasOut(prev) ? prev.oy : prev.y))) : null;
        const dNext = hasNext ? unit(n.x - (hasOut(n) ? n.ox : (hasIn(next) ? next.ix : next.x)), n.y - (hasOut(n) ? n.oy : (hasIn(next) ? next.iy : next.y))) : null;
        // nœud au milieu d'une ligne droite : le prolongement est déjà tracé
        const droit = dPrev && dNext && (dPrev[0] * dNext[0] + dPrev[1] * dNext[1]) < -0.995;
        if (droit) continue;
        if (dPrev) dirs.push(dPrev);
        if (dNext) dirs.push(dNext);
        pts.push({ si, i, x: n.x, y: n.y, dirs, bout });
      }
    });
    const cell = Math.max(tol, 1e-6), grid = new Map();
    pts.forEach((p, k) => { const g = Math.floor(p.x / cell) + ':' + Math.floor(p.y / cell); let l = grid.get(g); if (!l) grid.set(g, l = []); l.push(k); });
    const cands = [];
    pts.forEach((e, k) => {
      if (!e.bout && !align) return;
      const cx = Math.floor(e.x / cell), cy = Math.floor(e.y / cell);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        for (const m of grid.get((cx + dx) + ':' + (cy + dy)) || []) {
          if (m <= k) continue; const f = pts[m];
          if (!align && (!f.bout || f.si === e.si)) continue;
          if (f.si === e.si && Math.abs(f.i - e.i) === 1) continue;   // voisins directs
          const d = Math.hypot(f.x - e.x, f.y - e.y);
          if (d > tol || d <= minGap) continue;
          let score = d;
          if (align) {
            const ux = (f.x - e.x) / d, uy = (f.y - e.y) / d;
            const c1 = Math.max(...e.dirs.map(v => v[0] * ux + v[1] * uy)), c2 = Math.max(...f.dirs.map(v => -(v[0] * ux + v[1] * uy)));
            if (c1 < cosMin || c2 < cosMin) continue;
            if (!e.bout && !f.bout && (c1 < 0.995 || c2 < 0.995)) continue;   // deux angles : alignement strict
            score = d * (3 - c1 - c2) * (e.bout || f.bout ? 1 : 1.05);
          }
          cands.push({ k, m, d, score });
        }
      }
    });
    cands.sort((p, q) => p.score - q.score);
    const used = new Uint8Array(pts.length);
    for (const c of cands) {
      if (used[c.k] || used[c.m]) continue;
      used[c.k] = used[c.m] = 1;
      const e = pts[c.k], f = pts[c.m];
      res.closures.push([e.x, e.y, f.x, f.y]);
      const s = subs[e.si];
      if (fermerFormes && e.si === f.si && !s.closed && e.bout && f.bout) { s.closed = true; res.fermes++; }
    }
    return res;
  }

  /* reconnaissance des battants de porte : sous-chemin contenant un arc d'environ 90° de rayon raisonnable */
  function isDoorArc(s, rMin, rMax) {
    for (let j = 0; j < segCount(s); j++) {
      const g = seg(s, j); if (!g.curve) continue;
      const chord = Math.hypot(g.p3[0] - g.p0[0], g.p3[1] - g.p0[1]);
      const r = chord / Math.SQRT2;                         // quart de cercle
      const mid = bez(g, 0.5), mc = [(g.p0[0] + g.p3[0]) / 2, (g.p0[1] + g.p3[1]) / 2];
      const sag = Math.hypot(mid[0] - mc[0], mid[1] - mc[1]);
      const sagQuart = r * (1 - Math.SQRT1_2);              // flèche d'un arc de 90°
      if (r >= rMin && r <= rMax && Math.abs(sag - sagQuart) < 0.35 * sagQuart) return true;
    }
    return false;
  }

  /* ---------- crayon : tracé à main levée lissé ---------- */
  /* pts : [[x,y]…] ; tol : finesse (plus petit = plus de détails) ; renvoie un sous-chemin de nœuds lisses */
  function lisserTrace(pts, tol, fermer = false) {
    const p = [];
    for (const q of pts) { const l = p[p.length - 1]; if (!l || Math.hypot(q[0] - l.x, q[1] - l.y) > 1e-6) p.push({ x: q[0], y: q[1] }); }
    if (p.length < 2) return null;
    let n = dp(p, Math.max(0, tol));
    if (fermer && n.length > 2) { const a = n[0], b = n[n.length - 1]; if (Math.hypot(a.x - b.x, a.y - b.y) < 1e-6) n.pop(); }
    n = n.map(o => ({ x: o.x, y: o.y, k: 's' }));
    const L = n.length;
    if (L === 2) return { closed: false, n: n.map(o => ({ x: o.x, y: o.y, k: 'c' })) };
    // Catmull-Rom → Bézier
    for (let i = 0; i < L; i++) {
      const has = j => fermer || (j >= 0 && j < L);
      const P = j => n[(j + L) % L];
      const a = has(i - 1) ? P(i - 1) : n[i], b = has(i + 1) ? P(i + 1) : n[i];
      const tx = (b.x - a.x) / 6, ty = (b.y - a.y) / 6;
      if (fermer || i > 0) { n[i].ix = n[i].x - tx; n[i].iy = n[i].y - ty; }
      if (fermer || i < L - 1) { n[i].ox = n[i].x + tx; n[i].oy = n[i].y + ty; }
    }
    return { closed: !!fermer, n };
  }

  /* ---------- gomme : efface la partie d'un chemin située dans un disque ---------- */
  function sousBez(g, t0, t1) {   // morceau [t0, t1] d'un segment
    if (!g.curve) {
      const P = t => [g.p0[0] + (g.p3[0] - g.p0[0]) * t, g.p0[1] + (g.p3[1] - g.p0[1]) * t];
      const a = P(t0), b = P(t1); return { p0: a, c1: a, c2: b, p3: b, curve: false };
    }
    let c = g;
    if (t1 < 1) { const sp = splitBez(c, t1); c = { p0: sp.left[0], c1: sp.left[1], c2: sp.left[2], p3: sp.left[3], curve: true }; }
    if (t0 > 0) { const sp = splitBez(c, t0 / t1); c = { p0: sp.right[0], c1: sp.right[1], c2: sp.right[2], p3: sp.right[3], curve: true }; }
    return c;
  }
  /* intervalles de t conservés (hors du disque) pour un segment */
  function horsDisque(g, cx, cy, r) {
    const dedans = t => { const q = bez(g, t); return (q[0] - cx) * (q[0] - cx) + (q[1] - cy) * (q[1] - cy) < r * r; };
    const N = g.curve ? 32 : 1, cuts = [];
    if (!g.curve) {
      const dx = g.p3[0] - g.p0[0], dy = g.p3[1] - g.p0[1], fx = g.p0[0] - cx, fy = g.p0[1] - cy;
      const A = dx * dx + dy * dy, B = 2 * (fx * dx + fy * dy), C = fx * fx + fy * fy - r * r;
      if (A < 1e-12) return C < 0 ? [] : [[0, 1]];
      const D = B * B - 4 * A * C;
      if (D <= 0) return [[0, 1]];
      const s = Math.sqrt(D), t1 = (-B - s) / (2 * A), t2 = (-B + s) / (2 * A);
      if (t2 <= 0 || t1 >= 1) return [[0, 1]];
      const out = []; if (t1 > 0) out.push([0, t1]); if (t2 < 1) out.push([t2, 1]); return out;
    }
    let prev = dedans(0);
    for (let i = 1; i <= N; i++) {
      const t = i / N, cur = dedans(t);
      if (cur !== prev) { let a = (i - 1) / N, b = t; for (let k = 0; k < 14; k++) { const m = (a + b) / 2; if (dedans(m) === prev) a = m; else b = m; } cuts.push((a + b) / 2); }
      prev = cur;
    }
    const out = []; let start = dedans(0) ? null : 0;
    for (const c of cuts) { if (start === null) start = c; else { out.push([start, c]); start = null; } }
    if (start !== null) out.push([start, 1]);
    return out;
  }
  /* renvoie { path, change } ; les morceaux restants deviennent des sous-chemins ouverts */
  function effacerDisque(p, cx, cy, r) {
    const b = bbox(p);
    if (!b || cx + r < b.x || cx - r > b.x + b.w || cy + r < b.y || cy - r > b.y + b.h) return { path: p, change: false };
    let change = false;
    const out = [];
    for (const s of p.sub) {
      const nseg = segCount(s);
      if (!nseg) { const n0 = s.n[0]; if (n0 && Math.hypot(n0.x - cx, n0.y - cy) >= r) out.push(s); else change = true; continue; }
      const pieces = [];   // [{ seg j, t0, t1, g }]
      let touche = false;
      for (let j = 0; j < nseg; j++) {
        const g = seg(s, j);
        const iv = horsDisque(g, cx, cy, r);
        if (!(iv.length === 1 && iv[0][0] === 0 && iv[0][1] === 1)) touche = true;
        for (const [t0, t1] of iv) if (t1 - t0 > 1e-6) pieces.push({ j, t0, t1, g: sousBez(g, t0, t1) });
      }
      if (!touche) { out.push(s); continue; }
      change = true;
      // assemblage des morceaux contigus
      const chaines = [];
      for (const pc of pieces) {
        const last = chaines[chaines.length - 1], lp = last && last[last.length - 1];
        if (lp && lp.t1 === 1 && pc.t0 === 0 && pc.j === lp.j + 1) last.push(pc); else chaines.push([pc]);
      }
      if (s.closed && chaines.length > 1) {
        const f = chaines[0][0], l = chaines[chaines.length - 1], ll = l[l.length - 1];
        if (f.j === 0 && f.t0 === 0 && ll.j === nseg - 1 && ll.t1 === 1) { chaines[0] = l.concat(chaines[0]); chaines.pop(); }
      }
      for (const ch of chaines) {
        const n = [];
        ch.forEach((pc, i) => {
          const g = pc.g;
          if (i === 0) n.push(node(g.p0[0], g.p0[1]));
          const a = n[n.length - 1];
          if (g.curve) { a.ox = g.c1[0]; a.oy = g.c1[1]; }
          const e = node(g.p3[0], g.p3[1]); if (g.curve) { e.ix = g.c2[0]; e.iy = g.c2[1]; }
          n.push(e);
        });
        if (n.length > 1 && subLen({ closed: false, n }) > r * 0.05) out.push({ closed: false, n });
      }
    }
    return { path: { sub: out }, change };
  }

  return {
    I, mul, ap, inv, tr, sc, rot, scaleOf, K,
    node, hasIn, hasOut, clonePath, segCount, seg, bez, splitBez, flattenSub, bbox, transformPath,
    pathToD, pathFromD, arcToCubics, fmt, rectPath, ellipsePath,
    distSeg, nearestOnSeg, hitPath, pointInPoly, pointInPath, polyArea, pathArea, pathLength,
    insertNode, segToCurve, segToLine, bendSeg, deleteNodes, setNodeType, moveHandle, moveNode, breakAt, reverseSub,
    roundPath, simplifySub, subLen, subKey, isPoly, joinSubs, closeGaps, endDir, isDoorArc, lisserTrace, effacerDisque, horsDisque
  };
});
