/* Tests de la géométrie, de la vectorisation (PDF synthétique), de l'allègement, de la fermeture des portes et du nommage */
'use strict';
const assert = require('assert'), path = require('path'), fs = require('fs');
const G = require('../src/shared/geom'), V = require('../src/shared/vectorize'), N = require('../src/shared/nommage'), PE = require('../src/shared/pdfextract');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ✓ ' + m); };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

(async () => {
  // ---- chemins
  const p = G.pathFromD('M10 10 L110 10 L110 60 L10 60 Z');
  ok(p.sub.length === 1 && p.sub[0].closed && p.sub[0].n.length === 4, 'lecture d’un chemin fermé (Z)');
  ok(G.pathToD(p) === 'M10 10L110 10L110 60L10 60Z', 'écriture du chemin');
  const rel = G.pathFromD('m0 0 h10 v10 h-10 z');
  ok(G.pathToD(rel) === 'M0 0L10 0L10 10L0 10Z', 'commandes relatives h/v');
  const arc = G.pathFromD('M0 0 A50 50 0 0 1 100 0');
  const bb = G.bbox(arc);
  ok(near(bb.w, 100, 0.01) && near(bb.h, 50, 0.3), 'arc converti en courbes de Bézier (demi-cercle)');
  ok(near(G.pathArea(G.rectPath(0, 0, 10, 20)), 200) && near(G.pathArea(G.ellipsePath(0, 0, 10, 10)), Math.PI * 100, 3), 'surfaces rectangle et cercle');
  ok(G.pointInPath(p, 50, 30) && !G.pointInPath(p, 5, 5), 'point dans un chemin');
  const h = G.hitPath(p, 60, 12, 3);
  ok(h && h.seg === 0 && near(h.d, 2), 'sélection du segment le plus proche');

  // ---- édition de nœuds
  const q = G.clonePath(p);
  const j = G.insertNode(q.sub[0], 0, 0.5);
  ok(q.sub[0].n.length === 5 && near(q.sub[0].n[j].x, 60), 'ajout d’un nœud au milieu d’un segment');
  G.segToCurve(q.sub[0], 0);
  ok(G.seg(q.sub[0], 0).curve, 'segment rendu courbe');
  G.bendSeg(q.sub[0], 0, 0.5, 0, -20);
  const g0 = G.seg(q.sub[0], 0), mid = G.bez(g0, 0.5);
  ok(near(mid[1], 10 - 20, 1e-6), 'courbure : le point saisi suit le pointeur');
  G.segToLine(q.sub[0], 0);
  ok(!G.seg(q.sub[0], 0).curve, 'segment redevenu droit');
  const c = G.ellipsePath(0, 0, 10, 10), s0 = c.sub[0];
  const avant = G.bez(G.seg(s0, 0), 0.3);
  G.insertNode(s0, 0, 0.3);
  ok(near(G.seg(s0, 0).p3[0], avant[0], 1e-9) && near(G.seg(s0, 0).p3[1], avant[1], 1e-9), 'ajout de nœud sur une courbe sans déformation');
  const br = G.breakAt(G.clonePath(p).sub[0], 2);
  ok(br.length === 1 && !br[0].closed && br[0].n.length === 5, 'ouverture d’un chemin fermé à un nœud');
  const sm = G.pathFromD('M0 0 L10 10 L20 0'); G.setNodeType(sm.sub[0], 1, 's');
  ok(G.hasIn(sm.sub[0].n[1]) && near(sm.sub[0].n[1].iy, 10) && near(sm.sub[0].n[1].oy, 10), 'nœud lisse : poignées alignées');
  const t = G.transformPath(G.rectPath(0, 0, 10, 10), G.rot(90, 0, 0));
  ok(near(t.sub[0].n[1].x, 0, 1e-9) && near(t.sub[0].n[1].y, 10, 1e-9), 'rotation d’un chemin');


  // ---- gomme
  const ligne = G.pathFromD('M0 0L100 0');
  const ef = G.effacerDisque(ligne, 50, 0, 10);
  ok(ef.change && ef.path.sub.length === 2 && near(ef.path.sub[0].n[1].x, 40) && near(ef.path.sub[1].n[0].x, 60), 'gomme : ligne coupée en deux morceaux');
  ok(!G.effacerDisque(ligne, 50, 30, 10).change, 'gomme : rien d’effacé hors du disque');
  const carre = G.rectPath(0, 0, 100, 100);
  const ec = G.effacerDisque(carre, 50, 0, 10);
  ok(ec.path.sub.length === 1 && !ec.path.sub[0].closed && ec.path.sub[0].n.length === 6, 'gomme : carré ouvert à l’endroit effacé (un seul morceau)');
  const cercle = G.ellipsePath(0, 0, 50, 50);
  const ecc = G.effacerDisque(cercle, 50, 0, 10);
  const pts = ecc.path.sub[0];
  ok(ecc.change && ecc.path.sub.length === 1 && near(Math.hypot(pts.n[0].x, pts.n[0].y), 50, 0.05) && near(Math.hypot(pts.n[0].x - 50, pts.n[0].y), 10, 0.05), 'gomme : courbe coupée exactement au bord du disque');
  ok(G.effacerDisque(G.pathFromD('M45 0L55 0'), 50, 0, 10).path.sub.length === 0, 'gomme : segment entièrement effacé');

  // ---- crayon
  const brut = []; for (let i = 0; i <= 100; i++) brut.push([i, Math.sin(i / 10) * 10 + (i % 2 ? 0.05 : -0.05)]);
  const lis = G.lisserTrace(brut, 0.5, false);
  ok(lis && lis.n.length < 25 && lis.n.length > 4 && lis.n.every(n => n.k === 's') && !lis.closed, 'crayon : tracé simplifié en courbes lisses (' + lis.n.length + ' nœuds)');
  const boucle = []; for (let i = 0; i <= 40; i++) boucle.push([Math.cos(i / 40 * 2 * Math.PI) * 20, Math.sin(i / 40 * 2 * Math.PI) * 20]);
  const lb = G.lisserTrace(boucle, 0.3, true);
  ok(lb.closed && near(G.pathArea({ sub: [lb] }), Math.PI * 400, 40), 'crayon : forme fermée lissée');

  // ---- allègement
  const stats = { segmentsAvant: 0, segmentsApres: 0, doublons: 0 };
  const subs = [
    { closed: false, n: [G.node(0, 0), G.node(10, 0)] }, { closed: false, n: [G.node(10, 0), G.node(20, 0)] },
    { closed: false, n: [G.node(20, 0), G.node(20, 10)] }, { closed: false, n: [G.node(20, 0), G.node(10, 0)] },   // doublon inversé
    { closed: false, n: [G.node(50, 50), G.node(50.01, 50.01)] }                                                  // micro-segment
  ];
  const al = V.allegerSubs(subs, { precision: 2, microSegment: 0.3, toleranceSimplif: 0.1 }, stats);
  ok(al.length === 1 && al[0].n.length === 3 && stats.doublons === 1, 'allègement : doublon, micro-segment, chaînage et points alignés');

  // ---- fermeture des ouvertures
  const murs = [
    { closed: false, n: [G.node(0, 0), G.node(40, 0)] }, { closed: false, n: [G.node(70, 0), G.node(200, 0)] },   // porte de 30 dans l'alignement
    { closed: false, n: [G.node(0, 6), G.node(40, 6)] }   // ligne parallèle (épaisseur de mur) : jonction de travers interdite
  ];
  const r = G.closeGaps(murs, { tol: 40, align: true });
  ok(r.closures.length === 1 && near(r.closures[0][0], 40) && near(r.closures[0][2], 70), 'fermeture de porte dans l’alignement du mur, pas de jonction de travers');
  const r2 = G.closeGaps([{ closed: false, n: [G.node(0, 0), G.node(10, 0)] }, { closed: false, n: [G.node(100, 0), G.node(200, 0)] }], { tol: 40 });
  ok(r2.closures.length === 0, 'pas de fermeture au-delà de la largeur de porte');

  // ---- PDF synthétique : extraction + vectorisation
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const data = new Uint8Array(fs.readFileSync(path.join(__dirname, 'fixtures', 'plan_test.pdf')));
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false, verbosity: 0, standardFontDataUrl: path.join(__dirname, '..', 'node_modules', 'pdfjs-dist', 'standard_fonts') + '/' }).promise;
  const ext = await PE.extractPage(pdfjs, await doc.getPage(1));
  ok(near(ext.largeur, 842) && near(ext.hauteur, 595) && ext.items.length === 4 && ext.texts.length === 2 && !PE.estScan(ext), 'extraction des tracés et textes du PDF');
  ok(ext.texts[0].str === 'Bureau 1' && near(ext.texts[0].y, 295) && near(ext.texts[0].size, 14), 'textes positionnés dans le repère SVG');
  const roles = { murs: 'M', cloisons: 'C', portes: 'P', textes: 'T', hachures: 'H', fermetures: 'F' };
  const res = V.construire(ext, roles, { echelle: 100, largeurPorte: 1.4 });
  const par = k => res.objets.filter(o => o.calque === k);
  ok(par('M').length === 1 && par('P').length === 1 && par('H').length === 1 && par('T').length === 2, 'classement dans les calques prédéfinis (murs, portes, hachures, textes)');
  ok(res.stats.portes === 2 && par('P')[0].path.sub.length === 2, 'battants de porte reconnus');
  ok(res.stats.doublons === 1 && res.stats.segmentsApres < res.stats.segmentsAvant, 'allègement en fin d’import');
  const F = par('F')[0];
  ok(F && F.path.sub.length === 3, 'fermeture automatique des 3 ouvertures de porte');
  const segs = F.path.sub.map(s => s.n.map(n => n.x + ',' + n.y).join(' ')).sort();
  ok(segs.includes('415,485 385,485') && segs.includes('397,310 397,280') && segs.includes('403,310 403,280'), 'traits de fermeture aux bons emplacements');
  const sansReg = V.construire(ext, roles, { echelle: 100, regrouper: false });
  ok(sansReg.objets.length > res.objets.length, 'option « un objet par tracé »');
  const sansFerm = V.construire(ext, roles, { echelle: 100, fermeture: false });
  ok(!sansFerm.objets.some(o => o.calque === 'F'), 'option fermeture désactivable');
  ok(V.metresEnPt(1, 100) > 28.3 && V.metresEnPt(1, 100) < 28.4, 'conversion mètres réels → points (1:100)');

  // ---- allègement d'un document
  const lourd = [];
  for (let i = 0; i < 50; i++) lourd.push({ id: 'a' + i, type: 'path', calque: 'M', origine: 'pdf', style: { stroke: '#000', fill: 'none', sw: 1 }, path: { sub: [{ closed: false, n: [G.node(i * 1.123456, 0.987654), G.node(i * 1.123456 + 1.123456, 0.987654)] }] } });
  lourd.push({ id: 'x', type: 'rect', calque: 'L', nom: 'LOC-001', x: 0, y: 0, w: 10, h: 10, style: {} });
  const ad = V.allegerDoc(lourd, { precision: 2 });
  ok(ad.objets.length === 2 && ad.stats.poidsApres < ad.stats.poidsAvant / 5 && ad.objets[0].path.sub.length === 1, 'allègement du document : fusion, chaînage, arrondi (fichier ×5 plus léger)');

  // ---- nommage
  ok(N.prochainNom('LOC-{n:3}', {}, ['LOC-001', 'LOC-007', 'BUR-2']) === 'LOC-008', 'numéro suivant d’après les noms existants');
  ok(N.prochainNom('{nom}-{n:2}', { nom: 'Extincteur' }, ['Extincteur-01', 'RIA-05']) === 'Extincteur-02', 'motif avec le nom de la miniature');
  ok(N.prochainNom('{calque} {n}', { calque: 'Zone (A)' }, ['Zone (A) 9']) === 'Zone (A) 10', 'caractères spéciaux du motif');
  ok(N.prochainNom('Local', {}, ['Local', 'Local (2)']) === 'Local (3)', 'motif sans numéro : pas de doublon');
  const rc = N.recap({ calques: [{ id: 'L', nom: 'Locaux' }, { id: 'I', nom: 'Incendie' }], minis: { m1: { nom: 'Extincteur' } },
    objets: [{ id: '1', type: 'rect', calque: 'L', nom: 'LOC-002', x: 0, y: 0, w: 72 / 25.4 * 10, h: 10, auto: true }, { id: '2', type: 'rect', calque: 'L', nom: 'LOC-001', x: 0, y: 0, w: 1, h: 1 },
      { id: '3', type: 'mini', mini: 'm1', calque: 'I', nom: 'Extincteur-01', x: 0, y: 0, w: 1, h: 1 }, { id: '4', type: 'path', calque: 'L', origine: 'pdf', path: { sub: [] } }] });
  ok(rc.lignes.length === 3 && rc.lignes[0].nom === 'LOC-001' && rc.lignes[2].element === 'Extincteur' && near(rc.lignes[1].x, 5), 'récapitulatif trié par calque puis par nom');
  ok(rc.totaux.find(t => t.libelle === 'Incendie · Extincteur').nombre === 1, 'totaux par groupe et par miniature');
  const csv = N.csv(rc, { echelle: 100 });
  ok(/^N°;Nom;Type/.test(csv) && /LOC-001;Rectangle/.test(csv) && /Échelle du plan;1:100/.test(csv), 'export CSV du récapitulatif');
  console.log(`test_geom : ${n} contrôles OK`);
})().catch(e => { console.error(e); process.exit(1); });
