/* Éléments du modèle (« Modele2 ») : chaque calque du modèle a son élément type, repris pour tout ce qu'on y place.
   - calques de points (DeD - radiamètre, Frottis, Mousseline…) : point repéré = repère rond de la couleur du calque, étiquette
     encadrée de la même couleur portant le nom (RG1-1, F1-1, M1-1…) en gras 3,6 mm, flèche rouge vers le repère ; nommage du modèle ;
   - calques de formes (Balise Gamma, Balise aérosol) : ellipse de la couleur, de la taille et de la transparence du modèle ;
   - calques de pictogrammes (APA, CMP, CCE, RPL, Tapis piégeant…) : miniature du calque à la taille du modèle.
   Outil 📍 Point (touche O) : clic = élément du calque choisi ; pour un point, glisser du repère vers l'étiquette pour la placer. */
'use strict';
const ZPoints = {
  /* ---------------------------------------------------------------- modèle des éléments */
  async initialiser() {
    if (!Doc.cfg || !Doc.cfg.modele || Doc.cfg.modele.elements !== undefined) return;
    try {
      const txt = await (await fetch('modeles/Elements.svg')).text();
      const cfg = structuredClone(Doc.cfg);
      await this.installer(cfg, txt, 'Modele2.svg');
      Doc.cfg = await api.setConfig(cfg);
      Panneaux.tout();
    } catch (e) { console.error('Éléments du modèle :', e); }
  },
  unite(src, vb) {
    const w = String(src.getAttribute('width') || ''), m = /^([\d.]+)\s*(mm|cm|in|pt|px)?$/.exec(w.trim());
    if (!m || !vb[2]) return 25.4 / 96;
    const v = +m[1], u = m[2] || 'px';
    const mm = u === 'mm' ? v : u === 'cm' ? v * 10 : u === 'in' ? v * 25.4 : u === 'pt' ? v * 25.4 / 72 : v * 25.4 / 96;
    return mm / vb[2];
  },
  /* analyse : élément type de chaque calque (mm) */
  async analyser(texte) {
    const xml = new DOMParser().parseFromString(texte, 'image/svg+xml');
    const src = xml.documentElement;
    if (!src || src.nodeName.toLowerCase() !== 'svg') throw new Error('Ce fichier n\'est pas un SVG.');
    const vb = (src.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    const u = this.unite(src, vb);
    const hote = document.createElement('div');
    hote.style.cssText = 'position:fixed;left:-20000px;top:0;width:10px;height:10px;overflow:hidden;visibility:hidden';
    const svg = document.importNode(src, true);
    svg.setAttribute('width', vb[2] || 1000); svg.setAttribute('height', vb[3] || 1000);
    hote.appendChild(svg); document.body.appendChild(hote);
    try {
      const ech = el => { const m = el.getCTM(); return m ? Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) * u : u; };
      const st = el => getComputedStyle(el);
      const coul = c => { const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c || ''); return m ? '#' + [m[1], m[2], m[3]].map(v => (+v).toString(16).padStart(2, '0')).join('') : null; };
      const med = L => { const t = L.slice().sort((a, b) => a - b); return t.length ? t[Math.floor(t.length / 2)] : 0; };
      const res = {};
      const couches = [...svg.querySelectorAll('g')].filter(g => g.getAttributeNS(ZModele.INKNS, 'groupmode') === 'layer');
      for (const g of couches) {
        const nom = g.getAttributeNS(ZModele.INKNS, 'label') || g.id, cle = ZModele.norm(nom);
        if (!cle || cle.includes('legende')) continue;
        g.style.display = 'inline';
        const e = res[cle] || (res[cle] = { nom });
        const enf = (x, suf) => [...x.children].find(c => String(c.id || '').endsWith(suf));
        const points = [], formes = [], pictos = [];
        for (const ch of g.children) {
          const t = ch.localName;
          if (t === 'g' && enf(ch, '-marker') && enf(ch, '-cadre')) points.push(ch);
          else if (t === 'ellipse' || t === 'circle') formes.push(ch);
          else if (t === 'g' || t === 'use' || t === 'image' || t === 'path') pictos.push(ch);
        }
        if (points.length) {
          const p = points[0], mk = enf(p, '-marker'), cd = enf(p, '-cadre'), nm = enf(p, '-nom'), fl = enf(p, '-fleche'), pe = enf(p, '-pointe');
          const sm = st(mk), sc = st(cd), sn = nm ? st(nm) : null;
          const pt = { couleur: coul(sc.fill) || coul(sm.fill) || Points.STYLE.couleur, w: cd.width.baseVal.value * ech(cd), h: cd.height.baseVal.value * ech(cd),
            swCadre: parseFloat(sc.strokeWidth) * ech(cd) || 0.26, cadreTrait: coul(sc.stroke) || '#000000',
            r: (mk.localName === 'circle' ? mk.r.baseVal.value : mk.rx.baseVal.value) * ech(mk), swMarker: parseFloat(sm.strokeWidth) * ech(mk) || 0.3, markerTrait: coul(sm.stroke) || '#000000' };
          if (sn) Object.assign(pt, { taille: parseFloat(sn.fontSize) * ech(nm), police: (sn.fontFamily || 'sans-serif').split(',')[0].replace(/['"]/g, '').trim(), gras: +sn.fontWeight >= 600 || sn.fontWeight === 'bold', texteCouleur: coul(sn.fill) || '#000000' });
          if (fl) { const sf = st(fl); Object.assign(pt, { fleche: coul(sf.stroke) || '#ff0000', swFleche: parseFloat(sf.strokeWidth) * ech(fl) || 0.26 }); }
          if (pe) { const b = pe.getBBox(), k = ech(pe), L = Math.hypot(b.width, b.height) * k; if (L > 0.5) Object.assign(pt, { pointeL: Math.round(Math.min(5, Math.max(1, L * 0.8)) * 100) / 100 }); }
          // position habituelle de l'étiquette par rapport au repère (médiane des points du modèle)
          const dx = [], dy = [];
          for (const q of points) {
            const a = enf(q, '-marker'), c = enf(q, '-cadre'), ma = a.getCTM(), mc = c.getCTM();
            const pa = new DOMPoint(a.cx.baseVal.value, a.cy.baseVal.value).matrixTransform(ma);
            const pc = new DOMPoint(c.x.baseVal.value + c.width.baseVal.value / 2, c.y.baseVal.value + c.height.baseVal.value / 2).matrixTransform(mc);
            dx.push((pc.x - pa.x) * u); dy.push((pc.y - pa.y) * u);
          }
          pt.dx = Math.round(med(dx) * 10) / 10; pt.dy = Math.round(med(dy) * 10) / 10;
          if (Math.hypot(pt.dx, pt.dy) < pt.w) { pt.dx = -18; pt.dy = -8; }
          for (const k of Object.keys(pt)) if (typeof pt[k] === 'number') pt[k] = Math.round(pt[k] * 1000) / 1000;
          const noms = points.map(q => q.getAttributeNS(ZModele.INKNS, 'label') || (enf(q, '-nom') || {}).textContent || '');
          Object.assign(e, { type: 'point', motif: Points.motifDe(noms), pt, exemples: noms.slice(0, 3) });
        }
        if (formes.length) {
          const f = formes[0], s = st(f), k = ech(f);
          const rx = (f.localName === 'circle' ? f.r.baseVal.value : f.rx.baseVal.value) * k, ry = (f.localName === 'circle' ? f.r.baseVal.value : f.ry.baseVal.value) * k;
          e.forme = { rx: Math.round(rx * 1000) / 1000, ry: Math.round(ry * 1000) / 1000, fill: coul(s.fill) || '#ff0000', stroke: coul(s.stroke) || 'none', sw: Math.round((parseFloat(s.strokeWidth) || 0) * k * 1000) / 1000, opacity: +s.opacity < 1 ? Math.round(+s.opacity * 1000) / 1000 : 1 };
          if (!e.type) e.type = 'forme';
        }
        if (pictos.length) {
          const L = pictos.map(x => { try { const b = x.getBBox(), k = ech(x); return [b.width * k, b.height * k]; } catch (er) { return [0, 0]; } }).filter(b => b[0] > 0.5);
          if (L.length) { e.picto = { largeur: Math.round(med(L.map(b => b[0])) * 10) / 10, hauteur: Math.round(med(L.map(b => b[1])) * 10) / 10 }; if (!e.type) e.type = 'picto'; }
        }
        if (!e.type) delete res[cle];
      }
      return res;
    } finally { hote.remove(); }
  },
  /* installation : éléments rattachés aux calques de la configuration (même nom), nommage et couleur des calques de points,
     taille des miniatures des calques de pictogrammes */
  async installer(cfg, texte, nomFichier) {
    const el = await this.analyser(texte);
    if (!cfg.modele) cfg.modele = { nom: '', actif: false, calques: [], legende: null };
    cfg.modele.elements = el; cfg.modele.nomElements = nomFichier;
    this.appliquer(cfg);
    return el;
  },
  appliquer(cfg) {
    const el = (cfg.modele && cfg.modele.elements) || {};
    for (const c of cfg.calques) {
      const e = el[ZModele.norm(c.nom)];
      if (!e) { if (c.element) delete c.element; continue; }
      c.element = e;
      if (e.type === 'point') { if (e.motif) { c.motif = e.motif; c.nommage = true; } c.couleur = e.pt.couleur; }
      else if (e.type === 'forme' && e.forme.fill !== 'none') c.couleur = e.forme.fill;
      if (e.picto) for (const m of cfg.miniatures) if (m.groupe === c.id) m.largeur = e.picto.largeur;
    }
  },

  /* ---------------------------------------------------------------- calques et éléments */
  cfgDe(cal) { return cal && (Doc.cfg.calques.find(c => c.id === cal.cfg) || Doc.cfg.calques.find(c => ZModele.norm(c.nom) === ZModele.norm(cal.nom))); },
  elementDe(cal) { const k = this.cfgDe(cal); return (k && k.element) || (Doc.cfg.modele && Doc.cfg.modele.elements && cal && Doc.cfg.modele.elements[ZModele.norm(cal.nom)]) || null; },
  calquesCfg() { return Doc.cfg.calques.filter(c => c.element); },
  miniDe(k) { return k && Doc.cfg.miniatures.find(m => m.groupe === k.id); },
  calqueCible() {
    const a = Doc.calqueActif();
    if (this.elementDe(a)) return a;
    const id = Doc.cfg.outils && Doc.cfg.outils.pointCalque;
    return (id && Doc.calqueParCfg(id)) || null;
  },
  motifDe(cal, e) { return (e && e.motif) || (cal && cal.motif) || ''; },
  prochainNom(cal, e) { const m = this.motifDe(cal, e); return m ? Nommage.prochainNom(m, { calque: cal.nom }, Doc.noms()) : ''; },

  /* ---------------------------------------------------------------- outil 📍 Point */
  init() {
    const choisir = Outils.choisir.bind(Outils);
    Outils.choisir = function (outil) {
      choisir(outil);
      if (outil === 'point') $('#e-aide').textContent = 'Clic : élément du calque (point repéré, balise, pictogramme) · point : glisser du repère vers l\'emplacement de l\'étiquette · double-clic sur un point : nom et commentaire';
    };
    Outils.down_point = (e, p) => this.down(e, p);
    const ctx = Outils.contexte.bind(Outils);
    Outils.contexte = function () {
      ctx();
      if (this.outil !== 'point' || !Doc.d) return;
      const bar = $('#contexte'); bar.insertAdjacentHTML('afterbegin', ZPoints.barre()); ZPoints.lier(bar);
    };
    // sélection : glisser l'étiquette d'un point la déplace seule (le repère reste en place)
    const sel = Outils.down_select.bind(Outils);
    Outils.down_select = function (e, p) {
      const h = e.target.dataset && e.target.dataset.h;
      if (!h && !e.shiftKey && Doc.d) {
        const o = View.objetSous(p[0], p[1]);
        if (o && o.type === 'point' && Doc.modifiable(o) && Points.touche(o, p[0], p[1], 2 / View.z) === 'etiquette') {
          if (!this.sel.has(o.id) || this.sel.size > 1) this.selectionner([o.id]);
          ZPoints.glisserEtiquette(o, p); return;
        }
      }
      sel(e, p);
    };
    const dbl = Outils.dbl.bind(Outils);
    Outils.dbl = function (e) {
      const o = Doc.d && View.objetSous(...this.pos(e));
      if (o && o.type === 'point') { this.selectionner([o.id]); ZPoints.editer(o); return; }
      dbl(e);
    };
    const lib = Outils.libelle.bind(Outils);
    Outils.libelle = o => (o.type === 'point' ? 'Point ' + (o.nom || '') : lib(o));
    const clavier = App.clavier.bind(App);
    App.clavier = function (e) {
      if (!UI.modaleOuverte && !UI.enFocus() && Doc.d && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'o') { Outils.choisir('point'); return; }
      clavier(e);
    };
  },
  barre() {
    const cal = this.calqueCible(), e = this.elementDe(cal), ks = this.calquesCfg(), k = this.cfgDe(cal);
    const typ = { point: '📍', forme: '⬤', picto: '⚑' };
    let info = '';
    if (e && e.type === 'point') info = `<span class="pt-apercu" style="background:${esc(e.pt.couleur)}">${esc(this.prochainNom(cal, e) || '—')}</span> <span class="note">suivant</span>
      <label>Commentaire <input id="cp-txt" value="${esc(Doc.cfg.outils.pointTexte || '')}" style="width:120px" placeholder="facultatif"></label>`;
    else if (e && e.type === 'forme') info = `<span class="pt-forme" style="background:${esc(e.forme.fill)};opacity:${e.forme.opacity}"></span> <span class="note">${UI.nombre(e.forme.rx * 2, 1)} mm</span>`;
    else if (e && e.type === 'picto') { const m = this.miniDe(k); info = m ? `<img src="${esc(m.image)}" style="height:22px;vertical-align:middle"> <span class="note">${UI.nombre(e.picto.largeur, 1)} mm</span>` : '<span class="note">aucun pictogramme pour ce calque</span>'; }
    else info = '<span class="note">Choisissez un calque du modèle</span>';
    return `<span class="titre">Point / élément</span><label>Calque <select id="cp-cal"><option value="">—</option>${ks.map(c => `<option value="${esc(c.id)}" ${k && k.id === c.id ? 'selected' : ''}>${typ[c.element.type] || ''} ${esc(c.nom)}${c.element.motif ? ' (' + esc(c.element.motif.replace('{n}', 'n')) + ')' : ''}</option>`).join('')}</select></label>
      ${info}<button data-cp="harm" title="Appliquer au calque la forme, les couleurs, l'étiquette et le nommage du modèle (éléments existants)" ${e ? '' : 'disabled'}>↻ Harmoniser le calque</button><span class="sep"></span>`;
  },
  lier(bar) {
    const s = $('#cp-cal', bar);
    if (s) s.addEventListener('change', () => {
      Doc.cfg.outils.pointCalque = s.value; Outils.sauverReglages();
      if (s.value) { let c = Doc.calqueParCfg(s.value); if (!c) Doc.tx('Ajouter un calque', () => { c = Doc.ajouterCalqueCfg(s.value); }); if (c) { Doc.d.actif = c.id; Panneaux.calques(); } }
      Outils.contexte();
    });
    const t = $('#cp-txt', bar); if (t) t.addEventListener('change', () => { Doc.cfg.outils.pointTexte = t.value; Outils.sauverReglages(); });
    const h = bar.querySelector('[data-cp=harm]'); if (h) h.addEventListener('click', () => this.harmoniser(this.calqueCible()));
  },
  objetPoint(cal, e, x, y, lx, ly, nom) {
    return { type: 'point', calque: cal.id, x, y, lx, ly, nom: nom || this.prochainNom(cal, e), texte: (Doc.cfg.outils && Doc.cfg.outils.pointTexte) || '', pt: Object.assign({}, e.pt) };
  },
  down(ev, p) {
    const cal = this.calqueCible(), e = this.elementDe(cal);
    if (!cal || !e) { UI.toast('Choisissez dans la barre de l\'outil un calque du modèle (DeD - radiamètre, Frottis, Mousseline, Balise Gamma…).', 'info', 4000); return; }
    if (cal.visible === false || cal.verrou) { UI.toast(`Le calque « ${cal.nom} » est masqué ou verrouillé.`, 'info'); return; }
    if (e.type === 'forme') {
      const f = e.forme; let o;
      Doc.tx('Élément du modèle', () => { o = Doc.ajouter({ type: 'ellipse', calque: cal.id, cx: p[0], cy: p[1], rx: f.rx * MM, ry: f.ry * MM, rot: 0, style: { fill: f.fill, stroke: f.stroke, sw: f.sw * MM, opacity: f.opacity < 1 ? f.opacity : undefined } }); });
      Outils.selectionner([o.id]); return;
    }
    if (e.type === 'picto') {
      const m = this.miniDe(this.cfgDe(cal)); if (!m) { UI.toast('Aucun pictogramme n\'est rattaché à ce calque (onglet Miniatures).', 'info'); return; }
      Outils.insererMini(m.id, p[0], p[1]); return;
    }
    // point : clic = étiquette à la place habituelle du modèle ; glisser = étiquette où l'on relâche
    const x0 = p[0], y0 = p[1];
    const def = [x0 + e.pt.dx * MM, y0 + e.pt.dy * MM];
    const ap = UI.svg('g', { class: 'ap-trace' }, View.apercu);
    let fin = def;
    const dessiner = q => {
      ap.innerHTML = '';
      const o = this.objetPoint(cal, e, x0, y0, q[0], q[1]);
      const el = View.creerEl(Object.assign({ id: '_apercu' }, o)); el.setAttribute('opacity', 0.6); ap.appendChild(el);
    };
    dessiner(def);
    Outils.drag = {
      move: (evt, q) => { if (Math.hypot(q[0] - x0, q[1] - y0) * View.z > 6) { fin = q; dessiner(q); } },
      up: () => {
        ap.remove();
        let o; Doc.tx('Point repéré', () => { o = Doc.ajouter(this.objetPoint(cal, e, x0, y0, fin[0], fin[1]), { nommer: false }); });
        Outils.selectionner([o.id]); Outils.contexte();
        UI.toast(`Point ${o.nom} placé dans « ${cal.nom} »`, 'ok', 1500);
      },
      annuler: () => ap.remove()
    };
  },
  glisserEtiquette(o, p0) {
    let commence = false, l0 = null;
    Outils.drag = {
      move: (ev, p) => {
        const dx = p[0] - p0[0], dy = p[1] - p0[1];
        if (!commence) { if (Math.hypot(dx, dy) * View.z < 3) return; commence = true; Doc.debut('Déplacer l\'étiquette'); Doc.touch(o); l0 = [o.lx, o.ly]; }
        o.lx = l0[0] + dx; o.ly = l0[1] + dy; View.dessiner(o); Outils.overlay();
      },
      up: () => { if (commence) Doc.fin(); Outils.overlay(); },
      annuler: () => { if (commence) Doc.abandon(); }
    };
  },
  async editer(o) {
    const r = await UI.modale({ titre: '📍 Point ' + esc(o.nom || ''), html: `
      <div class="champ"><span>Nom</span><input id="pe-nom" value="${esc(o.nom || '')}"></div>
      <div class="champ"><span>Commentaire</span><input id="pe-txt" value="${esc(o.texte || '')}" placeholder="affiché à côté du repère"></div>
      <div class="champ"><span>Couleur</span><input id="pe-coul" type="color" value="${esc(Points.style(o).couleur)}"></div>`,
    boutons: [{ id: 'non', texte: 'Annuler' }, { id: 'ok', texte: 'Valider', primaire: true, avant: m => { this._v = { nom: $('#pe-nom', m).value.trim(), texte: $('#pe-txt', m).value, couleur: $('#pe-coul', m).value }; } }] });
    if (r !== 'ok') return;
    const v = this._v;
    Doc.tx('Point', () => { Doc.touch(o); o.nom = v.nom; o.texte = v.texte; o.pt = Object.assign({}, o.pt, { couleur: v.couleur }); });
  },
  /* éléments existants du calque remis au modèle : forme, couleurs, étiquette ; repères ronds et pictogrammes d'un calque
     de points convertis en points repérés (nom conservé s'il suit le nommage du modèle) */
  harmoniser(cal) {
    const e = this.elementDe(cal); if (!cal || !e) return;
    const L = Doc.d.objets.filter(o => o.calque === cal.id && !o.origine);
    let n = 0;
    Doc.tx('Harmoniser le calque', () => {
      for (const o of L) {
        if (e.type === 'point') {
          if (o.type === 'point') { Doc.touch(o); o.pt = Object.assign({}, e.pt, { couleur: e.pt.couleur }); n++; continue; }
          if (o.type === 'ellipse' || o.type === 'mini' || (o.type === 'path' && o.path.sub.length === 1 && o.path.sub[0].closed)) {
            const b = View.bbox(o); if (b.w > 30 * MM || b.h > 30 * MM) continue;
            const c = [b.x + b.w / 2, b.y + b.h / 2], m = this.motifDe(cal, e);
            const re = m ? new RegExp('^' + m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace('\\{n\\}', '\\d+') + '$') : null;
            const nom = o.nom && re && re.test(o.nom) ? o.nom : '';
            Doc.supprimer([o.id]);
            Doc.ajouter(this.objetPoint(cal, e, c[0], c[1], c[0] + e.pt.dx * MM, c[1] + e.pt.dy * MM, nom || this.prochainNom(cal, e)), { nommer: false }); n++;
          }
        } else if (e.type === 'forme' && (o.type === 'ellipse' || o.type === 'mini')) {
          const f = e.forme, b = View.bbox(o), c = [b.x + b.w / 2, b.y + b.h / 2];
          Doc.touch(o);
          if (o.type === 'mini') { Doc.supprimer([o.id]); Doc.ajouter({ type: 'ellipse', calque: cal.id, nom: o.nom, cx: c[0], cy: c[1], rx: f.rx * MM, ry: f.ry * MM, rot: 0, style: { fill: f.fill, stroke: f.stroke, sw: f.sw * MM, opacity: f.opacity < 1 ? f.opacity : undefined } }, { nommer: false }); }
          else Object.assign(o, { rx: f.rx * MM, ry: f.ry * MM, style: Object.assign({}, o.style, { fill: f.fill, stroke: f.stroke, sw: f.sw * MM, opacity: f.opacity < 1 ? f.opacity : undefined }) });
          n++;
        } else if (e.type === 'picto' && o.type === 'mini') {
          const w = e.picto.largeur * MM, k = w / (o.w || w), c = [o.x + o.w / 2, o.y + o.h / 2];
          Doc.touch(o); o.w = w; o.h = o.h * k; o.x = c[0] - o.w / 2; o.y = c[1] - o.h / 2; n++;
        }
      }
    });
    UI.toast(`${n} élément(s) du calque « ${cal.nom} » mis au modèle`, n ? 'ok' : 'info', 3000);
    return n;
  }
};
