/* Test d'interface de bout en bout (Electron + Playwright, sous Xvfb) : xvfb-run -a node test/ui_smoke.js */
'use strict';
const { _electron: electron } = require('playwright-core');
const path = require('path'), fs = require('fs'), os = require('os');
const OUT = process.env.SHOTS || '/tmp/vecto-shots'; fs.mkdirSync(OUT, { recursive: true });
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'vecto-ui-'));
const FX = n => path.join(__dirname, 'fixtures', n);
const errors = [];
let n = 0;
const ok = (c, m) => { if (!c) throw new Error('ÉCHEC : ' + m); n++; console.log('  ✓ ' + m); };

(async () => {
  const app = await electron.launch({ executablePath: require('electron'), args: [process.env.APP_PATH || path.join(__dirname, '..'), '--no-sandbox'], env: Object.assign({}, process.env, { VECTO_DATA_DIR: DATA }) });
  const win = await app.firstWindow();
  win.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)); });
  win.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.unmaximize(); w.setSize(1366, 850); });
  const shot = async nom => { await win.waitForTimeout(350); await win.screenshot({ path: path.join(OUT, nom + '.png') }); };
  const mockOpen = f => app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, f);
  await app.evaluate(({ dialog, shell }, out) => { dialog.showSaveDialog = async (w, o) => ({ canceled: false, filePath: out + '/' + String((o && o.defaultPath) || 'x').split(/[\\/]/).pop() }); shell.openPath = async () => ''; }, OUT);
  const E = (fn, arg) => win.evaluate(fn, arg);
  const ouvrirMinis = async () => {
    await win.click('[data-onglet=equip]');
    await win.waitForSelector('#pe-minis');
    await win.evaluate(() => { const d = document.querySelector('#pe-minis'); if (!d.open) d.open = true; });
    await win.waitForSelector('#o-minis .mini-carte[data-id=m_prise]', { state: 'visible' });
  };
  await win.waitForSelector('#vide');
  await shot('01_accueil');

  // ---- import d'un plan vectoriel
  await mockOpen(FX('plan_test.pdf'));
  await win.click('#v-import');
  await win.waitForSelector('#i-mode');
  if (await win.$('#i-mod')) await win.uncheck('#i-mod');   // import par calques prédéfinis (le modèle est testé dans ui_zonage)
  await win.waitForFunction(() => /segments vectoriels/.test(document.querySelector('#i-diag').textContent), null, { timeout: 20000 });
  ok(/plan vectoriel/.test(await win.textContent('#i-diag')), 'diagnostic du PDF : plan vectoriel');
  await shot('02_import_options');
  await win.click('#modale footer [data-r=ok]');
  await win.waitForSelector('#modale header:has-text("Vectorisation terminée")', { timeout: 30000 });
  await shot('03_bilan_import');
  await win.click('#modale footer [data-r=ok]');
  const st = await E(() => ({ cal: Doc.d.calques.map(c => c.nom + ':' + Doc.d.objets.filter(o => o.calque === c.id).length), ferm: Doc.d.objets.filter(o => o.role === 'fermetures').length,
    murs: Doc.d.objets.filter(o => o.role === 'murs').map(o => o.nom), multi: Doc.d.objets.filter(o => o.type === 'path' && o.path.sub.length > 1).length }));
  ok(st.ferm === 3, 'import : 3 ouvertures fermées automatiquement (3 formes séparées)');
  ok(st.cal.includes('Portes:2') && st.cal.includes('Textes:2') && st.murs.length === 4 && st.multi === 0, 'import : formes séparées dès le début et rangées dans les calques ' + st.cal.join(' '));
  ok(st.murs.join() === 'MUR-001,MUR-002,MUR-003,MUR-004', 'import : formes nommées selon le motif de leur calque ' + st.murs.join());
  await shot('04_plan_importe');

  const ecran = (x, y) => E(([x, y]) => { const r = View.svg.getBoundingClientRect(); const p = View.versEcran(x, y); return [p[0] + r.left, p[1] + r.top]; }, [x, y]);
  // ---- pot de peinture : zone fermée par les murs et les fermetures de portes
  await win.keyboard.press('g');
  await win.click('.pastille-c[data-col="#bfdbfe"]');
  await win.$eval('#cx-op', e => { e.value = '0.5'; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); });
  { const p = await ecran(550, 160); await win.mouse.click(p[0], p[1]); }
  await win.waitForFunction(() => Doc.d.objets.some(o => o.origine === 'remplissage'), null, { timeout: 20000 });
  const zone = await E(() => { const o = Doc.d.objets.find(x => x.origine === 'remplissage'); return { nom: o.nom, s: App.surface(o), fill: o.style.fill, op: o.style.fillOpacity }; });
  ok(zone.s > 125 && zone.s < 140 && zone.fill === '#bfdbfe' && zone.op === 0.5 && zone.nom === 'LOC-001', 'pot de peinture : salle remplie jusqu\'aux murs et portes fermées ' + JSON.stringify(zone));
  await win.click('.pastille-c[data-col="#fde047"]');
  { const p = await ecran(550, 160); await win.mouse.click(p[0], p[1]); }
  ok(await E(() => Doc.d.objets.filter(o => o.origine === 'remplissage').length === 1 && Doc.d.objets.find(o => o.origine === 'remplissage').style.fill === '#fde047'), 'pot de peinture : clic dans une forme = changement de couleur');
  await win.fill('#cx-coul', '#123456'); await win.click('[data-c=pal-add]');
  ok(await E(() => Doc.cfg.palette.includes('#123456')), 'palette personnalisable : couleur ajoutée');
  await shot('04b_pot_peinture');
  await E(() => { Doc.annuler(); Doc.annuler(); });

  // ---- crayon puis gomme
  await win.keyboard.press('p');
  await win.$eval('#cx-ct', e => { e.value = '2.5'; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); });
  await win.$eval('#cx-co', e => { e.value = '0.7'; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); });
  { const a = await ecran(450, 420); await win.mouse.move(a[0], a[1]); await win.mouse.down();
    for (let i = 1; i <= 40; i++) { const q = await ecran(450 + i * 5, 420 + Math.sin(i / 3) * 4); await win.mouse.move(q[0], q[1]); }
    await win.mouse.up(); }
  const cr = await E(() => { const o = Doc.d.objets[Doc.d.objets.length - 1]; return { org: o.origine, sw: o.style.sw, op: o.style.opacity, n: o.path.sub[0].n.length, nom: o.nom, id: o.id }; });
  ok(cr.org === 'crayon' && cr.sw === 2.5 && cr.op === 0.7 && cr.n > 3 && cr.n < 30, 'crayon : tracé lissé avec taille et opacité ' + JSON.stringify(cr));
  await win.keyboard.press('x');
  { const a = await ecran(550, 395), b = await ecran(550, 445); await win.mouse.move(a[0], a[1]); await win.mouse.down(); await win.mouse.move(b[0], b[1], { steps: 8 }); await win.mouse.up(); }
  ok(await E(id => Doc.objet(id).path.sub.length === 2, cr.id), 'gomme : tracé coupé en deux');
  await shot('04c_crayon_gomme');
  await E(() => { Doc.annuler(); Doc.annuler(); });
  await win.keyboard.press('s');

  // ---- suppression d'un calque et coche de nommage par calque
  await win.click('.ligne-calque:has-text("Annotations") [data-a=suppr]'); await win.click('#modale footer [data-r=oui]');
  ok(await E(() => !Doc.d.calques.some(c => c.nom === 'Annotations')), 'calque supprimé depuis le panneau');
  await win.click('.ligne-calque:has-text("Locaux") [data-a=nommage]');
  ok(await E(() => !Doc.calqueParCfg('c_locaux').nommage), 'nommage désactivé pour un seul calque');
  await win.click('.ligne-calque:has-text("Locaux") [data-a=nommage]');

  // ---- rectangle nommé automatiquement (calque Locaux actif)
  await win.keyboard.press('r');
  let a = await ecran(130, 130), b = await ecran(350, 260);
  await win.mouse.move(a[0], a[1]); await win.mouse.down(); await win.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); await win.mouse.move(b[0], b[1]); await win.mouse.up();
  let last = await E(() => { const o = Doc.d.objets[Doc.d.objets.length - 1]; return { type: o.type, nom: o.nom, cal: Doc.calque(o.calque).nom }; });
  ok(last.type === 'rect' && last.nom === 'LOC-001' && last.cal === 'Locaux', 'rectangle nommé automatiquement LOC-001 dans Locaux');

  // ---- cercle et ellipse
  await win.keyboard.press('c');
  a = await ecran(500, 150); b = await ecran(530, 150);
  await win.mouse.move(a[0], a[1]); await win.mouse.down(); await win.mouse.move(b[0], b[1], { steps: 3 }); await win.mouse.up();
  await win.keyboard.press('e');
  a = await ecran(560, 160); b = await ecran(640, 200);
  await win.mouse.move(a[0], a[1]); await win.mouse.down(); await win.mouse.move(b[0], b[1], { steps: 3 }); await win.mouse.up();
  const ell = await E(() => Doc.d.objets.filter(o => o.type === 'ellipse').map(o => [Math.round(o.rx), Math.round(o.ry), o.nom]));
  ok(ell.length === 2 && ell[0][0] === 30 && ell[0][1] === 30 && ell[1][0] === 40 && ell[1][1] === 20, 'cercle et ellipse tracés ' + JSON.stringify(ell));

  // ---- Bézier : polygone fermé en cliquant sur le premier nœud, avec une courbe
  await win.keyboard.press('b');
  const pts = [[450, 330], [650, 330], [650, 460], [450, 460]];
  for (let i = 0; i < pts.length; i++) {
    const p = await ecran(pts[i][0], pts[i][1]);
    await win.mouse.move(p[0], p[1]); await win.mouse.down();
    if (i === 2) { const q = await ecran(680, 420); await win.mouse.move(q[0], q[1], { steps: 4 }); }
    await win.mouse.up(); await win.waitForTimeout(60);
  }
  const p0 = await ecran(450, 330); await win.mouse.move(p0[0], p0[1]); await win.mouse.down(); await win.mouse.up();
  last = await E(() => { const o = Doc.d.objets[Doc.d.objets.length - 1]; return { type: o.type, nom: o.nom, closed: o.path.sub[0].closed, n: o.path.sub[0].n.length, curve: o.path.sub[0].n.some(n => n.ox !== undefined) }; });
  ok(last.type === 'path' && last.closed && last.n === 4 && last.curve && /^LOC-00\d$/.test(last.nom), 'courbe de Bézier fermée et nommée ' + last.nom);
  await shot('05_formes');

  // ---- édition des nœuds : ajout par double-clic sur un segment, segment déplacé, courbé, nœud supprimé
  await win.keyboard.press('n');
  const mid = await ecran(550, 330);
  await win.mouse.dblclick(mid[0], mid[1]);
  ok(await E(() => Doc.d.objets[Doc.d.objets.length - 1].path.sub[0].n.length) === 5, 'double-clic sur un segment : nœud ajouté');
  // glisser le segment de gauche (déplacer) — sans accroche, sinon il s'accroche au battant de porte voisin
  await win.uncheck('#cx-accro');
  const sb = await ecran(450, 400), sb2 = await ecran(420, 400);
  await win.mouse.move(sb[0], sb[1]); await win.mouse.down(); await win.mouse.move(sb2[0], sb2[1], { steps: 5 }); await win.mouse.up();
  const xs = await E(() => Doc.d.objets[Doc.d.objets.length - 1].path.sub[0].n.map(n => Math.round(n.x)));
  ok(xs.filter(x => x === 420).length === 2, 'segment déplacé (ses deux nœuds suivent) ' + xs);
  // mode courber
  await win.click('[data-c=m-cour]');
  const sl = await ecran(600, 330), sl2 = await ecran(600, 300);
  await win.mouse.move(sl[0], sl[1]); await win.mouse.down(); await win.mouse.move(sl2[0], sl2[1], { steps: 5 }); await win.mouse.up();
  ok(await E(() => { const s = Doc.d.objets[Doc.d.objets.length - 1].path.sub[0]; return s.n.filter(n => n.ox !== undefined || n.ix !== undefined).length >= 3; }), 'segment rendu courbe en le tirant');
  await E(() => { Outils.nsel.clear(); const o = Doc.d.objets[Doc.d.objets.length - 1]; Outils.nsel.add(o.id + '|0|1'); Outils.supprimerNoeuds(); });
  ok(await E(() => Doc.d.objets[Doc.d.objets.length - 1].path.sub[0].n.length) === 4, 'nœud supprimé');
  await E(() => { const o = Doc.d.objets[Doc.d.objets.length - 1]; Outils.nsel.clear(); Outils.nsel.add(o.id + '|0|0'); Outils.nsel.add(o.id + '|0|1'); Outils.ajouterNoeuds(); Outils.typeNoeuds('s'); Outils.segmentsEn('courbe'); Outils.briser(); });
  ok(await E(() => !Doc.d.objets[Doc.d.objets.length - 1].path.sub[0].closed), 'briser au nœud : chemin ouvert');
  await shot('06_noeuds');
  await win.keyboard.press('Control+z'); await win.keyboard.press('Control+z');
  ok(await E(() => Doc.d.objets[Doc.d.objets.length - 1].path.sub[0].closed), 'annuler (Ctrl+Z)');
  await win.keyboard.press('Control+y');
  await win.keyboard.press('Escape');
  await win.check('#cx-accro');

  // ---- rectangle → nœuds (conversion en chemin)
  await win.keyboard.press('s');
  const rc = await ecran(130, 200); await win.mouse.click(rc[0], rc[1]);
  ok(await E(() => Outils.objets()[0] && Outils.objets()[0].nom === 'LOC-001'), 'sélection au clic');
  // rotation et redimensionnement par les champs
  await win.click('[data-onglet=props]');
  await win.fill('#p-rot', '30'); await win.press('#p-rot', 'Tab');
  ok(await E(() => Outils.objets()[0].rot === 30), 'orientation modifiée (30°)');
  // déplacer à la souris
  const r1 = await ecran(240, 195), r2 = await ecran(260, 215);
  await win.mouse.move(r1[0], r1[1]); await win.mouse.down(); await win.mouse.move(r2[0], r2[1], { steps: 5 }); await win.mouse.up();
  ok(await E(() => { const o = Outils.objets()[0]; return Math.abs(o.x - 150) < 2 && Math.abs(o.y - 150) < 2; }), 'déplacement à la souris');
  await win.keyboard.press('n');
  ok(await E(() => Outils.objets()[0].type === 'path'), 'outil Nœuds : rectangle converti en chemin');
  await win.keyboard.press('s');

  // ---- texte : saisie, taille, orientation, couleur
  await win.keyboard.press('t');
  await win.fill('#cx-tt', '18'); await win.press('#cx-tt', 'Tab'); await win.fill('#cx-tr', '90'); await win.press('#cx-tr', 'Tab');
  const tp = await ecran(300, 400); await win.mouse.click(tp[0], tp[1]);
  await win.waitForSelector('.saisie-texte:focus');
  await win.keyboard.type('Local technique'); await win.keyboard.press('Enter');
  last = await E(() => { const o = Doc.d.objets[Doc.d.objets.length - 1]; return { type: o.type, t: o.texte, taille: o.taille, rot: o.rot }; });
  ok(last.type === 'text' && last.t === 'Local technique' && last.taille === 18 && last.rot === 90, 'texte avec taille et orientation ' + JSON.stringify(last));
  await win.fill('#p-taille', '24'); await win.press('#p-taille', 'Tab');
  ok(await E(() => Doc.d.objets[Doc.d.objets.length - 1].taille === 24), 'taille du texte modifiée dans les propriétés');

  // ---- miniatures (onglet Équipements, section « Autres pictogrammes ») : groupe = calque, nommage automatique
  ok(!(await win.$('[data-onglet=minis]')), 'onglet Miniatures supprimé (pictogrammes dans l\'onglet Équipements)');
  await ouvrirMinis();
  await win.click('.mini-carte[data-id=m_extincteur]');
  for (const [x, y] of [[200, 470], [260, 470]]) { const p = await ecran(x, y); await win.mouse.click(p[0], p[1]); }
  await win.click('.mini-carte[data-id=m_balise]');
  { const p = await ecran(320, 470); await win.mouse.click(p[0], p[1]); }
  const minis = await E(() => Doc.d.objets.filter(o => o.type === 'mini').map(o => o.nom + '@' + Doc.calque(o.calque).nom));
  ok(minis.join() === 'Extincteur-01@Sécurité incendie,Extincteur-02@Sécurité incendie,RP-001@Radioprotection', 'miniatures rangées dans le calque de leur groupe et nommées ' + minis.join());
  await win.keyboard.press('Escape');
  // nommage automatique décoché
  await win.click('[data-onglet=calques]');
  await win.uncheck('#c-nommage');
  await ouvrirMinis(); await win.click('.mini-carte[data-id=m_prise]');
  { const p = await ecran(380, 470); await win.mouse.click(p[0], p[1]); }
  ok(await E(() => !Doc.d.objets[Doc.d.objets.length - 1].nom), 'sans la coche : pas de nom automatique');
  await win.click('[data-onglet=calques]'); await win.check('#c-nommage');
  await win.keyboard.press('Escape');
  await shot('07_miniatures');

  // ---- ajout d'un calque depuis la liste de la configuration
  await win.selectOption('#c-ajout', 'c_zonage'); await win.click('#c-ajouter');
  ok(await E(() => Doc.calqueActif().nom === 'Zonage'), 'calque ajouté depuis la liste et rendu actif');

  // ---- fermer les formes et alléger
  await win.click('#b-fermer'); await win.click('#modale footer [data-r=ok]'); await win.waitForTimeout(300);
  await win.click('#b-alleger'); await win.click('#modale footer [data-r=ok]');
  await win.waitForSelector('#modale header:has-text("Fichier allégé")'); await shot('08_allege'); await win.click('#modale footer [data-r=ok]');

  // ---- récapitulatif + CSV
  await win.click('#b-recap'); await win.waitForSelector('#rc table');
  const lignes = await win.$$eval('#rc tbody tr.cliquable', t => t.length);
  ok(lignes >= 7, 'récapitulatif : ' + lignes + ' lignes');
  await shot('09_recap');
  await win.click('#modale footer [data-r=csv]'); await win.waitForTimeout(500);
  const csv = fs.readdirSync(OUT).find(f => f.endsWith('.csv'));
  ok(csv && /Extincteur-01;Miniature;Extincteur;Sécurité incendie/.test(fs.readFileSync(path.join(OUT, csv), 'utf8')), 'export CSV du récapitulatif');
  await win.click('#modale footer [data-r=ok]');

  // ---- enregistrement SVG Inkscape puis réouverture
  const nb = await E(() => Doc.d.objets.length);
  await win.keyboard.press('Control+s'); await win.waitForTimeout(600);
  const svgf = fs.readdirSync(OUT).filter(f => f.endsWith('.svg'))[0];
  ok(svgf, 'fichier SVG enregistré : ' + svgf);
  const svgTxt = fs.readFileSync(path.join(OUT, svgf), 'utf8');
  ok(/inkscape:groupmode="layer"/.test(svgTxt) && /inkscape:label="LOC-001"/.test(svgTxt) && /inkscape:label="Extincteur-02"/.test(svgTxt), 'SVG type Inkscape (calques, noms)');
  await mockOpen(path.join(OUT, svgf));
  await E(() => { Doc.modifie = false; });
  await win.click('#b-ouvrir'); await win.waitForTimeout(800);
  ok(await E(() => Doc.d.objets.length) === nb, 'réouverture du SVG : ' + nb + ' objets');
  ok(await E(() => Doc.d.objets.filter(o => o.type === 'mini').length === 4 && Doc.d.objets.some(o => o.type === 'text' && o.rot === 90)), 'miniatures et texte tourné relus');

  // ---- configuration
  await win.click('#b-config'); await win.waitForSelector('#cf-corps table'); await shot('10_config_calques');
  await win.click('#cf-ong [data-k=minis]'); await shot('11_config_miniatures');
  await win.click('#cf-ong [data-k=maj]'); await win.waitForTimeout(300); await shot('12_config_maj');
  await win.click('#modale footer [data-r=non]');

  // ---- plan scanné : tracé de l'image
  await E(() => { Doc.modifie = false; });
  await mockOpen(FX('plan_scanne.pdf'));
  await win.click('#b-import'); await win.waitForSelector('#i-mode'); if (await win.$('#i-mod')) await win.uncheck('#i-mod');
  await win.waitForFunction(() => /segments vectoriels/.test(document.querySelector('#i-diag').textContent), null, { timeout: 20000 });
  ok(/plan scanné/.test(await win.textContent('#i-diag')), 'diagnostic du PDF : plan scanné');
  await win.click('#modale footer [data-r=ok]');
  await win.waitForSelector('#modale button[data-r=nouveau]', { timeout: 60000 }); await win.click('#modale button[data-r=nouveau]');
  await win.waitForSelector('#modale header:has-text("Vectorisation terminée")', { timeout: 60000 });
  await shot('13_bilan_scan'); await win.click('#modale footer [data-r=ok]');
  const tr = await E(() => { const o = Doc.d.objets.find(x => x.origine === 'trace'); return o ? o.path.sub.length : 0; });
  ok(tr >= 2, 'plan scanné tracé : ' + tr + ' contours (murs et pièces)');
  await shot('14_plan_scanne');

  await E(() => { Doc.modifie = false; });
  await Promise.race([app.close(), new Promise(r => setTimeout(r, 8000))]);
  const errs = errors.filter(e => !/Autofill|DevTools/.test(e));
  if (errs.length) { console.log('Erreurs de la page :\n' + errs.join('\n')); process.exit(1); }
  console.log(`ui_smoke : ${n} contrôles OK — captures dans ${OUT}`);
})().catch(async e => { console.error(e); console.log('Erreurs de la page :\n' + errors.join('\n')); process.exit(1); });
