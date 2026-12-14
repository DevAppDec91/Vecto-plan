/* Base réseau SQLite PARTAGÉE (comportement de PDF Room Vectorizer V6.9) :
   - en ligne : lecture et écriture directes dans le fichier SQLite du partage réseau ; une copie locale est
     rafraîchie régulièrement pour le travail hors ligne ;
   - hors ligne (réseau perdu ou mode forcé) : bascule sur la copie locale ;
   - reconnexion : réconciliation par numéro de révision (db_meta) avec fusion ligne à ligne à trois voies. */
'use strict';
const fs = require('fs');
const path = require('path');
const { DatabaseManager, ouvrir, Conn, readDbMeta, copyDatabase, pushDatabase } = require('./db');

/* ---------------------------------------------------------------- fusion à trois voies (data/merge.py) */
const MERGE_TABLES = [['fiches', []], ['fiche_sources', [['fiche_id', 'fiches']]], ['zonage_records', []], ['zonage_phases', [['record_id', 'zonage_records']]],
  ['plan_layers', [['plan_id', 'plans']]], ['plan_symbols', [['plan_id', 'plans']]], ['symbol_coefficients', [['symbol_id', 'plan_symbols']]]];
const REPORT_ONLY_TABLES = ['plans', 'plan_rooms', 'room_record_matches', 'zonage_color_rules'];
const IGNORED = new Set(['created_at', 'updated_at']);

function rows(c, table) {
  let cols;
  try { cols = c.all(`PRAGMA table_info(${table})`).map(r => r.name); } catch (e) { return [[], new Map()]; }
  if (!cols.length) return [[], new Map()];
  const m = new Map();
  for (const r of c.all(`SELECT ${cols.join(', ')} FROM ${table}`)) m.set(Number(r[cols[0]]), cols.slice(1).map(k => r[k]));
  return [cols, m];
}
const comparable = (cols, row) => JSON.stringify(cols.slice(1).map((c, i) => (IGNORED.has(c) ? null : row[i])));
function diff(cols, base, other) {
  const ins = new Set(), del = new Set(), upd = new Set();
  for (const k of other.keys()) if (!base.has(k)) ins.add(k);
  for (const k of base.keys()) if (!other.has(k)) del.add(k); else if (comparable(cols, base.get(k)) !== comparable(cols, other.get(k))) upd.add(k);
  return [ins, upd, del];
}
function threeWayMerge(basePath, localPath, netPath) {
  const report = { applied: {}, conflicts: {}, unmerged: [] };
  const bdb = ouvrir(basePath, { readOnly: true }), ldb = ouvrir(localPath, { readOnly: true }), ndb = ouvrir(netPath);
  const b = new Conn(bdb), l = new Conn(ldb), n = new Conn(ndb);
  try {
    for (const t of REPORT_ONLY_TABLES) {
      const [cols, bm] = rows(b, t), [, lm] = rows(l, t);
      if (cols.length && diff(cols, bm, lm).some(x => x.size)) report.unmerged.push(t);
    }
    n.exec('BEGIN IMMEDIATE');
    try {
      const idMaps = {};
      for (const [table, fks] of MERGE_TABLES) {
        const [cols, bm] = rows(b, table), [lcols, lm] = rows(l, table), [ncols, nm] = rows(n, table);
        if (!cols.length || !lcols.length || !ncols.length) continue;
        const common = lcols.filter(c => ncols.includes(c));
        const same = (x, y) => x.join() === y.join();
        const [lIns, lUpd, lDel] = same(lcols, cols) ? diff(cols, bm, lm) : [new Set([...lm.keys()].filter(k => !bm.has(k))), new Set(), new Set([...bm.keys()].filter(k => !lm.has(k)))];
        const [, nUpd, nDel] = same(ncols, cols) ? diff(cols, bm, nm) : [new Set(), new Set(), new Set([...bm.keys()].filter(k => !nm.has(k)))];
        const touched = new Set([...nUpd, ...nDel]);
        let applied = 0, conflicts = 0;
        const idMap = {}, lidx = Object.fromEntries(lcols.map((c, i) => [c, i]));
        const mapped = row => {
          const v = {};
          for (const c of common) if (c !== 'id') v[c] = row[lidx[c] - 1];
          for (const [col, parent] of fks) {
            if (v[col] === null || v[col] === undefined) continue;
            const ref = Number(v[col]), pm = idMaps[parent] || {};
            if (ref in pm) v[col] = pm[ref];
            else if (!n.get(`SELECT 1 AS x FROM ${parent} WHERE id = ?`, ref)) return null;
          }
          return v;
        };
        for (const id of [...lDel].sort((x, y) => x - y)) { if (touched.has(id)) { conflicts++; continue; } n.run(`DELETE FROM ${table} WHERE id = ?`, id); applied++; }
        for (const id of [...lUpd].sort((x, y) => x - y)) {
          if (touched.has(id)) { conflicts++; continue; }
          const v = mapped(lm.get(id)); if (!v) { conflicts++; continue; }
          n.run(`UPDATE ${table} SET ` + Object.keys(v).map(k => `${k} = ?`).join(', ') + ' WHERE id = ?', ...Object.values(v), id); applied++;
        }
        for (const id of [...lIns].sort((x, y) => x - y)) {
          const v = mapped(lm.get(id)); if (!v) { conflicts++; continue; }
          if (table === 'fiches') {
            const ex = n.get('SELECT id FROM fiches WHERE numero_fiche = ?', v.numero_fiche);
            if (ex) { idMap[id] = ex.id; conflicts++; continue; }
          }
          idMap[id] = n.run(`INSERT INTO ${table} (${Object.keys(v).join(', ')}) VALUES (${Object.keys(v).map(() => '?').join(', ')})`, ...Object.values(v)).id; applied++;
        }
        idMaps[table] = idMap; report.applied[table] = applied; report.conflicts[table] = conflicts;
      }
      n.exec('COMMIT');
    } catch (e) { try { n.exec('ROLLBACK'); } catch (e2) { /* */ } throw e; }
  } finally { bdb.close(); ldb.close(); ndb.close(); }
  report.conflictCount = Object.values(report.conflicts).reduce((a, x) => a + x, 0);
  const total = Object.values(report.applied).reduce((a, x) => a + x, 0);
  const parts = [`${total} modification(s) hors ligne fusionnée(s)`];
  if (report.conflictCount) parts.push(`${report.conflictCount} ligne(s) modifiée(s) des deux côtés : version réseau conservée`);
  if (report.unmerged.length) parts.push('plans modifiés hors ligne non fusionnés (' + report.unmerged.join(', ') + ')');
  report.summary = parts.join(' ; ');
  return report;
}

/* ---------------------------------------------------------------- service de base réseau */
const stamp = () => { const d = new Date(), p = v => String(v).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

class NetworkSyncService {
  constructor({ dataDir, settingsFile, localDbPath, onRecalcul }) {
    this.dataDir = dataDir;
    this.settingsFile = settingsFile;
    this.localDbPath = localDbPath;
    this.basePath = localDbPath.replace(/\.sqlite$/i, '') + '_base_hors_ligne.sqlite';
    this.db = new DatabaseManager(localDbPath);
    this.switched = false;
    this.lastSnapshot = 0;
    this.lastConflictPath = null;
    this.onRecalcul = onRecalcul || (() => {});
    this.settings = { offline_mode: false, network_db_path: '', network_plan_root: '', auto_sync_enabled: true, auto_sync_plan_files: true, snapshot_base_uuid: '', snapshot_revision: -1 };
    try { Object.assign(this.settings, JSON.parse(fs.readFileSync(settingsFile, 'utf8'))); } catch (e) { /* premier démarrage */ }
  }
  save() { fs.writeFileSync(this.settingsFile, JSON.stringify(this.settings, null, 2)); }
  set(k, v) { this.settings[k] = v; this.save(); }
  update(o) { Object.assign(this.settings, o); this.save(); }

  networkDbPath() { const r = String(this.settings.network_db_path || '').trim(); return r || null; }
  networkPlanRoot() {
    const r = String(this.settings.network_plan_root || '').trim();
    if (r) return r;
    const db = this.networkDbPath();
    return db ? path.join(path.dirname(db), 'v68_plan_assets') : null;
  }
  isOfflineMode() { return !!this.settings.offline_mode; }
  reachable(folder) { try { return fs.existsSync(folder); } catch (e) { return false; } }
  networkAvailable() { const p = this.networkDbPath(); return !!p && this.reachable(path.dirname(p)); }
  planNetworkAvailable() { const r = this.networkPlanRoot(); return !!r && (this.reachable(path.dirname(r)) || this.reachable(r)); }
  isOnNetwork() { const n = this.networkDbPath(); return !!n && path.resolve(this.db.dbPath) === path.resolve(n); }
  mode() { if (!this.networkDbPath()) return 'local'; return this.isOnNetwork() ? 'reseau' : 'hors_ligne'; }
  statusText() { return { local: 'Base locale (aucune base réseau)', reseau: 'Base réseau partagée : ' + this.networkDbPath(), hors_ligne: 'Hors ligne : copie locale de la base réseau' }[this.mode()]; }
  consumeSwitch() { const s = this.switched; this.switched = false; return s; }

  async goOffline() {
    if (fs.existsSync(this.localDbPath) && !fs.existsSync(this.basePath)) await copyDatabase(this.localDbPath, this.basePath);
    await this.switchTo(this.localDbPath);
  }
  async switchTo(p) {
    if (path.resolve(this.db.dbPath) !== path.resolve(p)) { this.db.switchTo(p); this.switched = true; }
    await this.initializeActive();
  }
  async initializeActive() {
    for (let i = 0; i < 3; i++) {
      try { this.db.initialize(); return; } catch (e) {
        if (/duplicate column|locked|busy/i.test(e.message)) { await sleep(500 * (i + 1)); continue; }
        throw e;
      }
    }
    this.db.initialize();
  }
  async snapshot(force = false) {
    const net = this.networkDbPath();
    if (!net || !fs.existsSync(net)) return;
    if (!force) {
      const changed = String(readDbMeta(net).revision ?? '') !== String(this.settings.snapshot_revision ?? '');
      if (!changed && Date.now() - this.lastSnapshot < 300000) return;
    }
    await copyDatabase(net, this.localDbPath);
    const m = readDbMeta(this.localDbPath);
    this.update({ snapshot_base_uuid: m.base_uuid || '', snapshot_revision: parseInt(m.revision || 0, 10) || 0 });
    this.lastSnapshot = Date.now();
  }

  async startup() {
    const net = this.networkDbPath();
    if (!net) { await this.switchTo(this.localDbPath); return 'Base locale (aucune base réseau configurée).'; }
    if (this.isOfflineMode()) { await this.goOffline(); return 'Mode hors ligne forcé : travail sur la copie locale de la base réseau.'; }
    if (!this.reachable(path.dirname(net))) { await this.goOffline(); return `Base réseau indisponible (${net}) : travail hors ligne sur la copie locale.`; }
    if (!fs.existsSync(net)) { await this.switchTo(this.localDbPath); await this.createNetworkDatabase(net, true); return 'Base réseau SQLite créée à partir de la base locale : ' + net; }
    return this.reconnect(true);
  }
  async afterLocalChange() {
    const m = this.mode();
    if (m === 'reseau') { try { await this.snapshot(false); } catch (e) { return `Enregistré dans la base réseau (copie hors ligne non rafraîchie : ${e.message}).`; } return 'Enregistré directement dans la base réseau partagée.'; }
    if (m === 'hors_ligne') return 'Hors ligne : modification enregistrée dans la copie locale (envoyée à la reconnexion).';
    return 'Enregistré dans la base locale.';
  }
  async autoReconcile() {
    const net = this.networkDbPath();
    if (!net) return 'Aucune base réseau configurée.';
    if (this.isOfflineMode()) return 'Mode hors ligne forcé : veille de synchronisation inactive.';
    if (this.isOnNetwork()) {
      if (this.reachable(path.dirname(net)) && fs.existsSync(net)) { await this.snapshot(false); return 'Base réseau partagée active : ' + net; }
      await this.goOffline(); return 'Réseau perdu : bascule automatique sur la copie locale (hors ligne).';
    }
    if (!this.reachable(path.dirname(net))) return 'Base réseau toujours indisponible : ' + net;
    return this.reconnect();
  }
  async reconnect(initial = false) {
    const net = this.networkDbPath();
    this.lastConflictPath = null;
    if (!fs.existsSync(net)) { await this.pushLocal(net); await this.finishOnline(net); return 'Base réseau recréée depuis la copie locale : ' + net; }
    const nm = readDbMeta(net), lm = readDbMeta(this.localDbPath), bm = fs.existsSync(this.basePath) ? readDbMeta(this.basePath) : {};
    let refUuid, refRev;
    if (Object.keys(bm).length) { refUuid = bm.base_uuid || ''; refRev = parseInt(bm.revision || 0, 10) || 0; }
    else { refUuid = String(this.settings.snapshot_base_uuid || ''); refRev = parseInt(this.settings.snapshot_revision ?? -1, 10); if (isNaN(refRev)) refRev = -1; }
    const localChanged = Object.keys(lm).length > 0 && (lm.base_uuid !== refUuid || (parseInt(lm.revision || 0, 10) || 0) !== refRev);
    const netChanged = nm.base_uuid !== refUuid || (parseInt(nm.revision || 0, 10) || 0) !== refRev;
    if (localChanged && !refUuid) { const saved = await this.keepLocal('avant_connexion'); await this.finishOnline(net); return `Base réseau partagée : ${net} (ancienne base locale conservée : ${path.basename(saved)}).`; }
    if (!localChanged) { await this.finishOnline(net); return initial ? 'Base réseau partagée : ' + net : 'Reconnexion : base réseau partagée réactivée.'; }
    if (!netChanged) { await this.pushLocal(net); await this.finishOnline(net); return 'Reconnexion : modifications faites hors ligne envoyées vers la base réseau.'; }
    if (Object.keys(bm).length && bm.base_uuid === nm.base_uuid) {
      const saved = await this.keepLocal('hors_ligne_fusionnee');
      const merge = threeWayMerge(this.basePath, this.localDbPath, net);
      await this.finishOnline(net);
      this.onRecalcul(this.db);
      if (merge.conflictCount || merge.unmerged.length) { this.lastConflictPath = saved; return `Reconnexion avec fusion : ${merge.summary}. Copie hors ligne archivée : ${saved}`; }
      return `Reconnexion avec fusion : ${merge.summary}.`;
    }
    const saved = await this.keepLocal('conflit');
    this.lastConflictPath = saved;
    await this.finishOnline(net);
    return `CONFLIT : la base réseau a été remplacée pendant le travail hors ligne. La base réseau fait foi ; vos modifications hors ligne sont conservées dans ${saved}.`;
  }
  async finishOnline(net) { await this.switchTo(net); await this.snapshot(true); try { fs.unlinkSync(this.basePath); } catch (e) { /* */ } }
  async keepLocal(label) {
    const dir = path.join(this.dataDir, label === 'conflit' ? 'conflits' : 'sauvegardes');
    fs.mkdirSync(dir, { recursive: true });
    const target = path.join(dir, `${path.basename(this.localDbPath, '.sqlite')}_${label}_${stamp()}.sqlite`);
    if (fs.existsSync(this.localDbPath)) await copyDatabase(this.localDbPath, target);
    return target;
  }
  async pushLocal(net) {
    if (!fs.existsSync(this.localDbPath)) { new DatabaseManager(net).initialize(); return; }
    await pushDatabase(this.localDbPath, net);
  }
  async setOfflineMode(on) {
    this.set('offline_mode', !!on);
    if (!this.networkDbPath()) return 'Aucune base réseau configurée.';
    if (on) { if (this.isOnNetwork()) { try { await this.snapshot(true); } catch (e) { /* */ } await this.goOffline(); } return 'Mode hors ligne : travail sur la copie locale.'; }
    if (this.networkAvailable()) return this.reconnect();
    return 'Mode en ligne demandé, mais la base réseau est indisponible.';
  }
  async createNetworkDatabase(p, copyCurrent = true) {
    if (fs.existsSync(p)) throw new Error('Le fichier existe déjà : ' + p);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    if (copyCurrent && fs.existsSync(this.db.dbPath)) {
      await pushDatabase(this.db.dbPath, p);
      const d = ouvrir(p);
      try { d.exec("UPDATE db_meta SET value = lower(hex(randomblob(16))) WHERE key = 'base_uuid'"); } finally { d.close(); }
    }
    new DatabaseManager(p).initialize();
    this.update({ network_db_path: p, offline_mode: false });
    try { fs.unlinkSync(this.basePath); } catch (e) { /* */ }
    await this.switchTo(p); await this.snapshot(true);
    return 'Base réseau SQLite créée : ' + p;
  }
  async connectExisting(p) {
    if (!fs.existsSync(p)) throw new Error('Fichier introuvable : ' + p);
    const saved = this.mode() !== 'reseau' && fs.existsSync(this.localDbPath) ? await this.keepLocal('avant_connexion') : null;
    this.update({ network_db_path: p, offline_mode: false, snapshot_base_uuid: '', snapshot_revision: -1 });
    try { fs.unlinkSync(this.basePath); } catch (e) { /* */ }
    await this.switchTo(p); await this.snapshot(true);
    return 'Connecté à la base réseau partagée : ' + p + (saved ? ` (ancienne base locale conservée : ${path.basename(saved)})` : '');
  }
  async disconnect() {
    if (this.isOnNetwork()) { try { await this.snapshot(true); } catch (e) { /* */ } }
    this.update({ network_db_path: '', offline_mode: false, snapshot_base_uuid: '', snapshot_revision: -1 });
    try { fs.unlinkSync(this.basePath); } catch (e) { /* */ }
    await this.switchTo(this.localDbPath);
    return 'Base locale : la base réseau n\'est plus utilisée par ce poste (la copie locale est conservée).';
  }

  /* fichiers de plan (SVG, DXF, aperçu) : copie vers le dossier réseau des plans */
  buildNetworkPlanPaths(planName, bat, niv, files) {
    const root = this.networkPlanRoot();
    const out = {};
    const safe = v => String(v || '').trim().replace(/[/\\]/g, '_');
    const dir = root ? path.join(root, safe(bat) || 'sans_batiment', safe(niv) || 'sans_niveau', safe(planName) || 'plan') : null;
    for (const [k, f] of Object.entries(files)) out[k.replace('_path', '_network_path')] = dir && f ? path.join(dir, path.basename(f)) : '';
    return out;
  }
  syncPlanFiles(plan) {
    if (this.isOfflineMode()) return { ok: false, msg: 'Mode hors ligne actif : fichiers de plan conservés localement.' };
    if (!this.settings.auto_sync_plan_files) return { ok: false, msg: 'Synchronisation automatique des fichiers de plan désactivée.' };
    if (!this.networkPlanRoot()) return { ok: false, msg: 'Aucun emplacement réseau des plans configuré.' };
    if (!this.planNetworkAvailable()) return { ok: false, msg: 'Emplacement réseau des plans indisponible : synchronisation différée.' };
    const copied = [];
    for (const k of ['svg', 'dxf', 'preview']) {
      const l = plan[k + '_path'], n = plan[k + '_network_path'];
      if (l && n && fs.existsSync(l)) { fs.mkdirSync(path.dirname(n), { recursive: true }); fs.copyFileSync(l, n); copied.push(path.basename(n)); }
    }
    return copied.length ? { ok: true, msg: 'Fichiers de plan synchronisés : ' + copied.join(', ') + '.' } : { ok: false, msg: 'Aucun fichier de plan à synchroniser.' };
  }
  reconcilePlanFiles(plan) {
    if (this.isOfflineMode()) return 'Mode hors ligne actif : veille de synchronisation des plans inactive.';
    if (!this.networkPlanRoot()) return 'Aucun emplacement réseau des plans configuré.';
    if (!this.planNetworkAvailable()) return 'Emplacement réseau des plans indisponible.';
    const up = [];
    for (const k of ['svg', 'dxf', 'preview']) {
      const l = String(plan[k + '_path'] || '').trim(), n = String(plan[k + '_network_path'] || '').trim();
      if (!l || !n) continue;
      const le = fs.existsSync(l), ne = fs.existsSync(n);
      if (le && ne) {
        const lt = fs.statSync(l).mtimeMs, nt = fs.statSync(n).mtimeMs;
        if (lt > nt + 1000) { fs.copyFileSync(l, n); up.push(path.basename(l) + ' → réseau'); } else if (nt > lt + 1000) { fs.copyFileSync(n, l); up.push(path.basename(n) + ' → local'); }
      } else if (le) { fs.mkdirSync(path.dirname(n), { recursive: true }); fs.copyFileSync(l, n); up.push(path.basename(l) + ' → réseau'); }
      else if (ne) { fs.mkdirSync(path.dirname(l), { recursive: true }); fs.copyFileSync(n, l); up.push(path.basename(n) + ' → local'); }
    }
    return up.length ? 'Réconciliation fichiers de plan : ' + up.join(', ') + '.' : 'Aucune différence sur les fichiers de plan.';
  }
}

module.exports = { NetworkSyncService, threeWayMerge };
