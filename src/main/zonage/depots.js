/* Accès aux tables de la base V6.9 (portage des dépôts de PDF Room Vectorizer : zonage, phases, fiches, sources,
   plans, pièces, correspondances, règles de couleur, calques, symboles, coefficients, modèles Excel). */
'use strict';
const fs = require('fs');
const path = require('path');
const Z = require('../../shared/zonage');

const SOURCE_FIELDS = ['source_sheet', 'source_row_index'];
const INSERTABLE = Z.ALL_RECORD_FIELDS.concat(SOURCE_FIELDS);
const PHASE_FIELDS = ['ordre', 'phase_exploitation', 'ed_max_1h', 'ed_max_1mois'];
const FICHE_FIELDS = ['nom_feuille'].concat(Z.FICHE_HEADER_COLUMNS.map(c => c[1]));
const FSOURCE_FIELDS = Z.FICHE_SOURCE_COLUMNS.map(c => c[1]);
const naturalKey = v => String(v ?? '').split(/(\d+)/).map(t => (/^\d+$/.test(t) ? t.padStart(12, '0') : t.toLowerCase())).join('');
const s = v => String(v ?? '').trim();

class ZonageRepository {
  constructor(db) { this.db = db; }
  countActive() { return this.db.lire(c => c.get('SELECT COUNT(*) AS n FROM zonage_records WHERE is_deleted = 0').n); }
  listRecords(filters = {}, text = '') {
    const cl = ['is_deleted = 0'], p = [];
    for (const f of Z.FILTERABLE_FIELDS.concat(['numero_fiche'])) if (filters[f]) { cl.push(`${f} = ?`); p.push(filters[f]); }
    if (filters.statut_ligne !== undefined && filters.statut_ligne !== '') {
      if (filters.statut_ligne === '__aucun__') cl.push("COALESCE(statut_ligne, '') = ''"); else { cl.push('statut_ligne = ?'); p.push(filters.statut_ligne); }
    }
    if (text) { const like = '%' + text.trim() + '%'; cl.push('(batiment LIKE ? OR niveau LIKE ? OR local_code LIKE ? OR description LIKE ? OR numero_fiche LIKE ?)'); p.push(like, like, like, like, like); }
    const sql = 'SELECT id, ' + INSERTABLE.join(', ') + ' FROM zonage_records WHERE ' + cl.join(' AND ') + ' ORDER BY batiment, niveau, local_code, id';
    return this.db.lire(c => c.all(sql, ...p));
  }
  listFicheRecords(numero) {
    return this.db.lire(c => c.all('SELECT id, ' + INSERTABLE.join(', ') + ' FROM zonage_records WHERE is_deleted = 0 AND numero_fiche = ? ' +
      'ORDER BY CASE WHEN source_row_index IS NULL THEN 1 ELSE 0 END, source_row_index, id', String(numero)));
  }
  distinctValues(field) {
    if (!Z.FILTERABLE_FIELDS.includes(field)) return [];
    return this.db.lire(c => c.all(`SELECT DISTINCT ${field} AS v FROM zonage_records WHERE is_deleted = 0 AND COALESCE(${field}, '') <> '' ORDER BY ${field}`).map(r => String(r.v)));
  }
  getRecord(id) { return this.db.lire(c => c.get('SELECT id, ' + INSERTABLE.join(', ') + ' FROM zonage_records WHERE id = ? AND is_deleted = 0', id)) || null; }
  listPhases(id, conn) {
    const q = c => c.all('SELECT id, ' + PHASE_FIELDS.join(', ') + ' FROM zonage_phases WHERE record_id = ? ORDER BY ordre, id', id);
    return conn ? q(conn) : this.db.lire(q);
  }
  phasesByRecord(ids) {
    ids = [...ids].map(Number);
    const out = {}; for (const i of ids) out[i] = [];
    if (!ids.length) return out;
    this.db.lire(c => {
      for (let k = 0; k < ids.length; k += 500) {
        const ch = ids.slice(k, k + 500);
        for (const r of c.all('SELECT record_id, id, ' + PHASE_FIELDS.join(', ') + ' FROM zonage_phases WHERE record_id IN (' + ch.map(() => '?').join(',') + ') ORDER BY record_id, ordre, id', ...ch)) {
          const o = { id: r.id }; for (const f of PHASE_FIELDS) o[f] = r[f];
          out[r.record_id].push(o);
        }
      }
    });
    return out;
  }
  replacePhases(id, phases, conn) {
    const run = c => {
      c.run('DELETE FROM zonage_phases WHERE record_id = ?', id);
      phases.forEach((ph, i) => {
        if (!['phase_exploitation', 'ed_max_1h', 'ed_max_1mois'].some(k => s(ph[k]))) return;
        c.run('INSERT INTO zonage_phases (record_id, ordre, phase_exploitation, ed_max_1h, ed_max_1mois) VALUES (?, ?, ?, ?, ?)',
          id, parseInt(ph.ordre, 10) || i + 1, s(ph.phase_exploitation), s(ph.ed_max_1h), s(ph.ed_max_1mois));
      });
      this.recompute(c, [id]);
    };
    return conn ? run(conn) : this.db.tx(run);
  }
  clean(values) {
    const o = {};
    for (const [k, v] of Object.entries(values)) {
      if (Z.INTEGER_RECORD_FIELDS.has(k)) o[k] = typeof v === 'boolean' ? (v ? 1 : 0) : (parseInt(v, 10) || 0);
      else if (INSERTABLE.includes(k)) o[k] = v === undefined ? null : v;
    }
    return o;
  }
  recompute(c, ids) {
    for (const id of ids) {
      const rec = c.get('SELECT * FROM zonage_records WHERE id = ?', id);
      if (!rec) continue;
      const z = Z.resolveZonage(rec, this.listPhases(id, c));
      if (z !== (rec.zonage_radioprotection || '')) c.run('UPDATE zonage_records SET zonage_radioprotection = ? WHERE id = ?', z, id);
    }
  }
  insertRecord(values, phases) {
    values = this.clean(values);
    const cols = INSERTABLE.filter(f => f in values);
    return this.db.tx(c => {
      const id = c.run(`INSERT INTO zonage_records (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, ...cols.map(k => values[k])).id;
      if (phases) this.replacePhases(id, phases, c); else this.recompute(c, [id]);
      return id;
    });
  }
  bulkInsert(rows, conn) {
    rows = rows.map(r => Object.assign(this.clean(r), r._phases ? { _phases: r._phases } : {}));
    if (!rows.length) return [];
    const cols = INSERTABLE.filter(f => rows.some(r => f in r));
    const sql = `INSERT INTO zonage_records (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`;
    const run = c => rows.map(r => {
      const id = c.run(sql, ...cols.map(k => (r[k] === undefined ? null : r[k]))).id;
      if (r._phases && r._phases.length) this.replacePhases(id, r._phases, c); else this.recompute(c, [id]);
      return id;
    });
    return conn ? run(conn) : this.db.tx(run);
  }
  updateRecord(id, values, phases) {
    values = this.clean(values);
    const cols = INSERTABLE.filter(f => f in values);
    this.db.tx(c => {
      if (cols.length) c.run('UPDATE zonage_records SET ' + cols.map(k => `${k} = ?`).join(', ') + ' WHERE id = ?', ...cols.map(k => values[k]), id);
      if (phases) this.replacePhases(id, phases, c); else this.recompute(c, [id]);
    });
  }
  setStatus(ids, status) { this.db.tx(c => { for (const i of ids) c.run('UPDATE zonage_records SET statut_ligne = ? WHERE id = ?', status || '', +i); }); }
  softDelete(id) { this.db.tx(c => c.run('UPDATE zonage_records SET is_deleted = 1 WHERE id = ?', id)); }
  phaseSnapshot(c, where = '', params = []) {
    const snap = new Map();
    for (const r of c.all('SELECT r.id AS rid, ' + Z.RECORD_KEY_FIELDS.map(f => 'r.' + f).join(', ') + ' FROM zonage_records r WHERE r.is_deleted = 0 ' + where, ...params)) {
      const ph = this.listPhases(r.rid, c);
      const k = Z.recordKey(r);
      if (ph.length && !snap.has(k)) snap.set(k, ph);
    }
    return snap;
  }
  purgeAndReplace(rows) {
    this.db.tx(c => {
      const snap = this.phaseSnapshot(c);
      c.run('DELETE FROM zonage_records');
      for (const r of rows) if (!(r._phases && r._phases.length) && snap.has(Z.recordKey(r))) r._phases = snap.get(Z.recordKey(r));
      this.bulkInsert(rows, c);
    });
  }
  replaceFicheRecords(numeros, rows) {
    numeros = numeros.map(String);
    return this.db.tx(c => {
      const marks = numeros.map(() => '?').join(',') || "''";
      const snap = this.phaseSnapshot(c, `AND r.numero_fiche IN (${marks})`, numeros);
      c.run(`DELETE FROM zonage_records WHERE numero_fiche IN (${marks})`, ...numeros);
      for (const r of rows) if (!(r._phases && r._phases.length) && snap.has(Z.recordKey(r))) r._phases = snap.get(Z.recordKey(r));
      return this.bulkInsert(rows, c);
    });
  }
  ensureRuleV69() {
    return this.db.tx(c => {
      const r = c.get("SELECT value FROM db_meta WHERE key = 'zonage_rule'");
      if (r && r.value === '6.9') return false;
      this.recompute(c, c.all('SELECT id FROM zonage_records WHERE is_deleted = 0').map(x => x.id));
      c.run("INSERT OR REPLACE INTO db_meta (key, value) VALUES ('zonage_rule', '6.9')");
      return true;
    });
  }
  recomputeAll() { return this.db.tx(c => { const ids = c.all('SELECT id FROM zonage_records WHERE is_deleted = 0').map(x => x.id); this.recompute(c, ids); return ids.length; }); }
}

class FicheRepository {
  constructor(db) { this.db = db; }
  listFiches() {
    const rows = this.db.lire(c => c.all('SELECT f.id, ' + FICHE_FIELDS.map(x => 'f.' + x).join(', ') + ', ' +
      '(SELECT COUNT(*) FROM zonage_records r WHERE r.is_deleted = 0 AND r.numero_fiche = f.numero_fiche) AS nb_locaux, ' +
      '(SELECT COUNT(*) FROM fiche_sources s WHERE s.fiche_id = f.id) AS nb_sources FROM fiches f WHERE f.is_deleted = 0'));
    return rows.sort((a, b) => (naturalKey(a.numero_fiche) < naturalKey(b.numero_fiche) ? -1 : naturalKey(a.numero_fiche) > naturalKey(b.numero_fiche) ? 1 : 0));
  }
  getByNumero(n) { return this.db.lire(c => c.get('SELECT id, ' + FICHE_FIELDS.join(', ') + ' FROM fiches WHERE numero_fiche = ? AND is_deleted = 0', String(n))) || null; }
  get(id) { return this.db.lire(c => c.get('SELECT id, ' + FICHE_FIELDS.join(', ') + ' FROM fiches WHERE id = ?', id)) || null; }
  upsert(values, conn) {
    const numero = s(values.numero_fiche);
    if (!numero) throw new Error('Le numéro de fiche est obligatoire.');
    const p = {}; for (const f of FICHE_FIELDS) p[f] = s(values[f]);
    p.numero_fiche = numero;
    if (!p.nom_feuille) p.nom_feuille = 'FICHE ' + numero;
    const run = c => {
      const r = c.get('SELECT id FROM fiches WHERE numero_fiche = ?', numero);
      if (r) { c.run('UPDATE fiches SET ' + FICHE_FIELDS.map(f => `${f} = ?`).join(', ') + ', is_deleted = 0 WHERE id = ?', ...FICHE_FIELDS.map(f => p[f]), r.id); return r.id; }
      return c.run(`INSERT INTO fiches (${FICHE_FIELDS.join(', ')}) VALUES (${FICHE_FIELDS.map(() => '?').join(', ')})`, ...FICHE_FIELDS.map(f => p[f])).id;
    };
    return conn ? run(conn) : this.db.tx(run);
  }
  delete(id) { this.db.tx(c => c.run('UPDATE fiches SET is_deleted = 1 WHERE id = ?', id)); }
  listSources(id) { return this.db.lire(c => c.all('SELECT id, ordre, ' + FSOURCE_FIELDS.join(', ') + ' FROM fiche_sources WHERE fiche_id = ? ORDER BY ordre, id', id)); }
  replaceSources(id, sources, conn) {
    const run = c => {
      c.run('DELETE FROM fiche_sources WHERE fiche_id = ?', id);
      sources.forEach((src, i) => {
        const vals = FSOURCE_FIELDS.map(f => s(src[f]));
        if (!vals.some(Boolean)) return;
        c.run(`INSERT INTO fiche_sources (fiche_id, ordre, ${FSOURCE_FIELDS.join(', ')}) VALUES (?, ?, ${FSOURCE_FIELDS.map(() => '?').join(', ')})`, id, i + 1, ...vals);
      });
    };
    return conn ? run(conn) : this.db.tx(run);
  }
  /* fiches manquantes déduites des lignes de zonage (import « Complet ») ; les fiches existantes ne sont pas modifiées */
  ensureFichesFromRecords() {
    let created = 0;
    this.db.tx(c => {
      const numeros = c.all("SELECT DISTINCT TRIM(numero_fiche) AS n FROM zonage_records WHERE is_deleted = 0 AND COALESCE(TRIM(numero_fiche), '') <> ''").map(r => r.n);
      for (const numero of numeros) {
        if (c.get('SELECT 1 AS x FROM fiches WHERE numero_fiche = ?', numero)) continue;
        const recs = c.all('SELECT * FROM zonage_records WHERE is_deleted = 0 AND TRIM(numero_fiche) = ? ORDER BY source_row_index, id', numero);
        const first = recs[0];
        const niveaux = [...new Set(recs.map(r => String(r.niveau || '')))].filter(Boolean).sort();
        const fid = this.upsert({ numero_fiche: numero, n_bat: first.batiment || '', batiment: first.batiment || '', situation_travail: first.situation_travail || '', designation_zones: niveaux.join(', ') }, c);
        const seen = new Set(), sources = [];
        for (const r of recs) {
          const src = { radionucleide: r.radionucleide || '', scellee: +r.scellee ? 'X' : '', non_scellee_poudre: +r.non_scellee_poudre ? 'X' : '',
            non_scellee_liquide: +r.non_scellee_liquide ? 'X' : '', mode_dispersion_incorporation: r.mode_dispersion_incorporation || '', activite_bq: r.activite_bq || '', commentaires: r.commentaires || '' };
          const key = JSON.stringify(Object.values(src));
          if (Object.values(src).some(Boolean) && !seen.has(key)) { seen.add(key); sources.push(src); }
        }
        this.replaceSources(fid, sources, c);
        created++;
      }
    });
    return created;
  }
}

class PlanRepository {
  constructor(db) { this.db = db; }
  listPlans() { return this.db.lire(c => c.all('SELECT * FROM plans ORDER BY batiment, niveau, plan_name, id')); }
  get(id) { return this.db.lire(c => c.get('SELECT * FROM plans WHERE id = ?', id)) || null; }
  forLevel(bat, niv) { return this.db.lire(c => c.get('SELECT * FROM plans WHERE batiment = ? AND niveau = ? ORDER BY id DESC LIMIT 1', bat, niv)) || null; }
  upsert(p) {
    const cols = ['plan_name', 'batiment', 'niveau', 'source_pdf_path', 'svg_path', 'dxf_path', 'preview_path', 'svg_network_path', 'dxf_network_path',
      'preview_network_path', 'files_sync_status', 'last_file_sync_at', 'svg_last_modified_at', 'dxf_last_modified_at', 'preview_last_modified_at',
      'width', 'height', 'unit_name', 'reference_plan_length_pt', 'reference_real_length_cm'];
    const v = Object.assign({ source_pdf_path: '', svg_path: '', dxf_path: '', preview_path: '', svg_network_path: '', dxf_network_path: '', preview_network_path: '',
      files_sync_status: 'local_only', last_file_sync_at: null, svg_last_modified_at: null, dxf_last_modified_at: null, preview_last_modified_at: null,
      width: 0, height: 0, unit_name: 'pt', reference_plan_length_pt: 0, reference_real_length_cm: 0 }, p);
    return this.db.tx(c => {
      c.run(`INSERT INTO plans (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')}) ON CONFLICT(plan_name, batiment, niveau) DO UPDATE SET ` +
        cols.slice(3).map(k => `${k} = excluded.${k}`).join(', ') + ', updated_at = CURRENT_TIMESTAMP', ...cols.map(k => v[k]));
      return c.get('SELECT id FROM plans WHERE plan_name = ? AND batiment = ? AND niveau = ?', v.plan_name, v.batiment, v.niveau).id;
    });
  }
  updateFilePaths(id, vals) {
    const keys = Object.keys(vals).filter(k => vals[k] !== undefined && vals[k] !== null);
    if (!keys.length) return;
    this.db.tx(c => c.run('UPDATE plans SET ' + keys.map(k => `${k} = ?`).join(', ') + ', updated_at = CURRENT_TIMESTAMP WHERE id = ?', ...keys.map(k => vals[k]), id));
  }
  delete(id) { this.db.tx(c => c.run('DELETE FROM plans WHERE id = ?', id)); }
}

class RoomRepository {
  constructor(db) { this.db = db; }
  listForPlan(planId) { return this.db.lire(c => c.all('SELECT * FROM plan_rooms WHERE plan_id = ? ORDER BY id', planId)); }
  /* enregistrement des pièces d'un plan en conservant les identifiants (et donc les correspondances) des pièces existantes */
  syncForPlan(planId, rooms) {
    return this.db.tx(c => {
      const exist = new Map(c.all('SELECT id, room_id_vector FROM plan_rooms WHERE plan_id = ?', planId).map(r => [r.room_id_vector, r.id]));
      const keep = new Set(), ids = {};
      const cols = ['room_label', 'display_name', 'local_code_guess', 'description_guess', 'contour_json', 'bbox_json', 'area', 'source',
        'fill_color', 'stroke_color', 'color_source_field', 'color_source_value', 'linked_zonage_record_id'];
      for (const r of rooms) {
        const id = exist.get(r.room_id_vector);
        if (id) { c.run('UPDATE plan_rooms SET ' + cols.map(k => `${k} = ?`).join(', ') + ', updated_at = CURRENT_TIMESTAMP WHERE id = ?', ...cols.map(k => r[k] ?? null), id); keep.add(id); ids[r.room_id_vector] = id; }
        else ids[r.room_id_vector] = c.run(`INSERT INTO plan_rooms (plan_id, room_id_vector, ${cols.join(', ')}) VALUES (?, ?, ${cols.map(() => '?').join(', ')})`, planId, r.room_id_vector, ...cols.map(k => r[k] ?? null)).id;
      }
      for (const [, id] of exist) if (!keep.has(id) && !Object.values(ids).includes(id)) c.run('DELETE FROM plan_rooms WHERE id = ?', id);
      return ids;
    });
  }
  bulkApplyColors(planId, rows) {
    this.db.tx(c => { for (const r of rows) c.run('UPDATE plan_rooms SET fill_color = ?, stroke_color = ?, color_source_field = ?, color_source_value = ?, linked_zonage_record_id = ?, updated_at = CURRENT_TIMESTAMP WHERE plan_id = ? AND id = ?',
      r.fill_color, r.stroke_color, r.color_source_field, r.color_source_value, r.linked_zonage_record_id, planId, r.id); });
  }
}

class MatchRepository {
  constructor(db) { this.db = db; }
  list(planId) {
    let sql = `SELECT m.*, zr.batiment, zr.niveau, zr.local_code, zr.description, zr.zonage_radioprotection, pr.room_label, pr.display_name, pr.room_id_vector, pr.plan_id, pr.fill_color, pr.stroke_color
      FROM room_record_matches m JOIN zonage_records zr ON zr.id = m.zonage_record_id JOIN plan_rooms pr ON pr.id = m.plan_room_id`;
    const p = [];
    if (planId !== undefined && planId !== null) { sql += ' WHERE pr.plan_id = ?'; p.push(planId); }
    sql += ' ORDER BY zr.batiment, zr.niveau, zr.local_code';
    return this.db.lire(c => c.all(sql, ...p));
  }
  replaceForPlan(planId, rows) {
    this.db.tx(c => {
      c.run('DELETE FROM room_record_matches WHERE plan_room_id IN (SELECT id FROM plan_rooms WHERE plan_id = ?)', planId);
      for (const r of rows) c.run(`INSERT INTO room_record_matches (zonage_record_id, plan_room_id, match_status, score_auto, match_method, validated_by_user,
        applied_color, applied_stroke_color, color_source_field, color_source_value) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      r.zonage_record_id, r.plan_room_id, r.match_status || 'auto', r.score_auto ?? null, r.match_method || 'auto_local_code', r.validated_by_user || 0,
      r.applied_color ?? null, r.applied_stroke_color ?? null, r.color_source_field ?? null, r.color_source_value ?? null);
    });
  }
  link(recordId, roomId, method = 'manuel') {
    this.db.tx(c => {
      c.run('DELETE FROM room_record_matches WHERE plan_room_id = ?', roomId);
      c.run('DELETE FROM room_record_matches WHERE zonage_record_id = ? AND plan_room_id IN (SELECT id FROM plan_rooms WHERE plan_id = (SELECT plan_id FROM plan_rooms WHERE id = ?))', recordId, roomId);
      c.run("INSERT INTO room_record_matches (zonage_record_id, plan_room_id, match_status, score_auto, match_method, validated_by_user) VALUES (?, ?, 'manual', 1, ?, 1)", recordId, roomId, method);
    });
  }
  unlink(matchId) { this.db.tx(c => c.run('DELETE FROM room_record_matches WHERE id = ?', matchId)); }
  validate(matchId, v = 1) { this.db.tx(c => c.run("UPDATE room_record_matches SET validated_by_user = ?, match_status = CASE WHEN ? THEN 'validated' ELSE match_status END WHERE id = ?", v ? 1 : 0, v ? 1 : 0, matchId)); }
  updateColors(id, v) { this.db.tx(c => c.run('UPDATE room_record_matches SET applied_color = ?, applied_stroke_color = ?, color_source_field = ?, color_source_value = ? WHERE id = ?', v.fill_color, v.stroke_color, v.color_source_field, v.color_source_value, id)); }
}

class ColorRuleRepository {
  constructor(db) { this.db = db; }
  listActive() { return this.db.lire(c => c.all('SELECT * FROM zonage_color_rules WHERE is_active = 1 ORDER BY priority ASC, id ASC')); }
  listAll() { return this.db.lire(c => c.all('SELECT * FROM zonage_color_rules ORDER BY field_name, priority, field_value')); }
  save(rules) {
    this.db.tx(c => {
      const keep = new Set();
      for (const r of rules) {
        if (!s(r.field_name) || !s(r.field_value) || !s(r.fill_color)) continue;
        const ex = c.get('SELECT id FROM zonage_color_rules WHERE field_name = ? AND field_value = ?', s(r.field_name), s(r.field_value));
        if (ex) { c.run('UPDATE zonage_color_rules SET fill_color = ?, stroke_color = ?, priority = ?, is_active = ? WHERE id = ?', r.fill_color, r.stroke_color || null, parseInt(r.priority, 10) || 100, r.is_active ? 1 : 0, ex.id); keep.add(ex.id); }
        else keep.add(c.run('INSERT INTO zonage_color_rules (field_name, field_value, fill_color, stroke_color, priority, is_active) VALUES (?, ?, ?, ?, ?, ?)', s(r.field_name), s(r.field_value), r.fill_color, r.stroke_color || null, parseInt(r.priority, 10) || 100, r.is_active ? 1 : 0).id);
      }
      for (const r of c.all('SELECT id FROM zonage_color_rules')) if (!keep.has(r.id)) c.run('DELETE FROM zonage_color_rules WHERE id = ?', r.id);
    });
  }
}

/* calques d'un plan (table plan_layers) : calques de base et fichiers ajoutés (image, SVG, PDF, DXF) */
const BUILTIN_LAYERS = [
  { layer_type: 'plan_apercu', name: 'Plan source (aperçu)', visible: 1, opacity: 1.0, z_order: 0 },
  { layer_type: 'plan_svg', name: 'Plan vectorisé (SVG)', visible: 0, opacity: 1.0, z_order: 10 },
  { layer_type: 'pieces_zonage', name: 'Pièces – couleurs de zonage', visible: 1, opacity: 0.55, z_order: 20 },
  { layer_type: 'etiquettes', name: 'Étiquettes des pièces', visible: 1, opacity: 1.0, z_order: 30 },
  { layer_type: 'symboles', name: 'Symboles (équipements)', visible: 1, opacity: 1.0, z_order: 1000 },
  { layer_type: 'legende_symboles', name: 'Légende des symboles', visible: 1, opacity: 1.0, z_order: 1010 }];
const FILE_TYPES = { '.png': 'fichier_image', '.jpg': 'fichier_image', '.jpeg': 'fichier_image', '.bmp': 'fichier_image', '.tif': 'fichier_image', '.tiff': 'fichier_image', '.gif': 'fichier_image',
  '.svg': 'fichier_svg', '.pdf': 'fichier_pdf', '.dxf': 'fichier_dxf' };
class LayerRepository {
  constructor(db) { this.db = db; }
  listForPlan(planId) {
    return this.db.tx(c => {
      const have = new Set(c.all('SELECT layer_type FROM plan_layers WHERE plan_id = ?', planId).map(r => r.layer_type));
      for (const b of BUILTIN_LAYERS) if (!have.has(b.layer_type)) c.run('INSERT INTO plan_layers (plan_id, name, layer_type, visible, opacity, z_order) VALUES (?, ?, ?, ?, ?, ?)', planId, b.name, b.layer_type, b.visible, b.opacity, b.z_order);
      return c.all('SELECT * FROM plan_layers WHERE plan_id = ? ORDER BY z_order, id', planId);
    });
  }
  addFile(planId, file, storageDir, name = '', pageIndex = 0) {
    const ext = path.extname(file).toLowerCase(), type = FILE_TYPES[ext];
    if (!type) throw new Error('Type de fichier non pris en charge : ' + (ext || path.basename(file)));
    const dir = path.join(storageDir, 'plan_' + planId);
    fs.mkdirSync(dir, { recursive: true });
    const target = path.join(dir, path.basename(file, path.extname(file)) + '_' + Math.random().toString(16).slice(2, 8) + ext);
    fs.copyFileSync(file, target);
    return this.db.tx(c => {
      const top = c.get('SELECT COALESCE(MAX(z_order), 0) AS z FROM plan_layers WHERE plan_id = ?', planId).z;
      return c.run('INSERT INTO plan_layers (plan_id, name, layer_type, source_path, page_index, visible, opacity, z_order) VALUES (?, ?, ?, ?, ?, 1, 1.0, ?)',
        planId, name || path.basename(file, ext), type, target, pageIndex, top + 10).id;
    });
  }
  update(id, vals) {
    const ed = ['name', 'visible', 'opacity', 'offset_x', 'offset_y', 'scale', 'rotation', 'z_order', 'locked', 'page_index'];
    const k = Object.keys(vals).filter(x => ed.includes(x));
    if (k.length) this.db.tx(c => c.run('UPDATE plan_layers SET ' + k.map(x => `${x} = ?`).join(', ') + ' WHERE id = ?', ...k.map(x => vals[x]), id));
  }
  delete(id) {
    this.db.tx(c => {
      const l = c.get('SELECT layer_type FROM plan_layers WHERE id = ?', id);
      if (l && BUILTIN_LAYERS.some(b => b.layer_type === l.layer_type)) throw new Error('Les calques de base du plan ne peuvent pas être supprimés (ils peuvent être masqués).');
      c.run('DELETE FROM plan_layers WHERE id = ?', id);
    });
  }
}

/* symboles (équipements) placés sur les plans et leurs coefficients */
const SYMBOL_FIELDS = ['plan_id', 'type_code', 'numero', 'x', 'y', 'taille', 'rotation', 'description', 'lieu', 'frequence_releve', 'critere_conformite', 'commentaires'];
const SYM_EDIT = SYMBOL_FIELDS.filter(f => f !== 'plan_id');
class SymbolRepository {
  constructor(db, catalogue) { this.db = db; this.catalogue = catalogue || []; }
  ensureCatalogue(c) {
    const run = cc => {
      const have = new Set(cc.all('SELECT code FROM symbol_types').map(r => r.code));
      this.catalogue.forEach((e, i) => {
        if (have.has(e.code)) return;
        cc.run('INSERT INTO symbol_types (code, label, prefix, icon_file, color, is_balise, coefficients_defaut, ordre) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          e.code, e.label, e.prefix || '', e.icon || '', e.color || '', +e.is_balise ? 1 : 0, +e.is_balise ? Z.DEFAULT_BALISE_COEFFICIENTS.join(',') : '', i);
      });
    };
    return c ? run(c) : this.db.tx(run);
  }
  listTypes() { this.ensureCatalogue(); return this.db.lire(c => c.all('SELECT * FROM symbol_types ORDER BY ordre, id')); }
  saveType(t) {
    this.db.tx(c => {
      const ex = c.get('SELECT id FROM symbol_types WHERE code = ?', t.code);
      const v = [t.label, t.prefix || '', t.icon_file || '', t.color || '', t.is_balise ? 1 : 0, t.coefficients_defaut || '', parseInt(t.ordre, 10) || 0];
      if (ex) c.run('UPDATE symbol_types SET label = ?, prefix = ?, icon_file = ?, color = ?, is_balise = ?, coefficients_defaut = ?, ordre = ? WHERE id = ?', ...v, ex.id);
      else c.run('INSERT INTO symbol_types (label, prefix, icon_file, color, is_balise, coefficients_defaut, ordre, code) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', ...v, t.code);
    });
  }
  listForPlan(planId) { return this.db.lire(c => c.all('SELECT * FROM plan_symbols WHERE plan_id = ? ORDER BY numero, id', planId)); }
  listAll(planId) {
    let sql = 'SELECT s.*, p.batiment, p.niveau, p.plan_name, t.label AS type_label, t.prefix, t.is_balise FROM plan_symbols s JOIN plans p ON p.id = s.plan_id LEFT JOIN symbol_types t ON t.code = s.type_code ';
    const p = [];
    if (planId) { sql += 'WHERE s.plan_id = ? '; p.push(planId); }
    sql += 'ORDER BY p.batiment, p.niveau, s.plan_id, s.numero, s.id';
    return this.db.lire(c => c.all(sql, ...p));
  }
  get(id) { return this.db.lire(c => c.get('SELECT * FROM plan_symbols WHERE id = ?', id)) || null; }
  nextNumero(planId, c) { const q = cc => cc.get('SELECT COALESCE(MAX(numero), 0) + 1 AS n FROM plan_symbols WHERE plan_id = ?', planId).n; return c ? q(c) : this.db.lire(q); }
  add(planId, type, x, y, taille, values = {}, c0) {
    const run = c => {
      const types = Object.fromEntries(c.all('SELECT * FROM symbol_types').map(t => [t.code, t]));
      const numero = parseInt(values.numero, 10) || this.nextNumero(planId, c);
      const p = { plan_id: planId, type_code: type, numero, x, y, taille };
      for (const k of SYM_EDIT) if (k in values && !(k in p)) p[k] = values[k];
      const cols = Object.keys(p);
      const id = c.run(`INSERT INTO plan_symbols (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, ...cols.map(k => p[k])).id;
      const coefs = values.coefficients || String((types[type] || {}).coefficients_defaut || '').split(',').map(n => n.trim()).filter(Boolean).map(nom => ({ nom, valeur: '' }));
      coefs.forEach((co, i) => { if (s(co.nom)) c.run('INSERT INTO symbol_coefficients (symbol_id, ordre, nom, valeur) VALUES (?, ?, ?, ?)', id, i + 1, s(co.nom), s(co.valeur)); });
      return { id, numero };
    };
    return c0 ? run(c0) : this.db.tx(run);
  }
  update(id, values, c0) {
    const k = Object.keys(values).filter(x => SYM_EDIT.includes(x));
    const run = c => { if (k.length) c.run('UPDATE plan_symbols SET ' + k.map(x => `${x} = ?`).join(', ') + ' WHERE id = ?', ...k.map(x => values[x]), id); if (values.coefficients) this.replaceCoefficients(id, values.coefficients, c); };
    return c0 ? run(c0) : this.db.tx(run);
  }
  delete(id) { this.db.tx(c => c.run('DELETE FROM plan_symbols WHERE id = ?', id)); }
  renumber(planId, ordered) {
    return this.db.tx(c => {
      const ids = ordered || c.all('SELECT s.id FROM plan_symbols s LEFT JOIN symbol_types t ON t.code = s.type_code WHERE s.plan_id = ? ORDER BY COALESCE(t.ordre, 999), s.y, s.x, s.id', planId).map(r => r.id);
      ids.forEach((id, i) => c.run('UPDATE plan_symbols SET numero = ? WHERE id = ?', i + 1, id));
      return ids.length;
    });
  }
  listCoefficients(id) { return this.db.lire(c => c.all('SELECT id, ordre, nom, valeur FROM symbol_coefficients WHERE symbol_id = ? ORDER BY ordre, id', id)); }
  coefficientsBySymbol(ids) {
    ids = [...ids].map(Number); const out = {}; for (const i of ids) out[i] = [];
    if (!ids.length) return out;
    this.db.lire(c => { for (let k = 0; k < ids.length; k += 500) { const ch = ids.slice(k, k + 500); for (const r of c.all('SELECT symbol_id, nom, valeur FROM symbol_coefficients WHERE symbol_id IN (' + ch.map(() => '?').join(',') + ') ORDER BY symbol_id, ordre, id', ...ch)) out[r.symbol_id].push({ nom: r.nom, valeur: r.valeur }); } });
    return out;
  }
  replaceCoefficients(id, coefs, c0) {
    const run = c => { c.run('DELETE FROM symbol_coefficients WHERE symbol_id = ?', id); coefs.forEach((co, i) => { if (s(co.nom)) c.run('INSERT INTO symbol_coefficients (symbol_id, ordre, nom, valeur) VALUES (?, ?, ?, ?)', id, i + 1, s(co.nom), s(co.valeur)); }); };
    return c0 ? run(c0) : this.db.tx(run);
  }
}
const repere = (sym, types) => { const pre = s(sym.prefix || ((types || {})[sym.type_code] || {}).prefix); const n = parseInt(sym.numero, 10) || 0; return pre ? `${pre}-${String(n).padStart(2, '0')}` : String(n).padStart(2, '0'); };

class ExcelMappingRepository {
  constructor(db) { this.db = db; }
  registerTemplate(name, file, sheet) { return this.db.tx(c => c.run('INSERT INTO excel_templates (template_name, file_path, main_sheet_name) VALUES (?, ?, ?)', name, file, sheet).id); }
  replaceColumns(id, cols) { this.db.tx(c => { c.run('DELETE FROM excel_columns WHERE template_id = ?', id); for (const m of cols) c.run('INSERT INTO excel_columns (template_id, sheet_name, column_index, column_letter, header_label, sqlite_field, is_formula_column, is_editable) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', id, m.sheet_name, m.column_index, m.column_letter, m.header_label, m.sqlite_field ?? null, m.is_formula_column ? 1 : 0, m.is_editable ? 1 : 0); }); }
  replaceFormulaRules(id, rules) { this.db.tx(c => { c.run('DELETE FROM excel_formula_rules WHERE template_id = ?', id); for (const r of rules) c.run('INSERT INTO excel_formula_rules (template_id, sheet_name, column_letter, formula_anchor_row, formula_template, copy_mode) VALUES (?, ?, ?, ?, ?, ?)', id, r.sheet_name, r.column_letter, r.formula_anchor_row, r.formula_template, r.copy_mode || 'fill_down'); }); }
  setLastImportPath(p) { this.db.tx(c => c.run("INSERT INTO app_settings (key, value, updated_at) VALUES ('last_import_workbook', ?, CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP", p)); }
  getLastImportPath() { const r = this.db.lire(c => c.get("SELECT value FROM app_settings WHERE key = 'last_import_workbook'")); return r ? r.value || '' : ''; }
}

module.exports = { ZonageRepository, FicheRepository, PlanRepository, RoomRepository, MatchRepository, ColorRuleRepository, LayerRepository,
  SymbolRepository, ExcelMappingRepository, BUILTIN_LAYERS, FILE_TYPES, INSERTABLE, PHASE_FIELDS, FICHE_FIELDS, FSOURCE_FIELDS, SYMBOL_FIELDS, repere, naturalKey };
