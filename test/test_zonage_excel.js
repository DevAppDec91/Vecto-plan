/* Tests Excel (Complet, Zonage RP, listing) et fiches Word F2-PR-026-K. Lancer : node test/test_zonage_excel.js */
'use strict';
process.removeAllListeners('warning');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ExcelJS = require('exceljs');
const JSZip = require('jszip');
const { DatabaseManager } = require('../src/main/zonage/db');
const R = require('../src/main/zonage/depots');
const X = require('../src/main/zonage/excel');
const F = require('../src/main/zonage/fiche_word');

const M = path.join(__dirname, '..', 'src', 'main', 'zonage', 'modeles');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vp-xl-'));
let ok = 0, ko = 0;
const check = (name, cond, info) => { if (cond) { ok++; console.log('  ✓', name); } else { ko++; console.log('  ✗', name, info === undefined ? '' : info); } };
function repos(file) {
  const db = new DatabaseManager(file); db.initialize();
  return { db, zonage: new R.ZonageRepository(db), fiches: new R.FicheRepository(db), mapping: new R.ExcelMappingRepository(db), symbols: new R.SymbolRepository(db, []) };
}

(async () => {
  console.log('Évaluateur de formules');
  const cells = { A1: 5, B1: 'oui', C1: null };
  const ev = f => X.evaluate(f, r => cells[r]);
  check('arithmétique', ev('=1+2*3-4/2') === 5);
  check('IF / AND / OR', ev('IF(AND(A1>2,OR(B1="OUI",FALSE)),"x","y")') === 'x');
  check('N() et cellule vide', ev('N(C1)+N(B1)+A1') === 5);
  check('concaténation', ev('A1&"-"&B1') === '5-oui');
  check('SUM ; séparateur point-virgule', ev('SUM(1;2;A1)') === 8);
  check('formatValue', X.formatValue(12.0) === '12' && X.formatValue(true) === 'VRAI');
  check('translateRows garde les $', X.translateRows('IF($A2>B$3,"A2",C2)', 3) === 'IF($A5>B$3,"A2",C5)');

  console.log('Format « Complet »');
  const a = repos(path.join(tmp, 'a.sqlite'));
  const n = await X.importComplet(path.join(M, 'zonage_template.xlsx'), a);
  check('606 locaux importés', n === 606 && a.zonage.countActive() === 606, n);
  check('fiches créées depuis les locaux', a.fiches.listFiches().length > 10);
  check('chemin du dernier import mémorisé', a.mapping.getLastImportPath().endsWith('zonage_template.xlsx'));
  const sample = a.zonage.listRecords()[0];
  check('zonage calculé présent', /^Z/.test(sample.zonage_radioprotection || ''), sample.zonage_radioprotection);
  const outC = path.join(tmp, 'complet.xlsx');
  await X.exportComplet(outC, path.join(M, 'zonage_template.xlsx'), a);
  const wbC = new ExcelJS.Workbook(); await wbC.xlsx.readFile(outC);
  const wsC = wbC.getWorksheet('Complet');
  check('export Complet : une ligne par local', wsC.rowCount === 607, wsC.rowCount);
  check('export Complet : formule Y conservée', /170\*T3/.test(wsC.getCell('Y3').formula || ''), wsC.getCell('Y3').formula);
  let refused = false; try { await X.exportComplet(path.join(M, 'zonage_template.xlsx'), path.join(M, 'zonage_template.xlsx'), a); } catch (e) { refused = true; }
  check('export refusé sur le modèle lui-même', refused);

  console.log('Format « Zonage RP »');
  check('détection Zonage RP', await X.detectZonageRp(path.join(M, 'Zonage_RP.xlsx')) && !(await X.detectZonageRp(path.join(M, 'zonage_template.xlsx'))));
  const rep = await X.importZonageRp(path.join(M, 'Zonage_RP.xlsx'), a);
  check('fiche 14 : 5 locaux, 1 source', rep.locaux === 5 && rep.sources === 1 && rep.fiches[0] === '14', JSON.stringify(rep));
  const recs14 = a.zonage.listFicheRecords('14');
  a.zonage.updateRecord(recs14[0].id, recs14[0], [{ ordre: 1, phase_exploitation: 'Maintenance', ed_max_1h: '5', ed_max_1mois: '120' }]);
  a.zonage.updateRecord(recs14[1].id, Object.assign({}, recs14[1], { zonage_radioprotection: 'ZCR', zonage_manuel: 1 }), []);
  const outRp = path.join(tmp, 'rp.xlsx');
  await X.exportZonageRp(outRp, path.join(M, 'Zonage_RP.xlsx'), a);
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(outRp);
  const ws = wb.getWorksheet('FICHE 14');
  check('feuille par fiche + onglet Phases', !!ws && !!wb.getWorksheet('Phases') && wb.worksheets.length === a.fiches.listFiches().length + 1, wb.worksheets.length);
  check('formule de zonage V6.9 (V2)', /BG2<80/.test(ws.getCell('V2').formula || ''), ws.getCell('V2').formula);
  check('zonage manuel écrit en valeur (V3)', ws.getCell('V3').value === 'ZCR', ws.getCell('V3').value);
  check('AF = 170*AA', ws.getCell('AF2').formula === '170*AA2');
  check('dose totale BG', /N\(AF2\)\+N\(AT2\)\+N\(BF2\)/.test(ws.getCell('BG2').formula || ''));
  check('phase exportée', wb.getWorksheet('Phases').getCell('G2').value === 'Maintenance');
  check('recalcul à l’ouverture', /fullCalcOnLoad="1"/.test(await (await JSZip.loadAsync(fs.readFileSync(outRp))).file('xl/workbook.xml').async('string')));
  const b = repos(path.join(tmp, 'b.sqlite'));
  const rep2 = await X.importZonageRp(outRp, b);
  const r14 = b.zonage.listFicheRecords('14');
  check('aller-retour : mêmes locaux', rep2.locaux === a.zonage.listRecords().filter(x => String(x.numero_fiche || '').trim()).length && r14.length === 5, rep2.locaux);
  check('aller-retour : zonage manuel conservé', r14[1].zonage_radioprotection === 'ZCR' && +r14[1].zonage_manuel === 1);
  const ph = b.zonage.listPhases(r14[0].id);
  check('aller-retour : phase conservée', ph.length === 1 && ph[0].phase_exploitation === 'Maintenance' && ph[0].ed_max_1mois === '120', JSON.stringify(ph));

  console.log('Listing des équipements');
  const outL = await X.exportListing(path.join(tmp, 'listing'), [{ id: 1, numero: 3, type_code: 'BG', type_label: 'Balise gamma', batiment: '633', niveau: '0m', plan_name: 'P1', description: 'd' }],
    { 1: [{ nom: 'Seuil', valeur: '2,5' }] }, [{ code: 'BG', ordre: 1 }]);
  const wl = new ExcelJS.Workbook(); await wl.xlsx.readFile(outL);
  const sl = wl.worksheets[0];
  check('listing : extension .xlsx ajoutée', outL.endsWith('.xlsx'));
  check('listing : coefficient en nombre', sl.getCell(2, 12).value === 2.5 && sl.getCell(1, 12).value === 'Seuil', sl.getCell(2, 12).value);

  console.log('Fiche Word F2-PR-026-K');
  check('signets du modèle présents', (await F.checkTemplate()).length === 0);
  const r = await F.generateFiche(a, '14', path.join(tmp, 'word'));
  check('fichier nommé d’après la feuille', path.basename(r.path) === 'F2-PR-026-K-FICHE 14.docx', r.path);
  const z = await JSZip.loadAsync(fs.readFileSync(r.path));
  const xml = await z.file('word/document.xml').async('string');
  check('macros retirées', !z.file('word/vbaProject.bin') && !(await z.file('[Content_Types].xml').async('string')).includes('macroEnabled'));
  check('un tableau par local', (xml.match(/w:name="n\d+"/g) || []).length === 5);
  check('champs «…» remplacés', !/«[^»]{1,40}»/.test(xml));
  check('phase dans le tableau des phases', xml.includes('Maintenance'));
  check('cellule de zonage colorée', /w:fill="(0070C0|00B050|FFFF00|ED7D31|C00000)"/.test(xml));
  const heads = await Promise.all(z.file(/word\/header\d*\.xml/).map(f => f.async('string')));
  check('en-tête : Ref remplacé', heads.some(h => h.includes('FICHE 14')) && !heads.some(h => />[^<]*Ref[^<]*</.test(h)));

  a.db.close && a.db.close(); b.db.close && b.db.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`\n${ok} réussis, ${ko} échoués`);
  process.exit(ko ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
