'use strict';
const { app, BrowserWindow, ipcMain, protocol, net, dialog, shell, Menu, screen } = require('electron');
if (!app.requestSingleInstanceLock()) { app.exit(0); process.exit(0); }
const path = require('path');
const fs = require('fs');
const os = require('os');
const { pathToFileURL } = require('url');
const maj = require('./updater');
const { ZonageService, METHODES } = require('./zonage');
const Defaults = require('../shared/defaults');

const ROOT = path.join(__dirname, '..');            // src/
const UI = path.join(ROOT, 'renderer');
const SHARED = path.join(ROOT, 'shared');
const MODS = path.join(ROOT, '..', 'node_modules');
const VENDOR = {                                     // bibliothèques servies à l'interface (app://ui/vendor/…)
  'pdfjs': path.join(MODS, 'pdfjs-dist', 'build'),
  'pdfjs-wasm': path.join(MODS, 'pdfjs-dist', 'wasm'),
  'pdfjs-fonts': path.join(MODS, 'pdfjs-dist', 'standard_fonts'),
  'pdfjs-cmaps': path.join(MODS, 'pdfjs-dist', 'cmaps'),
  'pdfjs-icc': path.join(MODS, 'pdfjs-dist', 'iccs'),
  'imagetracer': path.join(MODS, 'imagetracerjs'),
  'tesseract': path.join(MODS, 'tesseract.js', 'dist'),
  'tesseract-core': path.join(MODS, 'tesseract.js-core'),
  'tesseract-eng': path.join(MODS, '@tesseract.js-data', 'eng', '4.0.0_best_int')
};

/* ---------- Dossier de données : à côté du programme portable, sinon profil utilisateur ---------- */
function pickDataDir() {
  if (process.env.VECTO_DATA_DIR) return process.env.VECTO_DATA_DIR;
  if (app.isPackaged) {
    const d = path.join(path.dirname(process.execPath), 'Vecto_Plans_donnees');
    try { fs.mkdirSync(d, { recursive: true }); const t = path.join(d, '.ecriture'); fs.writeFileSync(t, 'ok'); fs.unlinkSync(t); return d; } catch (e) { /* dossier protégé */ }
  }
  return path.join(app.getPath('userData'), 'donnees');
}
const DATA_DIR = pickDataDir();
fs.mkdirSync(DATA_DIR, { recursive: true });
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const LOG_FILE = path.join(DATA_DIR, 'journal.log');
const MARQUEUR = path.join(DATA_DIR, 'demarrage_ok.txt');

let CONFIG = Defaults.config();
try {
  const lu = Defaults.migrer(JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')));
  CONFIG = Object.assign(CONFIG, lu, { import: Object.assign({}, CONFIG.import, lu.import || {}) });
} catch (e) { /* première ouverture */ }
function saveConfig() {
  const tmp = CONFIG_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(CONFIG, null, 2)); fs.renameSync(tmp, CONFIG_FILE);
}
try { saveConfig(); } catch (e) {}

const LOG = [];
function log(msg) {
  const line = new Date().toLocaleString('fr-FR') + ' · ' + msg;
  LOG.push(line); if (LOG.length > 300) LOG.shift();
  try {
    if (fs.existsSync(LOG_FILE) && fs.statSync(LOG_FILE).size > 2 * 1048576) fs.renameSync(LOG_FILE, LOG_FILE + '.1');
    fs.appendFileSync(LOG_FILE, line + os.EOL);
  } catch (e) {}
}

/* ---------- Protocole app:// ---------- */
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
function inside(base, p) { const r = path.relative(base, p); return r && !r.startsWith('..') && !path.isAbsolute(r); }
const MIME = { '.gz': 'application/gzip', '.traineddata': 'application/octet-stream', '.json': 'application/json', '.mjs': 'text/javascript', '.js': 'text/javascript', '.wasm': 'application/wasm', '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.chm': 'application/octet-stream', '.pfb': 'application/octet-stream', '.bcmap': 'application/octet-stream', '.icc': 'application/octet-stream', '.ttf': 'font/ttf' };
async function serve(f) {
  const r = await net.fetch(pathToFileURL(f).toString());
  const type = MIME[path.extname(f).toLowerCase()];
  if (!type) return r;
  return new Response(r.body, { status: r.status, headers: { 'content-type': type } });
}
function registerProtocol() {
  protocol.handle('app', async (req) => {
    const u = new URL(req.url);
    const rel = decodeURIComponent(u.pathname).replace(/^\/+/, '');
    if (u.host === 'ui') {
      if (rel.startsWith('shared/')) {
        const f = path.join(SHARED, rel.slice(7));
        if (!inside(SHARED, f) || !fs.existsSync(f)) return new Response('Introuvable', { status: 404 });
        return serve(f);
      }
      const m = /^vendor\/([^/]+)\/(.+)$/.exec(rel);
      if (m && VENDOR[m[1]]) {
        const base = VENDOR[m[1]], f = path.join(base, m[2]);
        if (!inside(base, f) || !fs.existsSync(f)) return new Response('Introuvable', { status: 404 });
        return serve(f);
      }
      const f = path.join(UI, rel || 'index.html');
      if (!inside(UI, f) || !fs.existsSync(f)) return new Response('Introuvable', { status: 404 });
      return serve(f);
    }
    if (u.host === 'shared') {
      const f = path.join(SHARED, rel);
      if (!inside(SHARED, f) || !fs.existsSync(f)) return new Response('', { status: 404 });
      return serve(f);
    }
    return new Response('', { status: 404 });
  });
}

/* ---------- Fenêtre ---------- */
let win = null;
function send(ch, payload) { if (win && !win.isDestroyed()) win.webContents.send(ch, payload); }
function createWindow() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  win = new BrowserWindow({
    width: Math.min(1440, width), height: Math.min(920, height), minWidth: 900, minHeight: 600,
    title: 'Vecto Plans', backgroundColor: '#eef0f3', show: false, autoHideMenuBar: true,
    icon: path.join(UI, 'img', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false }
  });
  Menu.setApplicationMenu(null);
  win.once('ready-to-show', () => { win.show(); win.maximize(); });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\/github\.com\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://')) e.preventDefault(); });
  win.on('close', (e) => {
    if (fermetureConfirmee || !win.webContents) return;
    e.preventDefault();
    win.webContents.send('fermeture-demandee');
  });
  win.loadURL('app://ui/index.html');
}
let fermetureConfirmee = false;

/* ---------- IPC ---------- */
function h(ch, fn) { ipcMain.handle(ch, async (e, ...a) => { try { return await fn(...a); } catch (err) { log('Erreur ' + ch + ' : ' + err.message); throw err; } }); }
const MAX_PDF = 300 * 1048576;
/* fichiers que l'utilisateur a choisis dans une boîte de dialogue pendant la session : seuls fichiers réécrits sans redemander */
const CHOISIS = new Set();

h('config:get', () => CONFIG);
h('config:set', (c) => {
  if (!c || typeof c !== 'object') throw new Error('configuration invalide');
  if (!Array.isArray(c.calques) || !Array.isArray(c.miniatures)) throw new Error('configuration invalide');
  const s = JSON.stringify(c);
  if (s.length > 40 * 1048576) throw new Error('configuration trop volumineuse (images des miniatures ?)');
  CONFIG = Defaults.migrer(Object.assign(Defaults.config(), c, { import: Object.assign({}, Defaults.IMPORT, c.import || {}), versionConfig: Defaults.VERSION_CONFIG }));
  saveConfig(); log('Configuration enregistrée.');
  return CONFIG;
});
h('config:reset', () => { CONFIG = Defaults.config(); saveConfig(); log('Configuration réinitialisée.'); return CONFIG; });
h('config:export', async () => {
  const d = await dialog.showSaveDialog(win, { title: 'Exporter la configuration', defaultPath: 'Vecto_Plans_configuration.json', filters: [{ name: 'Configuration', extensions: ['json'] }] });
  if (d.canceled) return null;
  fs.writeFileSync(d.filePath, JSON.stringify(CONFIG, null, 2)); return d.filePath;
});
h('config:import', async () => {
  const d = await dialog.showOpenDialog(win, { title: 'Importer une configuration', properties: ['openFile'], filters: [{ name: 'Configuration', extensions: ['json'] }] });
  if (d.canceled) return null;
  const c = JSON.parse(fs.readFileSync(d.filePaths[0], 'utf8'));
  if (!Array.isArray(c.calques) || !Array.isArray(c.miniatures)) throw new Error("ce fichier n'est pas une configuration Vecto Plans");
  return c;
});
h('app:info', () => ({ version: app.getVersion(), electron: process.versions.electron, dataDir: DATA_DIR, packaged: app.isPackaged, log: LOG.slice(-80) }));
h('app:pret', () => {
  try { fs.writeFileSync(MARQUEUR, app.getVersion() + ' ' + new Date().toISOString()); } catch (e) {}
  if (process.env.VECTO_TEST_MAJ_ZIP && !testMajFait) { testMajFait = true; setTimeout(testMaj, 1500); }
  return true;
});
/* test de bout en bout de la mise à jour par zip (CI Windows uniquement, variable VECTO_TEST_MAJ_ZIP) : même chemin que
   « Installer depuis un fichier .zip » puis « Installer et redémarrer », sans boîte de dialogue */
let testMajFait = false;
/* tests de l'interface (application non compilée uniquement) : clé publique de test pour les faux zips signés */
const CLE_TEST = (!app.isPackaged && process.env.VECTO_TEST_CLE_PUBLIQUE) || undefined;
async function testMaj() {
  try {
    const f = process.env.VECTO_TEST_MAJ_ZIP;
    let sha = null; try { const m = /([0-9a-f]{64})/i.exec(fs.readFileSync(f + '.sha256', 'utf8')); sha = m ? m[1] : null; } catch (e) {}
    const r = await maj.prepare(f, { current: app.getVersion(), electron: ELECTRON_V, expectedSha: sha, outDir: MAJ_DIR, clePublique: CLE_TEST });
    log(`Test mise à jour : zip ${path.basename(f)} → version ${r.version}${sha ? ' (SHA-256 vérifié)' : ''}${r.plusRecente ? '' : ' (pas plus récente : rien à faire)'}.`);
    if (!r.plusRecente) { fs.promises.unlink(r.file).catch(() => {}); return; }
    majPrete = r;
    const res = lancerScript({ newAsar: r.file });
    log('Test mise à jour : installation ' + (res.ok ? 'lancée' : 'refusée : ' + res.msg));
  } catch (e) { log('Test mise à jour : erreur ' + e.message); }
}
h('app:quitter', () => { fermetureConfirmee = true; app.quit(); });
h('app:openDataDir', () => shell.openPath(DATA_DIR));
h('app:shortcut', () => {
  if (process.platform !== 'win32') return { ok: false, msg: 'Disponible uniquement sous Windows.' };
  const lnk = path.join(app.getPath('desktop'), 'Vecto Plans.lnk');
  // le programme est l'electron.exe officiel non modifié (sans icône propre) : l'icône vient de Vecto_Plans.ico
  const ico = path.join(path.dirname(process.execPath), 'Vecto_Plans.ico');
  const ok = shell.writeShortcutLink(lnk, 'create', { target: process.execPath, cwd: path.dirname(process.execPath), description: 'Vecto Plans', icon: fs.existsSync(ico) ? ico : process.execPath, iconIndex: 0, appUserModelId: 'fr.vecto.plans' });
  log(ok ? 'Raccourci créé : ' + lnk : 'Création du raccourci impossible.');
  return { ok, path: lnk };
});
h('log', (m) => { log(String(m).slice(0, 500)); return true; });

h('pdf:open', async (p) => {
  let f = p;
  if (!f || !CHOISIS.has(f)) {
    const d = await dialog.showOpenDialog(win, { title: 'Importer un plan PDF', properties: ['openFile'], filters: [{ name: 'Plans PDF', extensions: ['pdf'] }] });
    if (d.canceled) return null;
    f = d.filePaths[0];
  }
  const st = fs.statSync(f);
  if (st.size > MAX_PDF) throw new Error('fichier trop volumineux (' + Math.round(st.size / 1048576) + ' Mo)');
  log('Import PDF : ' + f + ' (' + Math.round(st.size / 1024) + ' Ko)');
  return { nom: path.basename(f), chemin: f, taille: st.size, data: fs.readFileSync(f) };
});
h('svg:open', async () => {
  const d = await dialog.showOpenDialog(win, { title: 'Ouvrir un plan SVG', properties: ['openFile'], filters: [{ name: 'Plans SVG', extensions: ['svg'] }] });
  if (d.canceled) return null;
  const f = d.filePaths[0]; CHOISIS.add(f);
  log('Ouverture : ' + f);
  return { nom: path.basename(f), chemin: f, texte: fs.readFileSync(f, 'utf8') };
});
h('svg:save', async ({ contenu, nom, chemin, sous }) => {
  let f = chemin;
  if (sous || !f || !CHOISIS.has(f)) {
    const d = await dialog.showSaveDialog(win, { title: 'Enregistrer le plan (SVG Inkscape)', defaultPath: f || (nom || 'plan') + '.svg', filters: [{ name: 'SVG Inkscape', extensions: ['svg'] }] });
    if (d.canceled) return null;
    f = d.filePath;
  }
  const tmp = f + '.tmp';
  fs.writeFileSync(tmp, contenu, 'utf8'); fs.renameSync(tmp, f);
  CHOISIS.add(f); log('Enregistré : ' + f + ' (' + Math.round(Buffer.byteLength(contenu) / 1024) + ' Ko)');
  return { chemin: f, nom: path.basename(f), taille: Buffer.byteLength(contenu) };
});
h('csv:save', async ({ contenu, nom }) => {
  const d = await dialog.showSaveDialog(win, { title: 'Exporter le récapitulatif', defaultPath: nom || 'recapitulatif.csv', filters: [{ name: 'CSV (Excel)', extensions: ['csv'] }] });
  if (d.canceled) return null;
  fs.writeFileSync(d.filePath, '﻿' + contenu, 'utf8'); log('Récapitulatif exporté : ' + d.filePath);
  return d.filePath;
});
h('image:open', async () => {
  const d = await dialog.showOpenDialog(win, { title: 'Image de la miniature', properties: ['openFile'], filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'svg', 'gif', 'webp'] }] });
  if (d.canceled) return null;
  const f = d.filePaths[0], st = fs.statSync(f);
  if (st.size > 3 * 1048576) throw new Error('image trop volumineuse (3 Mo maximum)');
  const ext = path.extname(f).slice(1).toLowerCase();
  const mime = ext === 'svg' ? 'image/svg+xml' : ext === 'jpg' ? 'image/jpeg' : 'image/' + ext;
  return { nom: path.basename(f, path.extname(f)), dataUrl: 'data:' + mime + ';base64,' + fs.readFileSync(f).toString('base64') };
});

/* ---------- Aide (fichier .chm de Windows) ---------- */
/* Le .chm est dans app.asar (il suit donc les mises à jour par zip) ; Windows ne sait pas le lire là ni depuis un partage réseau :
   il est copié dans le profil local de l'utilisateur, puis ouvert par hh.exe à la page demandée. */
h('aide:ouvrir', async (sujet) => {
  const page = /^[a-z0-9_-]{1,40}$/.test(String(sujet || '')) ? sujet : 'index';
  if (process.platform !== 'win32') return { ok: false, msg: 'aide .chm : Windows uniquement' };
  const src = path.join(UI, 'aide', 'VectoPlans.chm');
  if (!fs.existsSync(src)) return { ok: false, msg: 'fichier d\'aide absent' };
  const dir = path.join(app.getPath('userData'), 'aide'), dest = path.join(dir, 'VectoPlans.chm');
  const buf = fs.readFileSync(src);
  let copier = true;
  try { copier = fs.statSync(dest).size !== buf.length || !fs.readFileSync(dest).equals(buf); } catch (e) { copier = true; }
  if (copier) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(dest, buf); }
  const hh = path.join(process.env.SystemRoot || 'C:\\Windows', 'hh.exe');
  if (fs.existsSync(hh)) require('child_process').spawn(hh, [dest + '::/' + page + '.html'], { detached: true, stdio: 'ignore' }).unref();
  else await shell.openPath(dest);
  log('Aide ouverte : ' + page);
  return { ok: true, fichier: dest };
});

/* ---------- Zonage (base SQLite V6.9 partagée avec PDF Room Vectorizer) ---------- */
const ZONAGE = new ZonageService({ dataDir: DATA_DIR, dialog, shell, getWin: () => win, log, send, BrowserWindow });
let zonagePret = null;
const METH = new Set(METHODES);
h('zonage:call', async (methode, ...args) => {
  if (!METH.has(methode)) throw new Error('méthode inconnue : ' + methode);
  if (!zonagePret) zonagePret = ZONAGE.init();
  await zonagePret;
  return ZONAGE[methode](...args);
});

/* ---------- Mise à jour de l'application (zip) ---------- */
const MAJ_DIR = path.join(DATA_DIR, 'maj');
const ELECTRON_V = process.versions.electron;
let majPrete = null, majDispo = null;
const majCache = {};
function majInfoBase() {
  const res = process.resourcesPath, bak = path.join(res, 'app.asar.bak');
  let bakVersion = null;
  try { if (fs.existsSync(bak)) bakVersion = maj.asarPackage(fs.readFileSync(bak)).version; } catch (e) {}
  return { actuelle: app.getVersion(), electron: ELECTRON_V, installable: app.isPackaged && process.platform === 'win32',
    ecriture: app.isPackaged ? maj.canWrite(res) : false, dossierProgramme: path.dirname(process.execPath), precedente: bakVersion, prete: majPrete ? majPrete.version : null };
}
async function majCheck() {
  const base = majInfoBase();
  try {
    let dispo = null;
    if (CONFIG.majSource === 'dossier') {
      if (!CONFIG.majDossier) throw new Error('aucun dossier de mise à jour configuré');
      dispo = await Promise.race([maj.checkDir(CONFIG.majDossier), new Promise((_, r) => setTimeout(() => r(new Error('dossier inaccessible')), 8000))]);
    } else dispo = await maj.checkGithub(net.fetch, majCache);
    majDispo = dispo;
    return Object.assign(base, { dispo, nouvelle: !!dispo && maj.cmpVer(dispo.version, base.actuelle) > 0, source: CONFIG.majSource });
  } catch (e) { return Object.assign(base, { erreur: e.message, source: CONFIG.majSource }); }
}
h('maj:etat', () => majInfoBase());
h('maj:check', () => majCheck());
h('maj:dossier', async () => {
  const d = await dialog.showOpenDialog(win, { title: 'Dossier contenant les zips de mise à jour', properties: ['openDirectory'] });
  return d.canceled ? null : d.filePaths[0];
});
h('maj:telecharger', async () => {
  const info = majDispo;
  if (!info) throw new Error("rechercher d'abord une mise à jour");
  await fs.promises.mkdir(MAJ_DIR, { recursive: true });
  const zip = path.join(MAJ_DIR, path.basename(info.nom));
  if (info.source === 'github') await maj.fetchTo(net.fetch, info.url, zip, (d, t) => send('maj-progress', { d, t }));
  else { send('maj-progress', { d: 0, t: info.taille }); await fs.promises.copyFile(info.chemin, zip); send('maj-progress', { d: info.taille, t: info.taille }); }
  const sha = await maj.shaOf(net.fetch, info);
  const r = await maj.prepare(zip, { current: app.getVersion(), electron: ELECTRON_V, expectedSha: sha, outDir: MAJ_DIR, clePublique: CLE_TEST });
  fs.promises.unlink(zip).catch(() => {});
  majPrete = r; log(`Mise à jour ${r.version} téléchargée et contrôlée${sha ? ' (SHA-256 vérifié)' : ''}.`);
  return Object.assign({ sha: !!sha }, r);
});
h('maj:fichier', async () => {
  const d = await dialog.showOpenDialog(win, { title: 'Zip de mise à jour Vecto Plans', properties: ['openFile'], filters: [{ name: 'Zip', extensions: ['zip'] }] });
  if (d.canceled) return null;
  const f = d.filePaths[0];
  let sha = null; try { const t = fs.readFileSync(f + '.sha256', 'utf8'); const m = /([0-9a-f]{64})/i.exec(t); sha = m ? m[1] : null; } catch (e) {}
  const r = await maj.prepare(f, { current: app.getVersion(), electron: ELECTRON_V, expectedSha: sha, outDir: MAJ_DIR, clePublique: CLE_TEST });
  majPrete = r; log(`Mise à jour ${r.version} préparée depuis ${f}.`);
  return Object.assign({ sha: !!sha }, r);
});
function lancerScript(opts) {
  const base = majInfoBase();
  if (!base.installable) return { ok: false, msg: "Installation possible uniquement depuis l'application Windows (Vecto_Plans.exe)." };
  if (!base.ecriture) return { ok: false, msg: `Le dossier du programme (${base.dossierProgramme}) n'est pas modifiable par cet utilisateur : copier app.asar à la main.` };
  const script = path.join(app.getPath('temp'), 'vecto_plans_maj_' + Date.now() + '.cmd');
  fs.writeFileSync(script, maj.installScript(Object.assign({ pid: process.pid, exe: process.execPath, resources: process.resourcesPath, marqueur: MARQUEUR }, opts)));
  const l = maj.lanceur(script);
  require('child_process').spawn(l.cmd, l.args, l.opts).unref();
  fermetureConfirmee = true;
  setTimeout(() => app.quit(), 300);
  return { ok: true };
}
h('maj:installer', () => {
  if (!majPrete || !fs.existsSync(majPrete.file)) return { ok: false, msg: "Aucune mise à jour prête : la télécharger ou choisir le zip d'abord." };
  log(`Installation de la version ${majPrete.version} (redémarrage).`);
  return lancerScript({ newAsar: majPrete.file });
});
h('maj:retour', () => {
  if (!fs.existsSync(path.join(process.resourcesPath, 'app.asar.bak'))) return { ok: false, msg: 'Aucune version précédente conservée.' };
  log('Retour à la version précédente (redémarrage).');
  return lancerScript({ restore: true });
});
async function majAuto() {
  if (!CONFIG.majAuto) return;
  const r = await majCheck();
  if (r.nouvelle) { log(`Mise à jour disponible : version ${r.dispo.version}.`); send('maj-dispo', r); }
}

/* ---------- Démarrage ---------- */
app.commandLine.appendSwitch('touch-events', 'enabled');
app.commandLine.appendSwitch('lang', 'fr-FR');
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
if (process.platform === 'win32') app.setAppUserModelId('fr.vecto.plans');
app.whenReady().then(() => {
  registerProtocol();
  log(`Démarrage Vecto Plans ${app.getVersion()} · données : ${DATA_DIR}`);
  createWindow();
  zonagePret = ZONAGE.init().catch(e => { log('Zonage : ' + e.message); throw e; });
  // fichiers de mise à jour préparés lors d'une session précédente et jamais installés
  fs.promises.readdir(MAJ_DIR).then(L => L.filter(f => f.endsWith('.asar.new')).forEach(f => fs.promises.unlink(path.join(MAJ_DIR, f)).catch(() => {}))).catch(() => {});
  setTimeout(majAuto, 15000); setInterval(majAuto, 6 * 3600 * 1000);
});
app.on('window-all-closed', () => app.quit());
