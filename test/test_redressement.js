'use strict';
/* Redressement automatique (plan à l'horizontale) et hachures « bandes 2 couleurs » */
const assert = require('assert');
const R = require('../src/shared/redressement.js');
const SvgIO = require('../src/shared/svgio.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

// traits d'un plan incliné de 3° : l'angle dominant est retrouvé
const seg = (x, y, L, a) => ({ n: [{ x, y }, { x: x + L * Math.cos(a * Math.PI / 180), y: y + L * Math.sin(a * Math.PI / 180) }] });
const subs = [];
for (let i = 0; i < 10; i++) { subs.push(seg(10, 20 * i, 200, 3)); subs.push(seg(20 * i, 10, 150, 93)); }
subs.push(seg(0, 0, 15, 40));   // petit trait parasite
ok(Math.abs(R.angleTraits(subs) - 3) < 0.2, 'angle des traits : 3° (' + R.angleTraits(subs) + ')');
ok(Math.abs(R.angleTraits([seg(0, 0, 100, 0), seg(0, 0, 100, 90)])) < 0.05, 'plan droit : 0°');

// quart de tour d'après l'orientation des textes
const T = a => Array.from({ length: 6 }, () => ({ angle: a, texte: 'Bureau', taille: 10 }));
ok(R.quartTextes(T(90)) === 90 && R.quartTextes(T(180)) === 180 && R.quartTextes(T(0)) === 0, 'quart de tour des textes');
ok(R.quartTextes(T(0).concat(T(90))) === null, 'textes partagés : pas de quart de tour décidé');
let r = R.rotation({ textes: T(90), largeur: 595, hauteur: 842, fine: 0 });
ok(r.quart === -90 && r.total === -90, 'textes verticaux : rotation de −90°');
r = R.rotation({ textes: [], largeur: 595, hauteur: 842, fine: 0 });
ok(r.quart === -90, 'page portrait sans texte : mise à l\'horizontale');
r = R.rotation({ textes: T(0), largeur: 842, hauteur: 595, fine: 0.1 });
ok(r.total === 0 && r.fine === 0, 'inclinaison négligeable (< 0,2°) ignorée');
r = R.rotation({ textes: T(0), largeur: 842, hauteur: 595, fine: -2.5 });
ok(r.total === -2.5, 'inclinaison fine appliquée');

// matrice : la page tournée garde tout son contenu
const m = R.matrice(595, 842, -90);
ok(Math.round(m.largeur) === 842 && Math.round(m.hauteur) === 595, 'page portrait tournée : 842 × 595');
const G = require('../src/shared/geom.js');
for (const [x, y] of [[0, 0], [595, 0], [0, 842], [595, 842]]) { const p = G.ap(m.m, x, y); ok(p[0] > -0.01 && p[1] > -0.01 && p[0] < 842.01 && p[1] < 595.01, 'coin (' + x + ',' + y + ') dans la page'); }
const mi = R.matrice(800, 600, 3);
ok(mi.largeur > 800 && mi.hauteur > 600, 'page inclinée : cadre agrandi');

// image : profil de projection d'un plan incliné de −2°
const w = 300, h = 200, g = new Uint8Array(w * h).fill(255);
const a = -2 * Math.PI / 180;
for (let k = 0; k < 6; k++) for (let x = 20; x < 280; x++) { const y = Math.round(30 + 25 * k + (x - 150) * Math.tan(a)); if (y >= 0 && y < h) g[y * w + x] = 0; }
const ai = R.angleImage(g, w, h, { seuil: 128 });
ok(Math.abs(ai - 2) < 0.3, 'image inclinée de −2° : correction de +2° (' + ai + ')');

// hachures « bandes » : 2 couleurs, même largeur, même inclinaison
const d = { largeur: 200, hauteur: 100, calques: [{ id: 'c1', nom: 'Locaux', visible: true }], objets: [
  { id: 'z1', type: 'rect', calque: 'c1', x: 10, y: 10, w: 80, h: 50, style: { fill: '#ffff00', stroke: 'none', hachure: { type: 'bandes', c1: '#ff00ff', c2: '#ffff00', ecart: 8, angle: 30 } } }] };
const svg = SvgIO.exportSvg(d, {});
const pat = /<pattern[^>]*id="hachure_[^"]*"[^>]*>[\s\S]*?<\/pattern>/.exec(svg);
ok(pat, 'motif de hachures exporté');
ok(/width="16"/.test(pat[0]) && /patternTransform="rotate\(30\)"/.test(pat[0]), 'motif de 2 bandes de 8, incliné à 30°');
const rects = [...pat[0].matchAll(/<rect[^>]*>/g)].map(x => x[0]);
ok(rects.length === 2 && rects.every(x => /width="8"/.test(x)) && /#ff00ff/.test(rects[0]) && /#ffff00/.test(rects[1]), 'bandes de même largeur, couleurs 1 et 2');
ok(SvgIO.HACHURES.bandes, 'type « bandes » proposé');

console.log('test_redressement : ' + n + ' contrôles OK');
