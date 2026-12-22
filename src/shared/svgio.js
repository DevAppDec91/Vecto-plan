/* Export SVG « type Inkscape » (calques inkscape:groupmode="layer", noms inkscape:label) et relecture.
   Les informations propres à Vecto Plans sont conservées dans des attributs vp:* : le fichier .svg est aussi le fichier de travail. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./geom'), require('./points'));
  else root.SvgIO = factory(root.Geom, root.Points);
})(typeof self !== 'undefined' ? self : this, function (G, Pts) {
  'use strict';
  const NS = {
    svg: 'http://www.w3.org/2000/svg', xlink: 'http://www.w3.org/1999/xlink',
    inkscape: 'http://www.inkscape.org/namespaces/inkscape', sodipodi: 'http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd',
    vp: 'https://github.com/decmike91/suivi-tache/vecto-plans'
  };
  const MM = 72 / 25.4;
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const f = (v, p = 3) => G.fmt(+v || 0, p);

  function idSur(nom, pris, prefixe = 'o') {
    let base = String(nom || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9_.-]+/g, '_').replace(/^[^A-Za-z_]+/, '');
    if (!base) base = prefixe;
    let id = base, k = 2; while (pris.has(id)) id = base + '_' + (k++);
    pris.add(id); return id;
  }
  /* hachures (motif de remplissage) : diagonale, diagonale inverse, croisée, horizontale, verticale, grille ; 2 couleurs */
  const HACHURES = { bandes: 'Bandes 2 couleurs (même largeur)', diag: 'Diagonale', diag2: 'Diagonale inverse', croise: 'Croisée', horiz: 'Horizontale', vert: 'Verticale', grille: 'Grille' };
  function hachureSvg(id, h) {
    const e = Math.max(1, +h.ecart || 6), w = Math.max(0.1, +h.epaisseur || 0.6), c1 = h.c1 || '#111827', c2 = h.c2 && h.c2 !== 'none' ? h.c2 : null;
    // bandes alternées de deux couleurs, de même largeur (ecart) et de même inclinaison (angle) : motif en coordonnées du plan,
    // donc identique et aligné sur toutes les zones
    if (h.type === 'bandes') {
      const ang = h.angle === undefined ? 45 : +h.angle;
      return `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${f(2 * e)}" height="${f(2 * e)}"${ang ? ` patternTransform="rotate(${f(ang, 2)})"` : ''}>` +
        `<rect x="0" y="0" width="${f(e)}" height="${f(2 * e)}" fill="${esc(c1)}"/><rect x="${f(e)}" y="0" width="${f(e)}" height="${f(2 * e)}" fill="${esc(c2 || '#ffffff')}"/></pattern>`;
    }
    const rot = h.angle !== undefined ? +h.angle : ({ diag: 45, diag2: -45, croise: 45, horiz: 0, vert: 90, grille: 0 }[h.type] ?? 45);
    const deux = h.type === 'croise' || h.type === 'grille';
    return `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${f(e)}" height="${f(e)}"${rot ? ` patternTransform="rotate(${rot})"` : ''}>` +
      (c2 ? `<rect width="${f(e)}" height="${f(e)}" fill="${esc(c2)}"${h.o2 !== undefined && h.o2 < 1 ? ` fill-opacity="${f(h.o2, 2)}"` : ''}/>` : '') +
      `<line x1="0" y1="${f(e / 2)}" x2="${f(e)}" y2="${f(e / 2)}" stroke="${esc(c1)}" stroke-width="${f(w)}"/>` +
      (deux ? `<line x1="${f(e / 2)}" y1="0" x2="${f(e / 2)}" y2="${f(e)}" stroke="${esc(c1)}" stroke-width="${f(w)}"/>` : '') + '</pattern>';
  }
  /* données propres au zonage conservées dans vp:data (pièce, équipement, ouverture, hachure) */
  function dataDe(o) {
    const d = {};
    for (const k of ['piece', 'sym', 'ouverture', 'fichier']) if (o[k]) d[k] = o[k];
    if (o.style && o.style.hachure) d.hachure = o.style.hachure;
    return Object.keys(d).length ? ` vp:data="${esc(JSON.stringify(d))}"` : '';
  }
  function styleDe(o, idHachure) {
    const s = o.style || {};
    const out = [];
    out.push('fill:' + (idHachure ? `url(#${idHachure})` : (s.fill && s.fill !== 'none' ? s.fill : 'none')));
    if ((idHachure || (s.fill && s.fill !== 'none')) && s.fillOpacity !== undefined && s.fillOpacity < 1) out.push('fill-opacity:' + f(s.fillOpacity, 2));
    if (s.stroke && s.stroke !== 'none' && s.sw > 0) {
      out.push('stroke:' + s.stroke, 'stroke-width:' + f(s.sw, 3), 'stroke-linejoin:round', 'stroke-linecap:round');
      if (s.dash) out.push('stroke-dasharray:' + s.dash);
    } else out.push('stroke:none');
    if (s.opacity !== undefined && s.opacity < 1) out.push('opacity:' + f(s.opacity, 2));
    if (s.evenodd) out.push('fill-rule:evenodd');
    return out.join(';');
  }
  /* matrice de placement d'une boîte (x, y, w, h) tournée autour de son centre */
  function boiteRot(o) {
    const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
    return o.rot ? G.rot(o.rot, cx, cy) : G.I.slice();
  }
  /* point d'étiquette d'une forme fermée (centre de la boîte ou centroïde du polygone) */
  function centreDe(o) {
    if (o.type === 'rect') return [o.x + o.w / 2, o.y + o.h / 2];
    if (o.type === 'ellipse') return [o.cx, o.cy];
    if (o.type === 'point') return [o.x, o.y];
    if (o.type !== 'path' || !o.path || !o.path.sub.length) return null;
    let best = null;
    for (const s of o.path.sub) {
      const n = s.n; if (n.length < 3) continue;
      let a = 0, cx = 0, cy = 0;
      for (let i = 0; i < n.length; i++) { const p = n[i], q = n[(i + 1) % n.length], k = p.x * q.y - q.x * p.y; a += k; cx += (p.x + q.x) * k; cy += (p.y + q.y) * k; }
      if (Math.abs(a) < 1e-9) continue;
      if (!best || Math.abs(a) > Math.abs(best[2])) best = [cx / (3 * a), cy / (3 * a), a];
    }
    if (best) return [best[0], best[1]];
    const b = G.bbox(o.path); return b ? [b.x + b.w / 2, b.y + b.h / 2] : null;
  }
  const mat = m => 'matrix(' + m.map(v => f(v, 6)).join(',') + ')';

  function exportSvg(doc, { version = '', nomFichier = 'plan.svg', avecFond = true, prec = 3 } = {}) {
    const pris = new Set(['svg1', 'namedview1', 'defs1', 'metadata1']);
    const W = doc.largeur, H = doc.hauteur;
    const L = [];
    L.push('<?xml version="1.0" encoding="UTF-8" standalone="no"?>');
    L.push(`<!-- Créé avec Vecto Plans ${esc(version)} — plan de locaux vectorisé -->`);
    L.push(`<svg width="${f(W / MM, 3)}mm" height="${f(H / MM, 3)}mm" viewBox="0 0 ${f(W)} ${f(H)}" version="1.1" id="svg1"` +
      ` inkscape:version="1.3 (Vecto Plans ${esc(version)})" sodipodi:docname="${esc(nomFichier)}"` +
      ` xmlns="${NS.svg}" xmlns:xlink="${NS.xlink}" xmlns:inkscape="${NS.inkscape}" xmlns:sodipodi="${NS.sodipodi}" xmlns:vp="${NS.vp}"` +
      ` vp:echelle="${esc(doc.echelle || 100)}" vp:nom="${esc(doc.nom || '')}" vp:source="${esc(doc.source || '')}" vp:compteurs="${esc(JSON.stringify(doc.compteurs || {}))}"` +
      (doc.plan ? ` vp:plan="${esc(JSON.stringify(doc.plan))}"` : '') + (doc.calibrage ? ` vp:calibrage="${esc(JSON.stringify(doc.calibrage))}"` : '') + '>');
    const actif = (doc.calques.find(c => c.id === doc.actif) || {}).id;
    L.push(` <sodipodi:namedview id="namedview1" pagecolor="#ffffff" bordercolor="#666666" borderopacity="1.0" inkscape:pageshadow="2" inkscape:pageopacity="0.0" inkscape:pagecheckerboard="0" inkscape:document-units="mm" inkscape:current-layer="CALQUE_ACTIF" />`);
    // miniatures utilisées : une image par miniature dans <defs>, réutilisée par <use> (fichier plus léger)
    const utilisees = new Set(doc.objets.filter(o => o.type === 'mini').map(o => o.mini));
    const idMini = {};
    L.push(' <defs id="defs1">');
    for (const id of utilisees) {
      const m = (doc.minis || {})[id]; if (!m) continue;
      idMini[id] = idSur('mini_' + (m.nom || id), pris, 'mini');
      L.push(`  <image id="${idMini[id]}" width="1" height="1" preserveAspectRatio="xMidYMid meet" xlink:href="${esc(m.image)}" vp:mini="${esc(id)}" vp:nom="${esc(m.nom)}" vp:groupe="${esc(m.groupe || '')}" vp:largeur="${esc(m.largeur || '')}" />`);
    }
    const idHach = {};
    for (const o of doc.objets) {
      if (!o.style || !o.style.hachure || !['path', 'rect', 'ellipse'].includes(o.type)) continue;
      idHach[o.id] = idSur('hachure_' + (o.nom || o.id), pris, 'hachure');
      L.push('  ' + hachureSvg(idHach[o.id], o.style.hachure));
    }
    L.push(' </defs>');
    const idCalque = {};
    for (const c of doc.calques) {
      if (c.role === 'fond' && !avecFond) continue;
      const cid = idSur('calque_' + c.nom, pris, 'calque'); idCalque[c.id] = cid;
      L.push(` <g inkscape:groupmode="layer" id="${cid}" inkscape:label="${esc(c.nom)}" style="display:${c.visible === false ? 'none' : 'inline'}"` +
        (c.verrou ? ' sodipodi:insensitive="true"' : '') +
        ` vp:id="${esc(c.id)}" vp:couleur="${esc(c.couleur || '')}" vp:role="${esc(c.role || '')}" vp:motif="${esc(c.motif || '')}" vp:nommage="${c.nommage ? 1 : 0}" vp:cfg="${esc(c.cfg || '')}">`);
      for (const o of doc.objets) {
        if (o.calque !== c.id) continue;
        const id = idSur(o.type === 'point' ? 'pt-' + (o.nom || o.id) : (o.nom || o.id), pris, 'o');
        const com = ` id="${id}"` + (o.nom ? ` inkscape:label="${esc(o.nom)}"` : '') +
          ` vp:id="${esc(o.id)}"` + (o.origine ? ` vp:origine="${esc(o.origine)}"` : '') + (o.role ? ` vp:role="${esc(o.role)}"` : '') +
          (o.cree ? ` vp:cree="${esc(o.cree)}"` : '') + (o.auto ? ' vp:auto="1"' : '') + (o.note ? ` vp:note="${esc(o.note)}"` : '') + dataDe(o);
        const sty = styleDe(o, idHach[o.id]);
        if (o.type === 'point') {
          L.push(`  <g${com} vp:point="${esc(JSON.stringify({ x: o.x, y: o.y, lx: o.lx, ly: o.ly, texte: o.texte || '', pt: o.pt || {} }))}">`);
          for (const l of Pts.svgEnfants(o, id)) L.push('   ' + l);
          L.push('  </g>');
        } else if (o.type === 'path') L.push(`  <path${com} style="${sty}" d="${G.pathToD(o.path, prec)}" />`);
        else if (o.type === 'rect') L.push(`  <rect${com} style="${sty}" x="${f(o.x)}" y="${f(o.y)}" width="${f(o.w)}" height="${f(o.h)}"` + (o.rx ? ` rx="${f(o.rx)}" ry="${f(o.rx)}"` : '') + (o.rot ? ` transform="rotate(${f(o.rot, 3)},${f(o.x + o.w / 2)},${f(o.y + o.h / 2)})"` : '') + ' />');
        else if (o.type === 'ellipse') L.push(`  <ellipse${com} style="${sty}" cx="${f(o.cx)}" cy="${f(o.cy)}" rx="${f(o.rx)}" ry="${f(o.ry)}"` + (o.rot ? ` transform="rotate(${f(o.rot, 3)},${f(o.cx)},${f(o.cy)})"` : '') + ' />');
        else if (o.type === 'text') {
          const st = `font-size:${f(o.taille, 3)}px;line-height:1.25;font-family:${esc(o.police || 'Arial')};${o.gras ? 'font-weight:bold;' : ''}fill:${(o.style && o.style.fill) || '#000000'};stroke:none${o.style && o.style.opacity < 1 ? ';opacity:' + f(o.style.opacity, 2) : ''}`;
          const lignes = String(o.texte || '').split('\n');
          L.push(`  <text${com} xml:space="preserve" style="${st}" x="${f(o.x)}" y="${f(o.y)}"` + (o.rot ? ` transform="rotate(${f(o.rot, 3)},${f(o.x)},${f(o.y)})"` : '') + '>' +
            lignes.map((t, i) => `<tspan sodipodi:role="line" x="${f(o.x)}" y="${f(o.y + i * o.taille * 1.25)}">${esc(t)}</tspan>`).join('') + '</text>');
        } else if (o.type === 'mini') {
          const m = G.mul(boiteRot(o), [o.w, 0, 0, o.h, o.x, o.y]);
          const mi = (doc.minis || {})[o.mini] || {};
          L.push(`  <use${com}${o.style && o.style.opacity < 1 ? ` style="opacity:${f(o.style.opacity, 2)}"` : ''} xlink:href="#${idMini[o.mini] || ''}" transform="${mat(m)}" vp:mini="${esc(o.mini)}" vp:miniNom="${esc(mi.nom || '')}" vp:x="${f(o.x)}" vp:y="${f(o.y)}" vp:w="${f(o.w)}" vp:h="${f(o.h)}" vp:rot="${f(o.rot || 0, 3)}" />`);
          if (o.sym) {
            const t = o.nom || o.sym.repere || String(o.sym.numero || ''), fs = Math.max(3, o.h * 0.42), ra = (o.rot || 0) * Math.PI / 180, hb = Math.abs(o.w * Math.sin(ra)) + Math.abs(o.h * Math.cos(ra));
            L.push(`  <text vp:deco="1" xml:space="preserve" style="font-size:${f(fs)}px;font-family:Arial;font-weight:bold;fill:#111827;stroke:#ffffff;stroke-width:${f(fs / 6)};paint-order:stroke" x="${f(o.x + o.w / 2)}" y="${f(o.y + o.h / 2 + hb / 2 + fs)}" text-anchor="middle">${esc(t)}</text>`);
          }
        } else if (o.type === 'image') {
          L.push(`  <image${com} x="${f(o.x)}" y="${f(o.y)}" width="${f(o.w)}" height="${f(o.h)}" preserveAspectRatio="none" style="image-rendering:optimizeSpeed${o.opacite !== undefined ? ';opacity:' + f(o.opacite, 2) : ''}" xlink:href="${esc(o.href)}" />`);
        }
        if (o.piece && o.piece.libelle && o.piece.afficher !== false) {
          const c = centreDe(o);
          if (c) L.push(`  <text vp:deco="1" xml:space="preserve" style="font-size:${f(o.piece.taille || 8)}px;font-family:Arial;fill:#111827;stroke:#ffffff;stroke-width:${f((o.piece.taille || 8) / 5)};paint-order:stroke" x="${f(c[0])}" y="${f(c[1])}" text-anchor="middle" dominant-baseline="middle">${esc(o.piece.libelle)}</text>`);
        }
      }
      L.push(' </g>');
    }
    L.push('</svg>');
    return L.join('\n').replace('CALQUE_ACTIF', idCalque[actif] || (Object.values(idCalque).pop() || 'svg1')) + '\n';
  }

  /* ---------- relecture ---------- */
  function parseTransform(s) {
    let m = G.I.slice();
    const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g; let r;
    while ((r = re.exec(String(s || '')))) {
      const a = (r[2].match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) || []).map(Number);
      let t = G.I;
      switch (r[1]) {
        case 'matrix': if (a.length === 6) t = a; break;
        case 'translate': t = G.tr(a[0] || 0, a[1] || 0); break;
        case 'scale': t = G.sc(a[0] ?? 1, a[1] ?? a[0] ?? 1); break;
        case 'rotate': t = G.rot(a[0] || 0, a[1] || 0, a[2] || 0); break;
        case 'skewX': t = [1, 0, Math.tan((a[0] || 0) * Math.PI / 180), 1, 0, 0]; break;
        case 'skewY': t = [1, Math.tan((a[0] || 0) * Math.PI / 180), 0, 1, 0, 0]; break;
      }
      m = G.mul(m, t);
    }
    return m;
  }
  function parseStyle(el) {
    const st = {};
    const s = el.getAttribute('style') || '';
    for (const p of s.split(';')) { const i = p.indexOf(':'); if (i > 0) st[p.slice(0, i).trim()] = p.slice(i + 1).trim(); }
    for (const k of ['fill', 'stroke', 'stroke-width', 'opacity', 'fill-opacity', 'fill-rule', 'font-size', 'font-family', 'font-weight', 'display', 'stroke-dasharray']) {
      const v = el.getAttribute(k); if (v !== null && st[k] === undefined) st[k] = v;
    }
    return st;
  }
  const couleur = v => (!v || v === 'none') ? 'none' : (/^#[0-9a-f]{3}$/i.test(v) ? '#' + v.slice(1).split('').map(c => c + c).join('') : v);
  const num = (el, a, d = 0) => { const v = parseFloat(el.getAttribute(a)); return isFinite(v) ? v : d; };
  const vpa = (el, a) => el.getAttributeNS(NS.vp, a) ?? el.getAttribute('vp:' + a);
  const ink = (el, a) => el.getAttributeNS(NS.inkscape, a) ?? el.getAttribute('inkscape:' + a);
  const href = el => el.getAttributeNS(NS.xlink, 'href') || el.getAttribute('href') || el.getAttribute('xlink:href') || '';

  /* xml : Document (DOMParser). Renvoie un document Vecto Plans */
  function importSvg(xml, { nomFichier = '' } = {}) {
    const root = xml.documentElement;
    if (!root || root.localName !== 'svg') throw new Error("ce fichier n'est pas un SVG");
    if (xml.getElementsByTagName('parsererror').length) throw new Error('SVG mal formé');
    const vb = (root.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
    let W, H, M0 = G.I.slice();
    if (vb.length === 4 && vb.every(isFinite)) { W = vb[2]; H = vb[3]; M0 = G.tr(-vb[0], -vb[1]); }
    else { W = parseFloat(root.getAttribute('width')) || 842; H = parseFloat(root.getAttribute('height')) || 595; }
    let compteurs = {}; try { compteurs = JSON.parse(vpa(root, 'compteurs') || '{}'); } catch (e) {}
    const json = (v) => { try { return v ? JSON.parse(v) : null; } catch (e) { return null; } };
    const doc = { largeur: W, hauteur: H, echelle: +vpa(root, 'echelle') || 100, nom: vpa(root, 'nom') || nomFichier.replace(/\.svg$/i, ''), source: vpa(root, 'source') || nomFichier,
      calques: [], objets: [], minis: {}, compteurs, actif: null };
    const plan = json(vpa(root, 'plan')); if (plan) doc.plan = plan;
    const calib = json(vpa(root, 'calibrage')); if (calib) doc.calibrage = calib;
    const defs = {};
    for (const im of root.querySelectorAll('defs image, defs symbol, defs g')) {
      const id = im.getAttribute('id'); if (!id) continue;
      defs[id] = im;
      const mid = vpa(im, 'mini');
      if (mid) doc.minis[mid] = { id: mid, nom: vpa(im, 'nom') || mid, groupe: vpa(im, 'groupe') || '', largeur: +vpa(im, 'largeur') || 8, image: href(im) };
    }
    let seq = 0; const nid = () => 'i' + Date.now().toString(36) + (seq++).toString(36);
    const ajouterCalque = (g, nom) => {
      const c = { id: vpa(g, 'id') || ('l' + nid()), nom: nom || 'Calque', couleur: vpa(g, 'couleur') || '#374151', role: vpa(g, 'role') || '', motif: vpa(g, 'motif') || '',
        nommage: vpa(g, 'nommage') === '1', cfg: vpa(g, 'cfg') || '', visible: (parseStyle(g).display || '') !== 'none', verrou: (g.getAttributeNS(NS.sodipodi, 'insensitive') || g.getAttribute('sodipodi:insensitive')) === 'true' };
      doc.calques.push(c); return c;
    };
    let calqueRacine = null;
    const versChemin = (el, m) => {
      const t = el.localName; let p = null;
      if (t === 'path') p = G.pathFromD(el.getAttribute('d'));
      else if (t === 'rect') p = G.rectPath(num(el, 'x'), num(el, 'y'), num(el, 'width'), num(el, 'height'), num(el, 'rx', num(el, 'ry')));
      else if (t === 'circle') p = G.ellipsePath(num(el, 'cx'), num(el, 'cy'), num(el, 'r'), num(el, 'r'));
      else if (t === 'ellipse') p = G.ellipsePath(num(el, 'cx'), num(el, 'cy'), num(el, 'rx'), num(el, 'ry'));
      else if (t === 'line') p = { sub: [{ closed: false, n: [G.node(num(el, 'x1'), num(el, 'y1')), G.node(num(el, 'x2'), num(el, 'y2'))] }] };
      else if (t === 'polyline' || t === 'polygon') {
        const v = (el.getAttribute('points') || '').match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) || [];
        const n = []; for (let i = 0; i + 1 < v.length; i += 2) n.push(G.node(+v[i], +v[i + 1]));
        p = { sub: [{ closed: t === 'polygon', n }] };
      }
      return p ? G.transformPath(p, m) : null;
    };
    const lireObjet = (el, m, calque) => {
      const t = el.localName, st = parseStyle(el);
      const base = { id: vpa(el, 'id') || nid(), calque: calque.id, nom: ink(el, 'label') || '', origine: vpa(el, 'origine') || undefined, role: vpa(el, 'role') || undefined,
        cree: vpa(el, 'cree') || undefined, auto: vpa(el, 'auto') === '1', note: vpa(el, 'note') || undefined };
      if (!base.origine) delete base.origine; if (!base.role) delete base.role; if (!base.cree) delete base.cree; if (!base.note) delete base.note;
      const data = json(vpa(el, 'data'));
      if (data) for (const k of ['piece', 'sym', 'ouverture', 'fichier']) if (data[k]) base[k] = data[k];
      const sw = parseFloat(st['stroke-width']); const style = { stroke: couleur(st.stroke || 'none'), fill: couleur(st.fill === undefined ? '#000000' : st.fill), sw: isFinite(sw) ? sw * G.scaleOf(m) : (st.stroke && st.stroke !== 'none' ? 1 : 0) };
      if (st['fill-opacity'] !== undefined && +st['fill-opacity'] < 1) style.fillOpacity = +st['fill-opacity'];
      if (st.opacity !== undefined && +st.opacity < 1) style.opacity = +st.opacity;
      if (st['stroke-dasharray'] && st['stroke-dasharray'] !== 'none') style.dash = st['stroke-dasharray'];
      if (st['fill-rule'] === 'evenodd') style.evenodd = true;
      if (data && data.hachure) { style.hachure = data.hachure; style.fill = data.hachure.c2 && data.hachure.c2 !== 'none' ? data.hachure.c2 : 'none'; }
      else if (/^url\(/.test(style.fill)) style.fill = 'none';
      const opa = st.opacity !== undefined && +st.opacity < 1 ? { opacity: +st.opacity } : {};
      const lm = G.mul(m, parseTransform(el.getAttribute('transform')));
      const rotSeule = (q) => { const s = Math.hypot(q[0], q[1]), s2 = Math.hypot(q[2], q[3]); return Math.abs(s - 1) < 1e-6 && Math.abs(s2 - 1) < 1e-6 && Math.abs(q[0] * q[2] + q[1] * q[3]) < 1e-6 && (q[0] * q[3] - q[1] * q[2]) > 0; };
      if (t === 'rect' && rotSeule(lm)) {
        // rectangle conservé comme rectangle si la transformation n'est qu'une rotation / translation
        const x = num(el, 'x'), y = num(el, 'y'), w = num(el, 'width'), h = num(el, 'height');
        const c = G.ap(lm, x + w / 2, y + h / 2), rot = Math.atan2(lm[1], lm[0]) * 180 / Math.PI;
        return Object.assign(base, { type: 'rect', x: c[0] - w / 2, y: c[1] - h / 2, w, h, rx: num(el, 'rx', num(el, 'ry')), rot: Math.round(rot * 1000) / 1000, style });
      }
      if (t === 'ellipse' || t === 'circle') {
        if (rotSeule(lm)) {
          const rx = t === 'circle' ? num(el, 'r') : num(el, 'rx'), ry = t === 'circle' ? rx : num(el, 'ry');
          const c = G.ap(lm, num(el, 'cx'), num(el, 'cy')), rot = Math.atan2(lm[1], lm[0]) * 180 / Math.PI;
          return Object.assign(base, { type: 'ellipse', cx: c[0], cy: c[1], rx, ry, rot: Math.round(rot * 1000) / 1000, style });
        }
      }
      if (['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon'].includes(t)) {
        const p = versChemin(el, lm); if (!p || !p.sub.length) return null;
        if (t === 'line' || t === 'polyline') style.fill = st.fill === undefined ? 'none' : style.fill;
        return Object.assign(base, { type: 'path', path: p, style });
      }
      if (t === 'text') {
        const tsp = el.querySelectorAll('tspan');
        const texte = tsp.length ? Array.from(tsp).map(s => s.textContent).join('\n') : el.textContent;
        let x = num(el, 'x'), y = num(el, 'y');
        if (tsp.length && !el.hasAttribute('x')) { x = num(tsp[0], 'x'); y = num(tsp[0], 'y'); }
        const p = G.ap(lm, x, y), sc = G.scaleOf(lm), rot = Math.atan2(lm[1], lm[0]) * 180 / Math.PI;
        const fs = parseFloat(st['font-size']) || 12;
        return Object.assign(base, { type: 'text', x: p[0], y: p[1], taille: fs * sc, rot: Math.round(rot * 1000) / 1000, texte, police: (st['font-family'] || 'Arial').replace(/['"]/g, ''), gras: /bold|[6-9]00/.test(st['font-weight'] || ''), style: Object.assign({ fill: couleur(st.fill || '#000000'), stroke: 'none', sw: 0 }, opa) });
      }
      if (t === 'use') {
        const ref = href(el).replace(/^#/, ''), d = defs[ref];
        const mid = vpa(el, 'mini') || (d && vpa(d, 'mini'));
        if (mid && vpa(el, 'x') !== null && vpa(el, 'x') !== undefined && vpa(el, 'x') !== '') {
          return Object.assign(base, { type: 'mini', mini: mid, x: +vpa(el, 'x'), y: +vpa(el, 'y'), w: +vpa(el, 'w'), h: +vpa(el, 'h'), rot: +vpa(el, 'rot') || 0 }, st.opacity !== undefined && +st.opacity < 1 ? { style: { opacity: +st.opacity } } : {});
        }
        if (d && d.localName === 'image') {
          const q = G.mul(lm, G.tr(num(el, 'x'), num(el, 'y'))), w = num(d, 'width', 1) * Math.hypot(q[0], q[1]), h = num(d, 'height', 1) * Math.hypot(q[2], q[3]);
          const c = G.ap(q, num(d, 'width', 1) / 2, num(d, 'height', 1) / 2);
          const mid2 = mid || ('m_' + ref);
          if (!doc.minis[mid2]) doc.minis[mid2] = { id: mid2, nom: ref, groupe: '', largeur: w / MM, image: href(d) };
          return Object.assign(base, { type: 'mini', mini: mid2, x: c[0] - w / 2, y: c[1] - h / 2, w, h, rot: Math.round(Math.atan2(q[1], q[0]) * 180 / Math.PI * 1000) / 1000 });
        }
        return null;
      }
      if (t === 'image') {
        const x = num(el, 'x'), y = num(el, 'y'), w = num(el, 'width'), h = num(el, 'height');
        const a = G.ap(lm, x, y), b = G.ap(lm, x + w, y + h);
        return Object.assign(base, { type: 'image', x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1]), href: href(el), opacite: st.opacity !== undefined ? +st.opacity : undefined });
      }
      return null;
    };
    /* point repéré : groupe vp:point (Vecto Plans) ou groupe Inkscape du modèle (enfants -cadre, -marker, -nom) */
    const enfant = (g, suf) => Array.from(g.children).find(e => String(e.getAttribute('id') || '').endsWith(suf));
    const estPoint = g => vpa(g, 'point') || (enfant(g, '-marker') && enfant(g, '-cadre') && enfant(g, '-nom'));
    const lirePoint = (g, gm, calque) => {
      const base = { id: vpa(g, 'id') || nid(), calque: calque.id, type: 'point' };
      const data = json(vpa(g, 'point'));
      const lm = el => G.mul(gm, parseTransform(el.getAttribute('transform')));
      const nomEl = enfant(g, '-nom');
      const nom = ink(g, 'label') || (nomEl ? nomEl.textContent.trim() : '');
      if (data && isFinite(data.x)) {
        const a = G.ap(gm, data.x, data.y), b = G.ap(gm, data.lx, data.ly);
        return Object.assign(base, { nom, x: a[0], y: a[1], lx: b[0], ly: b[1], texte: data.texte || '', pt: data.pt || {} });
      }
      const mk = enfant(g, '-marker'), cd = enfant(g, '-cadre'), tx = enfant(g, '-text');
      const mm = lm(mk), cm = lm(cd), sc = G.scaleOf(mm) / MM, sc2 = G.scaleOf(cm) / MM;
      const c = G.ap(mm, num(mk, 'cx'), num(mk, 'cy'));
      const w = num(cd, 'width'), h = num(cd, 'height'), l = G.ap(cm, num(cd, 'x') + w / 2, num(cd, 'y') + h / 2);
      const sm = parseStyle(mk), scd = parseStyle(cd), sn = nomEl ? parseStyle(nomEl) : {};
      const fl = enfant(g, '-fleche'), sf = fl ? parseStyle(fl) : {};
      const pt = { couleur: couleur(scd.fill || sm.fill || Pts.STYLE.couleur), w: w * sc2, h: h * sc2, r: (mk.localName === 'circle' ? num(mk, 'r') : num(mk, 'rx')) * sc,
        swCadre: (parseFloat(scd['stroke-width']) || 0.26 * MM) * sc2, cadreTrait: couleur(scd.stroke || '#000000'), swMarker: (parseFloat(sm['stroke-width']) || 0.3 * MM) * sc, markerTrait: couleur(sm.stroke || '#000000') };
      if (nomEl) Object.assign(pt, { taille: (parseFloat(sn['font-size']) || 3.6 * MM) * G.scaleOf(lm(nomEl)) / MM, police: (sn['font-family'] || 'sans-serif').replace(/['"]/g, ''), gras: /bold|[6-9]00/.test(sn['font-weight'] || ''), texteCouleur: couleur(sn.fill || '#000000') });
      if (fl) Object.assign(pt, { fleche: couleur(sf.stroke || '#ff0000'), swFleche: (parseFloat(sf['stroke-width']) || 0.26 * MM) * G.scaleOf(lm(fl)) / MM });
      return Object.assign(base, { nom, x: c[0], y: c[1], lx: l[0], ly: l[1], texte: tx ? tx.textContent.trim() : '', pt });
    };
    const parcourir = (el, m, calque) => {
      for (const ch of Array.from(el.children)) {
        const t = ch.localName;
        if (['defs', 'metadata', 'namedview', 'title', 'desc', 'style', 'script', 'clipPath', 'mask', 'symbol', 'marker', 'pattern'].includes(t)) continue;
        if (t === 'g' || t === 'a' || t === 'switch') {
          const gm = G.mul(m, parseTransform(ch.getAttribute('transform')));
          if (ink(ch, 'groupmode') === 'layer') { parcourir(ch, gm, ajouterCalque(ch, ink(ch, 'label') || ch.getAttribute('id'))); continue; }
          if (t === 'g' && estPoint(ch)) {
            const o = lirePoint(ch, gm, calque || calqueRacine || (calqueRacine = ajouterCalque(root, 'Calque 1')));
            if (o) { doc.objets.push(o); continue; }
          }
          parcourir(ch, gm, calque || calqueRacine || (calqueRacine = ajouterCalque(root, 'Calque 1')));
          continue;
        }
        if (vpa(ch, 'deco') === '1') continue;   // étiquettes et repères régénérés à l'affichage
        const cal = calque || calqueRacine || (calqueRacine = ajouterCalque(root, 'Calque 1'));
        const o = lireObjet(ch, m, cal);
        if (o) doc.objets.push(o);
      }
    };
    parcourir(root, M0, null);
    if (!doc.calques.length) ajouterCalque(root, 'Calque 1');
    doc.actif = doc.calques[doc.calques.length - 1].id;
    return doc;
  }

  return { exportSvg, importSvg, parseTransform, idSur, styleDe, hachureSvg, centreDe, HACHURES, NS, MM };
});
