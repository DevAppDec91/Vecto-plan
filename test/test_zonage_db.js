/* Base de zonage V6.9 : schéma, règle de zonage, phases, fiches, base réseau partagée, hors ligne et fusion à trois voies */
'use strict';
process.removeAllListeners('warning');
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const Z = require('../src/shared/zonage');
const { DatabaseManager, readDbMeta } = require('../src/main/zonage/db');
const R = require('../src/main/zonage/depots');
const { NetworkSyncService } = require('../src/main/zonage/reseau');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ✓ ' + m); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vecto-zdb-'));

(async () => {
  // ---- règle de zonage (zonage_rules.py)
  ok(Z.computeZonage({ ded_max: '0,1' }) === 'ZND' && Z.computeZonage({ ded_max: '1' }) === 'ZS' && Z.computeZonage({ ded_max: '10' }) === 'ZCV', 'zonage : 170 × DeD max (ZND, ZS, ZCV)');
  ok(Z.computeZonage({ ded_max: '30', ded_ambiant: '1500' }) === 'ZCJ' && Z.computeZonage({ ded_max: '30', ded_ambiant: '2500' }) === 'ZCO' && Z.computeZonage({ ded_max: '30', ded_ambiant: '200000' }) === 'ZCR', 'zonage : DeD ambiant au-delà de 4 000 µSv/mois (ZCJ, ZCO, ZCR)');
  ok(Z.computeZonage({ dose_mensuelle: '< 17' }) === 'ZND' && Z.computeZonage({ dose_mensuelle: '< 17', edmax: '100' }) === 'ZS', 'zonage : « < 17 » et Edmax');
  ok(Z.computeZonage({ ded_max: '0,1' }, [{ ed_max_1mois: '50' }, { ed_max_1mois: '40' }]) === 'ZS' && Z.doseTotale({ ded_max: '0,1' }, [{ ed_max_1mois: '50' }]) === 67, 'zonage : dose totale avec les phases d’exploitation');
  ok(Z.resolveZonage({ ded_max: '10', zonage_manuel: 1, zonage_radioprotection: 'ZCR' }) === 'ZCR', 'zonage forcé manuellement conservé');
  ok(Z.formatNumber(1360) === '1360' && Z.formatNumber(0.1) === '0,1' && Z.formatNumber(28.3) === '28,3' && Z.toNumber('1 360') === 1360, 'nombres « à la française »');

  // ---- base locale
  const db = new DatabaseManager(path.join(tmp, 'local.sqlite'));
  db.initialize(); db.initialize();
  const meta = readDbMeta(db.dbPath);
  ok(meta.schema_version === '6.9' && /^[0-9a-f]{32}$/.test(meta.base_uuid), 'schéma V6.9 créé (db_meta : version, identifiant de base)');
  const zr = new R.ZonageRepository(db), fr = new R.FicheRepository(db);
  const id1 = zr.insertRecord({ numero_fiche: '14', batiment: 'B1', niveau: 'RDC', local_code: '101', description: 'Labo', ded_max: '10', ded_ambiant: '1', scellee: true });
  const id2 = zr.insertRecord({ numero_fiche: '14', batiment: 'B1', niveau: 'RDC', local_code: '102', description: 'Couloir', ded_max: '0' }, [{ phase_exploitation: 'Maintenance', ed_max_1h: '5', ed_max_1mois: '200' }]);
  ok(zr.getRecord(id1).zonage_radioprotection === 'ZCV' && zr.getRecord(id2).zonage_radioprotection === 'ZS' && zr.getRecord(id1).scellee === 1, 'enregistrement des locaux avec zonage recalculé (phases comprises)');
  ok(+readDbMeta(db.dbPath).revision > 0, 'compteur de révisions incrémenté par les déclencheurs');
  zr.setStatus([id1], 'a_revoir');
  ok(zr.listRecords({ statut_ligne: 'a_revoir' }).length === 1 && zr.listRecords({ statut_ligne: '__aucun__' }).length === 1, 'statut de ligne et filtre par statut');
  ok(zr.listRecords({}, 'labo').length === 1 && zr.distinctValues('niveau').join() === 'RDC', 'recherche libre et valeurs distinctes');
  ok(fr.ensureFichesFromRecords() === 1 && fr.listFiches()[0].nb_locaux === 2 && fr.listSources(fr.listFiches()[0].id).length === 1, 'fiches déduites des lignes (sources distinctes)');
  zr.purgeAndReplace([{ numero_fiche: '14', batiment: 'B1', niveau: 'RDC', local_code: '102', description: 'Couloir', ded_max: '0' }]);
  const reimp = zr.listRecords()[0];
  ok(zr.listPhases(reimp.id).length === 1 && reimp.zonage_radioprotection === 'ZS', 'réimport : phases conservées par la clé métier du local');

  // ---- symboles et coefficients
  const pr = new R.PlanRepository(db), sr = new R.SymbolRepository(db, JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'img', 'symboles', 'catalogue.json'), 'utf8')));
  const pid = pr.upsert({ plan_name: 'P1', batiment: 'B1', niveau: 'RDC', width: 842, height: 595 });
  ok(pr.upsert({ plan_name: 'P1', batiment: 'B1', niveau: 'RDC', width: 900 }) === pid, 'plan : mise à jour sur (nom, bâtiment, niveau)');
  ok(sr.listTypes().length === 14, 'catalogue des 14 symboles chargé');
  const s1 = sr.add(pid, 'balise_gamma', 10, 20, 12), s2 = sr.add(pid, 'apa', 5, 5, 12);
  ok(s1.numero === 1 && s2.numero === 2 && sr.listCoefficients(s1.id).map(c => c.nom).join() === 'Kp,Kd,KR,RCA,S1,S2' && !sr.listCoefficients(s2.id).length, 'symboles numérotés, coefficients de balise créés d’office');
  sr.renumber(pid);
  ok(R.repere(Object.assign(sr.get(s1.id), {}), Object.fromEntries(sr.listTypes().map(t => [t.code, t]))) === 'BG-02', 'renumérotation par type puis position (repère BG-02)');
  const lr = new R.LayerRepository(db);
  ok(lr.listForPlan(pid).length === 6, 'calques de base du plan créés');

  // ---- base réseau partagée : deux postes, coupure, fusion
  const net = path.join(tmp, 'partage', 'zonage_rp_partage.sqlite');
  const posteA = new NetworkSyncService({ dataDir: path.join(tmp, 'A'), settingsFile: path.join(tmp, 'A.json'), localDbPath: path.join(tmp, 'A', 'local.sqlite') });
  fs.mkdirSync(path.join(tmp, 'A'), { recursive: true });
  fs.copyFileSync(db.dbPath, posteA.localDbPath);
  await posteA.startup();
  const msg = await posteA.createNetworkDatabase(net, true);
  ok(/créée/.test(msg) && posteA.mode() === 'reseau' && new R.ZonageRepository(posteA.db).countActive() === 1, 'base réseau créée avec les données du poste A');
  ok(readDbMeta(net).base_uuid !== readDbMeta(db.dbPath).base_uuid, 'nouvel identifiant pour la base réseau');
  fs.mkdirSync(path.join(tmp, 'B'), { recursive: true });
  const posteB = new NetworkSyncService({ dataDir: path.join(tmp, 'B'), settingsFile: path.join(tmp, 'B.json'), localDbPath: path.join(tmp, 'B', 'local.sqlite') });
  await posteB.startup();
  await posteB.connectExisting(net);
  const zA = () => new R.ZonageRepository(posteA.db), zB = () => new R.ZonageRepository(posteB.db);
  const idB = zB().insertRecord({ numero_fiche: '15', batiment: 'B2', niveau: 'R+1', local_code: '201', description: 'Atelier', ded_max: '1' });
  ok(zA().getRecord(idB) && zA().getRecord(idB).zonage_radioprotection === 'ZS', 'saisie du poste B visible directement sur le poste A');
  // A passe hors ligne
  await posteA.setOfflineMode(true);
  ok(posteA.mode() === 'hors_ligne' && fs.existsSync(posteA.basePath), 'mode hors ligne : copie locale et état de référence');
  const firstA = zA().listRecords()[0];
  zA().updateRecord(firstA.id, { observations: 'vu hors ligne' });
  const idOff = zA().insertRecord({ numero_fiche: '16', batiment: 'B3', niveau: 'SS', local_code: '001', description: 'Cave', ded_max: '0' });
  zB().updateRecord(idB, { observations: 'modifié sur le réseau' });
  zB().updateRecord(firstA.id, { description: 'Couloir (réseau)' });   // même ligne modifiée des deux côtés
  const rec = await posteA.setOfflineMode(false);
  ok(/fusion/.test(rec) && posteA.mode() === 'reseau', 'reconnexion avec fusion : ' + rec);
  const all = zA().listRecords();
  ok(all.some(r => r.local_code === '001' && r.description === 'Cave'), 'ligne ajoutée hors ligne envoyée au réseau');
  ok(all.find(r => r.id === firstA.id).description === 'Couloir (réseau)' && all.find(r => r.id === firstA.id).observations !== 'vu hors ligne', 'ligne modifiée des deux côtés : version réseau conservée');
  ok(all.find(r => r.id === idB).observations === 'modifié sur le réseau', 'modification des autres postes conservée');
  ok(fs.readdirSync(path.join(tmp, 'A', 'sauvegardes')).some(f => /hors_ligne_fusionnee/.test(f)), 'copie hors ligne archivée');
  // réseau perdu : bascule automatique
  fs.renameSync(path.join(tmp, 'partage'), path.join(tmp, 'partage_coupe'));
  const r2 = await posteB.autoReconcile();
  ok(/perdu/.test(r2) && posteB.mode() === 'hors_ligne', 'réseau perdu : bascule automatique hors ligne');
  const idB2 = zB().insertRecord({ numero_fiche: '15', batiment: 'B2', niveau: 'R+1', local_code: '202', description: 'Bureau', ded_max: '0' });
  fs.renameSync(path.join(tmp, 'partage_coupe'), path.join(tmp, 'partage'));
  const r3 = await posteB.autoReconcile();
  ok(/envoyées|fusion/.test(r3) && posteB.mode() === 'reseau' && zA().listRecords().some(r => r.local_code === '202'), 'réseau revenu : modifications hors ligne envoyées (' + r3 + ')');
  void idB2;
  void idOff;
  console.log(`test_zonage_db : ${n} contrôles OK`);
})().catch(e => { console.error(e); process.exit(1); });
