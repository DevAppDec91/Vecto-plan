/* Construction de l'aide : pages HTML (tools/aide/*.html → src/renderer/aide/) et fichier d'aide Windows VectoPlans.chm
   (compilé par chmcmd, de Free Pascal : apt install fp-utils). Les mêmes pages servent à l'aide intégrée de l'application.
   node tools/build_aide.js */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const { execFileSync } = require('child_process');
const SRC = path.join(__dirname, 'aide'), OUT = path.join(__dirname, '..', 'src', 'renderer', 'aide');
const version = require('../package.json').version;

/* sommaire : [fichier, titre, enfants?] — même ordre que le lecteur intégré (z_aide.js) */
const SOMMAIRE = [
  ['index', 'Accueil et sommaire'],
  ['demarrage', 'Premiers pas'],
  ['interface', "L'écran de Vecto Plans"],
  ['import', 'Importer et vectoriser un PDF'],
  ['dessin', 'Outils de dessin'],
  ['calques', 'Calques et nommage'],
  ['equipements', 'Équipements'],
  ['points', 'Points repérés et modèle'],
  ['zonage', 'Zonage radioprotection'],
  ['export', 'Exporter'],
  ['raccourcis', 'Souris et raccourcis clavier'],
  ['configuration', 'Configuration'],
  ['mise-a-jour', 'Mise à jour'],
  ['depannage', 'Dépannage'],
  [null, 'Tutoriels', [
    ['tuto-vectoriser', '1. Vectoriser un plan PDF'],
    ['tuto-points', '2. Placer des points de mesure'],
    ['tuto-equipements', '3. Équipements : poser, nommer, tourner'],
    ['tuto-hachures', '4. Zone hachurée aux couleurs RP'],
    ['tuto-export', '5. Exporter une partie du plan'],
    ['tuto-mise-a-jour', '6. Mettre à jour par fichier zip']
  ]]
];
const INDEX = {   // mots de l'index du .chm
  'accroche': 'dessin', 'aide': 'index', 'Alt + clic': 'raccourcis', 'antivirus': 'depannage', 'app.asar': 'mise-a-jour', 'balise': 'points', 'base de données': 'zonage',
  'Bézier': 'dessin', 'calibrer': 'dessin', 'calques': 'calques', 'calques par défaut': 'calques', 'catalogue': 'equipements', 'clic droit': 'raccourcis', 'clic gauche': 'raccourcis',
  'configuration': 'configuration', 'correspondance': 'zonage', 'couleurs du zonage': 'zonage', 'DeD - radiamètre': 'points', 'détection des pièces': 'zonage', 'DXF': 'export',
  'échelle': 'import', 'équipements': 'equipements', 'étiquette': 'equipements', 'export': 'export', 'fiches Word': 'zonage', 'frottis': 'points', 'gomme': 'dessin',
  'hachures': 'tuto-hachures', 'image d\'un équipement': 'equipements', 'import PDF': 'import', 'Inkscape': 'calques', 'installation': 'demarrage', 'JPEG': 'export',
  'légende VLT': 'equipements', 'menu contextuel': 'raccourcis', 'mise à jour': 'mise-a-jour', 'modèle de plan': 'points', 'mousseline': 'points', 'nœuds': 'dessin',
  'nommage': 'calques', 'Norton': 'depannage', 'PDF': 'export', 'peinture': 'dessin', 'pièces': 'zonage', 'PNG': 'export', 'points repérés': 'points', 'raccourcis': 'raccourcis',
  'redressement': 'import', 'renommer': 'calques', 'retour à la version précédente': 'mise-a-jour', 'rotation': 'equipements', 'sélection': 'dessin', 'SHA-256': 'mise-a-jour',
  'SVG': 'export', 'texte': 'dessin', 'tutoriels': 'index', 'zip': 'tuto-mise-a-jour', 'zonage': 'zonage', 'zone d\'export': 'export'
};
const pages = []; (function aplatir(L) { for (const [f, t, e] of L) { if (f) pages.push([f, t]); if (e) aplatir(e); } })(SOMMAIRE);

const CSS = `body { margin: 0; font: 14px/1.5 "Segoe UI", Arial, sans-serif; color: #1f2937; background: #fff; }
.haut { background: #0f3b47; color: #fff; padding: 8px 18px; font-size: 13px; }
.haut a { color: #fff; font-weight: bold; text-decoration: none; } .haut span { color: #9fd3de; margin-left: 8px; }
.page { padding: 6px 22px 18px; max-width: 980px; }
h1 { color: #0f3b47; font-size: 24px; margin: 14px 0 10px; } h2 { color: #0f766e; font-size: 18px; margin: 22px 0 6px; border-bottom: 1px solid #e2e8f0; padding-bottom: 2px; } h3 { font-size: 15px; margin: 4px 0; }
a { color: #0e7490; } img { max-width: 100%; border: 1px solid #cbd5e1; border-radius: 6px; margin: 8px 0; }
code { background: #f1f5f9; padding: 1px 4px; border-radius: 3px; font-family: Consolas, monospace; font-size: 13px; }
kbd { display: inline-block; font: 12px Consolas, monospace; background: #f8fafc; border: 1px solid #94a3b8; border-bottom-width: 2px; border-radius: 4px; padding: 0 5px; }
table { border-collapse: collapse; margin: 8px 0; } th, td { border: 1px solid #cbd5e1; padding: 4px 8px; text-align: left; vertical-align: top; } th { background: #e8f1f4; }
.intro { font-size: 15px; color: #334155; } .note { color: #475569; font-size: 13px; background: #f8fafc; border-left: 3px solid #94a3b8; padding: 6px 10px; }
.astuce { background: #ecfdf5; border-left: 3px solid #10b981; padding: 6px 10px; }
.cartes { list-style: none; padding: 0; } .cartes li { display: inline-block; vertical-align: top; width: 290px; margin: 0 8px 8px 0; }
.cartes a { display: block; border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; text-decoration: none; color: #1f2937; } .cartes a:hover { background: #f0f9fb; }
.cartes b { display: block; color: #0f3b47; } .cartes span { font-size: 13px; color: #475569; }
.tutos li { margin: 3px 0; }
.etape { border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px 10px 56px; margin: 10px 0; position: relative; }
.etape > span { position: absolute; left: 12px; top: 10px; width: 30px; height: 30px; line-height: 30px; text-align: center; border-radius: 15px; background: #0f766e; color: #fff; font-weight: bold; }
.suite { font-weight: bold; } .pastille { display: inline-block; width: 14px; height: 14px; border: 1px solid #555; vertical-align: middle; }
.nav { border-top: 1px solid #e2e8f0; margin: 20px 22px 14px; padding-top: 8px; font-size: 13px; }
.nav a { margin-right: 18px; }
`;
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'aide.css'), CSS);
pages.forEach(([f, t], i) => {
  const corps = fs.readFileSync(path.join(SRC, f + '.html'), 'utf8');
  const prec = pages[i - 1], suiv = pages[i + 1];
  const html = `<!DOCTYPE html>
<html lang="fr"><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"><meta http-equiv="X-UA-Compatible" content="IE=edge">
<title>${esc(t)} — Aide de Vecto Plans</title><link rel="stylesheet" href="aide.css"></head>
<body><div class="haut"><a href="index.html">Vecto Plans — Aide</a><span>version ${esc(version)}</span></div>
<div class="page">
${corps.trim()}
</div>
<div class="nav">${prec ? `<a href="${prec[0]}.html">← ${esc(prec[1])}</a>` : ''}<a href="index.html">Sommaire</a>${suiv ? `<a href="${suiv[0]}.html">${esc(suiv[1])} →</a>` : ''}</div>
</body></html>
`;
  fs.writeFileSync(path.join(OUT, f + '.html'), html);
});
// contrôle des liens internes et des images
let erreurs = 0;
for (const [f] of pages) {
  const h = fs.readFileSync(path.join(OUT, f + '.html'), 'utf8');
  for (const m of h.matchAll(/(?:href|src)="([^"#:]+)(#[^"]*)?"/g)) if (!fs.existsSync(path.join(OUT, m[1]))) { console.error(`lien cassé dans ${f}.html : ${m[1]}`); erreurs++; }
}
if (erreurs) process.exit(1);

/* ---------- fichier .chm ---------- */
const ansi = s => Buffer.from(String(s).replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/œ/g, 'oe').replace(/…/g, '...').replace(/[^\x00-\xff]/g, ''), 'latin1');
const B = fs.mkdtempSync(path.join(os.tmpdir(), 'vecto-chm-'));
for (const f of fs.readdirSync(OUT)) if (/\.(html|css)$/.test(f)) fs.copyFileSync(path.join(OUT, f), path.join(B, f));
fs.mkdirSync(path.join(B, 'img'));
const images = fs.readdirSync(path.join(OUT, 'img')).filter(f => /\.(jpg|png)$/.test(f));
for (const f of images) fs.copyFileSync(path.join(OUT, 'img', f), path.join(B, 'img', f));
const obj = (nom, local) => `<LI> <OBJECT type="text/sitemap"><param name="Name" value="${esc(nom)}">${local ? `<param name="Local" value="${local}">` : ''}</OBJECT>\n`;
const ul = L => '<UL>\n' + L.map(([f, t, e]) => obj(t, f ? f + '.html' : (e && e[0][0] + '.html')) + (e ? ul(e) : '')).join('') + '</UL>\n';
fs.writeFileSync(path.join(B, 'VectoPlans.hhc'), ansi(`<!DOCTYPE HTML PUBLIC "-//IETF//DTD HTML//EN">\n<HTML><HEAD></HEAD><BODY>\n<OBJECT type="text/site properties"><param name="Window Styles" value="0x800025"></OBJECT>\n${ul(SOMMAIRE)}</BODY></HTML>\n`));
fs.writeFileSync(path.join(B, 'VectoPlans.hhk'), ansi(`<!DOCTYPE HTML PUBLIC "-//IETF//DTD HTML//EN">\n<HTML><HEAD></HEAD><BODY>\n<UL>\n${Object.keys(INDEX).sort((a, b) => a.localeCompare(b, 'fr')).map(k => obj(k, INDEX[k] + '.html')).join('')}</UL>\n</BODY></HTML>\n`));
fs.writeFileSync(path.join(B, 'VectoPlans.hhp'), ansi(`[OPTIONS]
Compatibility=1.1 or later
Compiled file=VectoPlans.chm
Contents file=VectoPlans.hhc
Index file=VectoPlans.hhk
Default topic=index.html
Default Window=main
Display compile progress=No
Full-text search=Yes
Language=0x40c French (France)
Title=Aide de Vecto Plans ${version}

[WINDOWS]
main="Aide de Vecto Plans ${version}","VectoPlans.hhc","VectoPlans.hhk","index.html","index.html",,,,,0x63520,260,0x104e,[60,40,1260,880],0x0,0x0,,,,,0

[FILES]
${fs.readdirSync(B).filter(f => /\.(html|css)$/.test(f)).concat(images.map(f => 'img\\' + f)).join('\r\n')}
`.replace(/\n/g, '\r\n')));
execFileSync('chmcmd', ['VectoPlans.hhp'], { cwd: B, stdio: ['ignore', 'pipe', 'inherit'] });
const chm = path.join(B, 'VectoPlans.chm');
if (fs.readFileSync(chm).subarray(0, 4).toString('latin1') !== 'ITSF') throw new Error('VectoPlans.chm invalide');
fs.copyFileSync(chm, path.join(OUT, 'VectoPlans.chm'));
console.log(`aide : ${pages.length} pages, ${images.length} images → src/renderer/aide/VectoPlans.chm (${Math.round(fs.statSync(chm).size / 1024)} Ko)`);
