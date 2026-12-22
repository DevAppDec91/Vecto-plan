/* Captures d'écran de l'aide et des tutoriels (src/renderer/aide/img/*.jpg), prises dans la vraie application.
   xvfb-run -a node tools/aide_captures.js   puis   node tools/build_aide.js */
'use strict';
const { _electron: electron } = require('playwright-core');
const path = require('path'), fs = require('fs'), os = require('os');
const { execFileSync } = require('child_process');
const OUT = path.join(__dirname, '..', 'src', 'renderer', 'aide', 'img'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'vecto-aide-'));
const FX = n => path.join(__dirname, '..', 'test', 'fixtures', n);

(async () => {
  const app = await electron.launch({ executablePath: require('electron'), args: [path.join(__dirname, '..'), '--no-sandbox'], env: Object.assign({}, process.env, { VECTO_DATA_DIR: path.join(TMP, 'data') }) });
  const win = await app.firstWindow();
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.unmaximize(); w.setSize(1440, 900); });
  const E = (fn, a) => win.evaluate(fn, a);
  const mockOpen = f => app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, f);
  await win.waitForFunction(() => typeof Doc !== 'undefined' && Doc.cfg && Doc.cfg.modele && Doc.cfg.modele.elements !== undefined, null, { timeout: 60000 });
  /* capture → jpg 1100 px (ImageMagick), zone facultative en px de la fenêtre */
  const shot = async (nom, clip) => {
    await win.waitForTimeout(500);
    const png = path.join(TMP, nom + '.png');
    await win.screenshot({ path: png, clip });
    execFileSync('convert', [png, '-resize', '1100x>', '-strip', '-quality', '78', path.join(OUT, nom + '.jpg')]);
    console.log('  ' + nom + '.jpg');
  };
  const ecran = (x, y) => E(([x, y]) => { const r = View.svg.getBoundingClientRect(); const p = View.versEcran(x, y); return [p[0] + r.left, p[1] + r.top]; }, [x, y]);

  await shot('accueil');
  // import d'un plan incliné : fenêtre d'import puis bilan
  await mockOpen(FX('plan_incline.pdf'));
  await win.click('#v-import');
  await win.waitForSelector('#i-mod');
  await win.waitForTimeout(1200);
  await shot('import');
  await win.click('#modale footer [data-r=ok]');
  await win.waitForSelector('#modale header:has-text("Vectorisation terminée")', { timeout: 60000 });
  await shot('bilan');
  await win.click('#modale footer button:last-child');
  await shot('ecran');
  // calques dépliés
  const idDed = await E(() => Doc.cfg.calques.find(c => c.nom === 'DeD - radiamètre').id);
  await win.keyboard.press('o');
  await win.waitForSelector('#cp-cal');
  await win.selectOption('#cp-cal', idDed);
  for (const [x, y, lx, ly] of [[300, 260, 250, 215], [470, 330, 520, 280], [330, 420, 330, 480]]) {
    const a = await ecran(x, y), b = await ecran(lx, ly);
    await win.mouse.move(a[0], a[1]); await win.mouse.down(); await win.mouse.move(b[0], b[1], { steps: 5 }); await win.mouse.up();
  }
  const idFr = await E(() => Doc.cfg.calques.find(c => c.nom === 'Frottis').id);
  await win.selectOption('#cp-cal', idFr);
  { const a = await ecran(560, 250); await win.mouse.click(a[0], a[1]); }
  await shot('points');
  await win.click('[data-outil=select]');
  await win.click('[data-onglet=calques]');
  const idCal = await E(() => Doc.d.calques.find(c => c.nom === 'DeD - radiamètre').id);
  await win.click(`.ligne-calque[data-id="${idCal}"] [data-a=deplier]`);
  await E(() => Outils.selectionner([Doc.d.objets.find(o => o.nom === 'RG1-2').id]));
  await shot('calques');
  // menu contextuel
  { const o = await E(() => { const x = Doc.d.objets.find(o => o.nom === 'RG1-2'); return [x.x, x.y]; }); const a = await ecran(o[0], o[1]); await win.mouse.click(a[0], a[1], { button: 'right' }); }
  await win.waitForSelector('.menu-ctx');
  await shot('menu-contextuel');
  await win.keyboard.press('Escape');
  // équipements, rotation
  await win.click('#panneau [data-onglet=equip]');
  await win.waitForSelector('.sym-carte[data-t=balise_gamma]');
  await win.click('.sym-carte[data-t=balise_gamma]');
  { const a = await ecran(640, 420); await win.mouse.click(a[0], a[1]); }
  await win.click('.sym-carte[data-t=apa]');
  { const a = await ecran(420, 420); await win.mouse.click(a[0], a[1]); }
  await win.waitForSelector('#cz-rotn');
  await win.fill('#cz-rotn', '30'); await win.press('#cz-rotn', 'Enter');
  await shot('equipements');
  await win.click('#pe-cat');
  await win.waitForSelector('#ct-imgb');
  await shot('catalogue');
  await win.click('#modale footer [data-r=non]');
  await win.click('#pe-vlt'); await win.waitForSelector('#lv-p');
  await shot('legende-vlt');
  await win.click('#modale footer [data-r=non]');
  // zone hachurée
  await E(() => { Doc.cfg.outils.hachure = { c1: '#FFFF00', c2: '#ED7D31', largeur: 3, angle: 45 }; });
  await win.keyboard.press('z');
  { const b = await E(() => { const loc = Doc.d.calques.find(c => c.nom === 'Locaux'); const r = Doc.d.objets.filter(o => o.calque === loc.id && o.type === 'path').map(o => View.bbox(o)).sort((a, c) => c.w * c.h - a.w * a.h)[0]; return [r.x + r.w * 0.75, r.y + r.h * 0.5]; }); const a = await ecran(b[0], b[1]); await win.mouse.click(a[0], a[1]); }
  await shot('hachure');
  await win.click('[data-outil=select]');
  // export
  await E(() => Outils.vider());
  await win.click('[data-onglet=export]');
  await win.check('#o-export input[name=xp-partie][value=tout]');
  await win.check('#o-export input[name=xp-format][value=pdf]');
  await win.waitForSelector('#xp-apercu img');
  await shot('export');
  // configuration → mise à jour
  await E(() => { Config.ouvrir('maj'); });
  await win.waitForSelector('#mj-zip');
  await win.waitForTimeout(600);
  await shot('mise-a-jour');
  await win.click('#modale footer button:first-child');
  await E(() => { Doc.modifie = false; });
  await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
  console.log('captures : ' + OUT);
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
