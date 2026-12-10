/* Document courant : calques, objets, miniatures utilisées ; historique (annuler / rétablir) ; nommage automatique */
'use strict';
const Doc = {
  d: null,
  fichier: null,          // { chemin, nom }
  modifie: false,
  cfg: null,              // configuration (calques et miniatures disponibles, options)
  undo: [], redo: [],
  cur: null,              // transaction en cours
  ecouteurs: [],

  on(fn) { this.ecouteurs.push(fn); },
  emit(ev) { for (const f of this.ecouteurs) { try { f(ev); } catch (e) { console.error(e); } } },
  uid(p = 'o') { return Vectorize.uid(p); },
  clone(o) { return structuredClone(o); },

  /* ---------- création ---------- */
  vierge({ largeur = 1190.55, hauteur = 841.89, nom = 'Nouveau plan', echelle } = {}) {
    const d = { largeur, hauteur, nom, echelle: echelle || (this.cfg && this.cfg.import.echelle) || 100, source: '', calques: [], objets: [], minis: {}, compteurs: {}, actif: null };
    for (const c of (this.cfg ? this.cfg.calques : Defaults.CALQUES)) if (c.defaut) d.calques.push(this.calqueDepuisCfg(c));
    if (!d.calques.length) d.calques.push({ id: this.uid('l'), nom: 'Calque 1', couleur: '#374151', visible: true, verrou: false, motif: '', nommage: false, role: '' });
    const pref = d.calques.find(c => c.cfg === 'c_locaux') || d.calques[d.calques.length - 1];
    d.actif = pref.id;
    return d;
  },
  calqueDepuisCfg(c) {
    return { id: this.uid('l'), cfg: c.id, nom: c.nom, couleur: c.couleur, role: c.role || '', motif: c.motif || '', nommage: !!c.nommage,
      epaisseur: c.epaisseur, remplissage: c.remplissage, visible: true, verrou: c.role === 'fond' };
  },
  charger(d, fichier = null) {
    this.d = d; this.fichier = fichier; this.modifie = false; this.undo = []; this.redo = [];
    if (!d.actif || !d.calques.find(c => c.id === d.actif)) d.actif = (d.calques[d.calques.length - 1] || {}).id;
    // rattache les calques relus à la configuration par leur nom quand l'identifiant manque
    for (const c of d.calques) if (!c.cfg && this.cfg) { const k = this.cfg.calques.find(x => x.nom === c.nom); if (k) { c.cfg = k.id; if (!c.role) c.role = k.role || ''; } }
    this.emit({ type: 'charge' });
  },

  /* ---------- accès ---------- */
  calque(id) { return this.d && this.d.calques.find(c => c.id === id); },
  calqueActif() { return this.calque(this.d.actif); },
  calqueParRole(role) { return this.d.calques.find(c => c.role === role); },
  calqueParCfg(cfgId) { return this.d.calques.find(c => c.cfg === cfgId); },
  objet(id) { return this.d && this.d.objets.find(o => o.id === id); },
  noms() { return this.d.objets.map(o => o.nom).filter(Boolean); },
  modifiable(o) { const c = this.calque(o.calque); return c && c.visible !== false && !c.verrou; },

  /* ---------- transactions et historique ---------- */
  /* transaction : debut() … fin() (utilisé tel quel pour les glisser-déposer) ou tx(label, fn) */
  debut(label) {
    if (this.cur) return false;
    const d = this.d;
    this.cur = { label, avant: new Map(), ordreAvant: d.objets.map(o => o.id), calquesAvant: this.clone(d.calques), minisAvant: Object.assign({}, d.minis), actifAvant: d.actif, meta: { largeur: d.largeur, hauteur: d.hauteur, echelle: d.echelle, nom: d.nom } };
    return true;
  },
  fin() {
    const t = this.cur, d = this.d; if (!t) return;
    this.cur = null;
    const ids = new Set(d.objets.map(o => o.id));
    for (const id of ids) if (!t.ordreAvant.includes(id) && !t.avant.has(id)) t.avant.set(id, null);
    t.apres = new Map();
    for (const id of t.avant.keys()) { const o = this.objet(id); t.apres.set(id, o ? this.clone(o) : null); }
    t.ordreApres = d.objets.map(o => o.id); t.calquesApres = this.clone(d.calques); t.minisApres = Object.assign({}, d.minis); t.actifApres = d.actif;
    t.metaApres = { largeur: d.largeur, hauteur: d.hauteur, echelle: d.echelle, nom: d.nom };
    const calquesChanges = JSON.stringify(t.calquesAvant) !== JSON.stringify(t.calquesApres);
    const ordreChange = t.ordreAvant.join() !== t.ordreApres.join();
    // objets « touchés » mais identiques : ignorés
    for (const [id, a] of [...t.avant]) { const b = t.apres.get(id); if (a && b && JSON.stringify(a) === JSON.stringify(b)) { t.avant.delete(id); t.apres.delete(id); } }
    const rien = !t.avant.size && !calquesChanges && !ordreChange && JSON.stringify(t.meta) === JSON.stringify(t.metaApres) && Object.keys(t.minisAvant).join() === Object.keys(t.minisApres).join();
    if (rien) { this.emit({ type: 'modif', ids: [], calques: false }); return; }
    this.undo.push(t); if (this.undo.length > 80) this.undo.shift();
    this.redo = []; this.modifie = true; this.version = (this.version || 0) + 1;
    this.emit({ type: 'modif', ids: [...t.avant.keys()], calques: calquesChanges || ordreChange, ordre: ordreChange });
  },
  /* abandon d'une transaction (Échap pendant un glisser) : remet les objets touchés dans leur état initial */
  abandon() {
    const t = this.cur; if (!t) return; this.cur = null;
    const ids = [...t.avant.keys()];
    for (const [id, o] of t.avant) { const i = this.d.objets.findIndex(x => x.id === id); if (o && i >= 0) this.d.objets[i] = this.clone(o); }
    this.emit({ type: 'modif', ids, calques: false });
  },
  tx(label, fn) {
    if (this.cur) return fn();   // transaction imbriquée : intégrée à la courante
    this.debut(label);
    let res;
    try { res = fn(); } finally { this.fin(); }
    return res;
  },
  /* à appeler avant de modifier un objet existant */
  touch(o) { if (this.cur && o && !this.cur.avant.has(o.id)) this.cur.avant.set(o.id, this.clone(o)); },
  appliquer(t, sens) {
    const d = this.d, etat = sens === 'avant' ? t.avant : t.apres, ordre = sens === 'avant' ? t.ordreAvant : t.ordreApres;
    const map = new Map(d.objets.map(o => [o.id, o]));
    for (const [id, o] of etat) { if (o) map.set(id, this.clone(o)); else map.delete(id); }
    d.objets = ordre.map(id => map.get(id)).filter(Boolean);
    d.calques = this.clone(sens === 'avant' ? t.calquesAvant : t.calquesApres);
    d.minis = Object.assign({}, sens === 'avant' ? t.minisAvant : t.minisApres);
    d.actif = sens === 'avant' ? t.actifAvant : t.actifApres;
    Object.assign(d, sens === 'avant' ? t.meta : t.metaApres);
    this.modifie = true; this.version = (this.version || 0) + 1;
    this.emit({ type: 'modif', ids: [...t.avant.keys()], calques: true, ordre: true, histo: true });
  },
  annuler() { const t = this.undo.pop(); if (!t) return false; this.appliquer(t, 'avant'); this.redo.push(t); return t.label; },
  retablir() { const t = this.redo.pop(); if (!t) return false; this.appliquer(t, 'apres'); this.undo.push(t); return t.label; },

  /* ---------- objets ---------- */
  ajouter(o, { nommer = true } = {}) {
    o.id = o.id || this.uid();
    o.calque = o.calque || this.d.actif;
    o.cree = o.cree || new Date().toISOString();
    if (nommer && !o.nom) this.nommerAuto(o);
    this.d.objets.push(o);
    if (this.cur) this.cur.avant.set(o.id, null);
    return o;
  },
  supprimer(ids) {
    const set = new Set(ids);
    for (const o of this.d.objets) if (set.has(o.id)) this.touch(o);
    this.d.objets = this.d.objets.filter(o => !set.has(o.id));
  },
  /* nommage automatique selon le calque (et la miniature) si la coche est active */
  nommerAuto(o) {
    if (!this.cfg || !this.cfg.nommageAuto || o.type === 'text' || o.type === 'image') return;
    if (o.nom) return;
    const c = this.calque(o.calque); if (!c || !c.nommage) return;
    let motif = c.motif;
    const mi = o.type === 'mini' ? this.d.minis[o.mini] : null;
    if (mi && mi.motif) motif = mi.motif;
    if (!motif) motif = mi ? '{nom}-{n:2}' : '';
    if (!motif) return;
    const ctx = { calque: c.nom, groupe: c.nom, nom: mi ? mi.nom : '' };
    // dans une transaction, l'analyse des noms existants est faite une seule fois par motif (import de milliers de formes)
    if (this.cur) {
      const cache = this.cur.noms || (this.cur.noms = new Map()), k = Nommage.remplir(motif, ctx);
      let a = cache.get(k); if (!a) { a = Nommage.analyse(motif, ctx, this.noms()); cache.set(k, a); }
      o.nom = Nommage.suivant(a);
    } else o.nom = Nommage.prochainNom(motif, ctx, this.noms());
    o.auto = true;
  },
  /* déplace des objets au premier plan / à l'arrière dans leur calque */
  ordre(ids, sens) {
    const set = new Set(ids), L = this.d.objets;
    if (sens === 'haut') this.d.objets = L.filter(o => !set.has(o.id)).concat(L.filter(o => set.has(o.id)));
    else if (sens === 'bas') this.d.objets = L.filter(o => set.has(o.id)).concat(L.filter(o => !set.has(o.id)));
  },

  /* ---------- calques ---------- */
  ajouterCalqueCfg(cfgId) {
    const c = this.cfg.calques.find(x => x.id === cfgId); if (!c) return null;
    const exist = this.calqueParCfg(cfgId); if (exist) return exist;
    const nc = this.calqueDepuisCfg(c);
    this.d.calques.push(nc);
    return nc;
  },
  /* calque correspondant à un rôle d'import (créé d'après la configuration si besoin) */
  calquePourRole(role) {
    let c = this.calqueParRole(role); if (c) return c;
    const k = this.cfg.calques.find(x => x.role === role);
    if (k) { c = this.calqueDepuisCfg(k); const ordre = this.cfg.calques.map(x => x.id); const pos = ordre.indexOf(k.id);
      // insertion à la place prévue par l'ordre de la configuration
      let i = this.d.calques.findIndex(x => x.cfg && ordre.indexOf(x.cfg) > pos); if (i < 0) i = this.d.calques.length;
      this.d.calques.splice(i, 0, c); return c; }
    return null;
  },
  styleCalque(c, type) {
    const sw = c.epaisseur !== undefined ? +c.epaisseur : 1;
    const fill = type === 'path' ? 'none' : (c.remplissage && c.remplissage !== 'none' ? c.remplissage : 'none');
    return { stroke: c.couleur || '#111827', fill, sw: sw || 0.8, fillOpacity: fill !== 'none' ? 0.45 : undefined };
  }
};
