/* Génération de la fiche de zonage Word à partir du modèle F2-PR-026-K (.dotm) — portage de fiche_word_service.py (PRV69 V6.9).
   Mêmes tableaux, signets, cases à cocher et mise en page que la macro « Choix_Fiche » ; le modèle n'est jamais modifié.
   Ajouts V6.9 : cases « Fluctuante / sans objet » et tableau des phases d'exploitation. */
'use strict';
const fs = require('fs');
const path = require('path');
const JSZip = require('jszip');
const { DOMParser, XMLSerializer } = require('@xmldom/xmldom');
const Z = require('../../shared/zonage');

const MODELES = path.join(__dirname, 'modeles');
const TEMPLATE = path.join(MODELES, 'F2-PR-026-K_-_Operationnel.dotm');
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const W14 = 'http://schemas.microsoft.com/office/word/2010/wordml';
const XMLNS = 'http://www.w3.org/XML/1998/namespace';
const REQUIRED_BOOKMARKS = ['TableauInstall', 'TableauBat', 'TableauSources', 'TableauEquipement', 'SituationTravail', 'TableauExcel', 'TableauModele'];
const ZONAGE_FILL = { ZS: '0070C0', ZCV: '00B050', ZCJ: 'FFFF00', ZCO: 'ED7D31', ZCR: 'C00000' };
const CHECK_FIELDS = new Set(['radon', 'extrémités', 'incident raisonnablement', "type d'exposition", "phase d'exploitation",
  'type emission', 'expo oe', 'expo extremites', 'typezone', 'av moyenne <300', 'e>6msv/an']);
const EQUIPMENT_FIELDS = ['nom_equipement', 'n_gisel', 'pulse_continu', 'particules', 'emax_i_p'];
const NUMERIC_TEXT_FIELDS = new Set(['ded_ambiant', 'ded_max', 'edmax', 'ee_edmax_1h', 'ee_edmax_mois', 'activite_bq']);
const RPR_ORDER = ['rStyle', 'rFonts', 'b', 'bCs', 'i', 'iCs', 'caps', 'smallCaps', 'strike', 'dstrike', 'outline', 'shadow', 'emboss', 'imprint', 'noProof',
  'snapToGrid', 'vanish', 'webHidden', 'color', 'spacing', 'w', 'kern', 'position', 'sz', 'szCs', 'highlight', 'u', 'effect', 'bdr', 'shd', 'fitText', 'vertAlign',
  'rtl', 'cs', 'em', 'lang', 'eastAsianLayout', 'specVanish', 'oMath'];
const TCPR_ORDER = ['cnfStyle', 'tcW', 'gridSpan', 'hMerge', 'vMerge', 'tcBorders', 'shd', 'noWrap', 'tcMar', 'textDirection', 'tcFitText', 'vAlign', 'hideMark'];
const TBLPR_ORDER = ['tblStyle', 'tblpPr', 'tblOverlap', 'bidiVisual', 'tblStyleRowBandSize', 'tblStyleColBandSize', 'tblW', 'jc', 'tblCellSpacing', 'tblInd',
  'tblBorders', 'shd', 'tblLayout', 'tblCellMar', 'tblLook'];
const BORDER_ORDER = ['top', 'start', 'left', 'bottom', 'end', 'right', 'insideH', 'insideV'];

/* ------------------------------------------------------------------ outils DOM (équivalents lxml) */
let DOC = null;
const isEl = n => n && n.nodeType === 1;
const isW = n => isEl(n) && n.namespaceURI === W;
const local = n => (isEl(n) ? n.localName : '');
const children = n => { const o = []; for (let c = n.firstChild; c; c = c.nextSibling) if (isEl(c)) o.push(c); return o; };
const kids = (n, name) => (n ? children(n).filter(c => isW(c) && (!name || c.localName === name)) : []);
const kid = (n, name) => (n ? children(n).find(c => isW(c) && c.localName === name) || null : null);
const desc = (n, name) => Array.from(n.getElementsByTagNameNS(W, name));
const wa = (e, name) => (e ? e.getAttributeNS(W, name) || '' : '');
const setWa = (e, name, v) => e.setAttributeNS(W, 'w:' + name, String(v));
function mk(name, attrs) { const e = DOC.createElementNS(W, 'w:' + name); for (const [k, v] of Object.entries(attrs || {})) setWa(e, k, v); return e; }
function ancestor(n, name) { let p = n.parentNode; while (p && p.nodeType === 1) { if (isW(p) && p.localName === name) return p; p = p.parentNode; } return null; }
const remove = n => { if (n && n.parentNode) n.parentNode.removeChild(n); };
const addNext = (ref, n) => ref.parentNode.insertBefore(n, ref.nextSibling);
const addPrev = (ref, n) => ref.parentNode.insertBefore(n, ref);
const insertAt = (parent, i, n) => { const ch = children(parent); parent.insertBefore(n, ch[i] || null); };
const clone = n => n.cloneNode(true);
const preserve = t => t.setAttributeNS(XMLNS, 'xml:space', 'preserve');
function setOrdered(parent, node, order) {
  const name = local(node);
  for (const old of kids(parent, name)) remove(old);
  const idx = order.includes(name) ? order.indexOf(name) : order.length;
  for (const c of children(parent)) {
    const j = order.indexOf(local(c));
    if (j === -1 || j > idx) { parent.insertBefore(node, c); return node; }
  }
  parent.appendChild(node);
  return node;
}
function ensureFirst(parent, name) { let e = kid(parent, name); if (!e) { e = mk(name); insertAt(parent, 0, e); } return e; }
function applyProps(rpr, props, keepFont) {
  if (!props) return;
  if (props.font && !keepFont) {
    let rf = kid(rpr, 'rFonts'); if (!rf) rf = setOrdered(rpr, mk('rFonts'), RPR_ORDER);
    for (const a of ['asciiTheme', 'hAnsiTheme', 'cstheme']) rf.removeAttributeNS(W, a);
    for (const a of ['ascii', 'hAnsi', 'cs']) setWa(rf, a, props.font);
  }
  const flag = (name, cs, v) => { if (v === undefined || v === null) return; setOrdered(rpr, v ? mk(name) : mk(name, { val: '0' }), RPR_ORDER); if (cs) setOrdered(rpr, v ? mk(cs) : mk(cs, { val: '0' }), RPR_ORDER); };
  flag('b', 'bCs', props.bold); flag('i', 'iCs', props.italic);
  if (props.size) { const hp = pyRound(props.size * 2); setOrdered(rpr, mk('sz', { val: hp }), RPR_ORDER); setOrdered(rpr, mk('szCs', { val: hp }), RPR_ORDER); }
  if (props.color) setOrdered(rpr, mk('color', { val: props.color.replace('#', '').toUpperCase() }), RPR_ORDER);
}
function pyRound(x) { const f = Math.floor(x), d = x - f; if (Math.abs(d - 0.5) < 1e-12) return f % 2 === 0 ? f : f + 1; return Math.round(x); }

/* ------------------------------------------------------------------ texte des paragraphes */
function normalizeRuns(container) {
  for (const r of desc(container, 'r')) {
    const content = children(r).filter(c => local(c) !== 'rPr');
    if (content.length <= 1) continue;
    const rpr = kid(r, 'rPr');
    for (const c of content) {
      const nr = r.cloneNode(false);
      if (rpr) nr.appendChild(clone(rpr));
      nr.appendChild(c);
      addPrev(r, nr);
    }
    remove(r);
  }
}
function segText(node) {
  const n = local(node);
  if (n === 't') return node.textContent || '';
  if (n === 'tab' || n === 'ptab') return '\t';
  if (n === 'br' || n === 'cr') return '\n';
  if (n === 'noBreakHyphen') return '-';
  if (n === 'sym') return '□';
  return '';
}
const paraRuns = p => desc(p, 'r').filter(r => ancestor(r, 'p') === p && !ancestor(r, 'r') && !ancestor(r, 'del'));
function segments(p) {
  const segs = []; let pos = 0;
  for (const r of paraRuns(p)) for (const c of children(r)) {
    if (local(c) === 'rPr') continue;
    const t = segText(c);
    segs.push({ run: r, node: c, start: pos, end: pos + t.length, text: t }); pos += t.length;
  }
  return segs;
}
const paraText = p => segments(p).map(s => s.text).join('');
function setText(t, s) { while (t.firstChild) t.removeChild(t.firstChild); t.appendChild(DOC.createTextNode(s)); }
function splitAt(p, off) {
  for (const s of segments(p)) {
    if (local(s.node) === 't' && s.start < off && off < s.end) {
      const k = off - s.start, txt = s.node.textContent || '';
      const nr = clone(s.run);
      const t2 = kids(nr, 't')[0];
      setText(t2, txt.slice(k)); preserve(t2);
      setText(s.node, txt.slice(0, k)); preserve(s.node);
      addNext(s.run, nr);
      return;
    }
  }
}
function writeRunText(run, tNode, text) {
  const parts = String(text).split(/\r\n|\r|\n/);
  setText(tNode, parts[0]); preserve(tNode);
  let ref = tNode;
  for (const part of parts.slice(1)) {
    const br = mk('br'); addNext(ref, br);
    const t = mk('t'); preserve(t); setText(t, part); addNext(br, t);
    ref = t;
  }
}
function replaceFieldInPara(p, champ, valeur) {
  const needle = ('«' + champ + '»').toLowerCase();
  for (let guard = 0; guard < 50; guard++) {
    const k = paraText(p).toLowerCase().indexOf(needle);
    if (k < 0) return;
    const end = k + needle.length;
    for (const off of [k, k + 1, end - 1, end]) splitAt(p, off);
    const segs = segments(p).filter(s => s.start >= k && s.end <= end && s.end > s.start);
    const keep = segs.find(s => s.start === k + 1 && local(s.node) === 't') || segs.find(s => local(s.node) === 't');
    if (!keep) return;
    for (const s of segs) {
      if (s === keep) continue;
      remove(s.node);
      if (!children(s.run).some(c => local(c) !== 'rPr')) remove(s.run);
    }
    writeRunText(keep.run, keep.node, valeur);
  }
}

/* ------------------------------------------------------------------ cases à cocher */
const w14 = (n, name) => Array.from(n.getElementsByTagNameNS(W14, name));
function isCheckboxSdt(sdt) { const pr = kid(sdt, 'sdtPr'); return !!pr && w14(pr, 'checkbox').length > 0; }
function indexCheckboxes(container) {
  const out = {};
  for (const sdt of desc(container, 'sdt')) {
    if (!isCheckboxSdt(sdt)) continue;
    const pr = kid(sdt, 'sdtPr');
    for (const key of [wa(kid(pr, 'alias'), 'val').toLowerCase(), wa(kid(pr, 'tag'), 'val').toLowerCase()]) if (key && !(key in out)) out[key] = sdt;
  }
  return out;
}
function setSdtCheckbox(sdt, state) {
  const cb = w14(sdt, 'checkbox')[0];
  const chk = w14(cb, 'checked')[0];
  if (chk) chk.setAttributeNS(W14, 'w14:val', state ? '1' : '0');
  const st = w14(cb, state ? 'checkedState' : 'uncheckedState')[0];
  const code = st ? st.getAttributeNS(W14, 'val') : (state ? '2612' : '2610');
  const font = st ? st.getAttributeNS(W14, 'font') : 'MS Gothic';
  const content = kid(sdt, 'sdtContent');
  const t = content ? desc(content, 't')[0] : null;
  if (t) {
    setText(t, String.fromCodePoint(parseInt(code, 16)));
    const run = ancestor(t, 'r');
    const rpr = ensureFirst(run, 'rPr');
    let rf = kid(rpr, 'rFonts'); if (!rf) rf = setOrdered(rpr, mk('rFonts'), RPR_ORDER);
    for (const a of ['ascii', 'eastAsia', 'hAnsi']) setWa(rf, a, font);
  }
}
function cocher(cbs, titre, valeur) {
  const v = String(valeur).trim().toLowerCase();
  const s = (name, state) => { const sdt = cbs[name.toLowerCase()]; if (sdt) setSdtCheckbox(sdt, state); };
  const t = titre.toLowerCase();
  if (t === 'radon') s('radon', v !== 'oui');
  else if (t === 'av moyenne <300') { s('Roui', v === 'oui'); s('Rnon', v === 'non'); }
  else if (t === 'e>6msv/an') { s('SupRoui', v === 'oui'); s('SupRnon', v === 'non'); }
  else if (t === 'extrémités') { if (v === 'oui') s('Ext', false); else { s('Ext', true); s('Zid', false); s('ZD', false); } }
  else if (t === 'incident raisonnablement') s('Incident', v !== 'oui');
  else if (t === 'type emission') { s('ExpoPer', v === 'permanent'); s('ExpoSO', v !== 'permanent'); }
  else if (t === 'expo oe') { if (v === 'oui') s('NonPer', false); else { s('NonPer', true); s('ExpoPer', false); s('ExpoSO', false); } }
  else if (t === 'typezone') { if (v === 'delimite') { s('Zid', false); s('ZD', true); } if (v === 'identifie') { s('Zid', true); s('ZD', false); } }
}

/* ------------------------------------------------------------------ cellules */
const rowsOf = tbl => kids(tbl, 'tr');
const cellsOf = tr => kids(tr, 'tc');
function firstRunRpr(tc) {
  const r = desc(tc, 'r')[0];
  if (r) { const rp = kid(r, 'rPr'); return rp ? clone(rp) : null; }
  const p = desc(tc, 'p')[0]; const ppr = p ? kid(p, 'pPr') : null; const m = ppr ? kid(ppr, 'rPr') : null;
  return m ? clone(m) : null;
}
function setCellText(tc, text, props) {
  if (!tc) return;
  const ps = kids(tc, 'p');
  let p0 = ps[0];
  if (!p0) { p0 = mk('p'); tc.appendChild(p0); }
  const rpr = firstRunRpr(tc);
  for (const p of ps.slice(1)) remove(p);
  for (const c of children(p0)) if (!['pPr', 'bookmarkStart', 'bookmarkEnd'].includes(local(c))) remove(c);
  String(text).split(/\r\n|\r|\n/).forEach((line, i) => {
    let p = p0;
    if (i > 0) { p = mk('p'); const ppr = kid(p0, 'pPr'); if (ppr) p.appendChild(clone(ppr)); tc.appendChild(p); }
    const r = mk('r');
    if (rpr) r.appendChild(clone(rpr));
    if (props) { applyProps(ensureFirst(r, 'rPr'), props); const ppr = kid(p, 'pPr'); if (ppr && kid(ppr, 'rPr')) applyProps(kid(ppr, 'rPr'), props); }
    line.split('\t').forEach((chunk, k) => {
      if (k > 0) r.appendChild(mk('tab'));
      if (chunk) { const t = mk('t'); preserve(t); setText(t, chunk); r.appendChild(t); }
    });
    p.appendChild(r);
  });
}
function cellProps(tc, props) { for (const r of desc(tc, 'r')) applyProps(ensureFirst(r, 'rPr'), props); }
function findBookmarkTable(root, name) {
  for (const b of desc(root, 'bookmarkStart')) if (wa(b, 'name').toLowerCase() === name.toLowerCase()) return ancestor(b, 'tbl');
  return null;
}
function tableCellMargins(tbl) {
  const pr = kid(tbl, 'tblPr'), mar = pr ? kid(pr, 'tblCellMar') : null;
  const get = side => (mar && kid(mar, side) ? parseInt(wa(kid(mar, side), 'w') || 108, 10) : 108);
  return [get('left'), get('right')];
}
function cellWidthTw(tc, tbl) {
  const pr = kid(tc, 'tcPr'), w = pr ? kid(pr, 'tcW') : null;
  if (w && wa(w, 'type') === 'dxa') return Math.trunc(parseFloat(wa(w, 'w') || 0));
  const grid = kids(kid(tbl, 'tblGrid'), 'gridCol').map(g => parseInt(wa(g, 'w') || 0, 10));
  const idx = cellsOf(tc.parentNode).indexOf(tc);
  return idx < grid.length ? grid[idx] : 1000;
}
function normText(s) {
  s = s.replace(/[\r\n\u0007]/g, ' ').replace(/\u00a0/g, ' ').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  return s.replace(/ +/g, ' ').trim();
}

/* ------------------------------------------------------------------ métriques Arial */
class Metrics {
  constructor() { let d = {}; try { d = JSON.parse(fs.readFileSync(path.join(MODELES, 'arial_widths.json'), 'utf8')); } catch (e) { /* métriques par défaut */ } this.r = d.r || {}; this.b = d.b || {}; }
  width(text, size, bold) { const t = bold ? this.b : this.r; let s = 0; for (const ch of text) s += t[ch] ?? 556; return s * size / 1000; }
  lineCount(text, avail, size, bold) {
    if (!text) return 1;
    let lines = 1, cur = 0;
    const space = this.width(' ', size, bold);
    for (const word of text.split(' ')) {
      let ww = this.width(word, size, bold);
      const add = cur === 0 ? ww : space + ww;
      if (cur + add <= avail + 0.01) { cur += add; continue; }
      if (cur > 0) { lines++; cur = 0; }
      if (ww > avail + 0.01) {
        let part = 0;
        for (const ch of word) { const cw = this.width(ch, size, bold); if (part + cw > avail) { lines++; part = 0; } part += cw; }
        ww = part;
      }
      cur = ww;
    }
    return lines;
  }
}
function stampXml(widthPt, heightPt, offX, offY) {
  const emu = v => Math.round(v * 12700);
  return `<w:r xmlns:w="${W}"><w:drawing><wp:anchor xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="251659264" behindDoc="0" locked="1" layoutInCell="0" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="column"><wp:posOffset>${emu(offX)}</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>${emu(offY)}</wp:posOffset></wp:positionV><wp:extent cx="${emu(widthPt)}" cy="${emu(heightPt)}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="9001" name="StampSansObjetEquipement"/><wp:cNvGraphicFramePr/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:wsp xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:cNvSpPr/><wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${emu(widthPt)}" cy="${emu(heightPt)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln w="25400"><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></a:ln></wps:spPr><wps:txbx><w:txbxContent><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:b/><w:color w:val="7D7D7D"/><w:spacing w:val="100"/><w:sz w:val="40"/><w:szCs w:val="40"/></w:rPr><w:t>Sans Objet</w:t></w:r></w:p></w:txbxContent></wps:txbx><wps:bodyPr rot="0" vert="horz" wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="ctr" anchorCtr="0"><a:noAutofit/></wps:bodyPr></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>`;
}

/* ================================================================== données */
function zoneText(field, rec, phases) {
  if (field === 'dose_mensuelle') { const af = Z.doseMensuelleEffective(rec); return typeof af === 'number' ? Z.formatNumber(af) : String(af); }
  if (field === '_dose_phases') return Z.formatNumber(Z.dosePhases(phases));
  if (field === '_dose_totale') return Z.formatNumber(Z.doseTotale(rec, phases));
  const raw = String(rec[field] ?? '');
  if (NUMERIC_TEXT_FIELDS.has(field)) { const n = Z.toNumber(raw); return n !== null ? Z.formatNumber(n) : raw; }
  return raw;
}
function buildFicheData(fiche, sources, records, phasesMap) {
  const zones = [], zonePhases = [];
  for (const rec of records) {
    const phases = rec.id != null ? (phasesMap[rec.id] || []) : [];
    zones.push(Z.ZONAGE_RP_ZONE_COLUMNS.map(([, f]) => zoneText(f, rec, phases)));
    zonePhases.push(phases);
  }
  return {
    sheetName: String(fiche.nom_feuille || `FICHE ${fiche.numero_fiche}`),
    header: Object.fromEntries(Z.FICHE_HEADER_COLUMNS.map(([, f]) => [f, String(fiche[f] || '')])),
    sources: sources.map(s => Z.FICHE_SOURCE_COLUMNS.map(([, f]) => String(s[f] || ''))),
    zoneHeaders: Z.ZONAGE_RP_ZONE_COLUMNS.map(([h]) => h), zones, zoneRecords: records, zonePhases,
    eqEmpty: records.every(r => EQUIPMENT_FIELDS.every(f => !String(r[f] || '').trim())),
  };
}

/* ================================================================== génération */
const DEFAULT_SETTINGS = {
  tableau_excel: { font: 'Arial', size: 8.0, min_size: 5.0, bold: false, auto_shrink: true },
  tableau_sources: { font: 'Arial', size: 8.0, bold: false },
  libelles_zonage: true,
  nom_fichier: 'F2-PR-026-K-{feuille}',
};
const fileNameFor = (sheet, pattern = DEFAULT_SETTINGS.nom_fichier) => pattern.replace('{feuille}', sheet).replace(/[\\/:*?"<>|]/g, '_') + '.docx';
const fmtDose = v => { const n = Z.toNumber(v); return n !== null ? Z.formatNumber(n) : String(v || ''); };

function fillFluctuante(cp, rec, phases, report) {
  const fluctPara = desc(cp, 'p').find(p => paraText(p).toLowerCase().includes('fluctuante'));
  if (fluctPara) {
    const boxes = desc(fluctPara, 'sdt').filter(isCheckboxSdt);
    if (boxes.length >= 2) {
      const expo = String(rec.expo_oe || '').trim().toLowerCase();
      const declared = String(rec.type_emission_fluctuante || '').trim().toLowerCase();
      const fluct = phases.length > 0 || declared.startsWith('fluct') || declared === 'oui';
      if (expo !== 'oui') { setSdtCheckbox(boxes[0], false); setSdtCheckbox(boxes[1], false); } else { setSdtCheckbox(boxes[0], fluct); setSdtCheckbox(boxes[1], !fluct); }
    } else report.warnings.push('Cases « Fluctuante / sans objet » introuvables dans le modèle.');
  }
  const phaseTbl = desc(cp, 'tbl').find(tbl => { const trs = rowsOf(tbl); return trs.length && normText(paraText(desc(trs[0], 'p')[0])).replace(/’/g, "'").startsWith("PHASE D'EXPLOITATION"); });
  if (!phaseTbl) { report.warnings.push('Tableau « Phase d’exploitation » introuvable dans le modèle.'); return; }
  if (!phases.length) return;
  const trs = rowsOf(phaseTbl);
  const proto = clone(trs[1] || trs[0]);
  for (const r of trs.slice(1)) remove(r);
  let ref = trs[0];
  for (const ph of phases) {
    const nr = clone(proto); addNext(ref, nr); ref = nr;
    const vals = [String(ph.phase_exploitation || ''), fmtDose(ph.ed_max_1h), fmtDose(ph.ed_max_1mois)];
    cellsOf(nr).slice(0, 3).forEach((tc, j) => setCellText(tc, vals[j]));
  }
}

function buildDocumentXml(xml, data, settings, metrics) {
  const st = Object.assign({}, DEFAULT_SETTINGS, settings || {});
  const te = Object.assign({}, DEFAULT_SETTINGS.tableau_excel, st.tableau_excel || {});
  const ts = Object.assign({}, DEFAULT_SETTINGS.tableau_sources, st.tableau_sources || {});
  DOC = new DOMParser().parseFromString(xml, 'text/xml');
  const root = DOC.documentElement;
  const report = { warnings: [] };
  const clean = s => String(s).replace(/[\r\n]/g, ' ').replace(/\u0007/g, '').trim();

  // PARTIE 1 : TableauExcel (synthèse)
  const tEx = findBookmarkTable(root, 'TableauExcel');
  if (tEx) {
    const rows = rowsOf(tEx);
    const proto = clone(rows[1] || rows[0]);
    let tblpr = kid(tEx, 'tblPr'); if (!tblpr) { tblpr = mk('tblPr'); insertAt(tEx, 0, tblpr); }
    setOrdered(tblpr, mk('tblLayout', { type: 'fixed' }), TBLPR_ORDER);
    for (const r of rows.slice(1)) remove(r);
    const all = [rows[0]]; let ref = rows[0];
    for (let k = 0; k < data.zones.length; k++) { const nr = clone(proto); addNext(ref, nr); ref = nr; all.push(nr); }
    const dataProps = { font: te.font, size: te.size, bold: !!te.bold };
    all.forEach((tr, i) => { const cells = cellsOf(tr); for (let j = 0; j < Math.min(10, cells.length); j++) setCellText(cells[j], clean((i === 0 ? data.zoneHeaders[j] : data.zones[i - 1][j]) || ''), i === 0 ? null : dataProps); });
    let size = +te.size;
    if (te.auto_shrink !== false) {
      const [ml, mr] = tableCellMargins(tEx);
      const fits = sz => all.every((tr, i) => cellsOf(tr).slice(0, 10).every(tc => {
        const avail = (cellWidthTw(tc, tEx) - ml - mr) / 20; const ps = kids(tc, 'p');
        return metrics.lineCount(ps.length ? paraText(ps[0]) : '', avail, sz, i === 0 || !!te.bold) <= 1;
      }));
      while (!fits(size) && size > +te.min_size) size -= 0.5;
      if (size !== +te.size) for (const tr of all) for (const tc of cellsOf(tr)) cellProps(tc, { size });
    }
    report.taille_tableau_excel = size;
    const colZ = cellsOf(all[0]).findIndex(tc => kids(tc, 'p').length && normText(paraText(kids(tc, 'p')[0])) === 'ZONAGE RADIOPROTECTION CORRESPONDANT');
    if (colZ >= 0) for (const tr of all.slice(1)) {
      const tc = cellsOf(tr)[colZ]; if (!tc) continue;
      const code = normText(desc(tc, 'p').map(paraText).join(' '));
      const fill = ZONAGE_FILL[code]; if (!fill) continue;
      setOrdered(ensureFirst(tc, 'tcPr'), mk('shd', { val: 'clear', color: 'auto', fill }), TCPR_ORDER);
      cellProps(tc, { color: code === 'ZCJ' ? '000000' : 'FFFFFF' });
    }
  }
  // PARTIE 2 : TableauSources
  const tSrc = findBookmarkTable(root, 'TableauSources');
  if (tSrc) {
    const rows = rowsOf(tSrc);
    const proto = clone(rows.length > 3 ? rows[3] : rows[rows.length - 1]);
    for (const r of rows.slice(3)) remove(r);
    let ref = rowsOf(tSrc).slice(-1)[0];
    for (const src of data.sources) {
      const nr = clone(proto); addNext(ref, nr); ref = nr;
      const cells = cellsOf(nr);
      for (let j = 0; j < Math.min(7, cells.length); j++) setCellText(cells[j], j < src.length ? src[j] : '', { font: ts.font, size: ts.size, bold: !!ts.bold });
      cells.forEach((tc, j) => {
        const tcpr = ensureFirst(tc, 'tcPr');
        let bd = kid(tcpr, 'tcBorders'); if (!bd) bd = setOrdered(tcpr, mk('tcBorders'), TCPR_ORDER);
        const sides = ['top', 'bottom'].concat(j === 0 ? ['left'] : [], j === cells.length - 1 ? ['right'] : []);
        for (const side of sides) setOrdered(bd, mk(side, { val: 'single', sz: 4, space: 0, color: '000000' }), BORDER_ORDER);
      });
    }
  }
  // PARTIES 3/4/5 : en-têtes
  const h = data.header;
  const tBat = findBookmarkTable(root, 'TableauBat');
  if (tBat) { const c = cellsOf(rowsOf(tBat)[0]); setCellText(c[1], h.batiment || ''); setCellText(c[3], h.pieces || ''); setCellText(c[5], h.designation_zones || ''); }
  const tIns = findBookmarkTable(root, 'TableauInstall');
  if (tIns) { const c = cellsOf(rowsOf(tIns)[0]); setCellText(c[1], h.n_bat || ''); setCellText(c[3], h.installation || ''); }
  const tSit = findBookmarkTable(root, 'SituationTravail');
  if (tSit && rowsOf(tSit).length > 1) setCellText(cellsOf(rowsOf(tSit)[1])[0], h.situation_travail || '');
  // PARTIE 6 : tableau modèle, une copie par local
  const tMod = findBookmarkTable(root, 'TableauModele');
  if (tMod) {
    normalizeRuns(tMod);
    for (const b of desc(tMod, 'bookmarkStart').concat(desc(tMod, 'bookmarkEnd'))) remove(b);
    let anchor = tMod, k = 0;
    for (let sib = tMod.previousSibling; sib; sib = sib.previousSibling) { if (isW(sib) && sib.localName === 'p') { k++; anchor = sib; if (k === 2) break; } }
    const champs = data.zoneHeaders.map(c => c.trim());
    let sdtId = 700000000;
    data.zones.forEach((vals, i) => {
      const cp = clone(tMod);
      for (const e of [cp].concat(desc(cp, 'p'), desc(cp, 'tr'))) { e.removeAttributeNS(W14, 'paraId'); e.removeAttributeNS(W14, 'textId'); }
      for (const idEl of desc(cp, 'id')) if (ancestor(idEl, 'sdtPr')) setWa(idEl, 'val', sdtId++);
      const paras = desc(cp, 'p').filter(p => !ancestor(p, 'txbxContent') && paraText(p).includes('«'));
      let cbs = null;
      champs.forEach((champ, j) => {
        let valeur = (j < vals.length ? vals[j] : '').trim();
        if (st.libelles_zonage !== false && Z.ZONAGE_LABELS[valeur.toUpperCase()]) valeur = Z.ZONAGE_LABELS[valeur.toUpperCase()];
        if (CHECK_FIELDS.has(champ.toLowerCase())) { if (!cbs) cbs = indexCheckboxes(cp); cocher(cbs, champ, valeur); }
        else if (champ) for (const p of paras) replaceFieldInPara(p, champ, valeur);
      });
      fillFluctuante(cp, data.zoneRecords[i], data.zonePhases[i], report);
      const bmId = 5000 + i, ps = desc(cp, 'p');
      const bs = mk('bookmarkStart', { id: bmId, name: `n${i + 2}` });
      const ppr = kid(ps[0], 'pPr'); if (ppr) addNext(ppr, bs); else insertAt(ps[0], 0, bs);
      ps[ps.length - 1].appendChild(mk('bookmarkEnd', { id: bmId }));
      addPrev(anchor, cp);
      for (let n = 0; n < 2; n++) {
        const p = mk('p'), pp = mk('pPr'), rp = mk('rPr');
        rp.appendChild(mk('sz', { val: 16 })); rp.appendChild(mk('szCs', { val: 16 }));
        pp.appendChild(rp); p.appendChild(pp); addPrev(anchor, p);
      }
      if (i < data.zones.length - 1) { const p = mk('p'), r = mk('r'); r.appendChild(mk('br', { type: 'page' })); p.appendChild(r); addPrev(anchor, p); }
    });
    remove(tMod);
  }
  // Tampon « Sans Objet » (équipements vides)
  const tEq = findBookmarkTable(root, 'TableauEquipement');
  if (tEq && data.eqEmpty) {
    const grid = kids(kid(tEq, 'tblGrid'), 'gridCol').map(g => parseInt(wa(g, 'w') || 0, 10));
    const widthPt = grid.reduce((a, b) => a + b, 0) / 20;
    const est = tr => {
      const hs = [12.0];
      for (const tc of cellsOf(tr)) {
        let total = 1.0;
        for (const p of kids(tc, 'p')) {
          const ppr = kid(p, 'pPr'), sp = ppr ? kid(ppr, 'spacing') : null;
          const runs = paraRuns(p), rp = runs.length ? kid(runs[0], 'rPr') : null;
          const sz = rp && kid(rp, 'sz') ? parseInt(wa(kid(rp, 'sz'), 'val'), 10) / 2 : 10;
          total += (sp ? (parseInt(wa(sp, 'before') || 0, 10) + parseInt(wa(sp, 'after') || 0, 10)) / 20 : 0) + sz * 1.15;
        }
        hs.push(total);
      }
      return Math.max(...hs);
    };
    const trs = rowsOf(tEq);
    const h1 = est(trs[0]), h2 = trs.length > 1 ? est(trs[1]) : 20.0, hh = 40.0;
    const firstP = kids(cellsOf(trs[0])[0], 'p')[0];
    const node = DOC.importNode(new DOMParser().parseFromString(stampXml(widthPt, hh, 0, h1 + h2 / 2 - hh / 2), 'text/xml').documentElement, true);
    const ppr = kid(firstP, 'pPr'); if (ppr) addNext(ppr, node); else insertAt(firstP, 0, node);
  }
  Object.assign(report, { locaux: data.zones.length, sources: data.sources.length, sans_objet: data.eqEmpty, phases: data.zonePhases.reduce((a, p) => a + p.length, 0) });
  let out = new XMLSerializer().serializeToString(DOC);
  if (!out.startsWith('<?xml')) out = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + out;
  DOC = null;
  return [out, report];
}

async function generate(data, outputPath, settings, templatePath = TEMPLATE) {
  const zin = await JSZip.loadAsync(fs.readFileSync(templatePath));
  const names = Object.keys(zin.files).filter(n => !zin.files[n].dir);
  const parts = {};
  for (const n of names) parts[n] = await zin.file(n).async('nodebuffer');
  const [docXml, report] = buildDocumentXml(parts['word/document.xml'].toString('utf8'), data, settings, new Metrics());
  parts['word/document.xml'] = Buffer.from(docXml, 'utf8');
  for (const n of names) {
    if (/^word\/header\d*\.xml$/.test(n) && parts[n].includes('Ref')) {
      DOC = new DOMParser().parseFromString(parts[n].toString('utf8'), 'text/xml');
      for (const t of desc(DOC.documentElement, 't')) if ((t.textContent || '').includes('Ref')) setText(t, t.textContent.split('Ref').join(data.sheetName));
      let s = new XMLSerializer().serializeToString(DOC); if (!s.startsWith('<?xml')) s = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + s;
      parts[n] = Buffer.from(s, 'utf8'); DOC = null;
    }
  }
  let ct = parts['[Content_Types].xml'].toString('utf8');
  for (const old of ['application/vnd.ms-word.template.macroEnabledTemplate.main+xml', 'application/vnd.openxmlformats-officedocument.wordprocessingml.template.main+xml', 'application/vnd.ms-word.document.macroEnabled.main+xml']) ct = ct.split(old).join('application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml');
  ct = ct.replace(/<Default Extension="bin"[^>]*vbaProject[^>]*\/>/g, '').replace(/<Override\b[^>]*PartName="\/word\/vba[^"]*"[^>]*\/>/g, '');
  parts['[Content_Types].xml'] = Buffer.from(ct, 'utf8');
  const rels = 'word/_rels/document.xml.rels';
  if (parts[rels]) parts[rels] = Buffer.from(parts[rels].toString('utf8').replace(/<Relationship\b[^>]*Target="vbaProject\.bin"[^>]*\/>/g, ''), 'utf8');
  for (const n of ['word/vbaProject.bin', 'word/vbaData.xml', 'word/_rels/vbaProject.bin.rels']) delete parts[n];
  const zout = new JSZip();
  for (const n of names) if (parts[n]) zout.file(n, parts[n]);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, await zout.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
  report.path = outputPath;
  return report;
}
async function checkTemplate(templatePath = TEMPLATE) {
  const z = await JSZip.loadAsync(fs.readFileSync(templatePath));
  DOC = new DOMParser().parseFromString(await z.file('word/document.xml').async('string'), 'text/xml');
  const missing = REQUIRED_BOOKMARKS.filter(n => !findBookmarkTable(DOC.documentElement, n));
  DOC = null;
  return missing;
}
/* données de la base -> fiche(s) Word */
function dataFor(repos, numero) {
  const fiche = repos.fiches.getByNumero(numero);
  if (!fiche) throw new Error(`Fiche ${numero} introuvable.`);
  const records = repos.zonage.listFicheRecords(numero);
  if (!records.length) throw new Error(`La fiche ${numero} ne contient aucun local.`);
  return buildFicheData(fiche, repos.fiches.listSources(fiche.id), records, repos.zonage.phasesByRecord(records.map(r => r.id)));
}
async function generateFiche(repos, numero, outputDir, settings, templatePath) {
  const data = dataFor(repos, numero);
  return generate(data, path.join(outputDir, fileNameFor(data.sheetName, (settings && settings.nom_fichier) || undefined)), settings, templatePath);
}

module.exports = { TEMPLATE, DEFAULT_SETTINGS, buildFicheData, buildDocumentXml, generate, generateFiche, checkTemplate, fileNameFor, dataFor, Metrics };
