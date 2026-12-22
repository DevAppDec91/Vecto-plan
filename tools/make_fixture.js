/* Génère un plan de locaux PDF synthétique (vectoriel) pour les tests : murs doubles, portes avec battant, texte. */
'use strict';
const fs = require('fs'), path = require('path');
const { PDFDocument, rgb, StandardFonts, pushGraphicsState, popGraphicsState, moveTo, lineTo, appendBezierCurve, stroke, setLineWidth, setStrokingRgbColor, closePath, fill, setFillingRgbColor } = require('pdf-lib');
(async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([842, 595]);   // A4 paysage
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const ops = [];
  const seg = (x1, y1, x2, y2) => ops.push(moveTo(x1, y1), lineTo(x2, y2));
  // mur extérieur (2 lignes) et cloisons, chaque segment émis séparément comme un export DAO
  ops.push(pushGraphicsState(), setLineWidth(1.5), setStrokingRgbColor(0, 0, 0));
  // contour extérieur 100..700 x 100..500
  seg(100, 100, 700, 100); seg(700, 100, 700, 500); seg(700, 500, 100, 500); seg(100, 500, 100, 100);
  // contour intérieur, avec une ouverture de porte d'entrée en bas entre x=385 et x=415
  seg(110, 110, 385, 110); seg(415, 110, 690, 110); seg(690, 110, 690, 490); seg(690, 490, 110, 490); seg(110, 490, 110, 110);
  // cloison verticale x=400 (épaisseur 6) avec une porte entre y=285 et y=315
  seg(397, 110, 397, 285); seg(403, 110, 403, 285); seg(397, 315, 397, 490); seg(403, 315, 403, 490);
  seg(397, 285, 403, 285); seg(397, 315, 403, 315);
  ops.push(stroke(), popGraphicsState());
  // battants de porte (quart de cercle) en trait fin
  ops.push(pushGraphicsState(), setLineWidth(0.4), setStrokingRgbColor(0.2, 0.2, 0.8));
  const k = 0.5523 * 30;
  ops.push(moveTo(415, 110), lineTo(415, 140), appendBezierCurve(415 - k, 140, 385, 110 + k, 385, 110));
  ops.push(moveTo(403, 315), lineTo(433, 315), appendBezierCurve(433, 315 - k, 403 + k, 285, 403, 285));
  ops.push(stroke(), popGraphicsState());
  // hachure (remplissage gris) d'un poteau
  ops.push(pushGraphicsState(), setFillingRgbColor(0.6, 0.6, 0.6), moveTo(600, 300), lineTo(620, 300), lineTo(620, 320), lineTo(600, 320), closePath(), fill(), popGraphicsState());
  // doublons et micro-segments (à supprimer par l'allègement)
  ops.push(pushGraphicsState(), setLineWidth(1.5));
  seg(100, 100, 700, 100); seg(250, 250, 250.05, 250.05);
  ops.push(stroke(), popGraphicsState());
  page.pushOperators(...ops);
  page.drawText('Bureau 1', { x: 200, y: 300, size: 14, font, color: rgb(0, 0, 0) });
  page.drawText('Salle de réunion'.normalize('NFD').replace(/[̀-ͯ]/g, ''), { x: 480, y: 300, size: 14, font, color: rgb(0, 0, 0) });
  const out = path.join(__dirname, '..', 'test', 'fixtures', 'plan_test.pdf');
  fs.writeFileSync(out, await doc.save());
  console.log('écrit', out);
})();

/* plan « scanné » : une image raster sur toute la page */
(async () => {
  const png = fs.readFileSync(path.join(__dirname, '..', 'test', 'fixtures', 'scan.png'));
  const doc = await PDFDocument.create();
  const page = doc.addPage([842, 595]);
  const img = await doc.embedPng(png);
  page.drawImage(img, { x: 0, y: 0, width: 842, height: 595 });
  fs.writeFileSync(path.join(__dirname, '..', 'test', 'fixtures', 'plan_scanne.pdf'), await doc.save());
  console.log('écrit plan_scanne.pdf');
})();

/* plan multipage : 3 pages (niveaux), chacune avec un rectangle de taille différente et son nom */
(async () => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  [['Niveau 0', 400], ['Niveau 1', 500], ['Niveau 2', 600]].forEach(([nom, L]) => {
    const page = doc.addPage([842, 595]);
    page.pushOperators(pushGraphicsState(), setLineWidth(1.5), setStrokingRgbColor(0, 0, 0),
      moveTo(100, 100), lineTo(100 + L, 100), lineTo(100 + L, 450), lineTo(100, 450), closePath(), stroke(), popGraphicsState());
    page.drawText(nom, { x: 200, y: 300, size: 14, font, color: rgb(0, 0, 0) });
  });
  fs.writeFileSync(path.join(__dirname, '..', 'test', 'fixtures', 'plan_multipage.pdf'), await doc.save());
  console.log('écrit plan_multipage.pdf');
})();
