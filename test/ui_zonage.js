/* Test d'interface des fonctions de zonage (V2.0) : tableau, saisie d'un local, fiches Word, Zonage RP, plan (détection
   des pièces, équipements, base, correspondances, couleurs, légendes, PDF, DXF), base réseau. xvfb-run -a node test/ui_zonage.js */
'use strict';
const { _electron: electron } = require('playwright-core');
const path = require('path'), fs = require('fs'), os = require('os');
const OUT = process.env.SHOTS || '/tmp/vecto-shots-z'; fs.mkdirSync(OUT, { recursive: true });
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'vecto-uiz-'));
const RES = fs.mkdtempSync(path.join(os.tmpdir(), 'vecto-uiz-out-'));
const FX = n => path.join(__dirname, 'fixtures', n);
const MOD = n => path.join(__dirname, '..', 'src', 'main', 'zonage', 'modeles', n);
const errors = [];
let n = 0;
const ok = (c, m) => { if (!c) throw new Error('ÉCHEC : ' + m); n++; console.log('  ✓ ' + m); };

(async () => {
  // clé de signature de test (faux zips de mise à jour) : acceptée seulement par l'application non compilée
  const CLE = require('crypto').generateKeyPairSync('ed25519');
  const app = await electron.launch({ executablePath: require('electron'), args: [process.env.APP_PATH || path.join(__dirname, '..'), '--no-sandbox'], env: Object.assign({}, process.env, { VECTO_DATA_DIR: DATA, VECTO_TEST_CLE_PUBLIQUE: CLE.publicKey.export({ type: 'spki', format: 'pem' }) }) });
  const win = await app.firstWindow();
  win.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  win.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.unmaximize(); w.setSize(1440, 900); });
  const shot = async nom => { await win.waitForTimeout(400); await win.screenshot({ path: path.join(OUT, nom + '.png') }); };
  const mockOpen = f => app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, f);
  const mockSave = f => app.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: f }); }, f);
  await app.evaluate(({ shell }) => { shell.openPath = async () => ''; });
  const E = (fn, arg) => win.evaluate(fn, arg);
  const fermerModale = async () => { if (await win.$('#modale-fond:not([hidden])')) await win.click('#modale footer button.primaire, #modale footer button:last-child'); };
  await win.waitForSelector('#vide');
  await win.waitForFunction(() => document.body.classList.contains('vue-plan') && typeof ZPlan !== 'undefined');

  // ---------------------------------------------------------------- tableau de zonage
  await win.click('[data-vue=zonage]');
  await win.waitForSelector('#zt-v-import');
  await shot('z01_tableau_vide');
  await mockOpen(MOD('zonage_template.xlsx'));
  await win.click('#zt-v-import');
  await win.waitForSelector('#modale header:has-text("Import terminé")', { timeout: 60000 });
  ok(/606/.test(await win.textContent('#modale .stats')), 'import Excel (format Complet) : 606 locaux');
  await fermerModale();
  await win.waitForSelector('table.z-table tbody tr');
  ok(await win.$$eval('table.z-table tbody tr', t => t.length) === 606, 'tableau : 606 lignes affichées');
  await win.selectOption('#zf-batiment', '633');
  const nb633 = await win.$$eval('table.z-table tbody tr', t => t.length);
  ok(nb633 > 10 && nb633 < 606, 'filtre bâtiment : ' + nb633 + ' lignes');
  await win.fill('#zf-texte', 'douche');
  await win.waitForTimeout(400);
  const nbDouche = await win.$$eval('table.z-table tbody tr', t => t.length);
  ok(nbDouche >= 1 && nbDouche < nb633, 'recherche texte : ' + nbDouche + ' ligne(s)');
  await win.click('table.z-table tbody tr');
  await win.click('#zt-statut');
  await win.click('.menu-flottant button:has-text("À revoir")');
  await win.waitForTimeout(300);
  ok(await win.$eval('table.z-table tbody tr td', td => td.textContent.trim()) === 'À revoir', 'statut de ligne « À revoir » appliqué');
  await shot('z02_tableau_filtre_statut');
  // saisie d'un local : zonage calculé en direct, phases
  await win.fill('#zf-texte', '');
  await win.selectOption('#zf-batiment', '');
  await win.click('#zt-ajout');
  await win.waitForSelector('#zc-zon');
  await win.fill('[data-f=batiment]', 'TEST'); await win.fill('[data-f=niveau]', '0m'); await win.fill('[data-f=local_code]', 'L01');
  await win.fill('[data-f=numero_fiche]', '99'); await win.fill('[data-f=description]', 'Local de test');
  await win.click('.m-onglets button[data-t="1"]');
  await win.fill('[data-f=ded_max]', '3');
  ok(/ZS/.test(await win.textContent('#zc-zon')), 'saisie : 170 × 3 = 510 µSv → ZS calculé en direct');
  await win.click('#zf-ajout-phase');
  await win.fill('#zf-phases [data-p=phase_exploitation]', 'Maintenance');
  await win.fill('#zf-phases [data-p=ed_max_1mois]', '1000');
  ok(/ZCV/.test(await win.textContent('#zc-zon')), 'saisie : phase de 1000 µSv/mois → ZCV');
  await shot('z03_saisie_local');
  await win.click('#modale footer [data-r=ok]');
  await win.waitForTimeout(800);
  const rec = await E(() => ZTableau.lignes.find(r => r.local_code === 'L01'));
  ok(rec && rec.zonage_radioprotection === 'ZCV', 'local enregistré dans la base avec son zonage ZCV');

  // ---------------------------------------------------------------- fiches
  await win.click('[data-vue=fiches]');
  await win.waitForSelector('#zfi-liste .item');
  ok(await win.$$eval('#zfi-liste .item', t => t.length) >= 20, 'fiches créées depuis les numéros de fiche');
  await win.click('#zfi-liste .item[data-n="99"]');
  await win.waitForSelector('#zfi-detail h3:has-text("Fiche 99")');
  await win.fill('[data-h=installation]', 'INB test'); await win.click('#zfi-src-ajout'); await win.fill('#zfi-sources [data-s=radionucleide]', 'Co-60');
  await win.click('#zfi-save');
  await win.waitForTimeout(600);
  const fi = await E(() => api.z('getFiche', '99'));
  ok(fi.fiche.installation === 'INB test' && fi.sources.length === 1 && fi.sources[0].radionucleide === 'Co-60', 'en-tête et sources de la fiche enregistrés');
  await win.click('#zfi-word');
  await win.waitForSelector('#modale header:has-text("Fiche Word générée")', { timeout: 60000 });
  const docx = path.join(DATA, 'zonage', 'fiches_word', 'F2-PR-026-K-FICHE 99.docx');
  ok(fs.existsSync(docx) && fs.readFileSync(docx).slice(0, 2).toString() === 'PK', 'fiche Word générée : ' + path.basename(docx));
  await shot('z04_fiche_word');
  await win.click('#modale footer [data-r=dossier]');
  const rp = path.join(RES, 'export_rp.xlsx');
  await mockSave(rp);
  await win.click('#zfi-exp');
  await win.waitForTimeout(4000);
  ok(fs.existsSync(rp) && fs.statSync(rp).size > 20000, 'export au format Zonage RP');

  // ---------------------------------------------------------------- plan : détection, équipements, base
  await win.click('[data-vue=plan]');
  await mockOpen(FX('plan_test.pdf'));
  await win.click('#v-import');
  await win.waitForSelector('#i-mode');
  await win.click('#modale footer [data-r=ok]');
  await win.waitForSelector('#modale header:has-text("Vectorisation terminée")', { timeout: 30000 });
  await win.click('#modale footer [data-r=ok]');
  await E(() => ZPlan.panneauPieces());
  await win.click('#panneau [data-onglet=pieces]');
  await win.click('#pp-detect');
  await win.waitForSelector('#d-res');
  await win.uncheck('#d-ocr');
  await win.click('#modale footer [data-r=ok]');
  await win.waitForSelector('#modale header:has-text("Détection terminée")', { timeout: 60000 });
  const det = await E(() => ({ p: ZPlan.pieces().map(o => [o.piece.libelle, Math.round(App.surface(o))]), o: Doc.d.objets.filter(x => x.ouverture).map(x => x.ouverture.type) }));
  ok(det.p.length === 2, 'détection : 2 pièces ' + JSON.stringify(det.p));
  ok(det.p.some(p => p[0] === 'Bureau 1') && det.p.some(p => /Salle/.test(p[0])), 'détection : pièces nommées par les textes du plan');
  ok(det.o.length >= 1 && det.o.includes('porte'), 'détection des ouvertures : ' + det.o.join(','));
  await fermerModale();
  await shot('z05_pieces_detectees');
  // équipements
  await win.click('#panneau [data-onglet=equip]');
  await win.waitForSelector('.sym-carte');
  await win.click('.sym-carte[data-t=balise_gamma]');
  const ecran = (x, y) => E(([x, y]) => { const r = View.svg.getBoundingClientRect(); const p = View.versEcran(x, y); return [p[0] + r.left, p[1] + r.top]; }, [x, y]);
  for (const [x, y] of [[200, 200], [550, 400]]) { const p = await ecran(x, y); await win.mouse.click(p[0], p[1]); await win.waitForTimeout(250); }
  const syms = await E(() => ZPlan.symboles().map(o => o.sym.repere));
  ok(syms.join() === 'BG-01,BG-02', 'équipements numérotés automatiquement ' + syms.join());
  await E(() => { const o = ZPlan.symboles()[1]; o.sym.coefficients = o.sym.coefficients.map(c => ({ nom: c.nom, valeur: c.nom === 'Kp' ? '1,5' : '' })); o.sym.description = 'Balise local B'; });
  await E(() => ZPlan.legendeEquipements());
  await E(() => ZPlan.legendeZonage());
  ok(await E(() => Doc.d.objets.filter(o => o.origine === 'legende').length) >= 10, 'légendes des équipements et du zonage insérées');
  await win.keyboard.press('s');
  await shot('z06_equipements_legendes');
  // hachures
  await E(() => { const o = ZPlan.pieces()[0]; Outils.selectionner([o.id]); });
  await E(() => { ZPlan.hachures(Outils.objets()); });
  await win.selectOption('#h-t', 'croise');
  await win.click('#modale footer [data-r=ok]');
  ok(await E(() => ZPlan.pieces()[0].style.hachure.type === 'croise'), 'hachures croisées sur une pièce');
  // calibrage : 600 pt (mur extérieur) = 21,17 m à 1:100 → on déclare 30 m
  await win.keyboard.press('l');
  for (const [x, y] of [[100, 495], [700, 495]]) { const p = await ecran(x, y); await win.mouse.click(p[0], p[1]); await win.waitForTimeout(200); }
  await win.waitForSelector('#cal-m');
  await win.fill('#cal-m', '30');
  await win.click('#modale footer [data-r=ok]');
  const ech = await E(() => Doc.d.echelle);
  ok(ech > 138 && ech < 145, 'calibrage de l\'échelle : 1:' + ech);
  await win.keyboard.press('s');
  // enregistrement dans la base, correspondances, couleurs
  await E(() => { const p = ZPlan.pieces(); p.forEach((o, i) => { o.piece.libelle = ['01', '02'][i]; }); View.toutRedessiner(); });
  await win.click('#b-base-plan');
  await win.click('#modale [data-r=enreg]');
  await win.waitForSelector('#eb-nom');
  await win.fill('#eb-bat', '633'); await win.fill('#eb-niv', '-4m'); await win.fill('#eb-nom', 'Plan test -4m');
  await win.click('#modale footer [data-r=ok]');
  await win.waitForSelector('#modale header:has-text("Correspondances")', { timeout: 30000 });
  await shot('z07_enregistre_base');
  await win.click('#modale footer [data-r=oui]');
  await win.waitForTimeout(2500);
  const coul = await E(() => ZPlan.pieces().map(o => [o.piece.libelle, o.piece.zonage, o.style.fill]));
  ok(coul.every(c => c[1]) && coul.some(c => c[2] !== '#bfbfbf'), 'pièces associées au tableau et colorées selon le zonage ' + JSON.stringify(coul));
  const base = await E(() => api.z('listing'));
  ok(base.length === 2 && base[1].coefficients.find(c => c.nom === 'Kp').valeur === '1,5', 'équipements et coefficients enregistrés dans la base');
  await shot('z08_couleurs_zonage');
  // PDF et DXF
  const pdf = path.join(RES, 'plan.pdf');
  await mockSave(pdf);
  await win.click('#b-base-plan'); await win.click('#modale [data-r=pdf]');
  await win.waitForSelector('#xp-f');
  await win.selectOption('#xp-f', 'A3');
  await win.check('#xp-lp');
  await win.click('#modale footer [data-r=ok]');
  for (let i = 0; i < 60 && !fs.existsSync(pdf); i++) await win.waitForTimeout(500);
  ok(fs.existsSync(pdf) && fs.readFileSync(pdf).slice(0, 4).toString() === '%PDF', 'export PDF A3 (cartouche, légendes, listing, pièces)');
  const dxf = path.join(RES, 'plan.dxf');
  await mockSave(dxf);
  await win.click('#b-base-plan'); await win.click('#modale [data-r=dxf]');
  await win.click('#modale footer [data-r=reel]');
  for (let i = 0; i < 20 && !fs.existsSync(dxf); i++) await win.waitForTimeout(300);
  const dx = fs.readFileSync(dxf, 'utf8');
  ok(/AC1009/.test(dx) && /POLYLINE/.test(dx) && /Pieces/.test(dx), 'export DXF R12 (calques, polylignes)');

  // ---------------------------------------------------------------- PDF multipage : pages à cocher
  await E(() => { Doc.modifie = false; });
  await mockOpen(FX('plan_multipage.pdf'));
  await win.click('#b-import');
  await win.waitForSelector('#i-pages .page-pdf');
  ok(await win.$$eval('#i-pages .page-pdf', t => t.length) === 3, 'PDF de 3 pages : une vignette à cocher par page');
  ok(await win.$$eval('#i-pages input:checked', t => t.map(c => c.dataset.p).join()) === '1', 'seule la page 1 cochée par défaut');
  await win.check('#i-pages input[data-p="3"]');
  ok(!(await win.$eval('#i-multi', e => e.hidden)) && /2 pages/.test(await win.textContent('#modale footer [data-r=ok]')), 'deux pages cochées : choix du résultat, bouton « Vectoriser 2 pages »');
  await win.click('#i-pages .page-pdf[data-p="2"] canvas');
  await win.waitForTimeout(300);
  ok(await win.$eval('#i-pages .page-pdf[data-p="2"]', e => e.classList.contains('actif')) && !(await win.$eval('#i-pages input[data-p="2"]', c => c.checked)), 'clic sur une vignette : aperçu sans cocher');
  await win.waitForTimeout(800);
  await shot('z13_pages_a_cocher');
  await win.selectOption('#i-disp', 'horiz');
  await win.click('#modale footer [data-r=ok]');
  await win.waitForSelector('#modale header:has-text("Plan ouvert"), #modale header:has-text("Vectorisation terminée")', { timeout: 60000 });
  if (await win.$('#modale header:has-text("Plan ouvert")')) await win.click('#modale footer [data-r=nouveau]');
  await win.waitForSelector('#modale header:has-text("Vectorisation terminée")', { timeout: 60000 });
  ok(/page 1, page 3/.test(await win.textContent('#modale')), 'bilan : pages 1 et 3 assemblées');
  await fermerModale();
  const mp = await E(() => ({ w: Math.round(Doc.d.largeur), textes: Doc.d.objets.filter(o => o.type === 'text').map(o => o.texte).sort() }));
  ok(mp.w > 842 * 2 && mp.textes.includes('Niveau 0') && mp.textes.includes('Niveau 2') && !mp.textes.includes('Niveau 1') && mp.textes.includes('Page 3'), 'pages 1 et 3 côte à côte dans un seul plan (sans la page 2) ' + JSON.stringify(mp));
  await shot('z14_pages_assemblees');
  // un fichier par page
  const dossierLot = path.join(RES, 'lot'); fs.mkdirSync(dossierLot);
  await app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async (w, o) => ((o && o.properties || []).includes('openDirectory') ? { canceled: false, filePaths: [f.d] } : { canceled: false, filePaths: [f.p] }); }, { d: dossierLot, p: FX('plan_multipage.pdf') });
  await E(() => { Doc.modifie = false; });
  await win.click('#b-import');
  await win.waitForSelector('#i-pages .page-pdf');
  await win.click('#i-tout');
  await win.uncheck('#i-pages input[data-p="1"]');
  await win.selectOption('#i-disp', 'fichiers');
  await win.check('#i-fdxf');
  await win.click('#modale footer [data-r=ok]');
  await win.waitForSelector('#modale header:has-text("Pages vectorisées")', { timeout: 60000 });
  const lot = fs.readdirSync(dossierLot).sort();
  ok(lot.join() === 'plan_multipage_page_002.dxf,plan_multipage_page_002.svg,plan_multipage_page_003.dxf,plan_multipage_page_003.svg', 'un SVG et un DXF par page cochée (pages 2 et 3) : ' + lot.join(', '));
  await win.click('#modale footer [data-r=non]');

  // ---------------------------------------------------------------- modèle de plan, redressement, zone hachurée
  const mod = await E(() => ({ cal: Doc.cfg.modele.calques.map(c => c.nom), pictos: Doc.cfg.miniatures.filter(m => m.modele).map(m => [m.nom, (Doc.cfg.calques.find(c => c.id === m.groupe) || {}).nom || '']) }));
  const lib = await E(() => Doc.cfg.modele.legende.items.filter(i => i.type === 'text').map(i => i.fill + (i.gras ? ' gras' : '')));
  ok(lib.length === 10 && lib.every(c => c === '#000000 gras'), 'libellés de la légende en noir gras, comme dans le modèle ' + [...new Set(lib)]);
  ok(mod.cal.length === 14 && mod.cal[0] === 'Locaux' && mod.cal.includes('Legende VLT'), 'modèle installé : 14 calques, Locaux au fond');
  ok(mod.pictos.length === 10 && mod.pictos.some(p => p[0] === 'Balise Gamma' && p[1] === 'Balise Gamma') && mod.pictos.some(p => /main pied/.test(p[0]) && p[1] === 'CMP'), 'pictogrammes de la légende VLT en miniatures, rangés dans leur calque ' + JSON.stringify(mod.pictos));
  const importer = async (fx) => {
    await E(() => { Doc.modifie = false; });
    await mockOpen(FX(fx));
    await win.click('#b-import');
    await win.waitForSelector('#i-mod');
    ok(await win.$eval('#i-mod', c => c.checked) && await win.$eval('#i-redr', c => c.checked), fx + ' : modèle et redressement cochés par défaut');
    await win.click('#modale footer [data-r=ok]');
    await win.waitForSelector('#modale header:has-text("Plan ouvert"), #modale header:has-text("Vectorisation terminée")', { timeout: 60000 });
    if (await win.$('#modale header:has-text("Plan ouvert")')) await win.click('#modale footer [data-r=nouveau]');
    await win.waitForSelector('#modale header:has-text("Vectorisation terminée")', { timeout: 60000 });
    const t = await win.textContent('#modale');
    await fermerModale();
    return t;
  };
  const angles = () => E(() => {
    const loc = Doc.d.calques.find(c => c.nom === 'Locaux'), out = [];
    for (const o of Doc.d.objets) if (o.calque === loc.id && o.type === 'path') for (const s of o.path.sub) for (let i = 0; i + 1 < s.n.length; i++) {
      const a = s.n[i], b = s.n[i + 1], L = Math.hypot(b.x - a.x, b.y - a.y); if (L > 40) out.push(Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI);
    }
    return out;
  });
  const droit = L => L.length > 3 && L.every(a => { const r = ((a % 90) + 90) % 90; return Math.min(r, 90 - r) < 0.3; });
  let bil = await importer('plan_incline.pdf');
  ok(/redressé/.test(bil) && /rotation de (2,9\d|3)/.test(bil), 'plan incliné de 3° : redressé automatiquement (+3°, sens horaire) ' + (bil.match(/📐[^.]*/) || [bil.slice(0, 300)])[0]);
  ok(droit(await angles()), 'murs du plan redressé à l\'horizontale / verticale');
  const st = await E(() => ({ cal: Doc.d.calques.map(c => c.nom + ':' + Doc.d.objets.filter(o => o.calque === c.id).length), actif: Doc.calqueActif().nom }));
  ok(st.cal.includes('Legende VLT:20') && /^Locaux:\d+$/.test(st.cal.find(c => c.startsWith('Locaux:'))) && +st.cal.find(c => c.startsWith('Locaux:')).split(':')[1] > 5 && st.actif === 'Locaux', 'modèle appliqué : plan dans « Locaux », légende VLT (10 pictogrammes + 10 libellés) ' + st.cal.join(' '));
  await shot('z15_modele_redresse');
  {
    const noms = await E(() => Doc.d.calques.map(c => c.nom));
    ok(['Frottis', 'Piaff', 'Balise CCAG', 'Barboteur'].every(n => noms.filter(x => x === n).length === 1), 'calques par défaut dans le plan du modèle : Frottis, Piaff, Balise CCAG, Barboteur (sans doublon)');
    const vierge = await E(() => Doc.vierge({ largeur: 800, hauteur: 600, nom: 'x' }).calques.map(c => c.nom));
    ok(['Frottis', 'Piaff', 'Balise CCAG', 'Barboteur'].every(n => vierge.includes(n)), 'calques par défaut dans un nouveau plan sans modèle');
  }
  bil = await importer('plan_portrait.pdf');
  const pt = await E(() => ({ w: Doc.d.largeur, h: Doc.d.hauteur, tx: Doc.d.objets.filter(o => o.type === 'text' && /Local/.test(o.texte)).map(o => Math.round(o.rot || 0)) }));
  ok(/redressé/.test(bil) && pt.w > pt.h && pt.tx.length === 3 && pt.tx.every(a => a % 360 === 0), 'plan tourné d\'un quart de tour (page portrait) : remis à l\'horizontale, textes lisibles ' + JSON.stringify(pt));
  ok(droit(await angles()), 'murs du plan portrait à l\'horizontale / verticale');
  // zone hachurée : bandes de 2 couleurs, même largeur et même inclinaison
  await E(() => { Doc.cfg.outils.hachure = { c1: '#ff00ff', c2: '#ffff00', largeur: 3, angle: 30 }; });
  await win.keyboard.press('z');
  const zone = await E(() => { const loc = Doc.d.calques.find(c => c.nom === 'Locaux'); const b = Doc.d.objets.filter(o => o.calque === loc.id && o.type === 'path').map(o => View.bbox(o)).sort((a, c) => c.w * c.h - a.w * a.h)[0]; return [b.x + b.w * 0.75, b.y + b.h * 0.5]; });
  { const p = await ecran(zone[0], zone[1]); await win.mouse.click(p[0], p[1]); }
  await win.waitForTimeout(1200);
  const hz = await E(() => { const o = Doc.d.objets.find(x => x.origine === 'hachure'); if (!o) return null; const pat = document.querySelector('#vh_' + String(o.id).replace(/[^\w-]/g, '_')); const r = pat ? [...pat.querySelectorAll('rect')].map(x => [x.getAttribute('width'), x.getAttribute('fill')]) : []; return { h: o.style.hachure, r, t: pat && pat.getAttribute('patternTransform') }; });
  ok(hz && hz.h.type === 'bandes' && hz.r.length === 2 && hz.r[0][0] === hz.r[1][0] && hz.r[0][1] === '#ff00ff' && hz.r[1][1] === '#ffff00' && /rotate\(30\)/.test(hz.t), 'zone hachurée : 2 bandes de même largeur (magenta / jaune), inclinées à 30° ' + JSON.stringify(hz));
  await win.keyboard.press('s');
  await shot('z16_zone_hachuree');
  // pictogramme du modèle placé sur le plan : rangé dans son calque
  const mg = await E(() => { const o = Outils.insererMini('m_vlt_balise_gamma', 300, 300); return Doc.calque(o.calque).nom; });
  ok(mg === 'Balise Gamma', 'pictogramme « Balise Gamma » placé dans le calque Balise Gamma');
  const svgOut = await E(() => SvgIO.exportSvg(Doc.d, {}));
  ok(/inkscape:label="Legende VLT"/.test(svgOut) && /<pattern id="hachure_/.test(svgOut), 'SVG Inkscape : calques du modèle et motif de hachures exportés');

  // ---------------------------------------------------------------- couleurs du zonage RP dans les palettes
  await win.keyboard.press('Escape');
  await win.click('[data-outil=pot]');
  const prp = await win.$$eval('#contexte .pastille-rp', b => b.map(x => x.textContent + ' ' + x.dataset.rp));
  ok(prp.join() === 'ZS #0070C0,ZCV #00B050,ZCJ #FFFF00,ZCO #ED7D31,ZCR #C00000,ZND #A6A6A6', 'pot de peinture : 6 couleurs du zonage RP en tête (bleu, vert, jaune, orange, rouge, gris)');
  await win.click('#contexte .pastille-rp:has-text("ZCJ")');
  ok(await E(() => Doc.cfg.outils.couleur) === '#FFFF00' && await win.$('#contexte .pastille-rp.actif:has-text("ZCJ")'), 'clic sur ZCJ : couleur jaune choisie');
  await win.click('[data-outil=hachure]');
  await win.click('#contexte .pastille-rp:has-text("ZCR")');
  await win.click('#contexte .pastille-rp:has-text("ZS")', { button: 'right' });
  const hr = await E(() => Doc.cfg.outils.hachure);
  ok(hr.c1 === '#C00000' && hr.c2 === '#0070C0' && await win.$eval('#cz-h1', i => i.value) === '#c00000', 'hachures : clic = couleur 1 (rouge), clic droit = couleur 2 (bleu)');
  const dl = await E(() => ({ list: [...document.querySelectorAll('input[type=color]')].every(i => i.getAttribute('list') === 'couleurs-suggerees'), opts: [...document.querySelectorAll('#couleurs-suggerees option')].map(o => o.value) }));
  ok(dl.list && ['#0070c0', '#00b050', '#ffff00', '#ed7d31', '#c00000', '#a6a6a6'].every(c => dl.opts.includes(c)), 'tous les sélecteurs de couleur proposent les couleurs du zonage RP');
  await shot('z17_palette_rp');
  await win.click('[data-outil=select]');

  // ---------------------------------------------------------------- onglet Export : partie et format
  await E(() => { Outils.vider(); });
  await win.click('[data-onglet=export]');
  await win.waitForSelector('#o-export input[name=xp-partie][value=zone]');
  ok(await win.$$eval('#o-export input[name=xp-format]', i => i.map(x => x.value).join()) === 'pdf,svg,dxf,png,jpg', 'onglet Export : formats PDF, SVG, DXF, PNG, JPEG');
  await win.check('#o-export input[name=xp-partie][value=tout]');
  await win.waitForSelector('#xp-apercu img');
  // zone tracée à la souris, export PNG
  await win.check('#o-export input[name=xp-partie][value=zone]');
  const zb = await E(() => { const loc = Doc.d.calques.find(c => c.nom === 'Locaux'); return View.bboxDe(Doc.d.objets.filter(o => o.calque === loc.id)); });
  const nAvant = await E(() => Doc.d.objets.length);
  const za = await ecran(zb.x - 5, zb.y - 5), zc = await ecran(zb.x + zb.w * 0.5, zb.y + zb.h + 5);
  await win.mouse.move(za[0], za[1]); await win.mouse.down(); await win.mouse.move(zc[0], zc[1], { steps: 5 }); await win.mouse.up();
  await win.waitForSelector('#o-export:has-text("Zone de")');
  ok(await E(() => Doc.d.objets.length) === nAvant && await E(() => Outils.objets().length) === 0, 'tracé de la zone sans dessiner ni sélectionner sur le plan');
  await win.check('#o-export input[name=xp-format][value=png]');
  await win.waitForSelector('#xp-dpi');
  await win.selectOption('#xp-dpi', '150');
  await win.waitForSelector('#xp-apercu img');
  const info = await win.textContent('#xp-info');
  const png = path.join(RES, 'zone.png');
  await mockSave(png);
  await win.click('#o-export [data-x=exporter]');
  for (let i = 0; i < 40 && !fs.existsSync(png); i++) await win.waitForTimeout(250);
  const pb = fs.readFileSync(png), pw = pb.readUInt32BE(16), ph = pb.readUInt32BE(20);
  const att = /(\d+) × (\d+) px/.exec(info);
  ok(pb.slice(1, 4).toString() === 'PNG' && att && pw === +att[1] && ph === +att[2] && pw > 300 && pw < ph * 3, `export PNG de la zone tracée (${pw} × ${ph} px à 150 ppp)`);
  await shot('z18_export_zone');
  // calques choisis, export SVG recadré
  await win.check('#o-export input[name=xp-partie][value=calques]');
  await win.click('#o-export [data-x=cal-aucun]');
  const idLeg = await E(() => Doc.d.calques.find(c => c.nom === 'Legende VLT').id);
  await win.check(`#o-export [data-cal="${idLeg}"]`);
  await win.check('#o-export input[name=xp-format][value=svg]');
  const svgf = path.join(RES, 'legende.svg');
  await mockSave(svgf);
  await win.click('#o-export [data-x=exporter]');
  for (let i = 0; i < 40 && !fs.existsSync(svgf); i++) await win.waitForTimeout(250);
  const sv = fs.readFileSync(svgf, 'utf8'), vb = /viewBox="([^"]+)"/.exec(sv)[1].split(' ').map(Number);
  ok(/inkscape:label="Legende VLT"/.test(sv) && !/inkscape:label="Locaux"/.test(sv) && /Controleur main pied/.test(sv) && vb[2] < await E(() => Doc.d.largeur) / 2, 'export SVG du seul calque « Legende VLT », recadré sur son contenu ' + vb.map(Math.round));
  // sélection, export JPEG puis PDF
  await E(() => { const o = Doc.d.objets.find(x => x.origine === 'hachure'); Outils.selectionner([o.id]); });
  await win.check('#o-export input[name=xp-partie][value=sel]');
  await win.check('#o-export input[name=xp-format][value=jpg]');
  const jpg = path.join(RES, 'sel.jpg');
  await mockSave(jpg);
  await win.click('#o-export [data-x=exporter]');
  for (let i = 0; i < 40 && !fs.existsSync(jpg); i++) await win.waitForTimeout(250);
  ok(fs.existsSync(jpg) && fs.readFileSync(jpg)[0] === 0xff && fs.readFileSync(jpg)[1] === 0xd8, 'export JPEG de la sélection (zone hachurée)');
  await win.check('#o-export input[name=xp-format][value=pdf]');
  const pdfs = path.join(RES, 'sel.pdf');
  await mockSave(pdfs);
  await win.click('#o-export [data-x=exporter]');
  await win.waitForSelector('#xp-f');
  await win.click('#modale footer [data-r=ok]');
  for (let i = 0; i < 60 && !fs.existsSync(pdfs); i++) await win.waitForTimeout(500);
  ok(fs.existsSync(pdfs) && fs.readFileSync(pdfs).slice(0, 4).toString() === '%PDF', 'export PDF de la sélection');
  await win.check('#o-export input[name=xp-format][value=dxf]');
  const dxs = path.join(RES, 'sel.dxf');
  await mockSave(dxs);
  await win.click('#o-export [data-x=exporter]');
  await win.click('#modale footer [data-r=reel]');
  for (let i = 0; i < 20 && !fs.existsSync(dxs); i++) await win.waitForTimeout(300);
  const dxt = fs.readFileSync(dxs, 'utf8');
  ok(/AC1009/.test(dxt) && (dxt.match(/POLYLINE/g) || []).length <= 2, 'export DXF de la sélection seule');
  await shot('z19_onglet_export');
  await win.click('[data-onglet=calques]');

  // ---------------------------------------------------------------- éléments du modèle (Modele2) : points repérés, balises, pictogrammes
  await E(() => { Outils.vider(); Doc.modifie = false; });
  const el = await E(() => Doc.cfg.modele.elements);
  const ded = el.dedradiametre, fro = el.frottis, mou = el.mousseline;
  ok(ded && ded.type === 'point' && ded.motif === 'RG1-{n}' && ded.pt.couleur === '#b8deff' && fro.motif === 'F1-{n}' && fro.pt.couleur === '#dbffb8' && mou.motif === 'M1-{n}' && mou.pt.couleur === '#ffb8b8',
    'modèle des éléments : nommage RG1-n / F1-n / M1-n et couleurs des calques DeD - radiamètre, Frottis, Mousseline');
  ok(Math.abs(ded.pt.w - 11.68) < 0.02 && Math.abs(ded.pt.h - 5.006) < 0.02 && Math.abs(ded.pt.taille - 3.6) < 0.01 && ded.pt.gras && ded.pt.police === 'sans-serif' && Math.abs(ded.pt.r - 1.4) < 0.01 && ded.pt.fleche === '#ff0000',
    `étiquette du modèle : cadre ${ded.pt.w} × ${ded.pt.h} mm, texte gras ${ded.pt.police} ${ded.pt.taille} mm, repère ${ded.pt.r} mm, flèche rouge`);
  ok(el.balisegamma.type === 'forme' && el.balisegamma.forme.fill === '#ff0000' && el.balisegamma.forme.opacity < 0.6 && el.baliseaerosol.forme.fill === '#ff00ff' && el.apa.type === 'picto' && mou.picto,
    'balises : ellipses rouge / magenta semi-transparentes ; APA, Mousseline : pictogrammes à la taille du modèle');
  const cfgDed = await E(() => Doc.cfg.calques.find(c => c.nom === 'DeD - radiamètre'));
  ok(cfgDed.motif === 'RG1-{n}' && cfgDed.nommage && cfgDed.couleur === '#b8deff', 'calque DeD - radiamètre : nommage RG1-{n} et couleur du modèle');
  await win.keyboard.press('o');
  await win.waitForSelector('#cp-cal');
  const idDed = await E(() => Doc.cfg.calques.find(c => c.nom === 'DeD - radiamètre').id);
  await win.selectOption('#cp-cal', idDed);
  await win.waitForSelector('#contexte .pt-apercu:has-text("RG1-1")');
  const pA = await ecran(250, 400), pB = await ecran(330, 420), pB2 = await ecran(330, 470);
  await win.mouse.click(pA[0], pA[1]);
  await win.mouse.move(pB[0], pB[1]); await win.mouse.down(); await win.mouse.move(pB2[0], pB2[1], { steps: 6 }); await win.mouse.up();
  const pts = await E(() => Doc.d.objets.filter(o => o.type === 'point').map(o => ({ nom: o.nom, cal: Doc.calque(o.calque).nom, x: Math.round(o.x), y: Math.round(o.y), lx: Math.round(o.lx), ly: Math.round(o.ly) })));
  ok(pts.length === 2 && pts[0].nom === 'RG1-1' && pts[1].nom === 'RG1-2' && pts.every(p => p.cal === 'DeD - radiamètre') && pts[1].lx === 330 && pts[1].ly === 470, 'outil Point : RG1-1 (clic), RG1-2 (étiquette glissée) dans DeD - radiamètre ' + JSON.stringify(pts));
  const rendu = await E(() => { const o = Doc.d.objets.filter(x => x.type === 'point')[1], g = document.querySelector(`[data-id="${o.id}"]`); const r = g.querySelector('rect'), t = g.querySelector('text'), c = g.querySelector('circle');
    return { fill: r.getAttribute('fill'), w: +r.getAttribute('width') / MM, fs: +t.getAttribute('font-size') / MM, fw: t.getAttribute('font-weight'), txt: t.textContent, cf: c.getAttribute('fill'), fl: g.querySelectorAll('path').length }; });
  ok(rendu.fill === '#b8deff' && Math.abs(rendu.w - 11.68) < 0.01 && Math.abs(rendu.fs - 3.6) < 0.01 && rendu.fw === 'bold' && rendu.txt === 'RG1-2' && rendu.cf === '#b8deff' && rendu.fl === 2, 'étiquette identique au modèle (cadre 11,68 mm, texte gras 3,6 mm, repère, flèche et pointe) ' + JSON.stringify(rendu));
  for (const [nom, attendu, coul] of [['Frottis', 'F1-1', '#dbffb8'], ['Mousseline', 'M1-1', '#ffb8b8']]) {
    const id = await E(n => Doc.cfg.calques.find(c => c.nom === n).id, nom);
    await win.selectOption('#cp-cal', id);
    const q = await ecran(450, 380 + (nom === 'Frottis' ? 0 : 80));
    await win.mouse.click(q[0], q[1]);
    const o = await E(() => { const x = Doc.d.objets[Doc.d.objets.length - 1]; return { nom: x.nom, c: Points.style(x).couleur, cal: Doc.calque(x.calque).nom }; });
    ok(o.nom === attendu && o.c === coul && o.cal === nom, `${nom} : point ${o.nom} couleur ${o.c}`);
  }
  const idBg = await E(() => Doc.cfg.calques.find(c => c.nom === 'Balise Gamma').id);
  await win.selectOption('#cp-cal', idBg);
  const qb = await ecran(560, 380); await win.mouse.click(qb[0], qb[1]);
  const bg = await E(() => { const x = Doc.d.objets[Doc.d.objets.length - 1]; return { t: x.type, f: x.style.fill, o: x.style.opacity, r: x.rx / MM, cal: Doc.calque(x.calque).nom }; });
  ok(bg.t === 'ellipse' && bg.f === '#ff0000' && bg.o < 0.6 && Math.abs(bg.r - el.balisegamma.forme.rx) < 0.01 && bg.cal === 'Balise Gamma', 'Balise Gamma : ellipse rouge semi-transparente du modèle ' + JSON.stringify(bg));
  await shot('z20_points_modele');
  // sélection : glisser l'étiquette la déplace seule
  await win.click('[data-outil=select]');
  const av = await E(() => { const o = Doc.d.objets.find(x => x.nom === 'RG1-1'); return { x: o.x, y: o.y, lx: o.lx, ly: o.ly }; });
  const e1 = await ecran(av.lx, av.ly), e2 = await ecran(av.lx - 40, av.ly - 20);
  await win.mouse.move(e1[0], e1[1]); await win.mouse.down(); await win.mouse.move(e2[0], e2[1], { steps: 5 }); await win.mouse.up();
  const ap = await E(() => { const o = Doc.d.objets.find(x => x.nom === 'RG1-1'); return { x: o.x, y: o.y, lx: o.lx, ly: o.ly }; });
  ok(ap.x === av.x && ap.y === av.y && Math.abs(ap.lx - (av.lx - 40)) < 1 && Math.abs(ap.ly - (av.ly - 20)) < 1, 'glisser l\'étiquette : seule l\'étiquette bouge, la flèche suit');
  // harmoniser : un rond dessiné à la main dans le calque devient un point repéré
  await E(() => { const c = Doc.calqueParCfg(Doc.cfg.calques.find(k => k.nom === 'DeD - radiamètre').id); Doc.tx('t', () => Doc.ajouter({ type: 'ellipse', calque: c.id, cx: 300, cy: 300, rx: 6, ry: 6, rot: 0, style: { fill: '#00ff00', stroke: '#000', sw: 1 } }, { nommer: false })); Doc.d.actif = c.id; });
  await win.keyboard.press('o');
  await win.waitForSelector('#contexte [data-cp=harm]');
  await win.click('#contexte [data-cp=harm]');
  const har = await E(() => Doc.d.objets.filter(o => Doc.calque(o.calque).nom === 'DeD - radiamètre').map(o => o.type + ':' + o.nom));
  ok(har.length === 3 && har.every(h => h.startsWith('point:')) && har.includes('point:RG1-3'), 'harmoniser le calque : rond converti en point RG1-3 ' + har);
  // SVG Inkscape : structure du modèle, relecture
  const sx = await E(() => SvgIO.exportSvg(Doc.d, {}));
  ok(/<g id="pt-RG1-2" inkscape:label="RG1-2"/.test(sx) && /id="pt-RG1-2-cadre"[^>]*fill:#b8deff/.test(sx) && /id="pt-RG1-2-nom"[^>]*font-weight:bold/.test(sx) && /id="pt-RG1-2-marker"/.test(sx) && /id="pt-RG1-2-fleche"/.test(sx), 'export SVG : groupes pt-RG1-2 (-fleche, -pointe, -cadre, -nom, -marker) comme le modèle');
  const rel = await E(t => { const d = SvgIO.importSvg(new DOMParser().parseFromString(t, 'image/svg+xml')); return d.objets.filter(o => o.type === 'point').map(o => o.nom + ':' + Math.round(o.lx)); }, sx);
  ok(rel.length === 5 && rel.includes('RG1-2:330'), 'relecture du SVG : points repérés retrouvés ' + rel);
  const m2 = await E(async () => { const t = await (await fetch('modeles/Elements.svg')).text(); const d = SvgIO.importSvg(new DOMParser().parseFromString(t, 'image/svg+xml')); const p = d.objets.filter(o => o.type === 'point'); return { n: p.length, ex: p.slice(0, 2).map(o => o.nom + ' ' + o.pt.couleur) }; });
  ok(m2.n >= 30 && /RG1-1 #b8deff/.test(m2.ex[0]), `SVG Inkscape du modèle relu : ${m2.n} points repérés (${m2.ex})`);
  const dxp = await E(() => Dxf.exporter(Doc.d).texte);
  ok(/\nRG1-2\r/.test(dxp) && /CIRCLE/.test(dxp), 'export DXF : cadre, repère, flèche et nom des points');

  // ---------------------------------------------------------------- calques dépliables (comme Inkscape) : sélectionner, renommer
  await win.click('[data-outil=select]');
  await win.click('[data-onglet=calques]');
  const idCalDed = await E(() => Doc.d.calques.find(c => c.nom === 'DeD - radiamètre').id);
  await win.click(`.ligne-calque[data-id="${idCalDed}"] [data-a=deplier]`);
  await win.waitForSelector(`.objets-calque[data-cal="${idCalDed}"] .ligne-objet`);
  const liste = await win.$$eval(`.objets-calque[data-cal="${idCalDed}"] .nom-o`, l => l.map(x => x.textContent));
  ok(liste.join() === 'RG1-3,RG1-2,RG1-1', 'calque déplié : ses éléments listés du dessus vers le dessous ' + liste);
  const idRg2 = await E(() => Doc.d.objets.find(o => o.nom === 'RG1-2').id);
  await win.click(`.ligne-objet[data-obj="${idRg2}"] .nom-o`);
  ok(await E(id => Outils.sel.size === 1 && Outils.sel.has(id), idRg2), 'clic sur un élément du calque : sélectionné sur le plan');
  await win.dblclick(`.ligne-objet[data-obj="${idRg2}"] .nom-o`);
  await win.waitForSelector('.ligne-objet input.renommer');
  await win.fill('.ligne-objet input.renommer', 'RG1-20'); await win.press('.ligne-objet input.renommer', 'Enter');
  await win.waitForTimeout(300);
  const ren = await E(id => { const o = Doc.objet(id), g = document.querySelector(`#calques [data-id="${id}"]`); return { nom: o.nom, lab: g && g.querySelector('text').textContent }; }, idRg2);
  ok(ren.nom === 'RG1-20' && ren.lab === 'RG1-20', 'renommer dans le calque : nom et étiquette du point changés ' + JSON.stringify(ren));
  const idRg1 = await E(() => Doc.d.objets.find(o => o.nom === 'RG1-1').id);
  await E(id => Outils.selectionner([id]), idRg1);
  ok(await win.$eval(`.ligne-objet[data-obj="${idRg1}"]`, l => l.classList.contains('sel')) && !(await win.$eval(`.ligne-objet[data-obj="${idRg2}"]`, l => l.classList.contains('sel'))), 'sélection sur le plan : élément surligné dans le calque');
  await shot('z21_calques_deplies');
  // ---------------------------------------------------------------- équipement : étiquette = nom dans le calque
  await E(() => Outils.vider());
  await win.click('#panneau [data-onglet=equip]');
  await win.waitForSelector('.sym-carte[data-t=balise_gamma]');
  await win.click('.sym-carte[data-t=balise_gamma]');
  { const q = await ecran(600, 450); await win.mouse.click(q[0], q[1]); }
  const eq = await E(() => { const o = Outils.objets()[0], g = document.querySelector(`#calques [data-id="${o.id}"]`); return { id: o.id, nom: o.nom, cal: Doc.calque(o.calque).nom, lab: g.querySelector('text').textContent }; });
  ok(eq.cal === 'Balise Gamma' && eq.lab === eq.nom && /^BG/.test(eq.nom), `équipement placé dans le calque « ${eq.cal} », étiquette = nom (${eq.nom})`);
  await win.click('[data-onglet=calques]');
  const idCalBg = await E(() => Doc.d.calques.find(c => c.nom === 'Balise Gamma').id);
  await win.click(`.ligne-calque[data-id="${idCalBg}"] [data-a=deplier]`);
  await win.dblclick(`.ligne-objet[data-obj="${eq.id}"] .nom-o`);
  await win.fill('.ligne-objet input.renommer', 'BG-SAS'); await win.press('.ligne-objet input.renommer', 'Enter');
  await win.waitForTimeout(300);
  ok(await E(id => document.querySelector(`#calques [data-id="${id}"] text`).textContent, eq.id) === 'BG-SAS', 'renommer l\'équipement dans le calque : l\'étiquette suit');
  await E(id => { ZPlan.editerSymbole(Doc.objet(id)); }, eq.id);
  await win.waitForSelector('#sy-nom');
  ok(await win.$eval('#sy-nom', i => i.value) === 'BG-SAS', 'fiche de l\'équipement : champ Nom (étiquette)');
  await win.fill('#sy-nom', 'BG-Entrée'); await win.click('#modale footer [data-r=ok]');
  await win.waitForTimeout(300);
  const eq2 = await E(id => { const o = Doc.objet(id); return { nom: o.nom, lab: document.querySelector(`#calques [data-id="${id}"] text`).textContent, liste: [...document.querySelectorAll(`.ligne-objet[data-obj="${id}"] .nom-o`)].map(x => x.textContent).join() }; }, eq.id);
  ok(eq2.nom === 'BG-Entrée' && eq2.lab === 'BG-Entrée' && eq2.liste === 'BG-Entrée', 'changer l\'étiquette renomme l\'équipement dans son calque ' + JSON.stringify(eq2));
  // ---------------------------------------------------------------- rotation libre d'un équipement posé
  await win.click('#panneau [data-onglet=equip]');
  await win.waitForSelector('.sym-carte[data-t=balise_gamma]');
  await win.click('.sym-carte[data-t=balise_gamma]');
  await E(() => Outils.vider());
  const nbAvant = await E(() => ZPlan.symboles().length);
  const ce = await E(id => { const o = Doc.objet(id); return [o.x + o.w / 2, o.y + o.h / 2]; }, eq.id);
  { const q = await ecran(ce[0], ce[1]); await win.mouse.click(q[0], q[1]); }
  ok(await E(() => ZPlan.symboles().length) === nbAvant && await E(id => Outils.sel.size === 1 && Outils.sel.has(id), eq.id), 'outil Équipement : clic sur un équipement posé = sélection (pas de nouvel équipement)');
  await win.waitForSelector('#cz-rotn');
  ok(!!(await win.$('#overlay .ov-rot')), 'poignée de rotation affichée sur l\'équipement sélectionné');
  await win.fill('#cz-rotn', '37'); await win.press('#cz-rotn', 'Enter');
  await win.waitForTimeout(200);
  const r1 = await E(id => { const o = Doc.objet(id), t = document.querySelector(`#calques [data-id="${id}"] text`); return { rot: o.rot, tr: t.getAttribute('transform'), use: document.querySelector(`#calques [data-id="${id}"] use`).getAttribute('transform') }; }, eq.id);
  ok(r1.rot === 37 && !r1.tr && /rotate\(37/.test(r1.use), 'rotation à 37° (angle libre) ; étiquette restée horizontale');
  const h = await win.$eval('#overlay .ov-rot', c => { const r = c.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  const cc = await ecran(ce[0], ce[1]);
  await win.mouse.move(h[0], h[1]); await win.mouse.down();
  await win.mouse.move(cc[0] + 60, cc[1] - 22, { steps: 8 }); await win.mouse.up();
  const r2 = await E(id => Doc.objet(id).rot, eq.id);
  ok(Math.abs(r2 - 37) > 5 && Math.abs(r2 % 15) > 0.01, 'poignée ronde : rotation libre à la souris (' + Math.round(r2 * 10) / 10 + '°)');
  await win.keyboard.press('Control+z');
  ok(await E(id => Doc.objet(id).rot, eq.id) === 37, 'annuler la rotation (Ctrl+Z)');
  await shot('z24_rotation_equipement');
  await win.click('[data-outil=select]');
  // ---------------------------------------------------------------- catalogue : nouvel équipement avec son image
  await win.click('#panneau [data-onglet=equip]');
  await win.waitForSelector('#pe-cat');
  await mockOpen(path.join(__dirname, '..', 'src', 'renderer', 'img', 'symboles', 'apa.png'));
  await win.click('#pe-cat');
  await win.waitForSelector('#ct-imgb');
  await win.click('#ct-imgb');
  await win.waitForSelector('#ct-img:not([hidden])');
  await win.fill('#ct-label', 'Balise neutron'); await win.fill('#ct-prefix', 'BN');
  ok(await win.$$eval('#ct thead th', t => t.map(x => x.textContent).includes('Calque')), 'catalogue : colonne Calque');
  await win.selectOption('#ct-cal', await E(() => Doc.cfg.calques.find(c => c.nom === 'Point de collecte').id));
  await win.selectOption('#ct tbody tr[data-code=apa] [data-cal]', await E(() => Doc.cfg.calques.find(c => c.nom === 'Zonage RP').id));
  await win.click('#modale footer [data-r=ok]');
  await win.waitForSelector('.sym-carte[data-t=balise_neutron]', { timeout: 15000 });
  const bn = await E(async () => { const t = (await api.z('symbolTypes')).find(x => x.code === 'balise_neutron'); return { pre: t.prefix, img: String(t.icon_file).slice(0, 22), carte: document.querySelector('.sym-carte[data-t=balise_neutron] img').src.slice(0, 22) }; });
  ok(bn.pre === 'BN' && bn.img === 'data:image/png;base64,' && bn.carte === 'data:image/png;base64,', 'nouvel équipement « Balise neutron » avec son image, dans le catalogue partagé');
  await win.click('.sym-carte[data-t=balise_neutron]');
  { const q = await ecran(640, 450); await win.mouse.click(q[0], q[1]); }
  const bnp = await E(() => { const o = Outils.objets()[0]; return { nom: o.nom, img: (Doc.d.minis[o.mini] || {}).image.slice(0, 22) }; });
  ok(/^BN-\d+$/.test(bnp.nom) && bnp.img === 'data:image/png;base64,', 'équipement placé avec son image ' + bnp.nom);
  ok(await E(() => Doc.calque(Outils.objets()[0].calque).nom) === 'Point de collecte', 'nouvel équipement placé dans le calque choisi au catalogue (Point de collecte)');
  await win.click('.sym-carte[data-t=apa]');
  { const q = await ecran(680, 450); await win.mouse.click(q[0], q[1]); }
  ok(await E(() => Doc.calque(Outils.objets()[0].calque).nom) === 'Zonage RP', 'APA placé dans le calque choisi au catalogue (Zonage RP) au lieu du calque APA');
  await shot('z22_equipements');
  // ---------------------------------------------------------------- légende VLT : couleur d'écriture, police, taille
  await win.click('#pe-vlt');
  await win.waitForSelector('#lv-p');
  await win.click('#modale .pastille-rp:has-text("ZCR")');
  await win.selectOption('#lv-p', 'Georgia');
  await win.fill('#lv-t', '4');
  await win.click('#modale footer [data-r=ok]');
  await win.waitForTimeout(400);
  const lv = await E(() => ({ t: ZPlan.textesLegende().map(o => o.style.fill + '|' + o.police + '|' + Math.round(o.taille / MM * 10) / 10), cfg: Doc.cfg.modele.legende.style, rendu: getComputedStyle(document.querySelector(`#calques [data-id="${ZPlan.textesLegende()[0].id}"]`)).fill }));
  ok(lv.t.length === 10 && lv.t.every(x => x === '#c00000|Georgia|4') && lv.cfg.fill === '#c00000' && lv.cfg.police === 'Georgia' && lv.rendu === 'rgb(192, 0, 0)', 'légende VLT : libellés en rouge, Georgia 4 mm, retenu pour les prochains plans');
  await shot('z23_legende_vlt');

  // ---------------------------------------------------------------- souris : menu contextuel, Alt+clic, Ctrl+clic, duplication
  await win.click('[data-outil=select]');
  const pEq = await E(id => { const o = Doc.objet(id); return [o.x + o.w / 2, o.y + o.h / 2]; }, eq.id);
  { const q = await ecran(pEq[0], pEq[1]); await win.mouse.click(q[0], q[1], { button: 'right' }); }
  await win.waitForSelector('.menu-ctx');
  const mc = await win.$$eval('.menu-ctx button', b => b.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
  ok(mc.some(t => /Fiche de l'équipement/.test(t)) && mc.some(t => /Dupliquer\s*Ctrl\+D/.test(t)) && mc.some(t => /Supprimer\s*Suppr/.test(t)) && mc.some(t => /Premier plan\s*Origine/.test(t)) && mc.filter(t => /^\S+\s*[A-Z]$/.test(t)).length >= 10,
    'clic droit sur un équipement : menu avec ses actions et leurs raccourcis, outils avec leur lettre');
  const nbSym = await E(() => ZPlan.symboles().length);
  await win.click('.menu-ctx button:has-text("Dupliquer")');
  const dupl = await E(() => { const L = ZPlan.symboles(); const o = L[L.length - 1]; return { n: L.length, nom: o.nom, num: o.sym.numero, symId: o.sym.symId, nums: L.map(x => x.sym.numero) }; });
  ok(dupl.n === nbSym + 1 && new Set(dupl.nums).size === dupl.nums.length && !dupl.symId && dupl.nom === 'BG-' + String(dupl.num).padStart(2, '0'), `équipement dupliqué : numéro suivant (${dupl.nom}), pas de doublon dans la base`);
  await win.keyboard.press('Control+z');
  ok(await E(() => ZPlan.symboles().length) === nbSym, 'duplication annulée en une fois (Ctrl+Z)');
  // clic droit sur le vide
  await E(() => Outils.vider());
  { const q = await ecran(30, 560); await win.mouse.click(q[0], q[1], { button: 'right' }); }
  await win.waitForSelector('.menu-ctx');
  ok(await win.$$eval('.menu-ctx button', b => b.some(x => /Toute la page\s*5/.test(x.textContent)) && b.some(x => /Annuler\s*Ctrl\+Z/.test(x.textContent))), 'clic droit sur le vide : annuler, zooms, outils');
  await win.keyboard.press('Escape');
  ok(!(await win.$('.menu-ctx')), 'Échap ferme le menu contextuel');
  // Alt+clic : objet du dessous ; Ctrl+clic : ajouter
  // deux rectangles remplis superposés dans le calque Annotations (créé au besoin)
  const rg1 = await E(() => {
    let c = Doc.d.calques.find(k => k.nom === 'Locaux');
    let b;
    Doc.tx('test', () => { Doc.ajouter({ type: 'rect', calque: c.id, x: 700, y: 480, w: 60, h: 40, rot: 0, style: { fill: '#ddd', stroke: '#000', sw: 1 } }, { nommer: false }); b = Doc.ajouter({ type: 'rect', calque: c.id, x: 710, y: 490, w: 60, h: 40, rot: 0, style: { fill: '#aaa', stroke: '#000', sw: 1 } }, { nommer: false }); });
    return { id: b.id, x: 730, y: 505 };
  });
  const sous = await E(p => { const L = []; for (const c of [...Doc.d.calques].reverse()) for (const o of Doc.d.objets.filter(x => x.calque === c.id).reverse()) if (c.visible !== false && !c.verrou && View.touche(o, p.x, p.y, 5 / View.z)) L.push(o.id); return L; }, rg1);
  { const q = await ecran(rg1.x, rg1.y); await win.mouse.click(q[0], q[1]); await win.waitForTimeout(500); await win.keyboard.down('Alt'); await win.mouse.click(q[0], q[1]); await win.keyboard.up('Alt'); }
  ok(sous.length >= 2 && await E(id => Outils.sel.size === 1 && !Outils.sel.has(id), rg1.id) && await E(L => Outils.sel.has(L[1]), sous), 'Alt+clic : sélection de l\'objet situé sous le point (' + sous.length + ' objets empilés)');
  await E(id => Outils.selectionner([id]), rg1.id);
  { const o = await E(() => { const x = Doc.d.objets.find(o => o.nom === 'F1-1'); return [x.x, x.y]; }); const q = await ecran(o[0], o[1]); await win.waitForTimeout(500); await win.keyboard.down('Control'); await win.mouse.click(q[0], q[1]); await win.keyboard.up('Control'); }
  ok(await E(() => Outils.sel.size === 2), 'Ctrl+clic : objet ajouté à la sélection');
  await E(() => Outils.vider());
  // ---------------------------------------------------------------- aide : F1, lecteur intégré, .chm
  await win.keyboard.press('F1');
  await win.waitForSelector('#ah-page');
  await win.waitForFunction(() => { const f = document.querySelector('#ah-page'); return f && f.contentDocument && f.contentDocument.querySelector('h1'); }, null, { timeout: 15000 });
  const h1 = await win.$eval('#ah-page', f => [f.contentDocument.querySelector('h1').textContent, f.contentDocument.querySelectorAll('img').length, [...f.contentDocument.images].every(i => i.complete && i.naturalWidth > 0)]);
  ok(/Outils de dessin/.test(h1[0]) && h1[2], 'F1 (outil Sélection) : aide intégrée ouverte à la page « ' + h1[0] + ' » (images chargées)');
  await win.click('.aide-lecteur nav a[data-p=tuto-mise-a-jour]');
  await win.waitForFunction(() => /Mettre à jour par fichier zip/.test(document.querySelector('#ah-page').contentDocument.title || ''), null, { timeout: 10000 });
  ok(await win.$$eval('.aide-lecteur nav a', a => a.length) === 20, 'sommaire de l\'aide : 14 rubriques et 6 tutoriels');
  await shot('z25_aide');
  await win.click('#modale footer [data-r=ok]');
  const chm = await E(async () => { const r = await fetch('aide/VectoPlans.chm'); const b = new Uint8Array(await r.arrayBuffer()); return String.fromCharCode(...b.slice(0, 4)) + ':' + b.length; });
  ok(/^ITSF:\d{5,}/.test(chm), 'fichier d\'aide Windows VectoPlans.chm intégré à l\'application (' + chm + ')');
  // ---------------------------------------------------------------- mise à jour par fichier zip (contrôles et messages)
  const fauxZip = (nom, version, shaFaux, nonSigne) => {
    const data = Buffer.from(JSON.stringify({ name: 'vecto-plans', version, vecto: { electron: require('../package.json').vecto.electron } }));
    const str = Buffer.from(JSON.stringify({ files: { 'package.json': { size: data.length, offset: '0' } } }));
    const pad = Math.ceil(str.length / 4) * 4, hp = Buffer.alloc(8 + pad); hp.writeUInt32LE(4 + pad, 0); hp.writeUInt32LE(str.length, 4); str.copy(hp, 8);
    const head = Buffer.alloc(8); head.writeUInt32LE(4, 0); head.writeUInt32LE(hp.length, 4);
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'vecto-zip-')); fs.mkdirSync(path.join(d, 'Vecto_Plans', 'resources'), { recursive: true });
    const asar = Buffer.concat([head, hp, data]);
    fs.writeFileSync(path.join(d, 'Vecto_Plans', 'resources', 'app.asar'), asar);
    if (!nonSigne) fs.writeFileSync(path.join(d, 'Vecto_Plans', 'resources', 'app.asar.sig'), require('../src/main/updater').signer(version, asar, CLE.privateKey) + '\n');
    const z = path.join(RES, nom); try { fs.unlinkSync(z); } catch (e) { /* nouveau */ } require('child_process').execFileSync('zip', ['-q', '-r', z, 'Vecto_Plans'], { cwd: d });
    const h = require('crypto').createHash('sha256').update(fs.readFileSync(z)).digest('hex');
    fs.writeFileSync(z + '.sha256', (shaFaux ? 'f'.repeat(64) : h) + '  ' + nom + '\n');
    return z;
  };
  const actuelle = await E(() => App.version);
  await E(() => { Doc.modifie = false; Config.ouvrir('maj'); });
  await win.waitForSelector('#mj-zip');
  await mockOpen(fauxZip(`Vecto_Plans-${actuelle}-mise-a-jour.zip`, actuelle));
  await win.click('#mj-zip');
  await win.waitForSelector('#mj-etat:has-text("pas plus récente")');
  ok(true, 'zip de la même version : signalé « pas plus récente »');
  await mockOpen(fauxZip('Vecto_Plans-9.9.8-mise-a-jour.zip', '9.9.8', false, true));
  await win.click('#mj-zip');
  await win.waitForSelector('#mj-etat:has-text("non signée")');
  ok(true, 'zip non signé par le SPRE : refusé');
  await mockOpen(fauxZip('Vecto_Plans-9.9.9-mise-a-jour.zip', '9.9.9', true));
  await win.click('#mj-zip');
  await win.waitForSelector('#mj-etat:has-text("SHA-256")');
  ok(/empreinte SHA-256 différente/.test(await win.textContent('#mj-etat')), 'zip modifié (.sha256 différent) : refusé');
  await mockOpen(fauxZip('Vecto_Plans-9.9.9-mise-a-jour.zip', '9.9.9'));
  await win.click('#mj-zip');
  await win.waitForSelector('#mj-etat:has-text("prête à installer")');
  ok(/9\.9\.9/.test(await win.textContent('#mj-etat')) && /SHA-256 vérifiée/.test(await win.textContent('#mj-etat')) && !(await win.$eval('#mj-inst', b => b.disabled)), 'zip plus récent : contrôlé (SHA-256), prêt à installer');
  await win.click('#mj-inst');
  await win.waitForSelector('#mj-etat:has-text("Windows")');
  ok(true, 'installation hors Windows : refusée avec un message clair (testée en vrai sur la CI Windows)');
  await shot('z26_maj_zip');
  await win.click('#modale footer button:first-child');
  await win.click('[data-outil=select]');
  await E(() => { Doc.modifie = false; });

  // ---------------------------------------------------------------- correspondance, équipements, base
  await win.click('[data-vue=corresp]');
  await win.waitForSelector('#zc-pieces .item');
  ok(await win.$$eval('#zc-pieces .item', t => t.length) === 2, 'vue Correspondance : 2 pièces du plan');
  ok(await win.$$eval('#zc-apercu .piece', t => t.length) === 2, 'aperçu du plan avec les pièces colorées');
  await shot('z09_correspondance');
  await win.click('[data-vue=equip]');
  await win.waitForSelector('#ze-wrap table');
  ok(/BG-02/.test(await win.textContent('#ze-wrap')) && /Kp/.test(await win.textContent('#ze-wrap thead')), 'listing des équipements avec colonnes de coefficients');
  const lst = path.join(RES, 'listing.xlsx');
  await mockSave(lst);
  await win.click('#ze-export');
  for (let i = 0; i < 20 && !fs.existsSync(lst); i++) await win.waitForTimeout(300);
  ok(fs.existsSync(lst), 'listing exporté en Excel');
  await shot('z10_listing');
  // base réseau
  const net = path.join(RES, 'partage', 'zonage_partage.sqlite');
  fs.mkdirSync(path.dirname(net), { recursive: true });
  await mockSave(net);
  await win.click('[data-vue=base]');
  await win.waitForSelector('[data-a=creer]');
  await win.click('[data-a=creer]');
  await win.waitForSelector('.mode-pastille.reseau', { timeout: 20000 });
  ok(fs.existsSync(net), 'base réseau créée et utilisée (mode réseau)');
  await shot('z11_base_reseau');
  // réouverture du plan depuis la base
  await E(() => { Doc.modifie = false; });
  await win.click('[data-o]');
  await win.waitForFunction(() => Doc.d && Doc.d.plan && ZPlan.pieces().length === 2, null, { timeout: 20000 });
  ok(await E(() => ZPlan.symboles().length === 2 && ZPlan.symboles()[1].sym.symId > 0), 'plan rouvert depuis la base (pièces, équipements liés)');
  await shot('z12_plan_rouvert');
  // OCR
  const ocr = await E(async () => {
    const cv = document.createElement('canvas'); cv.width = 400; cv.height = 300; const c = cv.getContext('2d');
    c.fillStyle = '#fff'; c.fillRect(0, 0, 400, 300); c.strokeStyle = '#000'; c.lineWidth = 6; c.strokeRect(20, 20, 360, 260); c.fillStyle = '#000'; c.font = 'bold 48px Arial'; c.fillText('B127', 140, 170);
    try { return await ZDetect.lireEtiquette(cv, [[20, 20], [380, 20], [380, 280], [20, 280]], 1); } catch (e) { return 'ERR ' + e.message; }
  });
  ok(ocr === 'B127', 'OCR intégré : numéro de local lu « ' + ocr + ' »');

  ok(!errors.length, 'aucune erreur dans la console' + (errors.length ? ' : ' + errors.join(' | ') : ''));
  await app.close();
  console.log(`ui_zonage : ${n} contrôles OK — captures dans ${OUT}`);
})().catch(async e => { console.error(e.message); console.error(errors.join('\n')); process.exit(1); });
