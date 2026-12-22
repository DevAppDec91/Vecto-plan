/* Service « zonage » du processus principal : base SQLite V6.9 (locale ou réseau partagée avec PDF Room Vectorizer),
   classeurs Excel, fiches Word, plans, pièces, correspondances, symboles, calques fichiers.
   L'interface y accède par une seule entrée IPC (zonage:call) limitée aux méthodes de METHODES. */
'use strict';
const fs = require('fs');
const path = require('path');
const R = require('./depots');
const X = require('./excel');
const F = require('./fiche_word');
const { NetworkSyncService } = require('./reseau');
const { CorrespondenceService } = require('./correspondance');
const { readDbMeta } = require('./db');
const Z = require('../../shared/zonage');

const MODELES = path.join(__dirname, 'modeles');
const CATALOGUE = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'renderer', 'img', 'symboles', 'catalogue.json'), 'utf8')); } catch (e) { return []; } })();
const safe = v => String(v || '').trim().replace(/[\\/:*?"<>|]+/g, '_') || '_';
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.bmp': 'image/bmp', '.svg': 'image/svg+xml', '.webp': 'image/webp' };

class ZonageService {
  constructor({ dataDir, dialog, shell, getWin, log, send, BrowserWindow }) {
    Object.assign(this, { dataDir, dialog, shell, getWin, log: log || (() => {}), send: send || (() => {}), BrowserWindow });
    this.dir = path.join(dataDir, 'zonage');
    this.plansDir = path.join(this.dir, 'plans');
    this.layersDir = path.join(this.dir, 'calques_fichiers');
    this.fichesDir = path.join(this.dir, 'fiches_word');
    fs.mkdirSync(this.dir, { recursive: true });
    this.pret = false;
    this.message = '';
    this.lastRev = null;
    this.busy = false;
  }
  async init() {
    this.net = new NetworkSyncService({ dataDir: this.dir, settingsFile: path.join(this.dir, 'reseau.json'), localDbPath: path.join(this.dir, 'zonage_v69.sqlite'),
      onRecalcul: () => { try { this.zonage.recomputeAll(); } catch (e) { this.log('Recalcul après fusion : ' + e.message); } } });
    const db = this.net.db;
    this.db = db;
    this.zonage = new R.ZonageRepository(db);
    this.fiches = new R.FicheRepository(db);
    this.plans = new R.PlanRepository(db);
    this.rooms = new R.RoomRepository(db);
    this.matches = new R.MatchRepository(db);
    this.colors = new R.ColorRuleRepository(db);
    this.layers = new R.LayerRepository(db);
    this.symbols = new R.SymbolRepository(db, CATALOGUE);
    this.mapping = new R.ExcelMappingRepository(db);
    this.corr = new CorrespondenceService({ zonage: this.zonage, plans: this.plans, rooms: this.rooms, matches: this.matches, colors: this.colors });
    try { this.message = await this.net.startup(); } catch (e) { this.message = 'Base de zonage : ' + e.message; this.log(this.message); await this.net.switchTo(this.net.localDbPath); }
    try { this.zonage.ensureRuleV69 && this.zonage.ensureRuleV69(); } catch (e) { /* */ }
    this.pret = true;
    this.lastRev = this.revision();
    this.log('Zonage : ' + this.message);
    this.timer = setInterval(() => this.veille().catch(e => this.log('Veille réseau : ' + e.message)), 15000);
    return this.etat();
  }
  revision() { try { const m = readDbMeta(this.db.dbPath); return (m.base_uuid || '') + ':' + (m.revision || 0); } catch (e) { return null; } }
  /* veille : bascule réseau / hors ligne, reconnexion, modifications faites par un autre poste */
  async veille() {
    if (!this.pret || this.busy) return;
    this.busy = true;
    try {
      const avant = this.net.mode();
      const msg = await this.net.autoReconcile();
      const bascule = this.net.consumeSwitch() || avant !== this.net.mode();
      const rev = this.revision();
      if (bascule || rev !== this.lastRev) {
        this.lastRev = rev;
        if (bascule) { this.message = msg; this.log('Zonage : ' + msg); }
        this.send('zonage-change', { message: bascule ? msg : '', etat: this.etat() });
      }
    } finally { this.busy = false; }
  }
  async apresModif() {
    const msg = await this.net.afterLocalChange();
    this.lastRev = this.revision();
    return msg;
  }
  etat() {
    const n = this.net;
    return { pret: this.pret, mode: n.mode(), statut: n.statusText(), message: this.message, base: this.db.dbPath, reseau: n.networkDbPath() || '', planRoot: n.networkPlanRoot() || '',
      horsLigne: n.isOfflineMode(), copieAuto: !!n.settings.auto_sync_plan_files, conflit: n.lastConflictPath || '', dossier: this.dir, fiches: this.fichesDir,
      nbLocaux: this.pret ? this.zonage.countActive() : 0 };
  }
  win() { return this.getWin(); }
  async ouvrirFichier(titre, filtres) { const d = await this.dialog.showOpenDialog(this.win(), { title: titre, properties: ['openFile'], filters: filtres }); return d.canceled ? null : d.filePaths[0]; }
  async enregistrerFichier(titre, defaut, filtres) { const d = await this.dialog.showSaveDialog(this.win(), { title: titre, defaultPath: defaut, filters: filtres }); return d.canceled ? null : d.filePath; }

  /* ---------------------------------------------------------------- tableau de zonage */
  listRecords(filters, text) { return this.zonage.listRecords(filters || {}, text || ''); }
  distinct(field) { return this.zonage.distinctValues(field); }
  getRecord(id) { const r = this.zonage.getRecord(id); if (r) r.phases = this.zonage.listPhases(id); return r; }
  async saveRecord(values, phases) {
    const v = Object.assign({}, values); delete v.id; delete v.phases;
    const id = values.id ? (this.zonage.updateRecord(values.id, v, phases || []), values.id) : this.zonage.insertRecord(v, phases || []);
    this.fiches.ensureFichesFromRecords();
    return { id, message: await this.apresModif(), record: this.getRecord(id) };
  }
  async setStatus(ids, status) { this.zonage.setStatus(ids, status); return this.apresModif(); }
  async deleteRecords(ids) { for (const id of ids) this.zonage.softDelete(id); return this.apresModif(); }
  async recomputeAll() { const n = this.zonage.recomputeAll(); await this.apresModif(); return n; }
  computeZonage(values, phases) { return Z.computeZonage(values, phases || []); }

  /* ---------------------------------------------------------------- Excel */
  async importExcel(file) {
    file = file || await this.ouvrirFichier('Importer un classeur de zonage', [{ name: 'Excel', extensions: ['xlsx', 'xlsm'] }]);
    if (!file) return null;
    const repos = { zonage: this.zonage, fiches: this.fiches, mapping: this.mapping, db: this.db };
    let res;
    if (await X.detectZonageRp(file)) { const r = await X.importZonageRp(file, repos); res = { format: 'Zonage RP', locaux: r.locaux, fiches: r.fiches.length, sources: r.sources, phases: r.phases }; }
    else res = { format: 'Complet', locaux: await X.importComplet(file, repos) };
    res.fichier = path.basename(file);
    this.log(`Import Excel ${res.format} : ${file} (${res.locaux} locaux)`);
    res.message = await this.apresModif();
    return res;
  }
  async importModele() { return this.importExcel(path.join(MODELES, 'zonage_template.xlsx')); }
  async exportComplet() {
    const last = this.mapping.getLastImportPath();
    const template = last && fs.existsSync(last) ? last : path.join(MODELES, 'zonage_template.xlsx');
    const out = await this.enregistrerFichier('Exporter le tableau (format Complet)', path.join(path.dirname(last || this.dir), 'zonage_export.xlsx'), [{ name: 'Excel', extensions: ['xlsx'] }]);
    if (!out) return null;
    await X.exportComplet(out, template, { zonage: this.zonage });
    this.log('Export Excel Complet : ' + out);
    return out;
  }
  async exportRp(numeros) {
    const out = await this.enregistrerFichier('Exporter au format Zonage RP', 'Zonage_RP_export.xlsx', [{ name: 'Excel', extensions: ['xlsx'] }]);
    if (!out) return null;
    await X.exportZonageRp(out, path.join(MODELES, 'Zonage_RP.xlsx'), { zonage: this.zonage, fiches: this.fiches }, numeros);
    this.log('Export Zonage RP : ' + out);
    return out;
  }
  async exportListing(planId) {
    const out = await this.enregistrerFichier('Exporter le listing des équipements', 'listing_equipements.xlsx', [{ name: 'Excel', extensions: ['xlsx'] }]);
    if (!out) return null;
    const rows = this.symbols.listAll(planId || null);
    const coefs = this.symbols.coefficientsBySymbol(rows.map(r => r.id));
    return X.exportListing(out, rows, coefs, this.symbols.listTypes());
  }

  /* ---------------------------------------------------------------- fiches */
  listFiches() { this.fiches.ensureFichesFromRecords(); return this.fiches.listFiches(); }
  getFiche(numero) {
    const f = this.fiches.getByNumero(numero);
    if (!f) return null;
    return { fiche: f, sources: this.fiches.listSources(f.id), locaux: this.zonage.listFicheRecords(numero) };
  }
  async saveFiche(values, sources) {
    if (!String(values.numero_fiche || '').trim()) throw new Error('Le numéro de fiche est obligatoire.');
    const id = this.db.tx(c => { const i = this.fiches.upsert(values, c); this.fiches.replaceSources(i, sources || [], c); return i; });
    return { id, message: await this.apresModif() };
  }
  async deleteFiche(id) { this.fiches.delete(id); return this.apresModif(); }
  async genererFiche(numero) {
    const r = await F.generateFiche({ zonage: this.zonage, fiches: this.fiches }, numero, this.fichesDir);
    this.log('Fiche Word générée : ' + r.path);
    return r;
  }
  async genererToutes() {
    const out = [], erreurs = [];
    for (const f of this.listFiches()) {
      if (!+f.nb_locaux) continue;
      try { out.push((await this.genererFiche(f.numero_fiche)).path); } catch (e) { erreurs.push(`Fiche ${f.numero_fiche} : ${e.message}`); }
    }
    return { fichiers: out, erreurs, dossier: this.fichesDir };
  }
  ouvrirDossierFiches() { fs.mkdirSync(this.fichesDir, { recursive: true }); return this.shell.openPath(this.fichesDir); }
  ouvrirFichierGenere(p) { if (!path.resolve(p).startsWith(path.resolve(this.fichesDir))) throw new Error('Fichier hors du dossier des fiches.'); return this.shell.openPath(p); }
  async verifierModeleWord() { return F.checkTemplate(); }

  /* ---------------------------------------------------------------- plans, pièces, symboles */
  listPlans() { return this.plans.listPlans(); }
  niveaux() { return { batiments: this.zonage.distinctValues('batiment'), niveaux: this.zonage.distinctValues('niveau') }; }
  async savePlan(p) {
    const meta = p.plan;
    if (!String(meta.plan_name || '').trim()) throw new Error('Le nom du plan est obligatoire.');
    const dir = path.join(this.plansDir, safe(meta.batiment), safe(meta.niveau));
    fs.mkdirSync(dir, { recursive: true });
    const base = path.join(dir, safe(meta.plan_name));
    const files = {};
    if (p.svg) { fs.writeFileSync(base + '.svg', p.svg, 'utf8'); files.svg_path = base + '.svg'; }
    if (p.dxf) { fs.writeFileSync(base + '.dxf', p.dxf, 'utf8'); files.dxf_path = base + '.dxf'; }
    if (p.apercu) { fs.writeFileSync(base + '_preview.png', Buffer.from(String(p.apercu).replace(/^data:image\/png;base64,/, ''), 'base64')); files.preview_path = base + '_preview.png'; }
    const netPaths = this.net.buildNetworkPlanPaths(meta.plan_name, meta.batiment, meta.niveau, files);
    // renommage d'un plan déjà enregistré : la clé (nom, bâtiment, niveau) change
    if (meta.id) {
      const old = this.plans.get(meta.id);
      if (old && (old.plan_name !== meta.plan_name || old.batiment !== meta.batiment || old.niveau !== meta.niveau)) {
        const clash = this.db.lire(c => c.get('SELECT id FROM plans WHERE plan_name = ? AND batiment = ? AND niveau = ? AND id <> ?', meta.plan_name, meta.batiment, meta.niveau, meta.id));
        if (clash) throw new Error('Un autre plan porte déjà ce nom pour ce bâtiment et ce niveau.');
        this.db.tx(c => c.run('UPDATE plans SET plan_name = ?, batiment = ?, niveau = ? WHERE id = ?', meta.plan_name, meta.batiment, meta.niveau, meta.id));
      }
    }
    const ts = f => (f && fs.existsSync(f) ? String(fs.statSync(f).mtimeMs / 1000) : null);
    const planId = this.plans.upsert(Object.assign({}, meta, files, netPaths, {
      files_sync_status: Object.values(netPaths).some(Boolean) ? 'pending_network_sync' : 'local_only',
      svg_last_modified_at: ts(files.svg_path), dxf_last_modified_at: ts(files.dxf_path), preview_last_modified_at: ts(files.preview_path) }));
    const roomIds = this.rooms.syncForPlan(planId, p.rooms || []);
    const symIds = this.syncSymbols(planId, p.symbols || []);
    this.layers.listForPlan(planId);
    let sync = { ok: false, msg: '' };
    try { sync = this.net.syncPlanFiles(this.plans.get(planId)); } catch (e) { sync = { ok: false, msg: e.message }; }
    this.plans.updateFilePaths(planId, { files_sync_status: sync.ok ? 'synced' : (Object.values(netPaths).some(Boolean) ? 'pending_network_sync' : 'local_only'), last_file_sync_at: sync.ok ? new Date().toISOString() : null });
    const message = await this.apresModif();
    return { planId, roomIds, symIds, fichiers: files, sync: sync.msg, message, plan: this.plans.get(planId) };
  }
  syncSymbols(planId, list) {
    return this.db.tx(c => {
      const exist = new Set(c.all('SELECT id FROM plan_symbols WHERE plan_id = ?', planId).map(r => r.id));
      const ids = {}, keep = new Set();
      for (const s of list) {
        const vals = { type_code: s.type_code, numero: s.numero, x: s.x, y: s.y, taille: s.taille, rotation: s.rotation || 0, description: s.description || '', lieu: s.lieu || '',
          frequence_releve: s.frequence_releve || '', critere_conformite: s.critere_conformite || '', commentaires: s.commentaires || '', coefficients: s.coefficients || [] };
        if (s.symId && exist.has(+s.symId)) { this.symbols.update(+s.symId, vals, c); keep.add(+s.symId); ids[s.ref] = +s.symId; }
        else { const r = this.symbols.add(planId, s.type_code, s.x, s.y, s.taille, vals, c); keep.add(r.id); ids[s.ref] = r.id; }
      }
      for (const id of exist) if (!keep.has(id)) c.run('DELETE FROM plan_symbols WHERE id = ?', id);
      return ids;
    });
  }
  lireFichier(f, enTexte) {
    if (!f || !fs.existsSync(f)) return null;
    if (enTexte) return fs.readFileSync(f, 'utf8');
    const ext = path.extname(f).toLowerCase();
    return 'data:' + (MIME[ext] || 'application/octet-stream') + ';base64,' + fs.readFileSync(f).toString('base64');
  }
  openPlan(id) {
    const plan = this.plans.get(id);
    if (!plan) throw new Error('Plan introuvable.');
    try { this.net.reconcilePlanFiles(plan); } catch (e) { /* réseau indisponible */ }
    const pick = k => [plan[k + '_path'], plan[k + '_network_path']].find(f => f && fs.existsSync(f)) || '';
    const syms = this.symbols.listForPlan(id);
    const coefs = this.symbols.coefficientsBySymbol(syms.map(s => s.id));
    return { plan, svg: this.lireFichier(pick('svg'), true), apercu: this.lireFichier(pick('preview')), rooms: this.rooms.listForPlan(id),
      symboles: syms.map(s => Object.assign(s, { coefficients: coefs[s.id] || [] })), calques: this.layers.listForPlan(id) };
  }
  async deletePlan(id) { this.plans.delete(id); return this.apresModif(); }
  async resyncPlanFiles(id) { const p = this.plans.get(id); if (!p) throw new Error('Plan introuvable.'); return this.net.reconcilePlanFiles(p); }
  ouvrirFichierPlan(id, quoi) {
    const p = this.plans.get(id); if (!p) throw new Error('Plan introuvable.');
    const f = quoi === 'reseau' ? p.svg_network_path : p.svg_path;
    if (!f || !fs.existsSync(f)) throw new Error('Fichier introuvable : ' + (f || '(non défini)'));
    return this.shell.openPath(f);
  }
  async rattacherSvg(id) {
    const f = await this.ouvrirFichier('Rattacher un SVG existant au plan', [{ name: 'SVG', extensions: ['svg'] }]);
    if (!f) return null;
    this.plans.updateFilePaths(id, { svg_path: f, svg_last_modified_at: String(fs.statSync(f).mtimeMs / 1000) });
    await this.apresModif();
    return f;
  }

  /* correspondances et couleurs */
  snapshot(planId) { return this.corr.snapshot(planId); }
  async autoMatch(planId) { const r = this.corr.autoMatch(planId); await this.apresModif(); return r; }
  async applyColors(planId) { this.corr.applyColors(planId); await this.apresModif(); return this.corr.snapshot(planId); }
  async link(recordId, roomId) { this.matches.link(recordId, roomId); await this.apresModif(); return true; }
  async unlink(matchId) { this.matches.unlink(matchId); await this.apresModif(); return true; }
  async validate(matchId, v) { this.matches.validate(matchId, v); await this.apresModif(); return true; }
  colorRules() { return this.colors.listAll(); }
  async saveColorRules(rules) { this.colors.save(rules); await this.apresModif(); return this.colors.listAll(); }
  resolveColors(records) { const rules = this.colors.listActive(); return records.map(r => this.corr.resolveColor(r, rules)); }

  /* symboles et listing */
  symbolTypes() { return this.symbols.listTypes(); }
  async saveSymbolType(t) { this.symbols.saveType(t); await this.apresModif(); return this.symbols.listTypes(); }
  listing(planId) {
    const rows = this.symbols.listAll(planId || null);
    const coefs = this.symbols.coefficientsBySymbol(rows.map(r => r.id));
    return rows.map(r => Object.assign(r, { coefficients: coefs[r.id] || [] }));
  }
  async updateSymbol(id, values) { this.symbols.update(id, values); await this.apresModif(); return true; }
  async deleteSymbol(id) { this.symbols.delete(id); await this.apresModif(); return true; }
  async renumber(planId) { const n = this.symbols.renumber(planId); await this.apresModif(); return n; }

  /* calques fichiers d'un plan */
  layersFor(planId) { return this.layers.listForPlan(planId); }
  async addLayerFile(planId) {
    const f = await this.ouvrirFichier('Ajouter un fichier en calque', [{ name: 'Images, SVG, PDF, DXF', extensions: ['png', 'jpg', 'jpeg', 'bmp', 'gif', 'tif', 'tiff', 'svg', 'pdf', 'dxf'] }]);
    if (!f) return null;
    const id = this.layers.addFile(planId, f, this.layersDir);
    await this.apresModif();
    return id;
  }
  async updateLayer(id, vals) { this.layers.update(id, vals); await this.apresModif(); return true; }
  async deleteLayer(id) { this.layers.delete(id); await this.apresModif(); return true; }
  layerContent(id) {
    const l = this.db.lire(c => c.get('SELECT * FROM plan_layers WHERE id = ?', id));
    if (!l || !l.source_path || !fs.existsSync(l.source_path)) return null;
    const ext = path.extname(l.source_path).toLowerCase();
    if (ext === '.svg' || ext === '.dxf') return { type: l.layer_type, texte: fs.readFileSync(l.source_path, 'utf8') };
    if (ext === '.pdf') return { type: l.layer_type, octets: fs.readFileSync(l.source_path) };
    if (ext === '.tif' || ext === '.tiff') return { type: l.layer_type, erreur: 'Format TIFF non affichable : convertir en PNG.' };
    return { type: l.layer_type, dataUrl: this.lireFichier(l.source_path) };
  }

  /* ---------------------------------------------------------------- base réseau */
  async reseau(action, arg) {
    let msg;
    if (action === 'creer') {
      const f = await this.enregistrerFichier('Créer une base réseau SQLite (dossier partagé)', 'zonage_partage.sqlite', [{ name: 'Base SQLite', extensions: ['sqlite', 'db'] }]);
      if (!f) return null;
      msg = await this.net.createNetworkDatabase(f, true);
    } else if (action === 'connecter') {
      const f = await this.ouvrirFichier('Se connecter à une base réseau SQLite (PRV ou Vecto Plans)', [{ name: 'Base SQLite', extensions: ['sqlite', 'db', 'sqlite3'] }]);
      if (!f) return null;
      msg = await this.net.connectExisting(f);
    } else if (action === 'deconnecter') msg = await this.net.disconnect();
    else if (action === 'synchroniser') { msg = await this.net.autoReconcile(); this.net.consumeSwitch(); }
    else if (action === 'horsLigne') msg = await this.net.setOfflineMode(!!arg);
    else if (action === 'copieAuto') { this.net.set('auto_sync_plan_files', !!arg); msg = arg ? 'Copie automatique des fichiers de plan activée.' : 'Copie automatique des fichiers de plan désactivée.'; }
    else if (action === 'dossierPlans') {
      const d = await this.dialog.showOpenDialog(this.win(), { title: 'Emplacement réseau des plans SVG', properties: ['openDirectory', 'createDirectory'] });
      if (d.canceled) return null;
      this.net.set('network_plan_root', d.filePaths[0]); msg = 'Emplacement réseau des plans : ' + d.filePaths[0];
    } else if (action === 'ouvrirDossier') { await this.shell.openPath(this.dir); return this.etat(); }
    else throw new Error('Action inconnue : ' + action);
    this.net.consumeSwitch();
    this.message = msg; this.lastRev = this.revision();
    try { this.zonage.ensureRuleV69 && this.zonage.ensureRuleV69(); } catch (e) { /* */ }
    this.log('Zonage : ' + msg);
    return Object.assign(this.etat(), { message: msg });
  }

  /* ---------------------------------------------------------------- exports plan (PDF, DXF) */
  async exportPdf({ html, format, paysage, nom }) {
    const out = await this.enregistrerFichier('Exporter le plan en PDF', (safe(nom) || 'plan') + '.pdf', [{ name: 'PDF', extensions: ['pdf'] }]);
    if (!out) return null;
    const tmp = path.join(this.dir, 'export_pdf_' + Date.now() + '.html');
    fs.writeFileSync(tmp, html, 'utf8');
    const w = new this.BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, javascript: false } });
    try {
      await w.loadFile(tmp);
      const pdf = await w.webContents.printToPDF({ pageSize: format || 'A3', landscape: !!paysage, printBackground: true, margins: { marginType: 'none' }, preferCSSPageSize: true });
      fs.writeFileSync(out, pdf);
    } finally { w.destroy(); fs.unlink(tmp, () => {}); }
    this.log('Export PDF du plan : ' + out);
    return out;
  }
  async saveText({ contenu, nom, titre, ext }) {
    const out = await this.enregistrerFichier(titre || 'Enregistrer', nom, [{ name: ext.toUpperCase(), extensions: [ext] }]);
    if (!out) return null;
    fs.writeFileSync(out, contenu, 'utf8');
    return out;
  }
  /* image exportée (PNG, JPEG) : contenu en base64 */
  async saveBinary({ base64, nom, titre, ext }) {
    const e = String(ext || 'png').toLowerCase();
    if (!['png', 'jpg', 'jpeg'].includes(e)) throw new Error('Format non pris en charge : ' + e);
    const out = await this.enregistrerFichier(titre || 'Enregistrer', nom, [{ name: e.toUpperCase(), extensions: [e] }]);
    if (!out) return null;
    fs.writeFileSync(out, Buffer.from(String(base64 || ''), 'base64'));
    return out;
  }
  async openText({ titre, ext }) {
    const f = await this.ouvrirFichier(titre || 'Ouvrir', [{ name: ext.toUpperCase(), extensions: [ext] }]);
    if (!f) return null;
    return { nom: path.basename(f), chemin: f, texte: fs.readFileSync(f, 'latin1').includes('�') ? fs.readFileSync(f, 'latin1') : fs.readFileSync(f, 'utf8') };
  }
  /* écriture de plusieurs fichiers dans un dossier choisi par l'utilisateur (export par lot) */
  async choisirDossier(titre) {
    const d = await this.dialog.showOpenDialog(this.win(), { title: titre || 'Choisir un dossier', properties: ['openDirectory', 'createDirectory'] });
    if (d.canceled) return null;
    (this.dossiersChoisis || (this.dossiersChoisis = new Set())).add(path.resolve(d.filePaths[0]));
    return d.filePaths[0];
  }
  ecrireFichiers(dossier, fichiers) {
    const dir = path.resolve(String(dossier || ''));
    if (!this.dossiersChoisis || !this.dossiersChoisis.has(dir)) throw new Error('Dossier non choisi dans cette session.');
    const out = [];
    for (const f of fichiers || []) {
      const cible = path.join(dir, path.basename(String(f.nom || 'fichier.txt')).replace(/[\\/:*?"<>|]/g, '_'));
      fs.writeFileSync(cible, f.contenu, 'utf8'); out.push(cible);
    }
    return out;
  }
  ouvrirDossier(dossier) { const dir = path.resolve(String(dossier || '')); if (!this.dossiersChoisis || !this.dossiersChoisis.has(dir)) throw new Error('Dossier non choisi.'); return this.shell.openPath(dir); }
  symbolIcon(file) {
    if (/^data:image\/(png|jpeg|gif|webp|svg\+xml);base64,/.test(String(file || ''))) return file;   // image ajoutée depuis le catalogue
    const f = path.join(__dirname, '..', '..', 'renderer', 'img', 'symboles', path.basename(String(file || '')));
    return fs.existsSync(f) ? this.lireFichier(f) : null;
  }
  async close() { clearInterval(this.timer); }
}

/* méthodes accessibles depuis l'interface */
const METHODES = ['etat', 'listRecords', 'distinct', 'getRecord', 'saveRecord', 'setStatus', 'deleteRecords', 'recomputeAll', 'computeZonage',
  'importExcel', 'importModele', 'exportComplet', 'exportRp', 'exportListing',
  'listFiches', 'getFiche', 'saveFiche', 'deleteFiche', 'genererFiche', 'genererToutes', 'ouvrirDossierFiches', 'ouvrirFichierGenere', 'verifierModeleWord',
  'listPlans', 'niveaux', 'savePlan', 'openPlan', 'deletePlan', 'resyncPlanFiles', 'ouvrirFichierPlan', 'rattacherSvg',
  'snapshot', 'autoMatch', 'applyColors', 'link', 'unlink', 'validate', 'colorRules', 'saveColorRules', 'resolveColors',
  'symbolTypes', 'saveSymbolType', 'listing', 'updateSymbol', 'deleteSymbol', 'renumber',
  'layersFor', 'addLayerFile', 'updateLayer', 'deleteLayer', 'layerContent', 'reseau', 'exportPdf', 'saveText', 'saveBinary', 'openText', 'symbolIcon', 'choisirDossier', 'ecrireFichiers', 'ouvrirDossier'];

module.exports = { ZonageService, METHODES };
