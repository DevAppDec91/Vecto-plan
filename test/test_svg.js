/* Export SVG type Inkscape et relecture (aller-retour sans perte des calques, noms, miniatures, rotations) */
'use strict';
const assert = require('assert');
const { JSDOM } = require('jsdom');
const S = require('../src/shared/svgio'), G = require('../src/shared/geom');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ✓ ' + m); };
const parse = txt => new new JSDOM('').window.DOMParser().parseFromString(txt, 'image/svg+xml');

const doc = {
  nom: 'Bâtiment A', largeur: 842, hauteur: 595, echelle: 100, source: 'plan.pdf', compteurs: {},
  calques: [
    { id: 'c_murs', nom: 'Murs', couleur: '#111', role: 'murs', visible: true, verrou: true },
    { id: 'c_locaux', nom: 'Locaux', couleur: '#059669', motif: 'LOC-{n:3}', nommage: true, visible: true },
    { id: 'c_inc', nom: 'Sécurité incendie', couleur: '#dc2626', motif: '{nom}-{n:2}', nommage: true, visible: false }
  ],
  minis: { m_ext: { id: 'm_ext', nom: 'Extincteur', groupe: 'c_inc', largeur: 8, image: 'data:image/svg+xml;base64,PHN2Zy8+' } },
  objets: [
    { id: 'a', type: 'path', calque: 'c_murs', origine: 'pdf', role: 'murs', style: { stroke: '#000000', fill: 'none', sw: 1.5 }, path: G.pathFromD('M0 0L100 0L100 50C120 60 120 80 100 90Z') },
    { id: 'b', type: 'rect', calque: 'c_locaux', nom: 'LOC-001', auto: true, cree: '2026-12-03T10:00:00.000Z', x: 10, y: 20, w: 100, h: 50, rot: 30, style: { stroke: '#059669', fill: '#a7f3d0', fillOpacity: 0.5, sw: 1 } },
    { id: 'c', type: 'ellipse', calque: 'c_locaux', nom: 'Salle ronde', cx: 300, cy: 200, rx: 40, ry: 20, rot: -15, style: { stroke: '#000000', fill: 'none', sw: 0.5 } },
    { id: 'd', type: 'text', calque: 'c_locaux', texte: 'Bureau 1\nRDC', x: 50, y: 60, taille: 12, rot: 90, gras: true, style: { fill: '#ff0000' } },
    { id: 'e', type: 'mini', calque: 'c_inc', mini: 'm_ext', nom: 'Extincteur-01', auto: true, x: 200, y: 300, w: 22.68, h: 22.68, rot: 45 },
    { id: 'f', type: 'mini', calque: 'c_inc', mini: 'm_ext', nom: 'Extincteur-02', auto: true, x: 250, y: 300, w: 22.68, h: 22.68 }
  ],
  actif: 'c_locaux'
};
const svg = S.exportSvg(doc, { version: '1.0.0', nomFichier: 'a.svg' });
ok(/inkscape:groupmode="layer"/.test(svg) && /inkscape:label="Murs"/.test(svg) && /inkscape:label="Sécurité incendie"/.test(svg), 'calques Inkscape');
ok(/width="297.039mm"/.test(svg) && /viewBox="0 0 842 595"/.test(svg), 'dimensions en mm et viewBox en points');
ok(/id="LOC-001" inkscape:label="LOC-001"/.test(svg) && /id="Extincteur-01"/.test(svg), 'noms des objets (id et inkscape:label)');
ok((svg.match(/data:image\/svg\+xml/g) || []).length === 1 && (svg.match(/<use /g) || []).length === 2, 'image d’une miniature stockée une seule fois (allègement)');
ok(/sodipodi:insensitive="true"/.test(svg) && /style="display:none"/.test(svg), 'verrouillage et visibilité des calques');
ok(/inkscape:current-layer="calque_Locaux"/.test(svg), 'calque actif');
const x = parse(svg);
ok(!x.getElementsByTagName('parsererror').length, 'XML valide');
const back = S.importSvg(x, { nomFichier: 'a.svg' });
ok(back.calques.length === 3 && back.calques[2].nom === 'Sécurité incendie' && back.calques[2].visible === false && back.calques[0].verrou, 'relecture des calques');
ok(back.calques[1].motif === 'LOC-{n:3}' && back.calques[1].nommage, 'relecture des motifs de nommage');
const by = id => back.objets.find(o => o.id === id);
ok(by('a').type === 'path' && G.pathToD(by('a').path) === G.pathToD(doc.objets[0].path) && by('a').origine === 'pdf', 'chemin relu à l’identique');
const r = by('b');
ok(r.type === 'rect' && Math.abs(r.x - 10) < 1e-6 && Math.abs(r.rot - 30) < 1e-6 && r.nom === 'LOC-001' && r.auto && r.style.fillOpacity === 0.5, 'rectangle tourné relu (position, rotation, nom, opacité)');
ok(by('c').type === 'ellipse' && Math.abs(by('c').rot + 15) < 1e-6, 'ellipse relue');
const t = by('d');
ok(t.type === 'text' && t.texte === 'Bureau 1\nRDC' && t.taille === 12 && Math.abs(t.rot - 90) < 1e-6 && t.gras && t.style.fill === '#ff0000', 'texte relu (taille, orientation, couleur, lignes)');
ok(by('e').type === 'mini' && by('e').rot === 45 && back.minis.m_ext && back.minis.m_ext.nom === 'Extincteur', 'miniatures relues');
ok(back.echelle === 100 && back.nom === 'Bâtiment A' && back.actif, 'propriétés du document');

// SVG Inkscape quelconque (sans attributs vp:)
const ink = parse(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" viewBox="0 0 200 100">
  <g inkscape:groupmode="layer" inkscape:label="Calque A" transform="translate(10,0)">
    <rect x="0" y="0" width="10" height="10" transform="scale(2)" style="fill:#f00"/>
    <circle cx="50" cy="50" r="5"/><polyline points="0,0 10,10 20,0" stroke="#000"/>
    <g transform="rotate(90)"><line x1="0" y1="0" x2="10" y2="0" stroke="blue"/></g>
  </g></svg>`, 'image/svg+xml');
const d2 = S.importSvg(ink);
ok(d2.calques.length === 1 && d2.objets.length === 4, 'SVG Inkscape quelconque : calque et 4 objets');
const rp = d2.objets[0];
ok(rp.type === 'path' && G.bbox(rp.path).w === 20 && G.bbox(rp.path).x === 10, 'transformations cumulées appliquées (rectangle mis à l’échelle → chemin)');
ok(d2.objets[1].type === 'ellipse' && d2.objets[1].cx === 60, 'cercle → ellipse déplacée');
const ln = d2.objets[3].path.sub[0].n;
ok(Math.abs(ln[1].x - 10) < 1e-9 && Math.abs(ln[1].y - 10) < 1e-9, 'rotation d’un groupe');
console.log(`test_svg : ${n} contrôles OK`);
