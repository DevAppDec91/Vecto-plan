/* Tests du processus de mise à jour par zip (contrôle, extraction d'app.asar, recherche dans un dossier, script d'installation) */
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { execFileSync } = require('child_process');
const M = require('../src/main/updater');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vecto-maj-'));
/* clé de test (la clé du SPRE n'est jamais dans le dépôt) */
const K = crypto.generateKeyPairSync('ed25519'), PUB = K.publicKey.export({ type: 'spki', format: 'pem' });

/* app.asar minimal (format asar) contenant un package.json */
function fauxAsar(pkg) {
  const data = Buffer.from(JSON.stringify(pkg));
  const str = Buffer.from(JSON.stringify({ files: { 'package.json': { size: data.length, offset: '0' }, 'src': { files: {} } } }));
  const pad = Math.ceil(str.length / 4) * 4, hp = Buffer.alloc(8 + pad);
  hp.writeUInt32LE(4 + pad, 0); hp.writeUInt32LE(str.length, 4); str.copy(hp, 8);
  const head = Buffer.alloc(8); head.writeUInt32LE(4, 0); head.writeUInt32LE(hp.length, 4);
  return Buffer.concat([head, hp, data]);
}
function fauxZip(nom, pkg, { complet = false, cle = K.privateKey, signe = true } = {}) {
  const d = path.join(tmp, 'z_' + Math.random().toString(36).slice(2)); fs.mkdirSync(path.join(d, 'Vecto_Plans', 'resources'), { recursive: true });
  const asar = fauxAsar(pkg);
  fs.writeFileSync(path.join(d, 'Vecto_Plans', 'resources', 'app.asar'), asar);
  if (signe) fs.writeFileSync(path.join(d, 'Vecto_Plans', 'resources', 'app.asar.sig'), M.signer(pkg.version, asar, cle) + '\n');
  if (complet) fs.writeFileSync(path.join(d, 'Vecto_Plans', 'Vecto_Plans.exe'), 'MZ');
  const z = path.join(tmp, nom); execFileSync('zip', ['-q', '-r', z, 'Vecto_Plans'], { cwd: d });
  return z;
}
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

(async () => {
  {
    let url = '';
    await M.checkGithub(async u => { url = u; return { ok: true, status: 200, headers: { get: () => null }, json: async () => [] }; }, {}).catch(() => {});
    ok(M.REPO === 'DevAppDec91/vecto-plan' && url.startsWith('https://api.github.com/repos/DevAppDec91/vecto-plan/releases'), 'recherche des mises à jour dans le dépôt DevAppDec91/vecto-plan');
  }
  ok(M.cmpVer('1.10.0', '1.9.3') === 1 && M.cmpVer('1.4.0', '1.4.0') === 0 && M.cmpVer('1.3.9', '1.4.0') === -1, 'comparaison de versions');
  ok(M.asarPackage(fauxAsar({ name: 'vecto-plans', version: '2.0.0' })).version === '2.0.0', 'lecture du package.json dans app.asar');
  const out = path.join(tmp, 'maj');
  const z1 = fauxZip('Vecto_Plans-1.0.1-mise-a-jour.zip', { name: 'vecto-plans', version: '1.0.1', vecto: { electron: '45.6.0' } });
  const r = await M.prepare(z1, { current: '1.0.0', electron: '45.6.0', expectedSha: sha(z1), outDir: out, clePublique: PUB });
  ok(r.version === '1.0.1' && r.plusRecente && fs.existsSync(r.file) && M.asarPackage(fs.readFileSync(r.file)).version === '1.0.1', 'zip de mise à jour : app.asar extrait et contrôlé');
  ok(!/\.asar$/.test(r.file), 'fichier préparé sans extension .asar');
  await assert.rejects(M.prepare(z1, { current: '1.0.0', electron: '45.6.0', expectedSha: 'a'.repeat(64), outDir: out, clePublique: PUB }), /SHA-256/); n++;
  await assert.rejects(M.prepare(z1, { current: '1.0.0', electron: '46.0.0', outDir: out, clePublique: PUB }), /moteur Electron 45\.6\.0/); n++;
  const z2 = fauxZip('autre.zip', { name: 'spre-terrain', version: '9.0.0' });
  await assert.rejects(M.prepare(z2, { current: '1.0.0', outDir: out, clePublique: PUB }), /n'est pas une mise à jour de Vecto Plans/); n++;
  // zip de Windows PowerShell 5 (Compress-Archive) : séparateurs « \\ » dans les noms, méthode « stocké »
  {
    const zlib = require('zlib');
    const asar = fauxAsar({ name: 'vecto-plans', version: '1.2.0' }), nom = Buffer.from('Vecto_Plans\\resources\\app.asar');
    const crc = zlib.crc32(asar), lh = Buffer.alloc(30), ch = Buffer.alloc(46), fin = Buffer.alloc(22);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(asar.length, 18); lh.writeUInt32LE(asar.length, 22); lh.writeUInt16LE(nom.length, 26);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(asar.length, 20); ch.writeUInt32LE(asar.length, 24); ch.writeUInt16LE(nom.length, 28); ch.writeUInt32LE(0, 42);
    const cdOff = 30 + nom.length + asar.length;
    fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(1, 8); fin.writeUInt16LE(1, 10); fin.writeUInt32LE(46 + nom.length, 12); fin.writeUInt32LE(cdOff, 16);
    const zp = path.join(tmp, 'Vecto_Plans-1.2.0-mise-a-jour.zip'); fs.writeFileSync(zp, Buffer.concat([lh, nom, asar, ch, nom, fin]));
    await assert.rejects(M.prepare(zp, { current: '1.0.0', outDir: out, clePublique: PUB }), /non signée/); n++;   // lu (séparateurs \\, stocké), mais sans signature
    const zs = fauxZip('Vecto_Plans-1.2.0-signe.zip', { name: 'vecto-plans', version: '1.2.0' });
    ok((await M.prepare(zs, { current: '1.2.0', outDir: out, clePublique: PUB })).plusRecente === false, 'même version : signalée « pas plus récente »');
  }
  // signature du SPRE
  await assert.rejects(M.prepare(fauxZip('ns.zip', { name: 'vecto-plans', version: '1.3.0' }, { signe: false }), { current: '1.0.0', outDir: out, clePublique: PUB }), /non signée/); n++;
  await assert.rejects(M.prepare(fauxZip('mk.zip', { name: 'vecto-plans', version: '1.3.0' }, { cle: crypto.generateKeyPairSync('ed25519').privateKey }), { current: '1.0.0', outDir: out, clePublique: PUB }), /signature invalide/); n++;
  await assert.rejects(M.prepare(z1, { current: '1.0.0', electron: '45.6.0', outDir: out }), /signature invalide/); n++;   // clé du SPRE : signature de test refusée
  {
    const asar = fauxAsar({ name: 'vecto-plans', version: '1.3.0' }), s1 = M.signer('1.3.0', asar, K.privateKey);
    ok(M.verifier('1.3.0', asar, s1, PUB) && !M.verifier('1.3.1', asar, s1, PUB) && !M.verifier('1.3.0', Buffer.concat([asar, Buffer.from(' ')]), s1, PUB), 'signature liée à la version et au contenu exact de app.asar');
    ok(/MCowBQYDK2VwAyEAMcWgGqI4VezBOLYIa77yb09IXnowcNKQTZjjI4HSUbk=/.test(M.CLE_PUBLIQUE), 'clé publique du SPRE (même que SPRE Terrain et APA Comptage)');
  }
  const z3 = fauxZip('Vecto_Plans-1.1.0-windows-x64.zip', { name: 'vecto-plans', version: '1.1.0' }, { complet: true });
  ok((await M.prepare(z3, { current: '1.0.0', outDir: out, clePublique: PUB })).version === '1.1.0', 'le zip complet est aussi accepté (app.asar extrait)');
  fs.writeFileSync(path.join(tmp, 'pas_un_zip.zip'), 'xx');
  await assert.rejects(M.prepare(path.join(tmp, 'pas_un_zip.zip'), { current: '1', outDir: out, clePublique: PUB }), /zip illisible/); n++;

  const dir = path.join(tmp, 'partage'); fs.mkdirSync(dir);
  for (const v of ['1.0.4', '1.10.2', '1.9.0']) fs.copyFileSync(z1, path.join(dir, `Vecto_Plans-${v}-mise-a-jour.zip`));
  fs.writeFileSync(path.join(dir, 'Vecto_Plans-1.10.2-mise-a-jour.zip.sha256'), sha(z1) + '  Vecto_Plans-1.10.2-mise-a-jour.zip');
  fs.writeFileSync(path.join(dir, 'SPRE_Terrain-9.9.9-mise-a-jour.zip'), 'x');
  const d = await M.checkDir(dir);
  ok(d.version === '1.10.2' && d.shaChemin, 'dossier : version la plus récente retenue avec son .sha256');
  ok(await M.shaOf(null, d) === sha(z1), 'lecture du .sha256');

  // GitHub (réponse simulée)
  const fakeFetch = async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => [
    { tag_name: 'spre-v9.0.0', assets: [{ name: 'SPRE_Terrain-9.0.0-mise-a-jour.zip' }] },
    { tag_name: 'plans-v1.2.0', assets: [{ name: 'Vecto_Plans-1.2.0-mise-a-jour.zip', browser_download_url: 'u', size: 5 }, { name: 'Vecto_Plans-1.2.0-mise-a-jour.zip.sha256', browser_download_url: 's' }] },
    { tag_name: 'plans-v1.1.0', assets: [{ name: 'Vecto_Plans-1.1.0-mise-a-jour.zip', browser_download_url: 'u2' }] }] });
  const g = await M.checkGithub(fakeFetch);
  ok(g.version === '1.2.0' && g.shaUrl === 's', 'GitHub : seules les releases plans-v* sont retenues');

  const sc = M.installScript({ pid: 123, exe: 'C:\\Outils\\Vecto_Plans\\Vecto_Plans.exe', resources: 'C:\\Outils\\Vecto_Plans\\resources', newAsar: 'C:\\x\\app-1.0.1.asar.new', marqueur: 'C:\\d\\ok.txt' });
  ok(/app\.asar\.bak/.test(sc) && /PID eq 123/.test(sc) && /\r\n/.test(sc) && /Vecto_Plans\.exe/.test(sc), "script d'installation Windows");
  ok(/"%SYS%\\findstr\.exe"/.test(sc) && !/\| find /.test(sc) && /"%SYS%\\PING\.EXE"/.test(sc), 'script : commandes Windows par leur chemin complet (pas de « find » du PATH)');
  const l = M.lanceur('C:\\Temp\\maj vp.cmd');
  ok(l.cmd === 'cmd.exe' && !l.opts.detached && l.opts.windowsHide && /start "" \/b/.test(l.args[2]), 'lanceur : console cachée, non détaché (aucune fenêtre « find »)');
  console.log(`test_maj : ${n} contrôles OK`);
})().catch(e => { console.error(e); process.exit(1); });
