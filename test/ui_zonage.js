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
  const app = await electron.launch({ executablePath: require('electron'), args: [process.env.APP_PATH || path.join(__dirname, '..'), '--no-sandbox'], env: Object.assign({}, process.env, { VECTO_DATA_DIR: DATA }) });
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
