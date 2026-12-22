/* DXF : lecture (LINE, LWPOLYLINE, POLYLINE, CIRCLE, ARC, ELLIPSE, SPLINE, TEXT, MTEXT, INSERT de blocs),
   conversion en objets Vecto Plans ou en SVG (calque fichier), et écriture d'un DXF R12 du plan
   (calques, polylignes, cercles, textes ; coordonnées en millimètres réels, axe Y vers le haut). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./geom'), require('./points'));
  else root.Dxf = factory(root.Geom, root.Points);
})(typeof self !== 'undefined' ? self : this, function (G, Pts) {
  'use strict';
  const MM = 72 / 25.4;
  const ACI = { 1: '#ff0000', 2: '#ffff00', 3: '#00ff00', 4: '#00ffff', 5: '#0000ff', 6: '#ff00ff', 7: '#000000', 8: '#808080', 9: '#c0c0c0' };

  /* ---------------------------------------------------------------- lecture */
  function paires(texte) {
    const L = String(texte).split(/\r\n|\r|\n/), out = [];
    for (let i = 0; i + 1 < L.length; i += 2) out.push([parseInt(L[i].trim(), 10), L[i + 1]]);
    return out;
  }
  function parse(texte) {
    const P = paires(texte);
    const blocs = {}, entites = [], calques = {};
    let section = null, i = 0, blocCourant = null;
    const lireEntite = () => {
      const type = P[i][1].trim(); i++;
      const e = { type, calque: '0', v: [] };
      let vtx = null;
      while (i < P.length && P[i][0] !== 0) {
        const [c, raw] = P[i], v = raw.trim(), n = parseFloat(v);
        switch (c) {
          case 8: e.calque = v; break;
          case 62: e.couleur = parseInt(v, 10); break;
          case 2: e.nom = v; break;
          case 1: e.texte = (e.texte || '') + raw.replace(/\\P/g, '\n').replace(/\{\\[^;]*;|\}/g, ''); break;
          case 3: e.texte = (e.texte || '') + raw; break;
          case 10: if (type === 'LWPOLYLINE' || type === 'SPLINE') { vtx = { x: n, y: 0 }; e.v.push(vtx); } else e.x = n; break;
          case 20: if ((type === 'LWPOLYLINE' || type === 'SPLINE') && vtx) vtx.y = n; else e.y = n; break;
          case 11: e.x2 = n; break; case 21: e.y2 = n; break;
          case 40: if (type === 'SPLINE') break; e.r = n; e.h = n; break;
          case 41: e.ratioOuSx = n; break; case 42: if (type === 'LWPOLYLINE' && vtx) vtx.b = n; else e.sy = n; break;
          case 50: e.a1 = n; e.rot = n; break; case 51: e.a2 = n; break;
          case 70: e.flags = parseInt(v, 10); break;
          case 72: e.halign = parseInt(v, 10); break;
        }
        i++;
      }
      if (type === 'POLYLINE') {
        // sommets VERTEX jusqu'à SEQEND
        while (i < P.length && P[i][0] === 0 && P[i][1].trim() === 'VERTEX') {
          i++; const vv = { x: 0, y: 0 };
          while (i < P.length && P[i][0] !== 0) { const [c, raw] = P[i], n = parseFloat(raw); if (c === 10) vv.x = n; else if (c === 20) vv.y = n; else if (c === 42) vv.b = n; i++; }
          e.v.push(vv);
        }
        if (i < P.length && P[i][1].trim() === 'SEQEND') { i++; while (i < P.length && P[i][0] !== 0) i++; }
      }
      return e;
    };
    while (i < P.length) {
      const [c, v0] = P[i], v = String(v0).trim();
      if (c === 0 && v === 'SECTION') { section = P[i + 1] ? P[i + 1][1].trim() : null; i += 2; continue; }
      if (c === 0 && v === 'ENDSEC') { section = null; i++; continue; }
      if (c === 0 && v === 'EOF') break;
      if (section === 'TABLES' && c === 0 && v === 'LAYER') {
        i++; const l = {};
        while (i < P.length && P[i][0] !== 0) { if (P[i][0] === 2) l.nom = P[i][1].trim(); if (P[i][0] === 62) l.couleur = Math.abs(parseInt(P[i][1], 10)); i++; }
        if (l.nom) calques[l.nom] = l; continue;
      }
      if (section === 'BLOCKS' && c === 0 && v === 'BLOCK') {
        i++; const b = { nom: '', x: 0, y: 0, ent: [] };
        while (i < P.length && P[i][0] !== 0) { if (P[i][0] === 2) b.nom = P[i][1].trim(); if (P[i][0] === 10) b.x = parseFloat(P[i][1]); if (P[i][0] === 20) b.y = parseFloat(P[i][1]); i++; }
        blocCourant = b; blocs[b.nom] = b; continue;
      }
      if (section === 'BLOCKS' && c === 0 && v === 'ENDBLK') { blocCourant = null; i++; while (i < P.length && P[i][0] !== 0) i++; continue; }
      if ((section === 'ENTITIES' || (section === 'BLOCKS' && blocCourant)) && c === 0) {
        const e = lireEntite();
        (section === 'ENTITIES' ? entites : blocCourant.ent).push(e);
        continue;
      }
      i++;
    }
    return { entites, blocs, calques };
  }

  /* entités → chemins (repère DXF, Y vers le haut) ; les INSERT sont développés */
  function arcPts(cx, cy, r, a1, a2) {
    let d = a2 - a1; while (d <= 0) d += 360;
    const n = Math.max(4, Math.ceil(d / 10)), pts = [];
    for (let k = 0; k <= n; k++) { const a = (a1 + d * k / n) * Math.PI / 180; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
    return pts;
  }
  function bulgePts(a, b, bulge) {
    if (!bulge) return [[b.x, b.y]];
    const ang = 4 * Math.atan(bulge), d = Math.hypot(b.x - a.x, b.y - a.y); if (d < 1e-12) return [[b.x, b.y]];
    const r = d / (2 * Math.sin(ang / 2)), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, h = r * Math.cos(ang / 2);
    const nx = -(b.y - a.y) / d, ny = (b.x - a.x) / d, cx = mx + nx * h, cy = my + ny * h;
    const a1 = Math.atan2(a.y - cy, a.x - cx), n = Math.max(2, Math.ceil(Math.abs(ang) / (Math.PI / 18))), out = [];
    for (let k = 1; k <= n; k++) { const t = a1 + ang * k / n; out.push([cx + Math.abs(r) * Math.cos(t), cy + Math.abs(r) * Math.sin(t)]); }
    return out;
  }
  function geometries(dxf) {
    const out = [];   // { calque, couleur, pts:[[x,y]], ferme } | { calque, texte, x, y, h, rot }
    const appliquer = (m, x, y) => G.ap(m, x, y);
    const visiter = (ents, m, prof) => {
      for (const e of ents) {
        const col = e.couleur && e.couleur !== 256 ? ACI[Math.abs(e.couleur)] : (dxf.calques[e.calque] && ACI[dxf.calques[e.calque].couleur]) || '#000000';
        const push = (pts, ferme) => { if (pts.length > 1) out.push({ calque: e.calque, couleur: col, pts: pts.map(p => appliquer(m, p[0], p[1])), ferme }); };
        switch (e.type) {
          case 'LINE': push([[e.x, e.y], [e.x2, e.y2]], false); break;
          case 'LWPOLYLINE': case 'POLYLINE': {
            if (!e.v.length) break;
            const ferme = !!(e.flags & 1), pts = [[e.v[0].x, e.v[0].y]];
            for (let k = 1; k < e.v.length; k++) pts.push(...bulgePts(e.v[k - 1], e.v[k], e.v[k - 1].b));
            if (ferme && e.v.length > 1) pts.push(...bulgePts(e.v[e.v.length - 1], e.v[0], e.v[e.v.length - 1].b).slice(0, -1));
            push(pts, ferme); break;
          }
          case 'CIRCLE': push(arcPts(e.x, e.y, e.r, 0, 360).slice(0, -1), true); break;
          case 'ARC': push(arcPts(e.x, e.y, e.r, e.a1 || 0, e.a2 || 360), false); break;
          case 'ELLIPSE': {
            const mx = e.x2 || 0, my = e.y2 || 0, ra = Math.hypot(mx, my), rb = ra * (e.ratioOuSx || 1), rot = Math.atan2(my, mx);
            const pts = []; for (let k = 0; k < 48; k++) { const t = 2 * Math.PI * k / 48, x = ra * Math.cos(t), y = rb * Math.sin(t); pts.push([e.x + x * Math.cos(rot) - y * Math.sin(rot), e.y + x * Math.sin(rot) + y * Math.cos(rot)]); }
            push(pts, true); break;
          }
          case 'SPLINE': push(e.v.map(p => [p.x, p.y]), !!(e.flags & 1)); break;
          case 'TEXT': case 'MTEXT': case 'ATTRIB': {
            if (!e.texte) break;
            const p = appliquer(m, e.x || 0, e.y || 0), s = G.scaleOf(m);
            out.push({ calque: e.calque, couleur: col, texte: e.texte.replace(/%%[cdp]/gi, c => ({ '%%c': 'Ø', '%%d': '°', '%%p': '±' })[c.toLowerCase()] || ''), x: p[0], y: p[1], h: (e.h || 2.5) * s, rot: (e.rot || 0) + Math.atan2(m[1], m[0]) * 180 / Math.PI });
            break;
          }
          case 'INSERT': {
            const b = dxf.blocs[e.nom]; if (!b || prof > 8) break;
            const sx = e.ratioOuSx || 1, sy = e.sy || sx;
            const mi = G.mul(m, G.mul(G.tr(e.x || 0, e.y || 0), G.mul(G.rot(e.rot || 0), G.mul([sx, 0, 0, sy, 0, 0], G.tr(-b.x, -b.y)))));
            visiter(b.ent, mi, prof + 1); break;
          }
        }
      }
    };
    visiter(dxf.entites, G.I, 0);
    return out;
  }
  function etendue(geo) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const g of geo) { const pts = g.pts || [[g.x, g.y]]; for (const [x, y] of pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
    if (x0 === Infinity) return { x0: 0, y0: 0, x1: 1, y1: 1 };
    return { x0, y0, x1, y1 };
  }
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  /* aperçu SVG d'un DXF (calque fichier) : Y retourné, cadré sur l'étendue */
  function versSvg(texte) {
    const geo = geometries(parse(texte)), e = etendue(geo), W = Math.max(1e-6, e.x1 - e.x0), H = Math.max(1e-6, e.y1 - e.y0), sw = Math.max(W, H) / 1500;
    const y = v => e.y1 - v, x = v => v - e.x0;
    const L = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`];
    for (const g of geo) {
      if (g.pts) L.push(`<path d="M${g.pts.map(p => x(p[0]).toFixed(3) + ',' + y(p[1]).toFixed(3)).join('L')}${g.ferme ? 'Z' : ''}" fill="none" stroke="${g.couleur === '#ffffff' ? '#000000' : g.couleur}" stroke-width="${sw}"/>`);
      else L.push(`<text x="${x(g.x)}" y="${y(g.y)}" font-size="${g.h}" font-family="Arial" fill="${g.couleur}"${g.rot ? ` transform="rotate(${-g.rot} ${x(g.x)} ${y(g.y)})"` : ''}>${esc(g.texte)}</text>`);
    }
    L.push('</svg>');
    return { svg: L.join(''), largeur: W, hauteur: H };
  }
  /* DXF → objets Vecto Plans, mis à l'échelle de la page (unités DXF supposées en mm réels si `echelle` donnée, sinon ajustées à la page) */
  function versObjets(texte, { largeur, hauteur, echelle = 0, uid }) {
    const dxf = parse(texte), geo = geometries(dxf), e = etendue(geo);
    const W = Math.max(1e-6, e.x1 - e.x0), H = Math.max(1e-6, e.y1 - e.y0);
    // mm réels à l'échelle du plan, à leur position absolue (origine en bas à gauche de la page) si le dessin tient sur la page ;
    // sinon (unités inattendues) : ajusté et centré sur la page
    let k = echelle ? MM / echelle : 0, X, Y;
    const absolu = k && e.x0 * k > -largeur * 0.05 && e.y0 * k > -hauteur * 0.05 && e.x1 * k < largeur * 1.05 && e.y1 * k < hauteur * 1.05 && W * k > largeur / 50;
    if (absolu) { X = v => v * k; Y = v => hauteur - v * k; }
    else {
      k = Math.min(largeur * 0.9 / W, hauteur * 0.9 / H);
      const ox = (largeur - W * k) / 2, oy = (hauteur - H * k) / 2;
      X = v => ox + (v - e.x0) * k; Y = v => oy + (e.y1 - v) * k;
    }
    const calques = [...new Set(geo.map(g => g.calque))];
    const objets = [];
    for (const g of geo) {
      if (g.pts) objets.push({ id: uid(), type: 'path', calqueDxf: g.calque, path: { sub: [{ closed: !!g.ferme, n: g.pts.map(p => G.node(Math.round(X(p[0]) * 1000) / 1000, Math.round(Y(p[1]) * 1000) / 1000)) }] }, style: { stroke: g.couleur === '#ffffff' ? '#000000' : g.couleur, sw: 0.35, fill: 'none' }, origine: 'dxf' });
      else objets.push({ id: uid(), type: 'text', calqueDxf: g.calque, x: X(g.x), y: Y(g.y), taille: Math.max(1, g.h * k), rot: -(g.rot || 0), texte: g.texte, police: 'Arial', style: { fill: g.couleur, stroke: 'none', sw: 0 }, origine: 'dxf' });
    }
    return { calques, objets, facteur: k, absolu: !!absolu };
  }

  /* ---------------------------------------------------------------- écriture (R12, compatible avec tous les logiciels de DAO) */
  function hexVersAci(c) {
    const m = /^#?([0-9a-f]{6})$/i.exec(c || ''); if (!m) return 7;
    const v = parseInt(m[1], 16), r = v >> 16, g = (v >> 8) & 255, b = v & 255;
    let best = 7, bd = Infinity;
    for (const [k, h] of Object.entries(ACI)) { const w = parseInt(h.slice(1), 16), d = (r - (w >> 16)) ** 2 + (g - ((w >> 8) & 255)) ** 2 + (b - (w & 255)) ** 2; if (d < bd) { bd = d; best = +k; } }
    return best;
  }
  const nomCalque = n => String(n || '0').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 31) || '0';
  function exporter(doc, { reel = true } = {}) {
    const ech = reel ? (doc.echelle || 100) : 1, k = ech / MM;   // pt → mm (réels si reel)
    const H = doc.hauteur;
    const X = x => (x * k).toFixed(4), Y = y => ((H - y) * k).toFixed(4);
    const L = [];
    const w = (c, v) => { L.push(String(c), String(v)); };
    w(0, 'SECTION'); w(2, 'HEADER'); w(9, '$ACADVER'); w(1, 'AC1009'); w(9, '$INSUNITS'); w(70, 4);
    w(9, '$EXTMIN'); w(10, 0); w(20, 0); w(9, '$EXTMAX'); w(10, X(doc.largeur)); w(20, (H * k).toFixed(4)); w(0, 'ENDSEC');
    const cals = doc.calques.filter(c => c.role !== 'fond' && c.role !== 'fichier');
    w(0, 'SECTION'); w(2, 'TABLES'); w(0, 'TABLE'); w(2, 'LAYER'); w(70, cals.length + 1);
    w(0, 'LAYER'); w(2, '0'); w(70, 0); w(62, 7); w(6, 'CONTINUOUS');
    for (const c of cals) { w(0, 'LAYER'); w(2, nomCalque(c.nom)); w(70, 0); w(62, (c.visible === false ? -1 : 1) * hexVersAci(c.couleur)); w(6, 'CONTINUOUS'); }
    w(0, 'ENDTAB'); w(0, 'ENDSEC');
    w(0, 'SECTION'); w(2, 'ENTITIES');
    const ids = new Set(cals.map(c => c.id)), nomDe = Object.fromEntries(cals.map(c => [c.id, nomCalque(c.nom)]));
    const poly = (lay, pts, ferme, col) => {
      if (pts.length < 2) return;
      w(0, 'POLYLINE'); w(8, lay); if (col) w(62, col); w(66, 1); w(10, 0); w(20, 0); w(70, ferme ? 1 : 0);
      for (const [x, y] of pts) { w(0, 'VERTEX'); w(8, lay); w(10, X(x)); w(20, Y(y)); }
      w(0, 'SEQEND'); w(8, lay);
    };
    let n = 0;
    for (const o of doc.objets) {
      if (!ids.has(o.calque)) continue;
      const lay = nomDe[o.calque], st = o.style || {}, col = st.stroke && st.stroke !== 'none' ? hexVersAci(st.stroke) : (st.fill && st.fill !== 'none' ? hexVersAci(st.fill) : 0);
      let p = null;
      if (o.type === 'path') p = o.path;
      else if (o.type === 'rect') { p = G.rectPath(o.x, o.y, o.w, o.h, o.rx || 0); if (o.rot) G.transformPath(p, G.rot(o.rot, o.x + o.w / 2, o.y + o.h / 2)); }
      else if (o.type === 'ellipse') { p = G.ellipsePath(o.cx, o.cy, o.rx, o.ry); if (o.rot) G.transformPath(p, G.rot(o.rot, o.cx, o.cy)); }
      if (p) { for (const s of p.sub) { const pts = G.flattenSub(s); if (s.closed && pts.length > 2) { const a = pts[0], b = pts[pts.length - 1]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6) pts.pop(); } poly(lay, pts, s.closed, col); n++; } }
      if (o.type === 'text') {
        const lignes = String(o.texte || '').split('\n');
        lignes.forEach((t, i) => { if (!t) return; w(0, 'TEXT'); w(8, lay); w(62, hexVersAci(st.fill)); w(10, X(o.x)); w(20, Y(o.y + i * o.taille * 1.25)); w(40, (o.taille * 0.72 * k).toFixed(4)); w(1, t); if (o.rot) w(50, (-o.rot).toFixed(3)); n++; });
      }
      if (o.type === 'point' && Pts) {
        const P = Pts.primitives(o), c = P.cadre, cf = hexVersAci(P.s.couleur), cr = hexVersAci(P.s.fleche);
        poly(lay, [[c.x, c.y], [c.x + c.w, c.y], [c.x + c.w, c.y + c.h], [c.x, c.y + c.h]], true, cf); n++;
        w(0, 'CIRCLE'); w(8, lay); w(62, cf); w(10, X(o.x)); w(20, Y(o.y)); w(40, (P.marker.r * k).toFixed(4)); n++;
        if (P.fleche) { poly(lay, [[P.fleche[0], P.fleche[1]], [P.fleche[2], P.fleche[3]]], false, cr); poly(lay, P.pointe, true, cr); n += 2; }
        w(0, 'TEXT'); w(8, lay); w(62, 7); w(10, X(P.nom.x)); w(20, Y(P.nom.y)); w(40, (P.nom.taille * 0.72 * k).toFixed(4)); w(1, o.nom || ''); w(72, 1); w(11, X(P.nom.x)); w(21, Y(P.nom.y)); n++;
        if (P.texte) { w(0, 'TEXT'); w(8, lay); w(10, X(P.texte.x)); w(20, Y(P.texte.y)); w(40, (P.texte.taille * 0.72 * k).toFixed(4)); w(1, o.texte); n++; }
      }
      if (o.type === 'mini') {
        const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
        w(0, 'CIRCLE'); w(8, lay); w(10, X(cx)); w(20, Y(cy)); w(40, (Math.min(o.w, o.h) / 2 * k).toFixed(4)); n++;
        const t = o.sym ? (o.sym.repere || String(o.sym.numero || '')) : (o.nom || '');
        if (t) { w(0, 'TEXT'); w(8, lay); w(10, X(cx)); w(20, Y(o.y + o.h + o.h * 0.45)); w(40, (o.h * 0.35 * k).toFixed(4)); w(1, t); w(72, 1); w(11, X(cx)); w(21, Y(o.y + o.h + o.h * 0.45)); n++; }
      }
      if (o.piece && o.piece.libelle && p) {
        const b = G.bbox(p); if (b) { const cx = b.x + b.w / 2, cy = b.y + b.h / 2; w(0, 'TEXT'); w(8, lay); w(10, X(cx)); w(20, Y(cy)); w(40, ((o.piece.taille || 8) * 0.72 * k).toFixed(4)); w(1, o.piece.libelle); w(72, 1); w(11, X(cx)); w(21, Y(cy)); }
      }
    }
    w(0, 'ENDSEC'); w(0, 'EOF');
    return { texte: L.join('\r\n') + '\r\n', entites: n };
  }

  return { parse, geometries, etendue, versSvg, versObjets, exporter, hexVersAci, nomCalque };
});
