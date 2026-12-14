/* Base SQLite du zonage RP, même fichier et même schéma que PDF Room Vectorizer V6.9 (schema_v69.sql).
   Accès direct au fichier (module node:sqlite intégré à Electron) : la base réseau partagée fonctionne comme dans
   l'application Python (verrous SQLite, journal DELETE adapté aux partages SMB, attente des verrous). */
'use strict';
const fs = require('fs');
const path = require('path');
const { DatabaseSync, backup } = require('node:sqlite');
const Z = require('../../shared/zonage');

const BUSY_TIMEOUT_MS = 20000;
const SCHEMA_PATH = path.join(__dirname, 'schema_v69.sql');

/* valeurs acceptées par node:sqlite (pas d'undefined ni de booléen) */
const bind = v => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : (typeof v === 'object' && v !== null && !(v instanceof Uint8Array) ? JSON.stringify(v) : v));
const plain = r => (r ? Object.assign({}, r) : r);

class Conn {
  constructor(db) { this.db = db; this._st = new Map(); }
  st(sql) { let s = this._st.get(sql); if (!s) { s = this.db.prepare(sql); this._st.set(sql, s); } return s; }
  all(sql, ...p) { return this.st(sql).all(...p.map(bind)).map(plain); }
  get(sql, ...p) { return plain(this.st(sql).get(...p.map(bind))); }
  run(sql, ...p) { const r = this.st(sql).run(...p.map(bind)); return { changes: Number(r.changes), id: Number(r.lastInsertRowid) }; }
  exec(sql) { this.db.exec(sql); }
}

function ouvrir(file, { readOnly = false } = {}) {
  const db = new DatabaseSync(file, { readOnly, timeout: BUSY_TIMEOUT_MS });
  db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`);
  if (!readOnly) db.exec('PRAGMA foreign_keys = ON');
  return db;
}

class DatabaseManager {
  constructor(dbPath) { this.dbPath = dbPath; fs.mkdirSync(path.dirname(dbPath), { recursive: true }); }
  switchTo(p) { this.dbPath = p; }

  initialize() {
    const db = ouvrir(this.dbPath);
    const c = new Conn(db);
    try {
      c.exec('PRAGMA journal_mode = DELETE');
      // colonnes des versions intermédiaires d'abord (le schéma crée des index dessus)
      this.addV681Columns(c);
      this.ensureColumns(c, 'zonage_records', extraCols());
      c.exec(fs.readFileSync(SCHEMA_PATH, 'utf8'));
      this.ensureColumns(c, 'zonage_records', extraCols());
      this.applyV681Migrations(c);
    } finally { db.close(); }
  }
  tableExists(c, t) { return !!c.get("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = ?", t); }
  ensureColumns(c, table, cols) {
    if (!this.tableExists(c, table)) return;
    const have = new Set(c.all(`PRAGMA table_info(${table})`).map(r => r.name));
    for (const [n, def] of Object.entries(cols)) if (!have.has(n)) c.exec(`ALTER TABLE ${table} ADD COLUMN ${n} ${def}`);
  }
  addV681Columns(c) {
    this.ensureColumns(c, 'plans', { svg_network_path: 'TEXT', dxf_network_path: 'TEXT', preview_network_path: 'TEXT',
      files_sync_status: "TEXT NOT NULL DEFAULT 'local_only'", last_file_sync_at: 'TEXT', svg_last_modified_at: 'TEXT',
      dxf_last_modified_at: 'TEXT', preview_last_modified_at: 'TEXT' });
    this.ensureColumns(c, 'plan_rooms', { fill_color: 'TEXT', stroke_color: 'TEXT', color_source_field: 'TEXT', color_source_value: 'TEXT', linked_zonage_record_id: 'INTEGER' });
    this.ensureColumns(c, 'room_record_matches', { applied_color: 'TEXT', applied_stroke_color: 'TEXT', color_source_field: 'TEXT', color_source_value: 'TEXT' });
  }
  applyV681Migrations(c) {
    this.addV681Columns(c);
    c.exec(`CREATE INDEX IF NOT EXISTS idx_plans_files_sync_status ON plans(files_sync_status);
      CREATE INDEX IF NOT EXISTS idx_plan_rooms_linked_record ON plan_rooms(linked_zonage_record_id);`);
    const regles = [
      ['zonage_radioprotection', 'zone non classée', '#D9D9D9', '#7A7A7A', 10], ['zonage_radioprotection', 'zone surveillée', '#70AD47', '#3F6F28', 10],
      ['zonage_radioprotection', 'zone contrôlée verte', '#00B050', '#0B5F32', 10], ['zonage_radioprotection', 'zone contrôlée jaune', '#FFD966', '#8A6D1D', 10],
      ['zonage_radioprotection', 'zone contrôlée orange', '#F4B183', '#A95718', 10], ['zonage_radioprotection', 'zone contrôlée rouge', '#FF0000', '#8E0000', 10],
      ['type_zone', 'surveillée', '#70AD47', '#3F6F28', 20], ['type_zone', 'contrôlée verte', '#00B050', '#0B5F32', 20],
      ['type_zone', 'contrôlée jaune', '#FFD966', '#8A6D1D', 20], ['type_zone', 'contrôlée orange', '#F4B183', '#A95718', 20],
      ['type_zone', 'contrôlée rouge', '#FF0000', '#8E0000', 20],
      ['zonage_radioprotection', 'ZND', '#D9D9D9', '#7A7A7A', 10], ['zonage_radioprotection', 'ZNC', '#D9D9D9', '#7A7A7A', 10],
      ['zonage_radioprotection', 'ZS', '#70AD47', '#3F6F28', 10], ['zonage_radioprotection', 'ZC', '#00B050', '#0B5F32', 10],
      ['zonage_radioprotection', 'ZCV', '#00B050', '#0B5F32', 10], ['zonage_radioprotection', 'ZCJ', '#FFD966', '#8A6D1D', 10],
      ['zonage_radioprotection', 'ZCO', '#F4B183', '#A95718', 10], ['zonage_radioprotection', 'ZCR', '#FF0000', '#8E0000', 10]];
    for (const r of regles) c.run('INSERT OR IGNORE INTO zonage_color_rules(field_name, field_value, fill_color, stroke_color, priority) VALUES (?, ?, ?, ?, ?)', ...r);
  }

  /* transaction courte : ouverture, BEGIN, fn(conn), COMMIT, fermeture (comme PRV69 : aucun verrou gardé sur le partage) */
  tx(fn, { readOnly = false } = {}) {
    const db = ouvrir(this.dbPath, { readOnly });
    const c = new Conn(db);
    try {
      if (readOnly) return fn(c);
      c.exec('BEGIN');
      try { const r = fn(c); c.exec('COMMIT'); return r; } catch (e) { try { c.exec('ROLLBACK'); } catch (e2) { /* déjà annulée */ } throw e; }
    } finally { db.close(); }
  }
  lire(fn) { return this.tx(fn, { readOnly: true }); }
}
function extraCols() {
  const o = {};
  for (const f of Z.ZONE_EXTRA_FIELDS) o[f] = Z.INTEGER_RECORD_FIELDS.has(f) ? 'INTEGER NOT NULL DEFAULT 0' : 'TEXT';
  return o;
}

/* métadonnées (revision, base_uuid) d'une base, en lecture seule ; {} si absente */
function readDbMeta(file) {
  if (!file || !fs.existsSync(file)) return {};
  let db;
  try {
    db = ouvrir(file, { readOnly: true });
    const o = {};
    for (const r of db.prepare('SELECT key, value FROM db_meta').all()) o[String(r.key)] = String(r.value);
    return o;
  } catch (e) { return {}; } finally { try { db && db.close(); } catch (e) { /* */ } }
}

/* copie cohérente d'une base par l'API de sauvegarde SQLite (comme PRV69), vers un fichier temporaire puis
   remplacement atomique ; la date de modification de la source est conservée */
async function copyDatabase(src, target) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = target + '.' + process.pid + '.' + Date.now() + '.tmp';
  const db = ouvrir(src, { readOnly: true });
  try {
    await backup(db, tmp);
    db.close();
    fs.renameSync(tmp, target);
    const st = fs.statSync(src); fs.utimesSync(target, st.atime, st.mtime);
  } catch (e) {
    try { db.close(); } catch (e2) { /* déjà fermée */ }
    try { fs.unlinkSync(tmp); } catch (e2) { /* */ }
    throw e;
  }
}
/* envoie une base dans une autre par l'API de sauvegarde : la base cible reste le même fichier,
   les verrous des autres postes sont respectés (pas de remplacement d'un fichier ouvert) */
async function pushDatabase(src, dst) {
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  const db = ouvrir(src, { readOnly: true });
  try { await backup(db, dst); } finally { db.close(); }
}

module.exports = { DatabaseManager, Conn, ouvrir, readDbMeta, copyDatabase, pushDatabase, BUSY_TIMEOUT_MS, SCHEMA_PATH };
