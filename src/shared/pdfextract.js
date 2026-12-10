/* Extraction des tracés vectoriels d'une page PDF à partir de la liste d'opérateurs de pdf.js
   (fonctionne dans l'interface et dans Node pour les tests : la bibliothèque pdf.js est passée en paramètre).
   Résultat en points PDF, repère SVG (origine en haut à gauche, y vers le bas). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./geom'));
  else root.PdfExtract = factory(root.Geom);
})(typeof self !== 'undefined' ? self : this, function (G) {
  'use strict';

  function hexOf(c) {
    if (typeof c === 'string') return /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : (c === 'transparent' ? null : '#000000');
    if (Array.isArray(c) || (c && c.length === 3)) return '#' + Array.from(c).map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
    return '#000000';
  }

  async function extractPage(pdfjs, page, { textes = true } = {}) {
    const OPS = pdfjs.OPS;
    const vp = page.getViewport({ scale: 1 });
    const VT = vp.transform;
    const ol = await page.getOperatorList();
    const items = [];
    let imageArea = 0, nbImages = 0;
    let st = { ctm: G.I.slice(), lw: 1, stroke: '#000000', fill: '#000000' };
    const stack = [];

    const build = (data, close) => {
      const M = G.mul(VT, st.ctm), subs = [];
      let cur = null;
      const P = (x, y) => G.ap(M, x, y);
      for (let i = 0; i < data.length;) {
        const op = data[i++];
        if (op === 0) { const [x, y] = P(data[i++], data[i++]); cur = { closed: false, n: [G.node(x, y)] }; subs.push(cur); }
        else if (op === 1) { const [x, y] = P(data[i++], data[i++]); if (!cur) { cur = { closed: false, n: [G.node(x, y)] }; subs.push(cur); } else cur.n.push(G.node(x, y)); }
        else if (op === 2 || op === 3) {
          let c1, c2, p3;
          if (op === 2) { c1 = P(data[i++], data[i++]); c2 = P(data[i++], data[i++]); p3 = P(data[i++], data[i++]); }
          else { const q = P(data[i++], data[i++]); p3 = P(data[i++], data[i++]); const a = cur ? cur.n[cur.n.length - 1] : { x: p3[0], y: p3[1] };
            c1 = [a.x + 2 / 3 * (q[0] - a.x), a.y + 2 / 3 * (q[1] - a.y)]; c2 = [p3[0] + 2 / 3 * (q[0] - p3[0]), p3[1] + 2 / 3 * (q[1] - p3[1])]; }
          if (!cur) { cur = { closed: false, n: [G.node(c1[0], c1[1])] }; subs.push(cur); }
          const a = cur.n[cur.n.length - 1]; a.ox = c1[0]; a.oy = c1[1];
          const b = G.node(p3[0], p3[1]); b.ix = c2[0]; b.iy = c2[1]; cur.n.push(b);
        } else if (op === 4) {
          if (cur) {
            const f = cur.n[0], l = cur.n[cur.n.length - 1];
            if (cur.n.length > 1 && Math.abs(f.x - l.x) < 1e-6 && Math.abs(f.y - l.y) < 1e-6) { if (G.hasIn(l)) { f.ix = l.ix; f.iy = l.iy; } cur.n.pop(); }
            cur.closed = cur.n.length > 1; cur = null;
          }
        } else break;
      }
      if (close) for (const s of subs) s.closed = s.n.length > 2 || s.closed;
      return subs.filter(s => s.n.length > 1);
    };

    for (let k = 0; k < ol.fnArray.length; k++) {
      const fn = ol.fnArray[k], a = ol.argsArray[k];
      switch (fn) {
        case OPS.save: stack.push(Object.assign({}, st, { ctm: st.ctm.slice() })); break;
        case OPS.restore: if (stack.length) st = stack.pop(); break;
        case OPS.transform: st.ctm = G.mul(st.ctm, a); break;
        case OPS.paintFormXObjectBegin: stack.push(Object.assign({}, st, { ctm: st.ctm.slice() })); if (a && a[0]) st.ctm = G.mul(st.ctm, Array.from(a[0])); break;
        case OPS.paintFormXObjectEnd: if (stack.length) st = stack.pop(); break;
        case OPS.setLineWidth: st.lw = a[0]; break;
        case OPS.setGState: for (const [key, v] of (a && a[0]) || []) if (key === 'LW') st.lw = v; break;
        case OPS.setStrokeRGBColor: st.stroke = hexOf(a[0] !== undefined && a.length === 1 ? a[0] : a); break;
        case OPS.setFillRGBColor: st.fill = hexOf(a[0] !== undefined && a.length === 1 ? a[0] : a); break;
        case OPS.setStrokeTransparent: st.stroke = null; break;
        case OPS.setFillTransparent: st.fill = null; break;
        case OPS.constructPath: {
          const op = a[0], data = a[1] && a[1][0];
          if (!data) break;
          const S = op === OPS.stroke || op === OPS.closeStroke || op === OPS.fillStroke || op === OPS.eoFillStroke || op === OPS.closeFillStroke || op === OPS.closeEOFillStroke;
          const F = op === OPS.fill || op === OPS.eoFill || op === OPS.fillStroke || op === OPS.eoFillStroke || op === OPS.closeFillStroke || op === OPS.closeEOFillStroke;
          if (!S && !F) break;   // chemin de découpe ou sans tracé
          const close = op === OPS.closeStroke || op === OPS.closeFillStroke || op === OPS.closeEOFillStroke || F;
          const sub = build(data, close);
          if (!sub.length) break;
          const sw = Math.max(0.1, (st.lw || 0) * G.scaleOf(G.mul(VT, st.ctm)) || 0.25);
          items.push({ sub, stroke: S ? st.stroke : null, fill: F ? st.fill : null, sw: S ? sw : 0 });
          break;
        }
        case OPS.paintImageXObject: case OPS.paintInlineImageXObject: case OPS.paintImageMaskXObject: case OPS.paintImageXObjectRepeat: {
          const M = G.mul(VT, st.ctm); imageArea += Math.abs(M[0] * M[3] - M[1] * M[2]); nbImages++; break;
        }
        default: break;
      }
    }

    const texts = [];
    if (textes) {
      const tc = await page.getTextContent();
      for (const it of tc.items) {
        if (!it.str || !it.str.trim()) continue;
        const m = G.mul(VT, it.transform);
        const size = Math.hypot(m[2], m[3]);
        if (size < 0.5) continue;
        // angle de la ligne de base dans le repère SVG (y vers le bas)
        const ang = Math.atan2(m[1], m[0]) * 180 / Math.PI;
        texts.push({ str: it.str, x: m[4], y: m[5], size, angle: Math.round(ang * 100) / 100, largeur: it.width * Math.hypot(VT[0], VT[1]) });
      }
    }
    const pageArea = vp.width * vp.height;
    const nbSeg = items.reduce((t, it) => t + it.sub.reduce((u, s) => u + G.segCount(s), 0), 0);
    return { largeur: vp.width, hauteur: vp.height, items, texts, nbSeg, images: nbImages, imageCouverture: pageArea ? imageArea / pageArea : 0 };
  }

  /* page « scannée » : une image couvre l'essentiel de la page et il n'y a presque pas de traits */
  function estScan(r) { return r.imageCouverture > 0.5 && r.nbSeg < 200; }

  return { extractPage, estScan, hexOf };
});
