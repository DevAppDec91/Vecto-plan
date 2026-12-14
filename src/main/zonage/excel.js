/* Classeurs Excel du zonage (portage de PRV69 V6.9) :
   - format historique « Complet » (une ligne par local, onglet Complet) : import et export dans le classeur d'origine ;
   - format « Zonage RP » (une feuille par fiche + onglet Phases) : import et export avec les formules de zonage V6.9 ;
   - listing des équipements ;
   - évaluateur de formules (cellules sans valeur en cache). */
'use strict';
const fs = require('fs');
const path = require('path');
const ExcelJS = require('exceljs');
const Z = require('../../shared/zonage');

/* ------------------------------------------------------------------ évaluateur de formules (excel_formula.py) */
class FormulaError extends Error {}
const TOKEN_RE = /\s*(?:(\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|("(?:[^"]|"")*")|(\$?[A-Za-z]{1,3}\$?\d+)|([A-Za-z_][A-Za-z0-9_.]*)|(<>|<=|>=|[-+*/^&=<>(),;%]))/y;
function tokenize(text) {
  const out = []; text = text.trim(); let pos = 0;
  while (pos < text.length) {
    TOKEN_RE.lastIndex = pos;
    const m = TOKEN_RE.exec(text);
    if (!m || TOKEN_RE.lastIndex === pos) throw new FormulaError('Jeton inattendu : ' + text.slice(pos, pos + 10));
    const kinds = ['num', 'str', 'ref', 'name', 'op'];
    for (let i = 1; i <= 5; i++) if (m[i] !== undefined) { out.push([kinds[i - 1], m[i]]); break; }
    pos = TOKEN_RE.lastIndex;
    while (pos < text.length && /\s/.test(text[pos])) pos++;
  }
  return out;
}
const rank = v => (typeof v === 'boolean' ? 2 : typeof v === 'string' ? 1 : 0);
function compare(op, a, b) {
  a = a ?? 0; b = b ?? 0;
  let ka, kb;
  if (rank(a) !== rank(b)) { ka = rank(a); kb = rank(b); } else if (typeof a === 'string') { ka = a.toLowerCase(); kb = b.toLowerCase(); } else { ka = +a; kb = +b; }
  return { '=': ka === kb, '<>': ka !== kb, '<': ka < kb, '>': ka > kb, '<=': ka <= kb, '>=': ka >= kb }[op];
}
function num(v) {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'number') return v;
  const x = Number(String(v).replace(',', '.'));
  if (isNaN(x)) throw new FormulaError('#VALUE!');
  return x;
}
function truthy(v) {
  if (typeof v === 'string') { if (['TRUE', 'FALSE'].includes(v.toUpperCase())) return v.toUpperCase() === 'TRUE'; throw new FormulaError('#VALUE!'); }
  return !!num(v);
}
class Parser {
  constructor(t, resolve) { this.t = t; this.i = 0; this.resolve = resolve; }
  peek() { return this.i < this.t.length ? this.t[this.i] : null; }
  take(v) { const t = this.peek(); if (!t || (v !== undefined && t[1].toUpperCase() !== v)) throw new FormulaError('Attendu ' + v); this.i++; return t; }
  expr() { let l = this.concat(), t; while ((t = this.peek()) && ['=', '<>', '<', '>', '<=', '>='].includes(t[1])) { this.i++; l = compare(t[1], l, this.concat()); } return l; }
  concat() { let l = this.additive(), t; while ((t = this.peek()) && t[1] === '&') { this.i++; const r = this.additive(); l = `${l ?? ''}${r ?? ''}`; } return l; }
  additive() { let l = this.term(), t; while ((t = this.peek()) && (t[1] === '+' || t[1] === '-')) { this.i++; const r = this.term(); l = t[1] === '+' ? num(l) + num(r) : num(l) - num(r); } return l; }
  term() { let l = this.power(), t; while ((t = this.peek()) && (t[1] === '*' || t[1] === '/')) { this.i++; const r = num(this.power()); if (t[1] === '*') l = num(l) * r; else { if (r === 0) throw new FormulaError('#DIV/0!'); l = num(l) / r; } } return l; }
  power() { let l = this.unary(), t; while ((t = this.peek()) && t[1] === '^') { this.i++; l = Math.pow(num(l), num(this.unary())); } return l; }
  unary() { const t = this.peek(); if (t && (t[1] === '-' || t[1] === '+')) { this.i++; const v = num(this.unary()); return t[1] === '-' ? -v : v; } return this.atom(); }
  args() {
    this.take('(');
    const spans = [];
    if (this.peek() && this.peek()[1] === ')') { this.take(')'); return []; }
    for (;;) {
      const start = this.i; let depth = 0;
      for (;;) {
        const t = this.peek(); if (!t) throw new FormulaError('Parenthèse manquante');
        if (t[1] === '(') depth++; else if (t[1] === ')') { if (!depth) break; depth--; } else if ((t[1] === ',' || t[1] === ';') && !depth) break;
        this.i++;
      }
      spans.push([start, this.i]);
      if (this.take()[1] === ')') break;
    }
    return spans.map(sp => () => { const p = new Parser(this.t.slice(sp[0], sp[1]), this.resolve); const v = p.expr(); if (p.peek()) throw new FormulaError('Argument invalide'); return v; });
  }
  atom() {
    const [kind, val] = this.take();
    if (kind === 'num') return parseFloat(val);
    if (kind === 'str') return val.slice(1, -1).replace(/""/g, '"');
    if (kind === 'ref') return this.resolve(val.replace(/\$/g, '').toUpperCase());
    if (val === '(') { const v = this.expr(); this.take(')'); return v; }
    if (kind === 'name') {
      const name = val.toUpperCase();
      if ((name === 'TRUE' || name === 'FALSE') && !(this.peek() && this.peek()[1] === '(')) return name === 'TRUE';
      const a = this.args();
      if (name === 'IF') { if (a.length < 2 || a.length > 3) throw new FormulaError('IF : nombre d’arguments'); return truthy(a[0]()) ? a[1]() : (a.length === 3 ? a[2]() : false); }
      if (name === 'AND') return a.every(f => truthy(f()));
      if (name === 'OR') return a.some(f => truthy(f()));
      if (name === 'N' && a.length === 1) { const v = a[0](); return typeof v === 'boolean' ? (v ? 1 : 0) : typeof v === 'number' ? v : 0; }
      if (name === 'SUM') return a.reduce((t, f) => t + num(f()), 0);
      if (name === 'NOT' && a.length === 1) return !truthy(a[0]());
      throw new FormulaError('Fonction non prise en charge : ' + name);
    }
    throw new FormulaError('Jeton inattendu : ' + val);
  }
}
function evaluate(formula, resolve) {
  const p = new Parser(tokenize(formula.replace(/^=/, '')), resolve);
  const v = p.expr();
  if (p.peek()) throw new FormulaError('Formule non entièrement analysée');
  return v;
}
function formatValue(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'boolean') return v ? 'VRAI' : 'FAUX';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(v);
  return String(v);
}

/* ------------------------------------------------------------------ outils exceljs */
const colLetter = n => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const isFormula = v => v && typeof v === 'object' && (typeof v.formula === 'string' || typeof v.sharedFormula === 'string');
/* valeur brute d'une cellule : nombre, texte, date, booléen, {formula} */
function raw(cell) {
  if (cell.isMerged && cell.master && cell.master !== cell && cell.master.address !== cell.address) return null;   // comme openpyxl : seule la cellule maîtresse porte la valeur
  const v = cell.value;
  if (v === null || v === undefined) return null;
  if (typeof v !== 'object' || v instanceof Date) return v;
  if (isFormula(v)) return { formula: cell.formula, result: v.result };
  if (v.richText) return v.richText.map(t => t.text).join('');
  if (v.text !== undefined) return v.text;
  if (v.error) return null;
  return null;
}
/* les formules partagées du modèle sont converties en formules simples (cellules réécrites sans casser les maîtres) */
function unshare(ws) {
  ws.eachRow({ includeEmpty: false }, row => row.eachCell({ includeEmpty: false }, cell => {
    const v = cell.value;
    if (v && typeof v === 'object' && (v.sharedFormula || v.shareType)) cell.value = { formula: cell.formula, result: v.result };
  }));
}
/* décalage des références relatives d'une formule (équivalent du Translator d'openpyxl pour un changement de ligne) */
function translateRows(formula, delta) {
  if (!delta) return formula;
  return formula.replace(/("(?:[^"]|"")*")|(\$?)([A-Z]{1,3})(\$?)(\d+)/g, (m, str, d1, col, d2, row) => (str ? str : `${d1}${col}${d2}${d2 ? row : Math.max(1, +row + delta)}`));
}
/* suppression des lignes au-delà de `last` (spliceRows d'exceljs ne retire rien quand les lignes supprimées sont les dernières) */
function truncateRows(ws, last) {
  if (ws._rows.length > last) ws._rows.length = last;
  for (const key of Object.keys(ws._merges || {})) { const m = ws._merges[key]; if (m && m.model && m.model.top > last) delete ws._merges[key]; }
}
function readerFor(ws) {
  return (r, c) => {
    const v = raw(ws.getCell(r, c));
    if (!(v && typeof v === 'object' && !(v instanceof Date))) return v;
    if (v.result !== undefined && v.result !== null && !(typeof v.result === 'object' && v.result.error)) return v.result;
    const stack = new Set();
    const resolve = ref => {
      if (stack.has(ref)) throw new FormulaError('Référence circulaire');
      const cv = raw(ws.getCell(ref));
      if (!(cv && typeof cv === 'object' && !(cv instanceof Date))) return cv;
      if (cv.result !== undefined && cv.result !== null) return cv.result;
      stack.add(ref); try { return evaluate(cv.formula, resolve); } finally { stack.delete(ref); }
    };
    try { return evaluate(v.formula, resolve); } catch (e) { return null; }
  };
}
const p2 = n => String(n).padStart(2, '0');
const isoDate = d => `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;
const textComplet = v => {
  if (v instanceof Date) return (d => (d.getUTCHours() || d.getUTCMinutes() || d.getUTCSeconds() ? `${isoDate(d)} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}` : isoDate(d)))(v);
  return formatValue(v);
};
const textRp = v => (v instanceof Date ? `${p2(v.getUTCDate())}/${p2(v.getUTCMonth() + 1)}/${v.getUTCFullYear()}` : formatValue(v).trim());
const toBool = v => (v === null || v === undefined ? 0 : (['X', '1', 'TRUE', 'OUI', 'VRAI'].includes(String(v).trim().toUpperCase()) ? 1 : 0));

function mapHeadersToFields(ws) {
  const out = {}, used = new Set();
  const row = ws.getRow(1);
  for (let c = 1; c <= ws.columnCount; c++) {
    const h = String(raw(row.getCell(c)) ?? '').trim();
    const f = Z.EXCEL_HEADER_TO_FIELD[h];
    if (f && !used.has(f)) { out[c] = f; used.add(f); }
  }
  return out;
}

/* ------------------------------------------------------------------ format « Complet » */
async function importComplet(file, { zonage, mapping, fiches }, { replace = true } = {}) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const ws = wb.getWorksheet('Complet');
  if (!ws) throw new Error(`Onglet « Complet » introuvable dans ${path.basename(file)}.`);
  const colField = mapHeadersToFields(ws);
  const read = readerFor(ws);
  const formulaRules = {}, columns = [];
  for (let c = 1; c <= ws.columnCount; c++) {
    columns.push({ sheet_name: 'Complet', column_index: c, column_letter: colLetter(c), header_label: String(raw(ws.getCell(1, c)) ?? '').trim(), sqlite_field: colField[c] || null, is_formula_column: false, is_editable: !!colField[c] });
  }
  const rows = [];
  for (let r = 2; r <= ws.rowCount; r++) {
    const values = {}; let empty = true;
    for (let c = 1; c <= ws.columnCount; c++) {
      const v = raw(ws.getCell(r, c));
      const formula = v && typeof v === 'object' && !(v instanceof Date);
      const L = colLetter(c);
      if (formula && !formulaRules[L]) formulaRules[L] = { sheet_name: 'Complet', column_letter: L, formula_anchor_row: r, formula_template: '=' + v.formula, copy_mode: 'fill_down' };
      const f = colField[c]; if (!f) continue;
      if (f === 'dose_mensuelle' && formula) { values[f] = ''; continue; }
      if (f === 'zonage_radioprotection' && !formula && v !== null && v !== '') values._zonage_saisi = textComplet(v).trim();
      const val = formula ? read(r, c) : v;
      const norm = Z.BOOLEAN_FIELDS.has(f) ? toBool(val) : textComplet(val).trim();
      if (norm !== '' && norm !== 0 && !formula) empty = false;
      values[f] = norm;
    }
    if (empty) continue;
    const row = {};
    for (const f of Z.FIELD_ORDER) row[f] = f in values ? values[f] : (Z.BOOLEAN_FIELDS.has(f) ? 0 : '');
    for (const [k, v] of Object.entries(values)) if (!(k in row) && !k.startsWith('_')) row[k] = v;
    row.source_sheet = 'Complet'; row.source_row_index = r;
    const typed = values._zonage_saisi;
    row.zonage_manuel = typed && typed.toUpperCase() !== Z.computeZonage(row) ? 1 : 0;
    rows.push(row);
  }
  const tid = mapping.registerTemplate(path.basename(file), file, 'Complet');
  for (const m of columns) if (formulaRules[m.column_letter]) { m.is_formula_column = true; m.is_editable = false; }
  mapping.replaceColumns(tid, columns);
  mapping.replaceFormulaRules(tid, Object.values(formulaRules));
  mapping.setLastImportPath(path.resolve(file));
  if (replace) zonage.purgeAndReplace(rows); else zonage.bulkInsert(rows);
  if (fiches) fiches.ensureFichesFromRecords();
  return rows.length;
}

const NUMERIC_COMPLET = new Set(['numero_fiche', 'activite_bq', 'ded_ambiant', 'ded_max', 'dose_mensuelle']);
function excelValueComplet(field, v) {
  if (typeof v !== 'string') return v ?? null;
  const t = v.trim();
  if (t === '') return null;
  if (NUMERIC_COMPLET.has(field) && /^-?\d+(?:[.,]\d+)?$/.test(t)) { const n = parseFloat(t.replace(',', '.')); return Number.isInteger(n) && !/[.,]/.test(t) ? Math.trunc(n) : n; }
  return v;
}
async function exportComplet(out, template, { zonage }) {
  if (path.resolve(out) === path.resolve(template)) throw new Error('Le fichier d’export ne peut pas écraser le classeur modèle utilisé pour l’export.');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(template);
  const ws = wb.getWorksheet('Complet');
  if (!ws) throw new Error('Onglet « Complet » introuvable dans le modèle.');
  unshare(ws);
  const records = zonage.listRecords();
  const maxCol = ws.columnCount, lastRow = ws.rowCount;
  const colField = mapHeadersToFields(ws);
  const ftpl = {};
  for (let c = 1; c <= maxCol; c++) for (let r = 2; r <= Math.min(lastRow, 50); r++) { const v = raw(ws.getCell(r, c)); if (v && typeof v === 'object' && !(v instanceof Date)) { ftpl[c] = [r, v.formula]; break; } }
  const snap = {};
  for (let r = 2; r <= lastRow; r++) { const row = []; for (let c = 1; c <= maxCol; c++) row.push(raw(ws.getCell(r, c))); snap[r] = row; }
  records.forEach((rec, k) => {
    const i = k + 2;
    const src = rec.source_row_index, same = (rec.source_sheet || 'Complet') === 'Complet';
    const sv = src && same ? snap[src] : null;
    for (let c = 1; c <= maxCol; c++) {
      if (ftpl[c]) continue;
      const f = colField[c]; let v;
      if (f) v = Z.BOOLEAN_FIELDS.has(f) ? (+rec[f] ? 'X' : null) : excelValueComplet(f, rec[f]);
      else {
        v = sv ? sv[c - 1] : null;
        if (v && typeof v === 'object' && !(v instanceof Date)) v = { formula: translateRows(v.formula, i - src) };
      }
      ws.getCell(i, c).value = v === undefined ? null : v;
    }
    for (const [cs, [anchor, formula]] of Object.entries(ftpl)) {
      const c = +cs, f = colField[c], cell = ws.getCell(i, c);
      if (f === 'zonage_radioprotection') { cell.value = rec.zonage_radioprotection || null; continue; }
      if (sv) { const orig = sv[c - 1]; if (!(orig && typeof orig === 'object' && !(orig instanceof Date))) { cell.value = f ? excelValueComplet(f, rec[f]) : orig; continue; } }
      cell.value = { formula: translateRows(formula, i - anchor) };
    }
  });
  const last = records.length + 1;
  if (lastRow > last) truncateRows(ws, last);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await wb.xlsx.writeFile(out);
  return out;
}

/* ------------------------------------------------------------------ format « Zonage RP » */
const ZONE_START = 15, SOURCE_START = 8;
const NUMERIC_ZONE = new Set(['ded_ambiant', 'ded_max', 'dose_mensuelle', 'edmax', 'ee_edmax_1h', 'ee_edmax_mois']);
const DOSE_RE = /^=?\s*170\s*\*\s*\$?AA\$?(\d+)\s*$/i;
const normHeader = t => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\x00-\x7f]/g, ch => (ch === '’' ? "'" : '')).replace(/’/g, "'").replace(/\n/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
const ZONE_HEADER_TO_FIELD = {};
for (const [h, f] of Z.ZONAGE_RP_ZONE_COLUMNS) ZONE_HEADER_TO_FIELD[normHeader(h)] = f;
const isRpSheet = ws => normHeader(raw(ws.getCell(1, ZONE_START))) === normHeader('Bât.') && normHeader(raw(ws.getCell(1, 1))).startsWith('n');
function lastRowOf(ws, col) { let last = 1; for (let r = 2; r <= ws.rowCount; r++) { const v = raw(ws.getCell(r, col)); if (v !== null && String(typeof v === 'object' && !(v instanceof Date) ? (v.result ?? v.formula) : v).trim() !== '') last = r; } return last; }

async function detectZonageRp(file) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  return wb.worksheets.some(ws => ws.name !== Z.PHASES_SHEET_NAME && isRpSheet(ws));
}
function readPhases(wb) {
  const out = new Map();
  const ws = wb.getWorksheet(Z.PHASES_SHEET_NAME);
  if (!ws) return out;
  const cols = {};
  for (let c = 1; c <= ws.columnCount; c++) cols[normHeader(raw(ws.getCell(1, c)))] = c;
  const idx = {}; for (const [h, f] of Z.PHASES_SHEET_COLUMNS) idx[f] = cols[normHeader(h)];
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = {}; for (const [f, c] of Object.entries(idx)) row[f] = c ? textRp(raw(ws.getCell(r, c))) : '';
    if (!(row.phase_exploitation || row.ed_max_1h || row.ed_max_1mois)) continue;
    const k = Z.recordKey(row); if (!out.has(k)) out.set(k, []);
    out.get(k).push({ ordre: Math.trunc(Z.toNumber(row.ordre) || out.get(k).length + 1), phase_exploitation: row.phase_exploitation, ed_max_1h: row.ed_max_1h, ed_max_1mois: row.ed_max_1mois });
  }
  return out;
}
async function importZonageRp(file, { zonage, fiches, db }) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const phasesBy = readPhases(wb);
  const report = { fiches: [], locaux: 0, sources: 0, phases: 0 };
  const all = [], payloads = [];
  for (const ws of wb.worksheets) {
    if (ws.name === Z.PHASES_SHEET_NAME || !isRpSheet(ws)) continue;
    const read = readerFor(ws);
    const val = (r, c) => textRp(read(r, c));
    const header = {}; Z.FICHE_HEADER_COLUMNS.forEach(([, f], i) => { header[f] = val(2, i + 1); });
    const numero = header.numero_fiche || ((ws.name.match(/\d+/g) || [ws.name]).slice(-1)[0]);
    header.numero_fiche = numero; header.nom_feuille = ws.name;
    const sources = [];
    const lastSrc = lastRowOf(ws, SOURCE_START);
    for (let r = 2; r <= lastSrc; r++) {
      const s = {}; Z.FICHE_SOURCE_COLUMNS.forEach(([, f], j) => { s[f] = val(r, SOURCE_START + j); });
      if (Object.values(s).some(Boolean)) sources.push(s);
    }
    const colField = {}, used = new Set();
    for (let c = ZONE_START; c <= ws.columnCount; c++) { const f = ZONE_HEADER_TO_FIELD[normHeader(raw(ws.getCell(1, c)))]; if (f && !used.has(f)) { colField[c] = f; used.add(f); } }
    const lastZone = lastRowOf(ws, ZONE_START);
    for (let r = 2; r <= lastZone; r++) {
      const rec = { numero_fiche: numero, situation_travail: header.situation_travail, source_sheet: ws.name, source_row_index: r };
      let typed = null;
      for (const [cs, f] of Object.entries(colField)) {
        if (f.startsWith('_')) continue;
        const rv = raw(ws.getCell(r, +cs));
        const formula = rv && typeof rv === 'object' && !(rv instanceof Date);
        if (f === 'dose_mensuelle' && formula && DOSE_RE.test(rv.formula)) { rec[f] = ''; continue; }
        if (f === 'zonage_radioprotection') { if (!formula) typed = textRp(rv); continue; }
        rec[f] = val(r, +cs);
      }
      if (!['batiment', 'local_code', 'description'].some(f => String(rec[f] || ''))) continue;
      const phases = phasesBy.get(Z.recordKey(rec)) || [];
      rec._phases = phases;
      const computed = Z.computeZonage(rec, phases);
      if (typed && typed.toUpperCase() !== computed) { rec.zonage_radioprotection = typed; rec.zonage_manuel = 1; } else { rec.zonage_radioprotection = computed; rec.zonage_manuel = 0; }
      all.push(rec); report.phases += phases.length;
    }
    payloads.push([header, sources]); report.fiches.push(numero); report.sources += sources.length;
  }
  if (!payloads.length) throw new Error('Aucune feuille au format « Zonage RP » (entête « Bât. » en colonne O) dans ce classeur.');
  db.tx(c => { for (const [h, s] of payloads) { const id = fiches.upsert(h, c); fiches.replaceSources(id, s, c); } });
  zonage.replaceFicheRecords(report.fiches, all);
  report.locaux = all.length;
  return report;
}
function cellValueRp(field, value) {
  const t = String(value ?? '').trim();
  if (t === '') return null;
  if (NUMERIC_ZONE.has(field) || field === 'activite_bq') { const n = Z.toNumber(t); if (n !== null) return Number.isInteger(n) && !/[.,]/.test(t) ? n : n; }
  if (field === 'date_maj') { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t); if (m) return new Date(Date.UTC(+m[3], +m[2] - 1, +m[1])); }
  if (field === 'numero_fiche' && /^\d+$/.test(t)) return parseInt(t, 10);
  return t;
}
function safeSheetTitle(title, used) {
  const base = (String(title || 'FICHE').replace(/[[\]:*?/\\]/g, '_').trim().slice(0, 31)) || 'FICHE';
  let name = base, i = 2;
  while (used.has(name.toLowerCase())) { const suf = ` (${i})`; name = base.slice(0, 31 - suf.length) + suf; i++; }
  used.add(name.toLowerCase());
  return name;
}
function cloneSheet(wb, model, name) {
  const ws = wb.addWorksheet(name);
  const m = JSON.parse(JSON.stringify(model.model));
  m.name = name; m.id = ws.id; m.tabSelected = false;
  ws.model = m;
  return ws;
}
async function exportZonageRp(out, template, { zonage, fiches }, numeros) {
  fiches.ensureFichesFromRecords();
  const list = fiches.listFiches().filter(f => !numeros || !numeros.length || numeros.includes(f.numero_fiche));
  if (!list.length) throw new Error('Aucune fiche à exporter.');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(template);
  const model = wb.worksheets[0];
  unshare(model);
  const modelName = model.name;
  model.name = '__modele_zonage_rp__';
  const used = new Set([model.name.toLowerCase()]);
  const phaseRows = [];
  const modelLast = Math.max(2, model.rowCount), modelMaxCol = model.columnCount;
  const colOf = {};
  for (let c = ZONE_START; c <= modelMaxCol; c++) { const f = ZONE_HEADER_TO_FIELD[normHeader(raw(model.getCell(1, c)))]; if (f && !(f in colOf)) colOf[f] = c; }
  let nextCol = Math.max(modelMaxCol, ...Object.values(colOf), ZONE_START) + 1;
  const extraCols = [];
  for (const [h, f] of Z.ZONAGE_RP_ZONE_COLUMNS) if (!(f in colOf)) { colOf[f] = nextCol; extraCols.push([nextCol, h]); nextCol++; }
  const maxCol = nextCol - 1;
  const cfModel = JSON.parse(JSON.stringify(model.conditionalFormattings || []));
  for (const fiche of list) {
    const ws = cloneSheet(wb, model, safeSheetTitle(fiche.nom_feuille || `FICHE ${fiche.numero_fiche}`, used));
    const records = zonage.listFicheRecords(fiche.numero_fiche);
    const phasesMap = zonage.phasesByRecord(records.map(r => r.id));
    const sources = fiches.listSources(fiche.id);
    const last = Math.max(2, 1 + records.length, 1 + sources.length);
    // colonnes V6.9 ajoutées après la dernière colonne du modèle
    const hdrStyle = model.getCell(1, modelMaxCol).style;
    for (const [c, h] of extraCols) { const cell = ws.getCell(1, c); cell.value = h; cell.style = JSON.parse(JSON.stringify(hdrStyle)); ws.getColumn(c).width = 14; }
    // nettoyage : fusions retirées, cellules vidées avec le style du modèle
    for (const mrg of Object.keys(ws._merges || {})) ws.unMergeCells(mrg);
    for (let r = 2; r <= Math.max(modelLast, last); r++) {
      for (let c = 1; c <= maxCol; c++) {
        const cell = ws.getCell(r, c);
        cell.value = null;
        const src = c <= modelMaxCol ? model.getCell(Math.min(r, modelLast), c) : model.getCell(2, modelMaxCol);
        cell.style = JSON.parse(JSON.stringify(src.style || {}));
      }
      const h = model.getRow(Math.min(r, modelLast)).height; if (h) ws.getRow(r).height = h;
    }
    truncateRows(ws, last);
    // en-tête de fiche (A..G, ligne 2)
    Z.FICHE_HEADER_COLUMNS.forEach(([, f], i) => {
      const tpl = raw(model.getCell(2, i + 1));
      if (tpl && typeof tpl === 'object' && !(tpl instanceof Date) && (f === 'n_bat' || f === 'batiment') && !fiche[f]) ws.getCell(2, i + 1).value = { formula: tpl.formula };
      else ws.getCell(2, i + 1).value = cellValueRp(f, fiche[f]);
    });
    sources.forEach((src, k) => Z.FICHE_SOURCE_COLUMNS.forEach(([, f], j) => { ws.getCell(k + 2, SOURCE_START + j).value = cellValueRp(f, src[f]); }));
    if (last > 2) for (let c = 1; c < SOURCE_START + Z.FICHE_SOURCE_COLUMNS.length; c++) { if (c >= SOURCE_START && sources.length > 1) continue; ws.mergeCells(2, c, last, c); }
    records.forEach((rec, k) => {
      const r = k + 2, phases = phasesMap[rec.id] || [];
      for (const [f, c] of Object.entries(colOf)) {
        const cell = ws.getCell(r, c);
        if (f === 'zonage_radioprotection') cell.value = +rec.zonage_manuel ? (rec[f] || null) : { formula: Z.excelZonageFormula(r) };
        else if (f === 'dose_mensuelle') cell.value = String(rec[f] || '').trim() ? cellValueRp(f, rec[f]) : { formula: `170*AA${r}` };
        else if (f === '_dose_phases') cell.value = phases.length ? Z.dosePhases(phases) : 0;
        else if (f === '_dose_totale') cell.value = { formula: Z.excelTotalFormula(r) };
        else cell.value = cellValueRp(f, rec[f]);
      }
      for (const ph of phases) phaseRows.push([cellValueRp('numero_fiche', fiche.numero_fiche), rec.batiment || '', rec.local_code || '', rec.niveau || '', rec.description || '',
        parseInt(ph.ordre, 10) || 0, ph.phase_exploitation || '', cellValueRp('edmax', ph.ed_max_1h), cellValueRp('edmax', ph.ed_max_1mois)]);
    });
    ws.conditionalFormattings = cfModel.map(cf => Object.assign({}, cf, { ref: cf.ref.replace(/([A-Z]+)2:([A-Z]+)\d+/g, (m, a, b) => `${a}2:${b}${last}`) }));
  }
  wb.removeWorksheet(model.id);
  const old = wb.getWorksheet(Z.PHASES_SHEET_NAME); if (old) wb.removeWorksheet(old.id);
  const ph = wb.addWorksheet(Z.PHASES_SHEET_NAME);
  ph.addRow(Z.PHASES_SHEET_COLUMNS.map(c => c[0]));
  for (const r of phaseRows) ph.addRow(r);
  const hs = model.getCell(1, ZONE_START).style;
  for (let c = 1; c <= Z.PHASES_SHEET_COLUMNS.length; c++) { ph.getCell(1, c).style = JSON.parse(JSON.stringify(hs || {})); ph.getColumn(c).width = c >= 5 ? 22 : 12; }
  wb.calcProperties = Object.assign(wb.calcProperties || {}, { fullCalcOnLoad: true });
  wb.views = [{ activeTab: 0 }];
  void modelName;
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await wb.xlsx.writeFile(out);
  return out;
}

/* ------------------------------------------------------------------ listing des équipements */
async function exportListing(out, rows, coefs, types) {
  const names = [];
  for (const l of Object.values(coefs)) for (const c of l) if (!names.includes(c.nom)) names.push(c.nom);
  const base = [['repere', 'Repère'], ['numero', 'N°'], ['type', 'Type'], ['batiment', 'Bâtiment'], ['niveau', 'Niveau'], ['plan', 'Plan'], ['description', 'Description'],
    ['lieu', 'Lieu'], ['frequence_releve', 'Fréquence de relevé'], ['critere_conformite', 'Critère de conformité'], ['commentaires', 'Commentaires']];
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Listing');
  ws.addRow(base.map(b => b[1]).concat(names));
  const rep = require('./depots').repere;
  if (Array.isArray(types)) types = Object.fromEntries(types.map(t => [t.code, t]));
  for (const row of rows) {
    const vals = Object.fromEntries((coefs[row.id] || []).map(c => [c.nom, c.valeur]));
    const line = base.map(([k]) => (k === 'repere' ? rep(row, types) : k === 'type' ? (row.type_label || row.type_code) : k === 'plan' ? row.plan_name : row[k] ?? ''));
    for (const nm of names) { let v = vals[nm] ?? ''; const x = Z.toNumber(v); if (String(v).trim() && x !== null) v = x; line.push(v); }
    ws.addRow(line);
  }
  ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF17365D' } };
  ws.getRow(1).alignment = { wrapText: true, vertical: 'middle' };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  base.concat(names.map(n => [n, n])).forEach((b, i) => { ws.getColumn(i + 1).width = i < 2 ? 9 : i < base.length ? 20 : 10; });
  if (!/\.xlsx$/i.test(out)) out += '.xlsx';
  await wb.xlsx.writeFile(out);
  return out;
}

module.exports = { evaluate, formatValue, FormulaError, importComplet, exportComplet, detectZonageRp, importZonageRp, exportZonageRp, exportListing, translateRows, normHeader };
