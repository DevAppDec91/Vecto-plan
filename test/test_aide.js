'use strict';
/* Aide : pages HTML générées et à jour, liens et images valides, fichier VectoPlans.chm présent, sommaire identique au lecteur intégré */
const fs = require('fs'), path = require('path'), assert = require('assert');
const A = path.join(__dirname, '..', 'src', 'renderer', 'aide'), S = path.join(__dirname, '..', 'tools', 'aide');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const version = require('../package.json').version;
const sources = fs.readdirSync(S).filter(f => f.endsWith('.html'));
ok(sources.length === 20, '20 pages sources (14 rubriques, 6 tutoriels)');
for (const f of sources) {
  const h = fs.readFileSync(path.join(A, f), 'utf8');
  ok(h.includes(fs.readFileSync(path.join(S, f), 'utf8').trim()), `${f} : page générée à jour (node tools/build_aide.js)`);
  ok(h.includes('version ' + version), `${f} : version ${version}`);
  for (const m of h.matchAll(/(?:href|src)="([^"#:]+)(#[^"]*)?"/g)) ok(fs.existsSync(path.join(A, m[1])), `${f} → ${m[1]}`);
}
const chm = fs.readFileSync(path.join(A, 'VectoPlans.chm'));
ok(chm.subarray(0, 4).toString('latin1') === 'ITSF' && chm.length > 300000, 'VectoPlans.chm valide');
const lecteur = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'js', 'z_aide.js'), 'utf8');
for (const f of sources) ok(lecteur.includes(`['${f.replace('.html', '')}'`), `lecteur intégré : ${f}`);
console.log('test_aide : ' + n + ' contrôles OK');
