/* Tests sans interface : détection des pièces (segmentation), SVG (pièces, équipements, hachures, lien base), DXF, correspondances.
   Lancer : node test/test_plan_zonage.js */
'use strict';
process.removeAllListeners('warning');
const fs = require('fs'), os = require('os'), path = require('path');
const { JSDOM } = require('jsdom');
const S = require('../src/shared/segmentation');
const SvgIO = require('../src/shared/svgio');
const Dxf = require('../src/shared/dxf');
const G = require('../src/shared/geom');
const { DatabaseManager } = require('../src/main/zonage/db');
const R = require('../src/main/zonage/depots');
const { CorrespondenceService, score } = require('../src/main/zonage/correspondance');
let ok = 0, ko = 0;
const check = (name, cond, info) => { if (cond) { ok++; console.log('  ✓', name); } else { ko++; console.log('  ✗', name, info === undefined ? '' : info); } };

console.log('Segmentation');
{
  const w = 400, h = 300, g = new Uint8Array(w * h).fill(255);
  const rect = (x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) g[y * w + x] = 0; };
  rect(20, 20, 380, 26); rect(20, 274, 380, 280); rect(20, 20, 26, 280); rect(374, 20, 380, 280);
  rect(200, 26, 206, 120); rect(200, 140, 206, 274); rect(26, 150, 200, 156);
  const r = S.analyser(g, w, h, { fermeture: 3, surfaceMin: 2000, epsilon: 1, segMin: 15, gapMin: 6, gapMax: 40, tol: 3, epMax: 12 });
  check('3 pièces trouvées (porte refermée)', r.pieces.length === 3, r.pieces.length);
  check('contours rectangulaires simplifiés à 4 sommets', r.pieces.every(p => p.contour.length === 4));
  check('1 ouverture de 20 px dans la cloison', r.ouvertures.length === 1 && r.ouvertures[0].long === 20, JSON.stringify(r.ouvertures));
  const r2 = S.analyser(g, w, h, { fermeture: 3, surfaceMin: 2000, epsilon: 1, ouvertures: false });
  check('sans fermeture des ouvertures : pièces de droite et du haut réunies', r2.pieces.length === 2, r2.pieces.length);
  check('seuil d\'Otsu entre noir et blanc', S.otsu(g) >= 0 && S.otsu(g) < 255 && S.otsu(new Uint8Array([10, 10, 200, 200, 210])) >= 10 && S.otsu(new Uint8Array([10, 10, 200, 200, 210])) < 200);
  const pts = [[0, 0], [10, 0], [10, 10], [0, 10]];
  check('étiquette : code préféré à un libellé', S.etiquette(pts, [{ texte: 'Bureau 1', x0: 2, y0: 2, x1: 4, y1: 3 }, { texte: 'B12', x0: 6, y0: 6, x1: 8, y1: 7 }]) === 'B12');
  check('étiquette : libellé avec espace accepté à défaut', S.etiquette(pts, [{ texte: 'Bureau 1', x0: 2, y0: 2, x1: 4, y1: 3 }]) === 'Bureau 1');
  check('étiquette hors de la pièce ignorée', S.etiquette(pts, [{ texte: 'X1', x0: 20, y0: 20, x1: 22, y1: 21 }]) === null);
  check('type d\'ouverture', S.typeOuverture(0.9, false) === 'porte' && S.typeOuverture(1.8, false) === 'fenetre' && S.typeOuverture(3, false) === 'baie' && S.typeOuverture(3, true) === 'porte');
  // anneau (vide entre deux traits d'un mur double) rejeté
  const g2 = new Uint8Array(w * h).fill(255), r3 = (x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) g2[y * w + x] = 0; };
  r3(20, 20, 380, 22); r3(20, 278, 380, 280); r3(20, 20, 22, 280); r3(378, 20, 380, 280);
  r3(30, 30, 370, 32); r3(30, 268, 370, 270); r3(30, 30, 32, 270); r3(368, 30, 370, 270);
  const r4 = S.analyser(g2, w, h, { fermeture: 1, surfaceMin: 2000, epsilon: 1, ouvertures: false });
  check('vide d\'un mur double (anneau) non pris pour une pièce', r4.pieces.length === 1 && r4.pieces[0].bbox[2] > 300, JSON.stringify(r4.pieces.map(p => p.bbox)));
}

console.log('SVG : pièces, équipements, hachures, lien base');
{
  const doc = { largeur: 842, hauteur: 595, echelle: 100, nom: 'Plan', source: 'x.pdf', compteurs: {}, actif: 'l1', minis: { sym_bg: { id: 'sym_bg', nom: 'Balise Gamma', groupe: 'c_equipements', largeur: 7, image: 'data:image/png;base64,AAAA' } },
    plan: { id: 4, plan_name: 'P1', batiment: '633', niveau: '-4m' }, calibrage: { pt: 600, cm: 3000 },
    calques: [{ id: 'l1', nom: 'Pièces', couleur: '#4a4a4a', role: 'pieces', visible: true }, { id: 'l2', nom: 'Équipements RP', couleur: '#dc2626', role: 'equipements', visible: true }],
    objets: [
      { id: 'a', calque: 'l1', type: 'path', nom: 'P-001', path: G.rectPath(100, 100, 200, 150), style: { fill: '#0070C0', fillOpacity: 0.45, stroke: '#4a4a4a', sw: 0.8, hachure: { type: 'croise', c1: '#111111', c2: '#0070C0', ecart: 6, epaisseur: 0.5 } },
        piece: { roomId: 'piece_1', libelle: 'B12', zonage: 'ZS', zon: { fill_color: '#0070C0', recordId: 7 } } },
      { id: 'b', calque: 'l2', type: 'mini', mini: 'sym_bg', x: 150, y: 150, w: 20, h: 20, rot: 0, nom: 'BG-03', sym: { type_code: 'balise_gamma', prefix: 'BG', numero: 3, repere: 'BG-03', symId: 12, coefficients: [{ nom: 'Kp', valeur: '1,5' }] } },
      { id: 'c', calque: 'l1', type: 'path', path: { sub: [{ closed: false, n: [G.node(300, 120), G.node(300, 150)] }] }, style: { stroke: '#2563eb', sw: 1.2, fill: 'none' }, ouverture: { type: 'porte', largeur: 1.06 } }] };
  const svg = SvgIO.exportSvg(doc, { version: 't' });
  check('motif de hachures dans <defs>', /<pattern id="hachure_P-001"/.test(svg) && /fill:url\(#hachure_P-001\)/.test(svg));
  check('étiquette de pièce et repère d\'équipement exportés (vp:deco)', (svg.match(/vp:deco="1"/g) || []).length === 2 && />B12</.test(svg) && />BG-03</.test(svg));
  const dom = new JSDOM('');
  const back = SvgIO.importSvg(new dom.window.DOMParser().parseFromString(svg, 'image/svg+xml'));
  const pa = back.objets.find(o => o.piece), sy = back.objets.find(o => o.sym), ou = back.objets.find(o => o.ouverture);
  check('relecture : lien vers le plan de la base et calibrage', back.plan && back.plan.id === 4 && back.calibrage.cm === 3000);
  check('relecture : pièce (numéro, zonage, couleur de zonage)', pa && pa.piece.libelle === 'B12' && pa.piece.zon.recordId === 7);
  check('relecture : hachures restituées, fond = couleur 2', pa && pa.style.hachure.type === 'croise' && pa.style.fill === '#0070C0');
  check('relecture : équipement (repère, identifiant base, coefficients)', sy && sy.sym.symId === 12 && sy.sym.coefficients[0].valeur === '1,5' && sy.type === 'mini');
  check('relecture : ouverture typée', ou && ou.ouverture.type === 'porte');
  check('décorations non relues comme objets', back.objets.length === 3, back.objets.length);
  check('centre d\'étiquette d\'une pièce', JSON.stringify(SvgIO.centreDe(doc.objets[0]).map(Math.round)) === '[200,175]');

  console.log('DXF');
  const e = Dxf.exporter(doc);
  check('DXF R12 : calques et entités', /AC1009/.test(e.texte) && /Pieces/.test(e.texte) && e.entites >= 3);
  const r = Dxf.versObjets(e.texte, { largeur: 842, hauteur: 595, echelle: 100, uid: (() => { let i = 0; return () => 'd' + i++; })() });
  const rect = r.objets.find(o => o.type === 'path' && o.path.sub[0].closed && o.path.sub[0].n.length === 4);
  check('DXF relu à sa position (mm réels → points)', r.absolu && rect && Math.abs(rect.path.sub[0].n[0].x - 100) < 0.01 && Math.abs(rect.path.sub[0].n[0].y - 100) < 0.01, rect && JSON.stringify(rect.path.sub[0].n[0]));
  check('textes DXF relus', r.objets.some(o => o.type === 'text' && o.texte === 'B12') && r.objets.some(o => o.type === 'text' && o.texte === 'BG-03'));
  const dx = 'SECTION\n2\nENTITIES\n0\nLWPOLYLINE\n8\nMUR\n70\n1\n10\n0\n20\n0\n10\n1000\n20\n0\n42\n1\n10\n1000\n20\n1000\n0\nCIRCLE\n8\nEQ\n10\n500\n20\n500\n40\n50\n0\nENDSEC\n0\nEOF\n';
  const g2 = Dxf.geometries(Dxf.parse('0\n' + dx));
  check('LWPOLYLINE avec arrondi (bulge) et cercle', g2.length === 2 && g2[0].pts.length > 4 && g2[1].ferme, JSON.stringify(g2.map(x => x.pts.length)));
  check('aperçu SVG d\'un DXF (calque fichier)', /<svg/.test(Dxf.versSvg('0\n' + dx).svg));
}

console.log('Correspondances et couleurs');
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vp-corr-'));
  const db = new DatabaseManager(path.join(tmp, 'c.sqlite')); db.initialize();
  const zr = new R.ZonageRepository(db), plans = new R.PlanRepository(db), rooms = new R.RoomRepository(db), matches = new R.MatchRepository(db), colors = new R.ColorRuleRepository(db);
  const corr = new CorrespondenceService({ zonage: zr, plans, rooms, matches, colors });
  const id1 = zr.insertRecord({ batiment: '633', niveau: '-4m', local_code: 'B12', description: 'Bureau', ded_max: '10' });
  const id2 = zr.insertRecord({ batiment: '633', niveau: '-4m', local_code: 'B13', description: 'Douche' });
  const pid = plans.upsert({ plan_name: 'P1', batiment: '633', niveau: '-4m', width: 842, height: 595 });
  rooms.syncForPlan(pid, [{ room_id_vector: 'r1', room_label: 'B12', display_name: 'B12', local_code_guess: 'B12', contour_json: '[[0,0],[10,0],[10,10]]' },
    { room_id_vector: 'r2', room_label: 'X', display_name: 'X', local_code_guess: '', description_guess: 'douche', contour_json: '[[0,0],[10,0],[10,10]]' },
    { room_id_vector: 'r3', room_label: 'Z9', display_name: 'Z9', local_code_guess: 'Z9', contour_json: '[[0,0],[10,0],[10,10]]' }]);
  const m = corr.autoMatch(pid);
  check('score : code local exact', score({ local_code: 'B12' }, { local_code_guess: 'b12' })[0] === 1);
  check('correspondances automatiques : code exact et description', m.length === 2 && m.some(x => x.zonage_record_id === id1 && x.match_method === 'auto_local_guess_exact') && m.some(x => x.zonage_record_id === id2 && x.match_method === 'auto_description_exact'), JSON.stringify(m.map(x => [x.zonage_record_id, x.match_method])));
  corr.applyColors(pid);
  const rr = rooms.listForPlan(pid), r1 = rr.find(x => x.room_id_vector === 'r1'), r3 = rr.find(x => x.room_id_vector === 'r3');
  check('couleur de zonage appliquée (1700 µSv → ZCV)', zr.getRecord(id1).zonage_radioprotection === 'ZCV' && r1.fill_color && r1.linked_zonage_record_id === id1, r1.fill_color);
  check('pièce sans correspondance : pas de couleur', !r3.fill_color && !r3.linked_zonage_record_id);
  const mm = matches.list(pid).find(x => x.zonage_record_id === id1);
  matches.validate(mm.id, 1);
  matches.link(id2, rr.find(x => x.room_id_vector === 'r3').id);
  const m2 = corr.autoMatch(pid);
  check('liens validés et manuels conservés au recalcul', m2.find(x => x.zonage_record_id === id1).validated_by_user === 1 && m2.find(x => x.zonage_record_id === id2).plan_room_id === r3.id, JSON.stringify(m2.map(x => [x.zonage_record_id, x.plan_room_id, x.match_status])));
  const s = corr.snapshot(pid);
  check('instantané du niveau', s.records.length === 2 && s.rooms.length === 3 && s.matches.length === 2);
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(`\ntest_plan_zonage : ${ok} réussis, ${ko} échoués`);
process.exit(ko ? 1 : 0);
