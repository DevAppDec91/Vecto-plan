/* Configuration par défaut de Vecto Plans : calques prédéfinis, miniatures, options d'import.
   Partagé entre le processus principal (création de config.json) et l'interface. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Defaults = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const svg = s => 'data:image/svg+xml;base64,' + (typeof btoa === 'function' ? btoa(s) : globalThis.Buffer.from(s).toString('base64'));

  /* Rôles d'import : la vectorisation range automatiquement chaque élément du PDF dans le calque qui porte ce rôle */
  const ROLES = [
    { id: '', nom: '— aucun —' },
    { id: 'murs', nom: 'Murs (traits épais / remplissages foncés)' },
    { id: 'cloisons', nom: 'Cloisons et détails (traits fins)' },
    { id: 'portes', nom: 'Portes (battants en arc)' },
    { id: 'textes', nom: 'Textes du plan' },
    { id: 'hachures', nom: 'Hachures (remplissages clairs)' },
    { id: 'fermetures', nom: 'Fermetures automatiques (portes)' },
    { id: 'fond', nom: 'Fond PDF (image de référence)' },
    { id: 'pieces', nom: 'Pièces (zonage, détection des pièces)' },
    { id: 'ouvertures', nom: 'Ouvertures détectées (porte / fenêtre / baie)' },
    { id: 'equipements', nom: 'Équipements numérotés (balises…)' },
    { id: 'legende', nom: 'Légendes (zonage, équipements)' },
    { id: 'fichier', nom: 'Calque fichier (image, SVG, PDF, DXF)' }
  ];

  /* motif de nommage : {n} numéro, {n:3} numéro sur 3 chiffres, {calque}, {nom} (miniature), {groupe} */
  const CALQUES = [
    { id: 'c_fond', nom: 'Fond PDF', couleur: '#9ca3af', role: 'fond', motif: '', nommage: false, epaisseur: 0, remplissage: 'none', defaut: true },
    { id: 'c_murs', nom: 'Murs', couleur: '#111827', role: 'murs', motif: 'MUR-{n:3}', nommage: true, epaisseur: 1.5, remplissage: 'none', defaut: true },
    { id: 'c_cloisons', nom: 'Cloisons', couleur: '#4b5563', role: 'cloisons', motif: 'CL-{n:3}', nommage: true, epaisseur: 0.5, remplissage: 'none', defaut: true },
    { id: 'c_portes', nom: 'Portes', couleur: '#2563eb', role: 'portes', motif: 'P-{n:3}', nommage: true, epaisseur: 0.5, remplissage: 'none', defaut: true },
    { id: 'c_fermetures', nom: 'Fermetures', couleur: '#dc2626', role: 'fermetures', motif: 'F-{n:3}', nommage: true, epaisseur: 0.8, remplissage: 'none', defaut: true },
    { id: 'c_hachures', nom: 'Hachures', couleur: '#9ca3af', role: 'hachures', motif: 'H-{n:3}', nommage: true, epaisseur: 0, remplissage: '#d1d5db', defaut: true },
    { id: 'c_textes', nom: 'Textes', couleur: '#111827', role: 'textes', motif: 'T-{n:3}', nommage: true, epaisseur: 0, remplissage: '#111827', defaut: true },
    { id: 'c_locaux', nom: 'Locaux', couleur: '#059669', role: '', motif: 'LOC-{n:3}', nommage: true, epaisseur: 1, remplissage: '#a7f3d0', defaut: true },
    { id: 'c_incendie', nom: 'Sécurité incendie', couleur: '#dc2626', role: '', motif: '{nom}-{n:2}', nommage: true, epaisseur: 0.8, remplissage: 'none', defaut: false },
    { id: 'c_evacuation', nom: 'Évacuation', couleur: '#16a34a', role: '', motif: '{nom}-{n:2}', nommage: true, epaisseur: 0.8, remplissage: 'none', defaut: false },
    { id: 'c_electricite', nom: 'Électricité', couleur: '#d97706', role: '', motif: 'EL-{n:3}', nommage: true, epaisseur: 0.8, remplissage: 'none', defaut: false },
    { id: 'c_radioprotection', nom: 'Radioprotection', couleur: '#7c3aed', role: '', motif: 'RP-{n:3}', nommage: true, epaisseur: 0.8, remplissage: 'none', defaut: false },
    { id: 'c_zonage', nom: 'Zonage', couleur: '#f59e0b', role: '', motif: 'Z-{n:2}', nommage: true, epaisseur: 1, remplissage: '#fde68a', defaut: false },
    { id: 'c_pieces', nom: 'Pièces', couleur: '#4a4a4a', role: 'pieces', motif: 'P-{n:3}', nommage: true, epaisseur: 0.8, remplissage: '#bfbfbf', defaut: true },
    { id: 'c_ouvertures', nom: 'Ouvertures', couleur: '#0ea5e9', role: 'ouvertures', motif: 'OUV-{n:3}', nommage: true, epaisseur: 1.2, remplissage: 'none', defaut: false },
    { id: 'c_equipements', nom: 'Équipements RP', couleur: '#dc2626', role: 'equipements', motif: '', nommage: false, epaisseur: 0.8, remplissage: 'none', defaut: true },
    { id: 'c_legende', nom: 'Légende', couleur: '#111827', role: 'legende', motif: '', nommage: false, epaisseur: 0.5, remplissage: 'none', defaut: false },
    // calques présents dans tous les nouveaux plans, avec ou sans modèle (partout)
    { id: 'c_frottis', nom: 'Frottis', couleur: '#65a30d', role: '', motif: 'F1-{n}', nommage: true, epaisseur: 0.8, remplissage: 'none', defaut: true, partout: true },
    { id: 'c_piaff', nom: 'Piaff', couleur: '#7f1d1d', role: '', motif: '', nommage: false, epaisseur: 0.8, remplissage: 'none', defaut: true, partout: true },
    { id: 'c_balise_ccag', nom: 'Balise CCAG', couleur: '#b91c1c', role: '', motif: '', nommage: false, epaisseur: 0.8, remplissage: 'none', defaut: true, partout: true },
    { id: 'c_barboteur', nom: 'Barboteur', couleur: '#ca8a04', role: '', motif: '', nommage: false, epaisseur: 0.8, remplissage: 'none', defaut: true, partout: true },
    { id: 'c_annotations', nom: 'Annotations', couleur: '#0f766e', role: '', motif: 'A-{n:3}', nommage: true, epaisseur: 0.8, remplissage: 'none', defaut: true }
  ];

  const MINIATURES = [
    { id: 'm_extincteur', nom: 'Extincteur', groupe: 'c_incendie', largeur: 8,
      image: svg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect x="1" y="1" width="38" height="38" rx="4" fill="#dc2626"/><rect x="14" y="12" width="12" height="22" rx="4" fill="#fff"/><path d="M17 12v-4h6M23 8l6 3" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round"/></svg>') },
    { id: 'm_ria', nom: 'RIA', groupe: 'c_incendie', largeur: 8,
      image: svg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect x="1" y="1" width="38" height="38" rx="4" fill="#dc2626"/><circle cx="20" cy="20" r="11" fill="none" stroke="#fff" stroke-width="3"/><circle cx="20" cy="20" r="4" fill="#fff"/></svg>') },
    { id: 'm_issue', nom: 'Issue de secours', groupe: 'c_evacuation', largeur: 10,
      image: svg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect x="1" y="1" width="38" height="38" rx="4" fill="#16a34a"/><path d="M8 20h20M20 11l9 9-9 9" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>') },
    { id: 'm_point_rassemblement', nom: 'Point de rassemblement', groupe: 'c_evacuation', largeur: 10,
      image: svg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect x="1" y="1" width="38" height="38" rx="4" fill="#16a34a"/><circle cx="12" cy="13" r="3" fill="#fff"/><circle cx="28" cy="13" r="3" fill="#fff"/><circle cx="12" cy="29" r="3" fill="#fff"/><circle cx="28" cy="29" r="3" fill="#fff"/><path d="M17 18l3 3 3-3M17 24l3-3 3 3" stroke="#fff" stroke-width="2" fill="none"/></svg>') },
    { id: 'm_prise', nom: 'Prise', groupe: 'c_electricite', largeur: 6,
      image: svg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="18" fill="#fff" stroke="#d97706" stroke-width="3"/><circle cx="14" cy="20" r="3" fill="#d97706"/><circle cx="26" cy="20" r="3" fill="#d97706"/></svg>') },
    { id: 'm_tableau', nom: 'Tableau électrique', groupe: 'c_electricite', largeur: 8,
      image: svg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect x="3" y="3" width="34" height="34" fill="#fff" stroke="#d97706" stroke-width="3"/><path d="M22 7l-8 14h8l-4 12 10-16h-8z" fill="#d97706"/></svg>') },
    { id: 'm_balise', nom: 'Balise', groupe: 'c_radioprotection', largeur: 7,
      image: svg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="18" fill="#fde047" stroke="#7c3aed" stroke-width="3"/><circle cx="20" cy="20" r="3.5" fill="#111"/><path d="M20 16 L14 6 A16 16 0 0 1 26 6 Z M23.5 22 L35 22 A16 16 0 0 1 29 33 Z M16.5 22 L11 33 A16 16 0 0 1 5 22 Z" fill="#111"/></svg>') },
    { id: 'm_point_mesure', nom: 'Point de mesure', groupe: 'c_radioprotection', largeur: 5,
      image: svg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="17" fill="#ede9fe" stroke="#7c3aed" stroke-width="3"/><path d="M20 8v24M8 20h24" stroke="#7c3aed" stroke-width="3"/></svg>') }
  ];

  const IMPORT = { multiPages: 'horiz', redresser: true, appliquerModele: true,
    mode: 'auto',              // auto | vecteur | image
    echelle: 100,              // échelle du plan 1:N (sert aux tolérances exprimées en mètres réels)
    calquesAuto: true,         // ranger dans les calques selon les rôles
    fondPdf: false,            // garder l'image du PDF en fond (calque Fond PDF, verrouillé)
    textes: true,              // importer les textes du plan
    fermeture: true,           // fermeture automatique des ouvertures (portes)
    largeurPorte: 1.4,         // m (réel) : ouverture maximale fermée automatiquement
    alignement: true,          // ne fermer que les ouvertures dans le prolongement des murs
    allegement: true,          // alléger en fin d'import
    precision: 2,              // décimales conservées
    microSegment: 0.3,         // pt : segments plus courts supprimés
    toleranceSimplif: 0.15,    // pt : simplification des polylignes
    regrouper: false,          // false : toutes les formes séparées dès l'import (un objet par tracé) ; true : un chemin par calque et par style
    nommerImport: true,        // nommer les formes importées selon le motif de leur calque
    seuilImage: 160,           // tracé d'image : seuil noir/blanc (0-255)
    resolutionImage: 3         // tracé d'image : facteur de rendu de la page
  };

  /* détection des pièces (portage de la segmentation de PDF Room Vectorizer ; distances en points du plan) */
  const DETECTION = { resolution: 3, fermeture: 4, surfaceMin: 3, epsilon: 0.6, porteMax: 1.2, ouvertures: true, fermerOuvertures: true, ocr: true, rigueur: 60, remplacer: true, epaissir: 0, seuilBiais: 0 };

  /* palette du pot de peinture et du crayon (personnalisable dans la configuration) */
  const PALETTE = ['#111827', '#ffffff', '#9ca3af', '#dc2626', '#f97316', '#f59e0b', '#fde047', '#84cc16', '#16a34a', '#059669',
    '#a7f3d0', '#0ea5e9', '#2563eb', '#bfdbfe', '#7c3aed', '#ddd6fe', '#db2777', '#fbcfe8', '#92400e', '#fef3c7'];
  /* couleurs usuelles du zonage radioprotection (bleu, vert, jaune, orange, rouge, gris), identiques aux fiches Word et à la légende du PDF */
  const COULEURS_RP = [
    { code: 'ZS', nom: 'Bleu — zone surveillée', couleur: '#0070C0' },
    { code: 'ZCV', nom: 'Vert — zone contrôlée verte', couleur: '#00B050' },
    { code: 'ZCJ', nom: 'Jaune — zone contrôlée jaune', couleur: '#FFFF00' },
    { code: 'ZCO', nom: 'Orange — zone contrôlée orange', couleur: '#ED7D31' },
    { code: 'ZCR', nom: 'Rouge — zone contrôlée rouge', couleur: '#C00000' },
    { code: 'ZND', nom: 'Gris — zone non délimitée (hors zone réglementée)', couleur: '#A6A6A6' }];
  const OUTILS = { couleur: '#a7f3d0', opacite: 0.6, contour: false, crayonTaille: 1, crayonFinesse: 3, crayonOpacite: 1, crayonCouleur: '#2563eb', crayonFermer: true,
    gommeTaille: 16, gommeMode: 'couper', gommeCalqueActif: true };
  /* motif de nommage proposé pour un calque qui n'en a pas : 3 premières lettres du nom */
  function motifPour(nom) {
    const p = String(nom || 'OBJ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase() || 'OBJ';
    return p + '-{n:3}';
  }
  /* mise à niveau d'une configuration enregistrée par une version précédente */
  const VERSION_CONFIG = 4;
  function migrer(c) {
    const v = +c.versionConfig || 1;
    if (v < 2) {
      for (const k of c.calques || []) {
        if (k.role === 'fond') continue;
        const d = CALQUES.find(x => x.id === k.id);
        if (!k.motif) k.motif = d && d.motif ? d.motif : motifPour(k.nom);
        k.nommage = true;
      }
      c.import = Object.assign({}, IMPORT, c.import || {}, { allegement: true, regrouper: false });
      if (!Array.isArray(c.palette) || !c.palette.length) c.palette = PALETTE.slice();
      c.outils = Object.assign({}, OUTILS, c.outils || {});
    }
    if (v < 3 && Array.isArray(c.calques)) {
      // V2.0 : calques du zonage (pièces, ouvertures, équipements, légende), insérés avant « Annotations »
      for (const id of ['c_pieces', 'c_ouvertures', 'c_equipements', 'c_legende']) {
        if (c.calques.some(k => k.id === id || (k.role && k.role === (CALQUES.find(x => x.id === id) || {}).role))) continue;
        const d = JSON.parse(JSON.stringify(CALQUES.find(x => x.id === id)));
        const i = c.calques.findIndex(k => k.id === 'c_annotations');
        if (i >= 0) c.calques.splice(i, 0, d); else c.calques.push(d);
      }
    }
    if (v < 4 && Array.isArray(c.calques)) {
      // V2.5.2 : calques Frottis, Piaff, Balise CCAG, Barboteur dans tous les nouveaux plans
      const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
      for (const d of CALQUES.filter(k => k.partout)) {
        const ex = c.calques.find(k => k.id === d.id || norm(k.nom) === norm(d.nom));
        if (ex) { ex.defaut = true; ex.partout = true; continue; }
        const i = c.calques.findIndex(k => k.id === 'c_annotations');
        const n = JSON.parse(JSON.stringify(d));
        if (i >= 0) c.calques.splice(i, 0, n); else c.calques.push(n);
      }
    }
    if (!Array.isArray(c.palette)) c.palette = PALETTE.slice();
    c.outils = Object.assign({}, OUTILS, c.outils || {});
    c.detection = Object.assign({}, DETECTION, c.detection || {});
    c.versionConfig = VERSION_CONFIG;
    return c;
  }

  return {
    ROLES, CALQUES, MINIATURES, IMPORT, DETECTION, PALETTE, COULEURS_RP, OUTILS, VERSION_CONFIG, migrer, motifPour,
    config() {
      return { nommageAuto: true, calques: JSON.parse(JSON.stringify(CALQUES)), miniatures: JSON.parse(JSON.stringify(MINIATURES)),
        import: Object.assign({}, IMPORT), detection: Object.assign({}, DETECTION), majSource: 'github', majDossier: '', majAuto: true, unite: 'mm',
        palette: PALETTE.slice(), outils: Object.assign({}, OUTILS), versionConfig: VERSION_CONFIG };
    }
  };
});
