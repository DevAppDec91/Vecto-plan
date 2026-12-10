/* Tracé d'une image noir et blanc (plan scanné) en chemins vectoriels, hors du fil de l'interface */
/* global ImageTracer */
'use strict';
importScripts('../vendor/imagetracer/imagetracer_v1.2.6.js');
self.onmessage = (e) => {
  try {
    const { imgd, opts } = e.data;
    const td = ImageTracer.imagedataToTracedata(imgd, opts);
    const out = [];
    const layer = td.layers[0] || [];   // couleur 0 de la palette : noir
    for (let p = 0; p < layer.length; p++) {
      if (layer[p].isholepath) continue;
      const s = ImageTracer.svgpathstring(td, 0, p, opts);
      const m = / d="([^"]+)"/.exec(s);
      if (m) out.push(m[1]);
    }
    self.postMessage({ ok: true, paths: out });
  } catch (err) { self.postMessage({ ok: false, erreur: String(err && err.message || err) }); }
};
