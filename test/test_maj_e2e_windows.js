'use strict';
/* Test de bout en bout de la mise à jour par fichier zip, avec la vraie application Windows (CI windows-latest, après la compilation).
   1. le zip de mise à jour publié (Compress-Archive) est lisible : app.asar, version, empreinte .sha256 ;
   2. une copie du dossier Vecto_Plans est lancée avec un zip « version suivante » (même app.asar, numéro de version augmenté) :
      l'application prépare le zip, se ferme, le script remplace resources\app.asar, garde app.asar.bak et relance le programme ;
      la nouvelle version démarre (marqueur de démarrage réussi) et ne se réinstalle pas en boucle ;
   3. le fichier d'aide VectoPlans.chm contenu dans app.asar est un .chm valide lisible par hh.exe.
   Utilisation : node test/test_maj_e2e_windows.js package/Vecto_Plans Vecto_Plans-x.y.z-mise-a-jour.zip */
const fs = require('fs'), path = require('path'), os = require('os');
const { spawn, spawnSync } = require('child_process');
const M = require('../src/main/updater');

if (process.platform !== 'win32') { console.log('— test de bout en bout Windows ignoré (plateforme ' + process.platform + ')'); process.exit(0); }
const [dossierPkg, zipPublie] = process.argv.slice(2).map(p => path.resolve(p));
let n = 0, fail = 0;
const ok = (c, m) => { if (c) { n++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };
const attendre = async (cond, ms) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (cond()) return true; } catch (e) { /* fichier en cours d'écriture */ } await new Promise(r => setTimeout(r, 1000)); } return false; };
const lire = f => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { return ''; } };
const versionAsar = f => M.asarPackage(fs.readFileSync(f)).version;
/* fichier contenu dans app.asar (non décompressé) */
function fichierAsar(buf, chemin) {
  const headerSize = buf.readUInt32LE(4), strLen = buf.readUInt32LE(12);
  let n0 = JSON.parse(buf.toString('utf8', 16, 16 + strLen));
  for (const p of chemin.split('/')) { n0 = n0.files && n0.files[p]; if (!n0) return null; }
  const off = 8 + headerSize + Number(n0.offset);
  return buf.subarray(off, off + n0.size);
}

(async () => {
  const version = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).version;
  const cle = process.env.SPRE_SIGN_KEY;
  if (!cle) { console.log('— clé SPRE_SIGN_KEY absente (compilation non signée) : test de bout en bout ignoré'); process.exit(0); }
  // 1) zip publié
  {
    const sha = (/([0-9a-f]{64})/i.exec(lire(zipPublie + '.sha256')) || [])[1];
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'vecto-zip-'));
    const r = await M.prepare(zipPublie, { current: '0.0.0', electron: process.env.ELECTRON_V || null, expectedSha: sha, outDir: out });
    ok(!!sha && r.version === version && r.taille > 1e6, `zip de mise à jour publié lisible : version ${r.version}, ${Math.round(r.taille / 1048576)} Mo, SHA-256 et signature du SPRE vérifiés`);
  }
  // 2) installation réelle d'une version suivante
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'vecto-e2e-'));
  const app = path.join(base, 'Vecto_Plans'), data = path.join(base, 'donnees');
  fs.cpSync(dossierPkg, app, { recursive: true });
  const asar = path.join(app, 'resources', 'app.asar');
  const suivante = version.replace(/\d/g, '9');   // même longueur : seul le numéro change dans app.asar
  {
    const buf = fs.readFileSync(asar);
    const pj = fichierAsar(buf, 'package.json'), txt = pj.toString('utf8');
    const nouveau = txt.replace(new RegExp(`("version"\\s*:\\s*")${version.replace(/\./g, '\\.')}"`), `$1${suivante}"`);
    ok(nouveau !== txt && Buffer.byteLength(nouveau) === pj.length, `app.asar de test : version ${version} → ${suivante}`);
    pj.write(nouveau, 0, 'utf8');
    const dm = path.join(base, 'zip', 'Vecto_Plans', 'resources'); fs.mkdirSync(dm, { recursive: true });
    fs.writeFileSync(path.join(dm, 'app.asar'), buf);
    fs.writeFileSync(path.join(dm, 'app.asar.sig'), M.signer(suivante, buf, cle) + '\n');   // re-signé : seul le numéro de version change
    ok(fs.existsSync(path.join(dossierPkg, 'resources', 'app.asar.sig')), 'app.asar.sig présent dans le dossier publié');
  }
  const zipTest = path.join(base, `Vecto_Plans-${suivante}-mise-a-jour.zip`);
  const ps = spawnSync('pwsh.exe', ['-NoProfile', '-Command', `Compress-Archive -Path '${path.join(base, 'zip', 'Vecto_Plans')}' -DestinationPath '${zipTest}' -CompressionLevel Optimal`], { stdio: 'inherit' });
  if (fs.existsSync(zipTest)) fs.writeFileSync(zipTest + '.sha256', require('crypto').createHash('sha256').update(fs.readFileSync(zipTest)).digest('hex') + '  ' + path.basename(zipTest) + '\n');
  ok(ps.status === 0 && fs.existsSync(zipTest), 'zip de test créé comme le zip publié (Compress-Archive + .sha256)');

  const exe = path.join(app, 'Vecto_Plans.exe');
  const env = Object.assign({}, process.env, { VECTO_DATA_DIR: data, VECTO_TEST_MAJ_ZIP: zipTest });
  const p = spawn(exe, [], { env, stdio: 'ignore', detached: true }); p.unref();
  const journal = path.join(data, 'journal.log'), marqueur = path.join(data, 'demarrage_ok.txt');
  ok(await attendre(() => lire(journal).includes('Démarrage Vecto Plans ' + version), 120000), `version ${version} démarrée`);
  ok(await attendre(() => /Test mise à jour : installation lancée/.test(lire(journal)), 120000), 'zip préparé (contrôles : app.asar, nom, moteur Electron, SHA-256) et installation lancée');
  ok(await attendre(() => versionAsar(asar) === suivante, 180000), `resources\\app.asar remplacé par la version ${suivante}`);
  ok(await attendre(() => fs.existsSync(asar + '.bak') && versionAsar(asar + '.bak') === version, 30000), `copie de secours app.asar.bak = version ${version}`);
  ok(await attendre(() => lire(journal).includes('Démarrage Vecto Plans ' + suivante), 120000), `application relancée en version ${suivante}`);
  ok(await attendre(() => lire(marqueur).startsWith(suivante), 120000), 'démarrage réussi de la nouvelle version (marqueur écrit : pas de retour arrière)');
  ok(await attendre(() => /pas plus récente : rien à faire/.test(lire(journal)), 60000), 'la nouvelle version ne se réinstalle pas en boucle');
  await new Promise(r => setTimeout(r, 8000));
  ok(versionAsar(asar) === suivante, 'la nouvelle version reste installée');
  const reste = fs.readdirSync(path.join(data, 'maj')).filter(f => f.endsWith('.asar.new'));
  ok(!reste.length, 'aucun fichier de mise à jour laissé dans le dossier de données ' + reste.join(', '));
  spawnSync('taskkill.exe', ['/F', '/IM', 'Vecto_Plans.exe'], { stdio: 'ignore' });

  // 3) aide .chm dans app.asar
  {
    const chm = fichierAsar(fs.readFileSync(asar), 'src/renderer/aide/VectoPlans.chm');
    ok(chm && chm.subarray(0, 4).toString('latin1') === 'ITSF', `aide VectoPlans.chm présente dans app.asar (${chm ? Math.round(chm.length / 1024) : 0} Ko)`);
    if (chm) {
      const f = path.join(base, 'VectoPlans.chm'), out = path.join(base, 'chm');
      fs.writeFileSync(f, chm);
      spawnSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'hh.exe'), ['-decompile', out, f], { stdio: 'ignore', timeout: 60000 });
      ok(await attendre(() => fs.existsSync(path.join(out, 'index.html')) && fs.existsSync(path.join(out, 'tuto-mise-a-jour.html')), 30000), 'hh.exe lit le .chm (pages d\'accueil et tutoriels)');
    }
  }
  console.log(fail ? `✗ ${fail} échec(s)` : `✓ ${n} vérifications réussies (mise à jour par zip de bout en bout)`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
