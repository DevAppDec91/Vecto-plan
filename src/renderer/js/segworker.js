/* Worker de détection des pièces : segmentation de l'image du plan hors du fil de l'interface */
'use strict';
/* global Segmentation */
importScripts('../shared/segmentation.js');
self.onmessage = (e) => {
  const { gray, w, h, p } = e.data;
  try {
    const r = Segmentation.analyser(gray, w, h, p);
    self.postMessage({ ok: true, pieces: r.pieces, ouvertures: r.ouvertures, seuil: r.seuil });
  } catch (err) { self.postMessage({ ok: false, erreur: err.message }); }
};
