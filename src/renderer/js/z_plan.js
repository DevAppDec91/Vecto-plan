/* Plan ↔ zonage : pièces (calque Pièces, étiquettes), équipements numérotés (balises…, coefficients), hachures,
   calibrage de l'échelle, légendes, enregistrement / ouverture des plans de la base partagée, couleurs de zonage. */
'use strict';
const ZPlan = {
  typesSymboles: null, typeChoisi: null, icones: {}, mesure: null,

  init() {
    this.patcherVue(); this.patcherOutils(); this.patcherPanneaux();
    $('#b-base-plan').addEventListener('click', () => this.menuBase());
    $$('#panneau .onglets button').forEach(b => b.addEventListener('click', () => { if (b.dataset.onglet === 'equip') this.panneauEquip(); if (b.dataset.onglet === 'pieces') this.panneauPieces(); }));
    const tout = View.toutRedessiner.bind(View);
    View.toutRedessiner = function () { tout(); if (ZPlan.grilleOn) ZPlan.grille(true); };
    Doc.on(ev => { if (ev.type === 'charge') { this.panneauPieces(); this.panneauEquip(); } else if (!this._tp) this._tp = setTimeout(() => { this._tp = null; if ($('#o-pieces').classList.contains('actif')) this.panneauPieces(); if ($('#o-equip').classList.contains('actif')) this.panneauEquip(); }, 300); });
    this.panneauPieces(); this.panneauEquip();
  },

  /* ---------------------------------------------------------------- affichage : étiquettes, repères, hachures */
  patcherVue() {
    const creer = View.creerEl.bind(View);
    View.creerEl = function (o) {
      let e = creer(o);
      if (o.type === 'image' && o.rot) e.setAttribute('transform', `rotate(${o.rot} ${o.x + o.w / 2} ${o.y + o.h / 2})`);
      if (o.style && o.style.hachure && ['path', 'rect', 'ellipse'].includes(o.type)) {
        const id = 'vh_' + String(o.id).replace(/[^\w-]/g, '_');
        const ex = this.defs.querySelector('#' + id); if (ex) ex.remove();
        this.defs.insertAdjacentHTML('beforeend', SvgIO.hachureSvg(id, o.style.hachure));
        e.setAttribute('fill', `url(#${id})`);
      }
      const etiq = o.piece && o.piece.libelle && o.piece.afficher !== false;
      if (etiq || o.sym) {
        const g = UI.svg('g'); g.appendChild(e); delete e.dataset.id;
        if (etiq) {
          const c = SvgIO.centreDe(o);
          if (c) { const t = UI.svg('text', { x: c[0], y: c[1], class: 'etiquette-piece', 'font-size': o.piece.taille || 8 }, g); t.textContent = o.piece.libelle; }
        }
        if (o.sym) {
          // étiquette toujours horizontale, sous l'équipement même tourné
          const fs = Math.max(3, o.h * 0.42), a = (o.rot || 0) * Math.PI / 180, hb = Math.abs(o.w * Math.sin(a)) + Math.abs(o.h * Math.cos(a));
          const t = UI.svg('text', { x: o.x + o.w / 2, y: o.y + o.h / 2 + hb / 2 + fs, class: 'etiquette-piece', 'font-size': fs, 'font-weight': 'bold' }, g);
          t.textContent = ZPlan.etiquette(o);
        }
        g.dataset.id = o.id;
        e = g;
      }
      return e;
    };
  },
  patcherOutils() {
    const lib = Outils.libelle.bind(Outils);
    Outils.libelle = o => (o.piece ? 'Pièce ' + (o.piece.libelle || '(sans numéro)') : o.sym ? 'Équipement ' + (o.sym.repere || '') : o.ouverture ? 'Ouverture (' + o.ouverture.type + ')' : lib(o));
    const ctx = Outils.contexte.bind(Outils);
    Outils.contexte = function () {
      ctx();
      const barre = $('#contexte');
      if (barre && Doc.d) {
        barre.insertAdjacentHTML('beforeend', `<label title="Grille de repérage (1 m réel, 5 m renforcé)"><input type="checkbox" id="cz-grille" ${ZPlan.grilleOn ? 'checked' : ''}> # Grille</label>`);
        $('#cz-grille', barre).addEventListener('change', e => ZPlan.grille(e.target.checked));
      }
      if (Doc.d && ['select', 'symbole'].includes(this.outil)) ZPlan.barreRotation(barre);
      if (!['symbole', 'piece', 'mesure', 'hachure'].includes(this.outil)) return;
      const bar = $('#contexte'), h = ZPlan.contexteOutil();
      bar.insertAdjacentHTML('afterbegin', h);
      ZPlan.lierContexte(bar);
    };
    const choisir = Outils.choisir.bind(Outils);
    Outils.choisir = function (outil) {
      if (outil !== 'mesure') { ZPlan.mesure = null; if (View.apercu) View.apercu.textContent = ''; }
      choisir(outil);
      const aides = { symbole: 'Clic : placer l\'équipement choisi (numéro suivant) · double-clic sur un équipement : détails et coefficients',
        piece: 'Clic dans une zone fermée par les murs : créer la pièce · clic sur une forme fermée : la déclarer pièce',
        mesure: 'Clic sur le début puis sur la fin d\'une cote connue : l\'échelle du plan est recalculée',
        hachure: 'Clic dans une zone fermée : zone hachurée à 2 couleurs (bandes de même largeur et inclinaison) · clic sur une forme remplie : la hachurer' };
      if (aides[outil]) $('#e-aide').textContent = aides[outil];
      if (outil === 'symbole') { Panneaux.onglet('equip'); ZPlan.panneauEquip(); }
      if (outil === 'piece') { Panneaux.onglet('pieces'); ZPlan.panneauPieces(); }
    };
    // outil Équipement : clic sur un équipement posé = le sélectionner (déplacer, tourner avec la poignée ronde) ; ailleurs = en poser un
    Outils.down_symbole = (e, p) => {
      const h = e.target.dataset && e.target.dataset.h, sel = Outils.objets().filter(o => Doc.modifiable(o));
      if (h && sel.length) { Outils.debutTransfo(h, p, sel, e); return; }
      const o = View.objetSous(p[0], p[1]);
      if (o && o.sym) { if (!Outils.sel.has(o.id)) Outils.selectionner([o.id]); Outils.debutDeplacement(p, e); return; }
      this.placerSymbole(p[0], p[1]);
    };
    Outils.down_piece = (e, p) => this.creerPiece(e, p);
    Outils.down_mesure = (e, p) => this.clicMesure(p);
    Outils.down_hachure = (e, p) => this.zoneHachuree(e, p);
    // double-clic sur un équipement : fiche de l'équipement
    const dbl = Outils.dbl.bind(Outils);
    Outils.dbl = function (e) {
      const o = Doc.d && View.objetSous(...this.pos(e));
      if (o && o.sym) { this.selectionner([o.id]); ZPlan.editerSymbole(o); return; }
      dbl(e);
    };
    View.svg.addEventListener('pointermove', e => { if (Outils.outil === 'mesure' && this.mesure) this.apercuMesure(View.versDoc(e.clientX, e.clientY)); });
    const clavier = App.clavier.bind(App);
    App.clavier = function (e) {
      if (!UI.modaleOuverte && !UI.enFocus() && Doc.d && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const k = { q: 'symbole', k: 'piece', l: 'mesure', z: 'hachure' }[e.key.toLowerCase()];
        if (k) { Outils.choisir(k); return; }
      }
      clavier(e);
    };
  },
  contexteOutil() {
    if (Outils.outil === 'symbole') {
      const t = this.typeCourant();
      return `<span class="titre">Équipement</span>${t ? `${this.iconeHtml(t, 22)} <b>${esc(t.label)}</b> <span class="note">prochain repère ${esc(this.repere(t, this.prochainNumero()))}</span>` : '<span class="note">Choisissez un type dans l\'onglet Équipements.</span>'}
        <label>Taille <input id="cz-st" type="number" min="2" step="0.5" value="${this.tailleSym()}"> mm</label><span class="sep"></span>`;
    }
    if (Outils.outil === 'piece') return '<span class="titre">Pièce</span><button data-z="detect" title="Détection automatique de toutes les pièces du plan">⚡ Détecter toutes les pièces</button><button data-z="conv" title="Déclarer pièces les formes fermées sélectionnées">⬠ Sélection → pièces</button><span class="sep"></span>';
    if (Outils.outil === 'hachure') {
      const h = this.reglageHachure();
      return `<span class="titre">Zone hachurée</span><label>Couleur 1 <input id="cz-h1" type="color" value="${h.c1}"></label><label>Couleur 2 <input id="cz-h2" type="color" value="${h.c2}"></label>${Outils.pastillesRP('', 'clic : couleur 1 · clic droit : couleur 2')}
        <label>Largeur des bandes <input id="cz-hl" type="number" min="0.5" step="0.5" value="${UI.nombre(h.ecart / MM, 1).replace(',', '.')}" style="width:60px"> mm</label>
        <label>Inclinaison <input id="cz-ha" type="number" min="-90" max="90" step="5" value="${h.angle}" style="width:60px"> °</label>
        <svg width="54" height="22" style="border:1px solid var(--bord);border-radius:4px;vertical-align:middle"><defs>${SvgIO.hachureSvg('cz-hap', Object.assign({}, h, { ecart: 4 }))}</defs><rect width="54" height="22" fill="url(#cz-hap)"/></svg>
        <button data-z="hsel" title="Appliquer ces hachures aux formes sélectionnées">▨ Sélection</button><span class="sep"></span>`;
    }
    if (Outils.outil === 'mesure') return `<span class="titre">Calibrage</span><span class="note">Échelle actuelle 1 : ${Doc.d ? Doc.d.echelle : ''}${Doc.d && Doc.d.calibrage ? ` (cote de ${UI.nombre(Doc.d.calibrage.cm / 100, 2)} m)` : ''}</span><span class="sep"></span>`;
    return '';
  },
  lierContexte(bar) {
    const st = $('#cz-st', bar); if (st) st.addEventListener('change', () => { Doc.cfg.outils.tailleSymbole = Math.max(2, +st.value || 7); Outils.sauverReglages(); });
    $$('[data-z]', bar).forEach(b => b.addEventListener('click', () => {
      if (b.dataset.z === 'detect') ZDetect.lancer();
      else if (b.dataset.z === 'hsel') {
        const h = this.reglageHachure(), objs = Outils.objets().filter(o => ['path', 'rect', 'ellipse'].includes(o.type) && Doc.modifiable(o));
        if (!objs.length) { UI.toast('Sélectionnez des formes à hachurer.', 'info'); return; }
        Doc.tx('Hachures', () => objs.forEach(o => { Doc.touch(o); o.style = Object.assign({}, o.style, { hachure: h, fill: h.c2 }); }));
      } else this.convertirEnPieces();
    }));
    $$('.pastille-rp', bar).forEach(b => {
      b.addEventListener('click', () => { this.sauverReglageHachure({ c1: b.dataset.rp }); Outils.contexte(); });
      b.addEventListener('contextmenu', e => { e.preventDefault(); this.sauverReglageHachure({ c2: b.dataset.rp }); Outils.contexte(); });
    });
    const hv = { 'cz-h1': 'c1', 'cz-h2': 'c2', 'cz-hl': 'largeur', 'cz-ha': 'angle' };
    for (const [id, k] of Object.entries(hv)) { const i = $('#' + id, bar); if (i) i.addEventListener('change', () => { this.sauverReglageHachure({ [k]: i.type === 'color' ? i.value : (+i.value || 0) }); Outils.contexte(); }); }
  },

  /* ---------------------------------------------------------------- équipements (symboles numérotés) */
  tailleSym() { return (Doc.cfg.outils && Doc.cfg.outils.tailleSymbole) || 7; },
  async types() {
    if (this.typesSymboles) return this.typesSymboles;
    const t = await ZB.run('symbolTypes');
    this.typesSymboles = t || [];
    let change = false;
    for (const x of this.typesSymboles) {
      if (!this.icones[x.code]) this.icones[x.code] = x.icon_file ? (await ZB.run('symbolIcon', x.icon_file)) || this.disque(x) : this.disque(x);
      const m = Doc.d && Doc.d.minis['sym_' + x.code];
      if (m && m.image !== this.icones[x.code]) { m.image = this.icones[x.code]; m.nom = x.label; change = true; }
    }
    if (change) View.toutRedessiner();
    return this.typesSymboles;
  },
  disque(t) {
    const c = /^#[0-9a-f]{6}$/i.test(t.color || '') ? t.color : '#dc2626', txt = esc((t.prefix || '').slice(0, 4));
    const s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="18" fill="${c}" stroke="#111" stroke-width="1.5"/><text x="20" y="25" font-family="Arial" font-weight="bold" font-size="${txt.length > 2 ? 11 : 14}" text-anchor="middle" fill="#fff">${txt}</text></svg>`;
    return 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(s)));
  },
  iconeHtml(t, px = 34) { return `<img src="${esc(this.icones[t.code] || this.disque(t))}" style="width:${px}px;height:${px}px;object-fit:contain;vertical-align:middle">`; },
  typeCourant() { return (this.typesSymboles || []).find(t => t.code === this.typeChoisi) || null; },
  repere(t, n) { const pre = (t && t.prefix) || ''; const s = String(parseInt(n, 10) || 0).padStart(2, '0'); return pre ? `${pre}-${s}` : s; },
  symboles() { return Doc.d ? Doc.d.objets.filter(o => o.sym) : []; },
  /* étiquette d'un équipement = son nom dans le calque (renommer l'un renomme l'autre) */
  etiquette(o) { return o.nom || (o.sym && (o.sym.repere || String(o.sym.numero || ''))) || ''; },
  /* calque d'un type d'équipement : calque du modèle du même nom ou des mêmes initiales (Balise Gamma, CMP = Contrôleur main pied…) */
  calquePourType(t) {
    const choisi = (Doc.cfg.equipCalques || {})[t.code];   // calque défini dans le catalogue
    if (choisi && Doc.cfg.calques.some(c => c.id === choisi)) return Doc.calqueParCfg(choisi) || Doc.ajouterCalqueCfg(choisi);
    const n = ZModele.norm(t.label), ini = ZModele.initiales(t.label);
    const ok = c => { const k = ZModele.norm(c.nom); return k && k !== 'locaux' && !k.includes('legende') && (k === n || k === ini || (k.length > 3 && n.startsWith(k)) || (k.length > 4 && n.includes(k))); };
    const dansPlan = Doc.d.calques.find(ok); if (dansPlan) return dansPlan;
    const cfg = Doc.cfg.calques.find(c => c.modele && ok(c)) || ((Doc.cfg.modele && Doc.cfg.modele.calques) || []).map(c => Doc.cfg.calques.find(k => k.id === c.cfg)).find(c => c && ok(c));
    return cfg ? Doc.ajouterCalqueCfg(cfg.id) : null;
  },
  nomCalqueType(t) {
    const id = (Doc.cfg.equipCalques || {})[t.code], c = id && Doc.cfg.calques.find(k => k.id === id);
    return c ? c.nom : 'automatique';
  },
  prochainNumero() { return this.symboles().reduce((m, o) => Math.max(m, parseInt(o.sym.numero, 10) || 0), 0) + 1; },
  miniPourType(t) {
    const id = 'sym_' + t.code;
    if (!Doc.d.minis[id]) Doc.d.minis[id] = { id, nom: t.label, groupe: 'c_equipements', largeur: this.tailleSym(), image: this.icones[t.code] || this.disque(t), motif: '' };
    return id;
  },
  async placerSymbole(x, y) {
    await this.types();
    const t = this.typeCourant();
    if (!t) { UI.toast('Choisissez un type d\'équipement dans l\'onglet Équipements.', 'info'); Panneaux.onglet('equip'); this.panneauEquip(); return; }
    let o;
    Doc.tx('Placer ' + t.label, () => {
      const cal = this.calquePourType(t) || Doc.calquePourRole('equipements') || Doc.calqueActif();
      cal.visible = true; cal.verrou = false;
      const mini = this.miniPourType(t), w = this.tailleSym() * MM, n = this.prochainNumero();
      o = Doc.ajouter({ type: 'mini', mini, calque: cal.id, x: x - w / 2, y: y - w / 2, w, h: w, rot: 0,
        sym: { type_code: t.code, prefix: t.prefix || '', numero: n, repere: this.repere(t, n), description: '', lieu: '', frequence_releve: '', critere_conformite: '', commentaires: '',
          coefficients: String(t.coefficients_defaut || '').split(',').map(s => s.trim()).filter(Boolean).map(nom => ({ nom, valeur: '' })) } }, { nommer: false });
      o.nom = o.sym.repere;
    });
    Outils.selectionner([o.id]);
    UI.toast(`${t.label} ${o.sym.repere} placé`, 'ok', 1500);
  },
  async editerSymbole(o) {
    const types = await this.types();
    const v = await ZEquip.dialogue(Object.assign({}, o.sym), types, this.etiquette(o));
    if (!v) return;
    const t = types.find(x => x.code === v.type_code) || {};
    const auto = !o.nom || o.nom === o.sym.repere, nom = v.nom;
    delete v.nom;
    Doc.tx('Équipement', () => {
      Doc.touch(o);
      o.sym = Object.assign({}, o.sym, v, { prefix: t.prefix || '', repere: this.repere(t, v.numero) });
      o.mini = this.miniPourType(t);
      o.nom = nom && nom !== this.etiquette(o) ? nom : (auto ? o.sym.repere : o.nom);
    });
    Outils.changementSel();
  },
  /* rotation libre des équipements sélectionnés : curseur et angle exact (aperçu en direct, une seule annulation) */
  barreRotation(bar) {
    const L = Outils.objets().filter(o => o.sym && Doc.modifiable(o));
    if (!L.length) return;
    const a0 = Math.round((L[0].rot || 0) * 10) / 10;
    bar.insertAdjacentHTML('beforeend', `<span class="sep"></span><span class="titre" title="Rotation libre de l'équipement (aussi : poignée ronde au-dessus de la sélection, Maj pour des pas de 15°)">⟳ Rotation</span>
      <input id="cz-rot" type="range" min="-180" max="180" step="1" value="${a0}" style="width:140px"><input id="cz-rotn" type="number" min="-180" max="180" step="0.5" value="${a0}" style="width:64px">°
      <button data-rot="-15" title="−15°">↺ 15°</button><button data-rot="15" title="+15°">↻ 15°</button><button data-rot="0" title="Remettre droit">0°</button>`);
    const r = $('#cz-rot', bar), n = $('#cz-rotn', bar);
    const depart = L.map(o => o.rot || 0);
    const norm = a => { a = ((a % 360) + 360) % 360; return a > 180 ? a - 360 : a; };
    const apercu = a => { L.forEach(o => { o.rot = a; View.dessiner(o); }); Outils.overlay(); };
    const valider = a => {
      a = Math.round(norm(a) * 100) / 100;
      L.forEach((o, i) => { o.rot = depart[i]; });
      Doc.tx('Rotation', () => L.forEach(o => { Doc.touch(o); o.rot = a; }));
      Outils.contexte();
    };
    r.addEventListener('input', () => { n.value = r.value; apercu(+r.value); });
    r.addEventListener('change', () => valider(+r.value));
    n.addEventListener('change', () => valider(+n.value || 0));
    $$('[data-rot]', bar).forEach(b => b.addEventListener('click', () => valider(+b.dataset.rot === 0 ? 0 : (L[0].rot || 0) + +b.dataset.rot)));
  },
  /* libellés de la légende VLT : couleur d'écriture, police, taille, gras (plan ouvert et prochains plans) */
  POLICES: ['sans-serif', 'Arial', 'Calibri', 'Segoe UI', 'Verdana', 'Tahoma', 'Times New Roman', 'Georgia', 'serif', 'Courier New'],
  textesLegende() {
    const M = Doc.cfg.modele, id = M && M.legende && M.legende.calque;
    const cal = Doc.d && ((id && Doc.calqueParCfg(id)) || Doc.d.calques.find(c => ZModele.norm(c.nom).includes('legende')));
    return cal ? Doc.d.objets.filter(o => o.calque === cal.id && o.type === 'text') : [];
  },
  async styleLegendeVlt() {
    const L = this.textesLegende(), M = Doc.cfg.modele || {}, st0 = (M.legende && M.legende.style) || {};
    const t0 = L[0] || {}, fill0 = (t0.style && t0.style.fill) || st0.fill || '#000000', pol0 = t0.police || st0.police || 'sans-serif';
    const taille0 = t0.taille ? Math.round(t0.taille / MM * 100) / 100 : (st0.taille || 3);
    const pols = this.POLICES.includes(pol0) ? this.POLICES : [pol0].concat(this.POLICES);
    let v = null;
    const r = await UI.modale({ titre: '🖋 Légende VLT', html: `
      <p class="note">${L.length} libellé(s) dans le calque de la légende de ce plan.</p>
      <div class="champ"><span>Couleur d'écriture</span><span>${Outils.pastillesRP(fill0)} <input id="lv-c" type="color" value="${esc(/^#[0-9a-f]{6}$/i.test(fill0) ? fill0 : '#000000')}"></span></div>
      <div class="champ"><span>Police</span><select id="lv-p">${pols.map(p => `<option ${p === pol0 ? 'selected' : ''} style="font-family:${esc(p)}">${esc(p)}</option>`).join('')}</select></div>
      <div class="deux"><div class="champ"><span>Taille (mm)</span><input id="lv-t" type="number" min="0.5" step="0.1" value="${taille0}"></div><div class="champ"><span></span><label><input id="lv-g" type="checkbox" ${(t0.gras ?? st0.gras ?? true) ? 'checked' : ''}> Gras</label></div></div>
      <div class="encart" id="lv-ap" style="padding:8px">Controleur main pied</div>
      <label><input id="lv-cfg" type="checkbox" checked> Appliquer aussi aux prochains plans (modèle)</label>`,
    boutons: [{ id: 'non', texte: 'Annuler' }, { id: 'ok', texte: 'Appliquer', primaire: true, avant: m => { v = { fill: $('#lv-c', m).value, police: $('#lv-p', m).value, taille: Math.max(0.5, +$('#lv-t', m).value || 3), gras: $('#lv-g', m).checked, cfg: $('#lv-cfg', m).checked }; } }],
    onOpen: m => {
      const ap = () => Object.assign($('#lv-ap', m).style, { color: $('#lv-c', m).value, fontFamily: $('#lv-p', m).value, fontWeight: $('#lv-g', m).checked ? 'bold' : 'normal', fontSize: Math.max(10, Math.min(28, +$('#lv-t', m).value * 4)) + 'px' });
      $$('.pastille-rp', m).forEach(b => { b.onclick = () => { $('#lv-c', m).value = b.dataset.rp.toLowerCase(); ap(); }; });
      ['#lv-c', '#lv-p', '#lv-t', '#lv-g'].forEach(s => $(s, m).addEventListener('input', ap));
      ap();
    } });
    if (r !== 'ok') return;
    if (L.length) Doc.tx('Légende VLT', () => L.forEach(o => { Doc.touch(o); o.police = v.police; o.gras = v.gras; o.taille = v.taille * MM; o.style = Object.assign({}, o.style, { fill: v.fill }); }));
    if (v.cfg && Doc.cfg.modele && Doc.cfg.modele.legende) {
      const cfg = structuredClone(Doc.cfg);
      cfg.modele.legende.style = { fill: v.fill, police: v.police, taille: v.taille, gras: v.gras };
      try { Doc.cfg = await api.setConfig(cfg); } catch (e) { UI.erreur(e); }
    }
    UI.toast(`Légende VLT : ${L.length} libellé(s) mis à jour${v.cfg ? ', retenu pour les prochains plans' : ''}`, 'ok', 2500);
  },
  renumeroter() {
    const L = this.symboles(); if (!L.length) return;
    const ordre = Object.fromEntries((this.typesSymboles || []).map(t => [t.code, +t.ordre || 0]));
    const tri = L.slice().sort((a, b) => (ordre[a.sym.type_code] ?? 999) - (ordre[b.sym.type_code] ?? 999) || (a.y + a.h / 2) - (b.y + b.h / 2) || (a.x + a.w / 2) - (b.x + b.w / 2));
    Doc.tx('Renuméroter les équipements', () => tri.forEach((o, i) => { Doc.touch(o); const t = (this.typesSymboles || []).find(x => x.code === o.sym.type_code); o.sym = Object.assign({}, o.sym, { numero: i + 1, repere: this.repere(t || { prefix: o.sym.prefix }, i + 1) }); o.nom = o.sym.repere; }));
    UI.toast(L.length + ' équipement(s) renuméroté(s).', 'ok');
  },
  majSymboleDepuisBase(symId, v) {
    const o = this.symboles().find(x => +x.sym.symId === +symId); if (!o) return;
    const t = (this.typesSymboles || []).find(x => x.code === v.type_code) || {};
    Doc.tx('Équipement (base)', () => { Doc.touch(o); const auto = !o.nom || o.nom === o.sym.repere; o.sym = Object.assign({}, o.sym, v, { prefix: t.prefix || o.sym.prefix, repere: this.repere(t.prefix ? t : { prefix: o.sym.prefix }, v.numero) }); if (auto) o.nom = o.sym.repere; });
  },
  supprimerSymboleDepuisBase(symId) { const o = this.symboles().find(x => +x.sym.symId === +symId); if (o) Doc.tx('Supprimer l\'équipement', () => Doc.supprimer([o.id])); },
  async panneauEquip() {
    const box = $('#o-equip'); if (!box || !Doc.cfg) return;
    if (!$('#o-equip').classList.contains('actif') && box.dataset.ok) return;
    box.dataset.ok = '1';
    const types = await this.types();
    const L = this.symboles();
    box.innerHTML = `<p class="note">Choisissez un type puis cliquez sur le plan (outil ⊕ Équipement, touche Q). Numérotation automatique ; repère = préfixe + numéro. Double-clic sur un équipement : description, fréquence de relevé, coefficients.</p>
      <div class="minis-grille">${types.map(t => `<div class="mini-carte sym-carte ${this.typeChoisi === t.code ? 'actif' : ''}" data-t="${esc(t.code)}" title="${esc(t.label)} (${esc(t.prefix)}) → calque ${esc(this.nomCalqueType(t))}"><img src="${esc(this.icones[t.code])}"><span>${esc(t.label)}</span></div>`).join('')}</div>
      <div class="boutons"><button id="pe-renum" title="Par type, puis de haut en bas et de gauche à droite">🔢 Renuméroter</button><button id="pe-leg">📋 Légende</button><button id="pe-cat" title="Types d'équipement : libellé, préfixe, image, coefficients ; ajouter un équipement avec son image">⚙ Catalogue / ＋ Équipement…</button><button id="pe-vlt" title="Couleur d'écriture, police et taille des libellés de la légende VLT">🖋 Légende VLT…</button></div>
      <details id="pe-minis" ${this.minisOuverts ? 'open' : ''}><summary>⚑ Autres pictogrammes (miniatures)</summary><div id="o-minis"></div></details>
      <h3>Équipements du plan (${L.length})</h3>
      <div class="z-liste">${L.slice().sort((a, b) => (a.sym.numero || 0) - (b.sym.numero || 0)).map(o => `<div class="item ${Outils.sel.has(o.id) ? 'actif' : ''}" data-id="${o.id}"><b>${esc(this.etiquette(o))}</b><span class="t">${esc((types.find(t => t.code === o.sym.type_code) || {}).label || o.sym.type_code)}${o.sym.description ? ' — ' + esc(o.sym.description) : ''}</span></div>`).join('') || '<p class="note">Aucun équipement.</p>'}</div>`;
    $$('.sym-carte', box).forEach(c => c.addEventListener('click', () => { this.typeChoisi = c.dataset.t; Outils.choisir('symbole'); this.panneauEquip(); }));
    $$('.item', box).forEach(i => { i.addEventListener('click', () => { const o = Doc.objet(i.dataset.id); if (o) { Outils.selectionner([o.id]); View.ajuster(Object.assign({}, View.bbox(o), { x: o.x - 60, y: o.y - 60, w: o.w + 120, h: o.h + 120 })); this.panneauEquip(); } }); i.addEventListener('dblclick', () => { const o = Doc.objet(i.dataset.id); if (o) this.editerSymbole(o); }); });
    $('#pe-renum', box).onclick = () => this.renumeroter();
    $('#pe-leg', box).onclick = () => this.legendeEquipements();
    $('#pe-cat', box).onclick = () => ZEquip.catalogue();
    $('#pe-vlt', box).onclick = () => this.styleLegendeVlt();
    const det = $('#pe-minis', box); if (det) { det.addEventListener('toggle', () => { this.minisOuverts = det.open; }); Panneaux.minis(); }
  },

  /* ---------------------------------------------------------------- pièces */
  pieces() { return Doc.d ? Doc.d.objets.filter(o => o.piece) : []; },
  ferme(o) { return o.type === 'rect' || o.type === 'ellipse' || (o.type === 'path' && o.path.sub.some(s => s.closed && s.n.length > 2)); },
  async creerPiece(e, p) {
    const o0 = View.objetSous(p[0], p[1]);
    if (o0 && !o0.piece && this.ferme(o0) && Doc.modifiable(o0) && (o0.style && o0.style.fill && o0.style.fill !== 'none')) { this.declarerPieces([o0]); return; }
    if (o0 && o0.piece) { Outils.selectionner([o0.id]); this.editerPiece(o0); return; }
    const subs = await Outils.zoneSous(e, { exclure: ['pieces', 'ouvertures', 'equipements', 'legende'] });
    if (!subs) return;
    const libelle = await this.demanderLibelle('');
    if (libelle === null) return;
    let o;
    Doc.tx('Nouvelle pièce', () => {
      const cal = Doc.calquePourRole('pieces') || Doc.calqueActif();
      cal.visible = true; cal.verrou = false;
      o = Doc.ajouter({ type: 'path', calque: cal.id, path: { sub: subs }, style: { fill: cal.remplissage && cal.remplissage !== 'none' ? cal.remplissage : '#bfbfbf', fillOpacity: 0.45, stroke: cal.couleur || '#4a4a4a', sw: cal.epaisseur || 0.8, evenodd: true }, piece: { roomId: Doc.uid('piece_'), libelle }, origine: 'piece' });
    });
    Outils.selectionner([o.id]);
    UI.toast(`Pièce ${libelle || o.nom || ''} créée (${UI.nombre(App.surface(o), 2)} m²)`, 'ok', 2000);
  },
  async codesNiveau() {
    const p = Doc.d && Doc.d.plan;
    if (!p) return [];
    const recs = await ZB.run('listRecords', { batiment: p.batiment, niveau: p.niveau }, '');
    return (recs || []).map(r => ({ code: r.local_code, desc: r.description, zon: r.zonage_radioprotection }));
  },
  async demanderLibelle(val) {
    const codes = await this.codesNiveau();
    let v = null;
    const r = await UI.modale({ titre: '⬠ Numéro du local', petite: true, html: `<div class="champ"><span>N° / code du local</span><input id="pl-v" value="${esc(val)}" list="pl-dl"></div>
      <datalist id="pl-dl">${codes.map(c => `<option value="${esc(c.code)}">${esc(c.desc || '')} ${esc(c.zon || '')}</option>`).join('')}</datalist>
      <p class="note">${codes.length ? `${codes.length} locaux du tableau pour Bât. ${esc(Doc.d.plan.batiment)} · ${esc(Doc.d.plan.niveau)} (liste proposée). ` : ''}Le numéro sert à associer la pièce à sa ligne du tableau de zonage (vue 🔗 Correspondance).</p>`,
    boutons: [{ id: 'non', texte: 'Annuler' }, { id: 'ok', texte: 'Valider', primaire: true, avant: m => { v = $('#pl-v', m).value.trim(); } }],
    onOpen: (m, fin) => { const i = $('#pl-v', m); i.focus(); i.select(); i.addEventListener('keydown', ev => { if (ev.key === 'Enter') { v = i.value.trim(); fin('ok'); } }); } });
    return r === 'ok' ? v : null;
  },
  async editerPiece(o) { const v = await this.demanderLibelle(o.piece.libelle || ''); if (v === null) return; Doc.tx('Numéro de pièce', () => { Doc.touch(o); o.piece = Object.assign({}, o.piece, { libelle: v }); }); Outils.changementSel(); },
  declarerPieces(objs) {
    const cal = Doc.calquePourRole('pieces');
    Doc.tx('Déclarer pièces', () => {
      for (const o of objs) {
        Doc.touch(o);
        if (o.type === 'rect' || o.type === 'ellipse') Outils.enChemin(o);
        o.piece = { roomId: Doc.uid('piece_'), libelle: o.piece ? o.piece.libelle : (o.nom && !o.auto ? o.nom : '') };
        if (cal) o.calque = cal.id;
        o.style = Object.assign({}, o.style); if (!o.style.fill || o.style.fill === 'none') { o.style.fill = '#bfbfbf'; o.style.fillOpacity = 0.45; }
      }
      if (cal) cal.visible = true;
    });
    Outils.changementSel(); this.panneauPieces();
    UI.toast(objs.length + ' pièce(s) déclarée(s). Double-clic dans l\'onglet Pièces pour saisir leur numéro.', 'ok');
  },
  convertirEnPieces() {
    const objs = Outils.objets().filter(o => this.ferme(o) && Doc.modifiable(o) && !o.piece);
    if (!objs.length) { UI.toast('Sélectionnez des formes fermées (rectangles, polygones, zones remplies).', 'info'); return; }
    this.declarerPieces(objs);
  },
  panneauPieces() {
    const box = $('#o-pieces'); if (!box) return;
    if (!Doc.d) { box.innerHTML = '<p class="note">Aucun plan ouvert.</p>'; return; }
    const L = this.pieces(), p = Doc.d.plan;
    const tri = L.slice().sort((a, b) => String(a.piece.libelle).localeCompare(String(b.piece.libelle), 'fr', { numeric: true }));
    box.innerHTML = `
      <div class="encart">${p ? `🗄 Plan de la base : <b>${esc(p.plan_name)}</b><br><span class="note">Bât. ${esc(p.batiment)} · niveau ${esc(p.niveau)}</span>` : '<span class="note">Plan non enregistré dans la base de zonage (🗄 Plans base → Enregistrer).</span>'}</div>
      <div class="boutons"><button id="pp-detect" class="primaire">⚡ Détecter les pièces</button><button id="pp-outil">⬠ Outil pièce</button><button id="pp-conv" title="Déclarer pièces les formes fermées sélectionnées">Sélection → pièces</button></div>
      <div class="boutons"><button id="pp-coul" ${p ? '' : 'disabled'} title="Couleurs des pièces selon le zonage des lignes associées (base)">🎨 Couleurs de zonage</button><button id="pp-leg">📋 Légende du zonage</button><button id="pp-hach" title="Hachures des formes sélectionnées">▨ Hachures…</button></div>
      <h3>Pièces (${L.length}) <span class="note">— ${UI.nombre(L.reduce((t, o) => t + App.surface(o), 0), 1)} m²</span></h3>
      <div class="z-liste">${tri.map(o => `<div class="item ${Outils.sel.has(o.id) ? 'actif' : ''}" data-id="${o.id}" title="Clic : sélectionner · double-clic : numéro">${ZB.badge(o.piece.zonage)}<span class="t"><b>${esc(o.piece.libelle || '(sans numéro)')}</b><br><small>${UI.nombre(App.surface(o), 2)} m²${o.piece.description ? ' · ' + esc(o.piece.description) : ''}</small></span></div>`).join('') || '<p class="note">Aucune pièce : détectez-les automatiquement ou utilisez l\'outil ⬠ Pièce.</p>'}</div>`;
    $('#pp-detect', box).onclick = () => ZDetect.lancer();
    $('#pp-outil', box).onclick = () => Outils.choisir('piece');
    $('#pp-conv', box).onclick = () => this.convertirEnPieces();
    $('#pp-coul', box).onclick = () => this.couleursDepuisBase();
    $('#pp-leg', box).onclick = () => this.legendeZonage();
    $('#pp-hach', box).onclick = () => this.hachures(Outils.objets());
    $$('.item', box).forEach(i => {
      i.addEventListener('click', () => { const o = Doc.objet(i.dataset.id); if (!o) return; Outils.selectionner([o.id]); const b = View.bbox(o); View.ajuster({ x: b.x - b.w * 0.6, y: b.y - b.h * 0.6, w: b.w * 2.2, h: b.h * 2.2 }); this.panneauPieces(); });
      i.addEventListener('dblclick', () => { const o = Doc.objet(i.dataset.id); if (o) this.editerPiece(o); });
    });
  },

  /* ---------------------------------------------------------------- hachures */
  async hachures(objs) {
    objs = objs.filter(o => ['path', 'rect', 'ellipse'].includes(o.type) && Doc.modifiable(o));
    if (!objs.length) { UI.toast('Sélectionnez une ou plusieurs formes.', 'info'); return; }
    const h0 = (objs[0].style && objs[0].style.hachure) || this.reglageHachure();
    let v = null;
    const r = await UI.modale({ titre: '▨ Hachures', petite: true, html: `
      <div class="champ"><span>Motif</span><select id="h-t"><option value="">(aucun : remplissage uni)</option>${Object.entries(SvgIO.HACHURES).map(([k, n]) => `<option value="${k}" ${h0.type === k && objs[0].style.hachure ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></div>
      <div class="champ"><span>Couleur 1 (traits / bande)</span><input id="h-c1" type="color" value="${esc(h0.c1 || '#111827')}"></div>
      <div class="champ"><span>Couleur 2 (fond / bande)</span><span><label><input id="h-f" type="checkbox" ${h0.c2 && h0.c2 !== 'none' ? 'checked' : ''}> <input id="h-c2" type="color" value="${esc(h0.c2 && h0.c2 !== 'none' ? h0.c2 : '#ffffff')}"></label></span></div>
      <div class="champ"><span>Largeur des bandes / écart</span><span><input id="h-e" type="number" min="0.5" step="0.5" value="${UI.nombre((h0.ecart || 6) / MM, 1).replace(',', '.')}"> mm</span></div>
      <div class="champ"><span>Inclinaison</span><span><input id="h-a" type="number" min="-90" max="90" step="5" value="${h0.angle ?? 45}"> °</span></div>
      <div class="champ" id="h-wl"><span>Épaisseur des traits</span><span><input id="h-w" type="number" min="0.1" step="0.1" value="${h0.epaisseur || 0.6}"> pt</span></div>
      <svg id="h-ap" width="100%" height="60" style="border:1px solid var(--bord);border-radius:6px"><defs></defs><rect width="100%" height="60" fill="#fff"/><rect id="h-r" x="8" y="8" width="96%" height="44" stroke="#111" fill="none"/></svg>`,
    boutons: [{ id: 'non', texte: 'Annuler' }, { id: 'ok', texte: 'Appliquer', primaire: true, avant: m => { v = lire(m); } }],
    onOpen: m => {
      const ap = () => { const h = lire(m); const svg = $('#h-ap', m); $('defs', svg).innerHTML = h ? SvgIO.hachureSvg('hap', h) : ''; $('#h-r', m).setAttribute('fill', h ? 'url(#hap)' : '#bfbfbf'); };
      const vis = () => { const b = $('#h-t', m).value === 'bandes'; $('#h-wl', m).style.display = b ? 'none' : ''; if (b) $('#h-f', m).checked = true; };
      $$('input,select', m).forEach(i => i.addEventListener('input', () => { vis(); ap(); })); vis(); ap();
    } });
    function lire(m) {
      const t = $('#h-t', m).value;
      return t ? { type: t, c1: $('#h-c1', m).value, c2: $('#h-f', m).checked || t === 'bandes' ? $('#h-c2', m).value : 'none', ecart: Math.max(0.5, +$('#h-e', m).value || 2) * MM, angle: +$('#h-a', m).value || 0, epaisseur: +$('#h-w', m).value || 0.6 } : null;
    }
    if (r !== 'ok') return;
    Doc.tx('Hachures', () => objs.forEach(o => { Doc.touch(o); o.style = Object.assign({}, o.style); if (v) { o.style.hachure = v; o.style.fill = v.c2 !== 'none' ? v.c2 : (o.style.fill === 'none' ? '#ffffff' : o.style.fill); } else delete o.style.hachure; }));
  },

  /* ---------------------------------------------------------------- zone hachurée (outil, touche Z) */
  reglageHachure() {
    const r = (Doc.cfg.outils && Doc.cfg.outils.hachure) || {};
    return { type: 'bandes', c1: r.c1 || '#ffd400', c2: r.c2 || '#111827', ecart: (r.largeur || 3) * MM, angle: r.angle ?? 45, epaisseur: 0.6 };
  },
  sauverReglageHachure(v) { Doc.cfg.outils.hachure = Object.assign({}, Doc.cfg.outils.hachure || {}, v); Outils.sauverReglages(); },
  async zoneHachuree(e, p) {
    const h = this.reglageHachure();
    const o0 = View.objetSous(p[0], p[1]);
    if (o0 && this.ferme(o0) && Doc.modifiable(o0) && ['path', 'rect', 'ellipse'].includes(o0.type) && o0.style && o0.style.fill && o0.style.fill !== 'none') {
      Doc.tx('Zone hachurée', () => { Doc.touch(o0); o0.style = Object.assign({}, o0.style, { hachure: h, fill: h.c2 }); });
      Outils.selectionner([o0.id]); return;
    }
    const subs = await Outils.zoneSous(e, { exclure: ['legende'] });
    if (!subs) return;
    let o;
    Doc.tx('Zone hachurée', () => {
      o = Doc.ajouter({ type: 'path', path: { sub: subs }, style: { fill: h.c2, hachure: h, stroke: 'none', sw: 0, evenodd: true }, origine: 'hachure' });
    });
    Outils.selectionner([o.id]);
    UI.toast(`Zone hachurée (${UI.nombre(App.surface(o), 2)} m²)`, 'ok', 1500);
  },

  /* ---------------------------------------------------------------- grille de repérage */
  grilleOn: false,
  grille(on) {
    this.grilleOn = on;
    const ex = $('#vp-grille'); if (ex) ex.remove();
    const exd = $('#vp-grille-motif'); if (exd) exd.remove();
    if (!on || !Doc.d) return;
    const pas = MM * 1000 / (Doc.d.echelle || 100), g = pas * 5;   // 1 m réel, trait renforcé tous les 5 m
    View.defs.insertAdjacentHTML('beforeend', `<pattern id="vp-grille-motif" patternUnits="userSpaceOnUse" width="${g}" height="${g}"><path d="${Array.from({ length: 5 }, (_, i) => `M${i * pas},0V${g}M0,${i * pas}H${g}`).join('')}" stroke="#94a3b8" stroke-width="${pas / 40}" fill="none" opacity=".6"/><path d="M0,0V${g}M0,0H${g}" stroke="#64748b" stroke-width="${pas / 18}" fill="none"/></pattern>`);
    const r = UI.svg('rect', { id: 'vp-grille', x: 0, y: 0, width: Doc.d.largeur, height: Doc.d.hauteur, fill: 'url(#vp-grille-motif)', 'pointer-events': 'none' });
    $('#page').after(r);
  },

  /* ---------------------------------------------------------------- calibrage de l'échelle */
  clicMesure(p) {
    if (!this.mesure) { this.mesure = { a: p }; this.apercuMesure(p); return; }
    const a = this.mesure.a; this.mesure = null; View.apercu.textContent = '';
    const L = Math.hypot(p[0] - a[0], p[1] - a[1]);
    if (L < 2) { UI.toast('Cote trop courte.', 'info'); return; }
    this.calibrer(L);
  },
  apercuMesure(p) {
    View.apercu.textContent = '';
    const a = this.mesure.a, ech = Doc.d.echelle || 100, L = Math.hypot(p[0] - a[0], p[1] - a[1]);
    UI.svg('line', { x1: a[0], y1: a[1], x2: p[0], y2: p[1], class: 'ap-trace', style: 'stroke:#e11d48;stroke-dasharray:none;stroke-width:2' }, View.apercu);
    $('#e-aide').textContent = `Longueur : ${UI.nombre(L / MM, 1)} mm sur le plan = ${UI.nombre(L / MM * ech / 1000, 3)} m à l'échelle actuelle 1:${ech} — cliquez la fin de la cote`;
  },
  async calibrer(L) {
    const ech = Doc.d.echelle || 100;
    let v = null;
    const r = await UI.modale({ titre: '📏 Calibrer l\'échelle du plan', petite: true, html: `
      <p>Cote mesurée : <b>${UI.nombre(L / MM, 2)} mm</b> sur le plan (${UI.nombre(L / MM * ech / 1000, 3)} m à l'échelle actuelle 1:${ech}).</p>
      <div class="champ"><span>Longueur réelle</span><span><input id="cal-m" type="number" min="0.01" step="0.01" value="${UI.nombre(L / MM * ech / 1000, 2).replace(',', '.').replace(/\s/g, '')}"> m</span></div>
      <p class="note">L'échelle 1:N est recalculée : surfaces, longueurs, tolérances de fermeture et coordonnées DXF en tiennent compte. La cote de référence est enregistrée avec le plan (base partagée).</p>`,
    boutons: [{ id: 'non', texte: 'Annuler' }, { id: 'ok', texte: 'Calibrer', primaire: true, avant: m => { v = +$('#cal-m', m).value; if (!(v > 0)) { UI.toast('Longueur invalide.', 'erreur'); return false; } } }] });
    if (r !== 'ok') return;
    const n = Math.max(1, Math.round(v * 1000 / (L / MM) * 100) / 100);
    Doc.tx('Calibrage de l\'échelle', () => { Doc.d.echelle = n; Doc.d.calibrage = { pt: Math.round(L * 1000) / 1000, cm: Math.round(v * 100 * 1000) / 1000 }; });
    UI.toast(`Échelle du plan : 1:${n}`, 'ok', 4000);
    Outils.contexte(); Panneaux.props();
  },

  /* ---------------------------------------------------------------- légendes (objets modifiables, calque Légende) */
  cadreLegende(titre, lignes, coin = 'bg') {
    const d = Doc.d, u = Math.max(4, Math.min(d.largeur, d.hauteur) / 55), pad = u * 0.6;
    const larg = Math.max(titre.length * u * 0.6, ...lignes.map(l => l.texte.length * u * 0.5 + u * 1.8)) + pad * 2, haut = u * 1.6 + lignes.length * u * 1.3 + pad;
    const x0 = coin.includes('d') ? d.largeur - larg - u : u, y0 = coin.includes('b') ? d.hauteur - haut - u : u;
    const objs = [{ type: 'rect', x: x0, y: y0, w: larg, h: haut, style: { fill: '#ffffff', stroke: '#111827', sw: 0.6 } },
      { type: 'text', x: x0 + pad, y: y0 + pad + u * 0.8, taille: u * 0.9, gras: true, texte: titre, police: 'Arial', style: { fill: '#111827', stroke: 'none', sw: 0 } }];
    lignes.forEach((l, i) => {
      const y = y0 + u * 1.6 + pad + i * u * 1.3;
      objs.push(Object.assign({ x: x0 + pad, y, w: u, h: u * 0.9 }, l.objet(x0 + pad, y, u)));
      objs.push({ type: 'text', x: x0 + pad + u * 1.5, y: y + u * 0.72, taille: u * 0.72, texte: l.texte, police: 'Arial', style: { fill: '#111827', stroke: 'none', sw: 0 } });
    });
    Doc.tx('Insérer une légende', () => {
      const cal = Doc.calquePourRole('legende') || Doc.calqueActif(); cal.visible = true; cal.verrou = false;
      for (const o of objs) Doc.ajouter(Object.assign(o, { calque: cal.id, origine: 'legende' }), { nommer: false });
    });
    View.ajuster();
  },
  legendeZonage() {
    if (!Doc.d) return;
    const presents = new Set(this.pieces().map(o => o.piece.zonage).filter(Boolean));
    const codes = ['ZND', 'ZS', 'ZCV', 'ZCJ', 'ZCO', 'ZCR'].filter(c => !presents.size || presents.has(c));
    this.cadreLegende('Zonage radioprotection', codes.map(c => ({ texte: `${c} — ${Z.ZONAGE_LABELS[c]}`, objet: () => ({ type: 'rect', style: { fill: ZB.couleurZonage(c) || '#e5e7eb', fillOpacity: 0.8, stroke: '#4a4a4a', sw: 0.4 } }) })));
  },
  async legendeEquipements() {
    if (!Doc.d) return;
    const types = await this.types(), cpt = {};
    for (const o of this.symboles()) cpt[o.sym.type_code] = (cpt[o.sym.type_code] || 0) + 1;
    const L = types.filter(t => cpt[t.code]);
    if (!L.length) { UI.toast('Aucun équipement placé sur le plan.', 'info'); return; }
    this.cadreLegende('Légende des équipements', L.map(t => ({ texte: `${t.prefix ? t.prefix + ' — ' : ''}${t.label} (${cpt[t.code]})`, objet: () => ({ type: 'mini', mini: this.miniPourType(t), rot: 0 }) })), 'bd');
  },

  /* ---------------------------------------------------------------- base : enregistrer / ouvrir / couleurs */
  async menuBase() {
    if (!Doc.d) { await this.ouvrirListe(); return; }
    const p = Doc.d.plan;
    const r = await UI.modale({ titre: '🗄 Plans de la base de zonage', petite: true, html: `
      <div class="encart">${p ? `Plan lié à la base : <b>${esc(p.plan_name)}</b> — Bât. ${esc(p.batiment)} · ${esc(p.niveau)}` : 'Ce plan n\'est pas encore enregistré dans la base.'}</div>
      <div class="boutons" style="flex-direction:column;align-items:stretch">
        <button data-r="enreg" class="primaire">💾 Enregistrer dans la base (pièces, équipements, aperçu, SVG, DXF)</button>
        <button data-r="ouvrir">📂 Ouvrir un plan de la base…</button>
        <button data-r="fichiers" ${p ? '' : 'disabled'}>🗂 Calques fichiers du plan (image, SVG, PDF, DXF)…</button>
        <button data-r="pdf">📄 Exporter en PDF (format, cartouche, légendes, listing)…</button>
        <button data-r="dxf">📐 Exporter en DXF…</button>
        <button data-r="dxfin">📥 Importer un DXF…</button>
        <button data-r="lot">📚 Vectoriser plusieurs pages d'un PDF (SVG / DXF par page)…</button>
      </div>`, boutons: [{ id: 'non', texte: 'Fermer' }],
    onOpen: (m, fin) => $$('[data-r]', m).forEach(b => b.addEventListener('click', () => fin(b.dataset.r))) });
    if (r === 'enreg') this.enregistrerDansBase();
    else if (r === 'ouvrir') this.ouvrirListe();
    else if (r === 'fichiers') ZFichiers.ouvrir();
    else if (r === 'pdf') ZExport.pdf();
    else if (r === 'dxf') ZExport.dxf();
    else if (r === 'dxfin') ZExport.importerDxf();
    else if (r === 'lot') ZExport.lot();
  },
  polygone(o) {
    let p = null;
    if (o.type === 'path') p = o.path;
    else if (o.type === 'rect') { p = Geom.rectPath(o.x, o.y, o.w, o.h, o.rx || 0); if (o.rot) Geom.transformPath(p, Geom.rot(o.rot, o.x + o.w / 2, o.y + o.h / 2)); }
    else if (o.type === 'ellipse') { p = Geom.ellipsePath(o.cx, o.cy, o.rx, o.ry); if (o.rot) Geom.transformPath(p, Geom.rot(o.rot, o.cx, o.cy)); }
    if (!p) return [];
    let best = [], aire = 0;
    for (const s of p.sub) { if (!s.closed) continue; const pts = Geom.flattenSub(s); const a = Math.abs(Geom.polyArea(pts)); if (a > aire) { aire = a; best = pts; } }
    return best.map(q => [Math.round(q[0] * 1000) / 1000, Math.round(q[1] * 1000) / 1000]);
  },
  async apercuPng() {
    const d = Doc.d, res = Math.min(2.5, 2400 / Math.max(d.largeur, d.hauteur));
    const cv = await ZDetect.rendre(c => c.role !== 'fichier', res, true);
    return cv.toDataURL('image/png');
  },
  async enregistrerDansBase() {
    if (!Doc.d) return;
    Outils.fermerSaisie && Outils.fermerSaisie();
    const d = Doc.d, p = d.plan || {};
    const niv = (await ZB.run('niveaux')) || { batiments: [], niveaux: [] };
    let v = null;
    const r = await UI.modale({ titre: '💾 Enregistrer le plan dans la base de zonage', petite: true, html: `
      <div class="champ"><span>Nom du plan</span><input id="eb-nom" value="${esc(p.plan_name || d.nom || '')}"></div>
      <div class="champ"><span>Bâtiment</span><input id="eb-bat" value="${esc(p.batiment || '')}" list="eb-dlb"></div>
      <div class="champ"><span>Niveau</span><input id="eb-niv" value="${esc(p.niveau || '')}" list="eb-dln"></div>
      <datalist id="eb-dlb">${niv.batiments.map(b => `<option value="${esc(b)}">`).join('')}</datalist><datalist id="eb-dln">${niv.niveaux.map(b => `<option value="${esc(b)}">`).join('')}</datalist>
      <div class="champ"><span></span><label><input id="eb-dxf" type="checkbox" checked> Enregistrer aussi le DXF</label></div>
      <p class="note">${this.pieces().length} pièce(s) et ${this.symboles().length} équipement(s) seront enregistrés. Le bâtiment et le niveau doivent correspondre au tableau de zonage pour les correspondances. Le plan devient visible dans PDF Room Vectorizer et sur les autres postes connectés à la même base.</p>`,
    boutons: [{ id: 'non', texte: 'Annuler' }, { id: 'ok', texte: '💾 Enregistrer', primaire: true, avant: m => {
      v = { plan_name: $('#eb-nom', m).value.trim(), batiment: $('#eb-bat', m).value.trim(), niveau: $('#eb-niv', m).value.trim(), dxf: $('#eb-dxf', m).checked };
      if (!v.plan_name || !v.batiment || !v.niveau) { UI.toast('Nom du plan, bâtiment et niveau sont obligatoires.', 'erreur'); return false; }
    } }] });
    if (r !== 'ok') return;
    UI.toast('Enregistrement dans la base…', 'info', 1500);
    try {
      const sansFichiers = Object.assign({}, d, { calques: d.calques.filter(c => c.role !== 'fichier'), objets: d.objets.filter(o => (Doc.calque(o.calque) || {}).role !== 'fichier') });
      const rooms = this.pieces().map(o => {
        const pts = this.polygone(o); if (pts.length < 3) return null;
        const xs = pts.map(q => q[0]), ys = pts.map(q => q[1]), zon = o.piece.zon || {};
        return { room_id_vector: o.piece.roomId, room_label: o.piece.libelle || o.nom || o.piece.roomId, display_name: o.piece.libelle || o.nom || '', local_code_guess: o.piece.libelle || '', description_guess: o.piece.description || o.piece.libelle || '',
          contour_json: JSON.stringify(pts), bbox_json: JSON.stringify([Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]), area: Math.abs(Geom.polyArea(pts)), source: 'vecto_plans',
          fill_color: zon.fill_color || null, stroke_color: zon.stroke_color || null, color_source_field: zon.color_source_field || null, color_source_value: zon.color_source_value || null, linked_zonage_record_id: zon.recordId || null };
      }).filter(Boolean);
      const symbols = this.symboles().map(o => Object.assign({ ref: o.id, symId: o.sym.symId || null, type_code: o.sym.type_code, numero: o.sym.numero, x: o.x + o.w / 2, y: o.y + o.h / 2, taille: o.w, rotation: o.rot || 0 },
        { description: o.sym.description, lieu: o.sym.lieu, frequence_releve: o.sym.frequence_releve, critere_conformite: o.sym.critere_conformite, commentaires: o.sym.commentaires, coefficients: o.sym.coefficients || [] }));
      const plan = { id: p.id || null, plan_name: v.plan_name, batiment: v.batiment, niveau: v.niveau, width: d.largeur, height: d.hauteur, unit_name: 'pt', source_pdf_path: d.source || '',
        reference_plan_length_pt: d.calibrage ? d.calibrage.pt : 0, reference_real_length_cm: d.calibrage ? d.calibrage.cm : 0 };
      const planLie = { id: p.id, plan_name: v.plan_name, batiment: v.batiment, niveau: v.niveau };
      const svg = SvgIO.exportSvg(Object.assign({}, sansFichiers, { plan: planLie }), { version: App.version, nomFichier: v.plan_name + '.svg' });
      const res = await ZB.call('savePlan', { plan, rooms, symbols, svg, dxf: v.dxf ? Dxf.exporter(sansFichiers).texte : '', apercu: await this.apercuPng() });
      Doc.tx('Enregistrer dans la base', () => {
        d.plan = { id: res.planId, plan_name: v.plan_name, batiment: v.batiment, niveau: v.niveau };
        for (const o of this.symboles()) if (res.symIds[o.id] && o.sym.symId !== res.symIds[o.id]) { Doc.touch(o); o.sym = Object.assign({}, o.sym, { symId: res.symIds[o.id] }); }
      });
      UI.toast(`Plan « ${v.plan_name} » enregistré : ${rooms.length} pièce(s), ${symbols.length} équipement(s). ${res.sync || ''}`, 'ok', 6000);
      this.panneauPieces(); ZB.rafraichirEtat();
      const auto = await UI.confirmer('Correspondances', `Associer maintenant les ${rooms.length} pièce(s) aux lignes du tableau (Bât. ${esc(v.batiment)} · ${esc(v.niveau)}) et appliquer les couleurs de zonage ?`, 'Associer et colorer', 'Plus tard');
      if (auto) { await ZB.run('autoMatch', res.planId); await this.couleursDepuisBase(); }
    } catch (e) { UI.erreur(e); }
  },
  async couleursDepuisBase() {
    const p = Doc.d && Doc.d.plan; if (!p) { UI.toast('Enregistrez d\'abord le plan dans la base.', 'info'); return; }
    const s = await ZB.run('applyColors', p.id); if (!s) return;
    const enBase = new Set(s.rooms.map(r => r.room_id_vector)), absentes = this.pieces().filter(o => !enBase.has(o.piece.roomId)).length;
    this.appliquerCouleurs(s);
    if (absentes) UI.toast(`${absentes} pièce(s) du plan ne sont pas encore dans la base : enregistrez le plan (🗄 Plans base) puis recommencez.`, 'info', 6000);
  },
  /* couleurs de zonage de la base → pièces du plan ouvert (par identifiant de pièce) */
  appliquerCouleurs(s) {
    const parVec = new Map(s.rooms.map(r => [r.room_id_vector, r]));
    const recs = new Map(s.records.map(r => [+r.id, r]));
    let n = 0;
    Doc.tx('Couleurs de zonage', () => {
      for (const o of this.pieces()) {
        const r = parVec.get(o.piece.roomId); if (!r) continue;
        const rec = r.linked_zonage_record_id ? recs.get(+r.linked_zonage_record_id) : null;
        Doc.touch(o);
        o.piece = Object.assign({}, o.piece, { zonage: rec ? rec.zonage_radioprotection || '' : '', description: rec ? rec.description || '' : o.piece.description,
          zon: { fill_color: r.fill_color, stroke_color: r.stroke_color, color_source_field: r.color_source_field, color_source_value: r.color_source_value, recordId: r.linked_zonage_record_id } });
        o.style = Object.assign({}, o.style, { fill: r.fill_color || Z.FALLBACK_FILL, stroke: r.stroke_color || Z.FALLBACK_STROKE, fillOpacity: o.style.fillOpacity ?? 0.45 });
        if (o.style.hachure) o.style.hachure = Object.assign({}, o.style.hachure, { c2: r.fill_color || o.style.hachure.c2 });
        if (rec) n++;
      }
    });
    this.panneauPieces();
    UI.toast(`Couleurs de zonage appliquées : ${n} pièce(s) liée(s) au tableau.`, 'ok');
  },
  async ouvrirListe() {
    const plans = await ZB.run('listPlans'); if (!plans) return;
    if (!plans.length) { UI.toast('Aucun plan dans la base.', 'info'); return; }
    let id = null;
    const r = await UI.modale({ titre: '📂 Ouvrir un plan de la base', html: `<input id="ol-f" type="search" placeholder="🔍 Filtrer…" style="width:100%;margin-bottom:6px">
      <table class="grille" id="ol-t"><thead><tr><th>Bât.</th><th>Niveau</th><th>Plan</th><th>Modifié</th></tr></thead><tbody>${plans.map(p => `<tr class="cliquable" data-id="${p.id}"><td>${esc(p.batiment)}</td><td>${esc(p.niveau)}</td><td><b>${esc(p.plan_name)}</b></td><td>${esc((p.updated_at || '').slice(0, 16))}</td></tr>`).join('')}</tbody></table>`,
    boutons: [{ id: 'non', texte: 'Annuler' }],
    onOpen: (m, fin) => {
      $$('#ol-t tr[data-id]', m).forEach(tr => tr.addEventListener('click', () => { id = +tr.dataset.id; fin('ok'); }));
      $('#ol-f', m).addEventListener('input', e => { const t = e.target.value.toLowerCase(); $$('#ol-t tr[data-id]', m).forEach(tr => { tr.hidden = t && !tr.textContent.toLowerCase().includes(t); }); });
    } });
    if (r === 'ok' && id) this.ouvrirDepuisBase(id);
  },
  async ouvrirDepuisBase(id) {
    if (Doc.d && Doc.modifie && !await App.confirmerPerte()) return;
    let data;
    try { data = await ZB.call('openPlan', id); } catch (e) { UI.erreur(e); return; }
    const pl = data.plan;
    await this.types();
    let d;
    if (data.svg && /vecto-plans/.test(data.svg)) {
      d = SvgIO.importSvg(new DOMParser().parseFromString(data.svg, 'image/svg+xml'), { nomFichier: pl.plan_name + '.svg' });
    } else {
      // plan créé par PDF Room Vectorizer : aperçu en fond, pièces et équipements de la base
      d = Doc.vierge({ largeur: +pl.width || 1190.55, hauteur: +pl.height || 841.89, nom: pl.plan_name });
      if (data.apercu) {
        const c = d.calques.find(x => x.role === 'fond') || d.calques[0]; c.verrou = true;
        d.objets.push({ id: Doc.uid(), type: 'image', calque: c.id, x: 0, y: 0, w: d.largeur, h: d.hauteur, href: data.apercu, opacite: 0.6, origine: 'fond' });
      }
      let cal = d.calques.find(x => x.role === 'pieces');
      if (!cal) { cal = Doc.calqueDepuisCfg(Doc.cfg.calques.find(x => x.role === 'pieces') || { nom: 'Pièces', couleur: '#4a4a4a' }); d.calques.push(cal); }
      for (const r of data.rooms) {
        let pts = []; try { pts = JSON.parse(r.contour_json || '[]'); } catch (e) { /* */ }
        if (pts.length < 3) continue;
        d.objets.push({ id: Doc.uid(), type: 'path', calque: cal.id, path: { sub: [{ closed: true, n: pts.map(q => Geom.node(+q[0], +q[1])) }] },
          style: { fill: r.fill_color || '#bfbfbf', fillOpacity: 0.45, stroke: r.stroke_color || '#4a4a4a', sw: 0.8 }, piece: { roomId: r.room_id_vector, libelle: r.display_name || r.room_label || '' }, origine: 'base' });
      }
    }
    d.plan = { id: pl.id, plan_name: pl.plan_name, batiment: pl.batiment, niveau: pl.niveau };
    if (+pl.reference_plan_length_pt > 0 && +pl.reference_real_length_cm > 0) {
      d.calibrage = { pt: +pl.reference_plan_length_pt, cm: +pl.reference_real_length_cm };
      d.echelle = Math.round(d.calibrage.cm * 10 / (d.calibrage.pt / MM) * 100) / 100;
    }
    this.fusionnerSymboles(d, data.symboles);
    // couleurs des pièces enregistrées dans la base (correspondances faites sur un autre poste ou dans PRV)
    const parVec = new Map(data.rooms.map(r => [r.room_id_vector, r]));
    for (const o of d.objets) if (o.piece && parVec.has(o.piece.roomId)) { const r = parVec.get(o.piece.roomId); if (r.fill_color) o.style = Object.assign({}, o.style, { fill: r.fill_color, stroke: r.stroke_color || o.style.stroke }); }
    Doc.charger(d, null);
    UI.toast(`Plan « ${pl.plan_name} » ouvert depuis la base (${data.rooms.length} pièce(s), ${data.symboles.length} équipement(s)).`, 'ok', 4000);
    ZFichiers.charger(pl.id, data.calques).catch(e => UI.erreur(e));
  },
  /* équipements de la base (modifiés éventuellement dans PRV ou sur un autre poste) ↔ équipements du fichier */
  fusionnerSymboles(d, symboles) {
    const types = this.typesSymboles || [];
    const parId = new Map(d.objets.filter(o => o.sym && o.sym.symId).map(o => [+o.sym.symId, o]));
    // équipements du fichier enregistrés avant de connaître leur identifiant dans la base : rapprochés par type et numéro
    const sansId = d.objets.filter(o => o.sym && !o.sym.symId);
    for (const s of symboles) if (!parId.has(+s.id)) { const i = sansId.findIndex(o => o.sym.type_code === s.type_code && +o.sym.numero === +s.numero); if (i >= 0) { parId.set(+s.id, sansId[i]); sansId.splice(i, 1); } }
    const vus = new Set();
    let cal = d.calques.find(c => c.role === 'equipements');
    for (const s of symboles) {
      const t = types.find(x => x.code === s.type_code) || { code: s.type_code, label: s.type_code, prefix: '' };
      const champs = { type_code: s.type_code, prefix: t.prefix || '', numero: s.numero, repere: this.repere(t, s.numero), description: s.description || '', lieu: s.lieu || '', frequence_releve: s.frequence_releve || '',
        critere_conformite: s.critere_conformite || '', commentaires: s.commentaires || '', coefficients: (s.coefficients || []).map(c => ({ nom: c.nom, valeur: c.valeur })), symId: s.id };
      const id = 'sym_' + t.code;
      if (!d.minis[id]) d.minis[id] = { id, nom: t.label, groupe: 'c_equipements', largeur: 7, image: this.icones[t.code] || this.disque(t), motif: '' };
      const w = +s.taille || 7 * MM;
      const o = parId.get(+s.id);
      if (o) { Object.assign(o, { x: +s.x - o.w / 2, y: +s.y - o.h / 2, rot: +s.rotation || 0, mini: id, nom: champs.repere }); o.sym = champs; }
      else {
        if (!cal) { cal = Doc.calqueDepuisCfg(Doc.cfg.calques.find(x => x.role === 'equipements') || { nom: 'Équipements RP', couleur: '#dc2626' }); d.calques.push(cal); }
        d.objets.push({ id: Doc.uid(), type: 'mini', mini: id, calque: cal.id, x: +s.x - w / 2, y: +s.y - w / 2, w, h: w, rot: +s.rotation || 0, nom: champs.repere, sym: champs });
      }
      vus.add(+s.id);
    }
    // supprimés de la base depuis un autre poste
    d.objets = d.objets.filter(o => !(o.sym && o.sym.symId && !vus.has(+o.sym.symId)));
  },

  /* ---------------------------------------------------------------- propriétés : pièce, équipement, hachures */
  patcherPanneaux() {
    const props = Panneaux.props.bind(Panneaux);
    Panneaux.props = function () {
      props();
      const objs = Outils.objets(); if (!objs.length || !Doc.d) return;
      const box = $('#o-props'), o = objs[0], un = objs.length === 1;
      let h = '';
      if (un && o.piece) h += `<h3>Pièce</h3><div class="champ"><span>N° de local</span><span style="display:flex;gap:4px"><input id="zp-lib" value="${esc(o.piece.libelle || '')}"><button id="zp-lib2" title="Liste des locaux du niveau">…</button></span></div>
        <div class="champ"><span></span><label><input id="zp-aff" type="checkbox" ${o.piece.afficher !== false ? 'checked' : ''}> Afficher l'étiquette</label></div>
        <div class="champ"><span>Taille étiquette</span><span><input id="zp-t" type="number" min="1" step="0.5" value="${o.piece.taille || 8}"> pt</span></div>
        ${o.piece.zonage ? `<div class="champ"><span>Zonage</span><span>${ZB.badge(o.piece.zonage)} ${esc(o.piece.description || '')}</span></div>` : ''}
        <div class="boutons"><button id="zp-retirer" title="La forme reste, mais n'est plus une pièce">Ne plus être une pièce</button></div>`;
      if (un && o.sym) h += `<h3>Équipement ${esc(o.sym.repere)}</h3><div class="champ"><span>Description</span><span>${esc(o.sym.description || '—')}</span></div>
        <div class="champ"><span>Coefficients</span><span>${(o.sym.coefficients || []).map(c => `${esc(c.nom)} = ${esc(c.valeur || '—')}`).join(' · ') || '—'}</span></div>
        <div class="boutons"><button id="zs-edit" class="primaire">✎ Détails et coefficients…</button></div>`;
      if (un && o.ouverture) h += `<h3>Ouverture</h3><div class="champ"><span>Type</span><select id="zo-t">${['porte', 'fenetre', 'baie'].map(t => `<option value="${t}" ${o.ouverture.type === t ? 'selected' : ''}>${{ porte: 'Porte', fenetre: 'Fenêtre', baie: 'Baie' }[t]}</option>`).join('')}</select></div><div class="champ"><span>Largeur</span><span>${UI.nombre(o.ouverture.largeur || 0, 2)} m</span></div>`;
      const traits = objs.filter(x => x.type === 'path' && !x.ouverture && !x.piece && x.path.sub.every(t => !t.closed));
      if (traits.length && Doc.d.objets.length) h += `<h3>Ouverture</h3><div class="boutons">${['porte', 'fenetre', 'baie'].map(t => `<button data-ouv="${t}" title="Déclarer le(s) trait(s) comme ouverture (calque Ouvertures)">${{ porte: '🚪 Porte', fenetre: '🪟 Fenêtre', baie: '▭ Baie' }[t]}</button>`).join('')}</div>`;
      const formes = objs.filter(x => ['path', 'rect', 'ellipse'].includes(x.type));
      if (formes.length) h += `<h3>Zonage</h3><div class="boutons"><button id="zh-hach">▨ Hachures…</button>${formes.some(x => !x.piece && ZPlan.ferme(x)) ? '<button id="zh-piece">⬠ Déclarer pièce(s)</button>' : ''}</div>`;
      if (!h) return;
      box.insertAdjacentHTML('beforeend', h);
      const on = (id, ev, fn) => { const e = $('#' + id); if (e) e.addEventListener(ev, fn); };
      on('zp-lib', 'change', e => { Doc.tx('Numéro de pièce', () => { Doc.touch(o); o.piece = Object.assign({}, o.piece, { libelle: e.target.value.trim() }); }); });
      on('zp-lib2', 'click', () => ZPlan.editerPiece(o));
      on('zp-aff', 'change', e => { Doc.tx('Étiquette', () => { Doc.touch(o); o.piece = Object.assign({}, o.piece, { afficher: e.target.checked }); }); });
      on('zp-t', 'change', e => { Doc.tx('Étiquette', () => { Doc.touch(o); o.piece = Object.assign({}, o.piece, { taille: Math.max(1, +e.target.value || 8) }); }); });
      on('zp-retirer', 'click', () => { Doc.tx('Retirer la pièce', () => { Doc.touch(o); delete o.piece; }); Outils.changementSel(); });
      on('zs-edit', 'click', () => ZPlan.editerSymbole(o));
      on('zo-t', 'change', e => { const coul = { porte: '#2563eb', fenetre: '#0ea5e9', baie: '#7c3aed' }[e.target.value]; Doc.tx('Type d\'ouverture', () => { Doc.touch(o); o.ouverture = Object.assign({}, o.ouverture, { type: e.target.value }); o.style = Object.assign({}, o.style, { stroke: coul }); }); });
      on('zh-hach', 'click', () => ZPlan.hachures(formes));
      $$('[data-ouv]', box).forEach(b => b.addEventListener('click', () => {
        const type = b.dataset.ouv, coul = { porte: '#2563eb', fenetre: '#0ea5e9', baie: '#7c3aed' }[type], ech = Doc.d.echelle || 100;
        Doc.tx('Déclarer ouverture', () => { const cal = Doc.calquePourRole('ouvertures'); for (const x of traits.filter(t => Doc.modifiable(t))) { Doc.touch(x); x.ouverture = { type, largeur: Math.round(Geom.pathLength(x.path) / MM * ech / 10) / 100 }; x.style = Object.assign({}, x.style, { stroke: coul, sw: Math.max(1.2, x.style.sw || 0) }); if (cal) x.calque = cal.id; } });
        Outils.changementSel();
      }));
      on('zh-piece', 'click', () => ZPlan.declarerPieces(formes.filter(x => !x.piece && ZPlan.ferme(x) && Doc.modifiable(x))));
    };
  }
};

/* calques fichiers d'un plan de la base (table plan_layers, partagée avec PRV) : image, SVG, PDF, DXF superposés au plan */
const ZFichiers = {
  cache: {},
  async contenu(l) {
    if (this.cache[l.id]) return this.cache[l.id];
    const c = await ZB.call('layerContent', l.id);
    if (!c) return null;
    if (c.erreur) throw new Error(c.erreur);
    let r;
    if (c.dataUrl) r = await new Promise((ok, ko) => { const im = new Image(); im.onload = () => ok({ href: c.dataUrl, w: im.naturalWidth, h: im.naturalHeight }); im.onerror = () => ko(new Error('image illisible')); im.src = c.dataUrl; });
    else if (c.type === 'fichier_svg') {
      const x = new DOMParser().parseFromString(c.texte, 'image/svg+xml').documentElement;
      const vb = (x.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
      const w = vb.length === 4 ? vb[2] : parseFloat(x.getAttribute('width')) || 1000, h = vb.length === 4 ? vb[3] : parseFloat(x.getAttribute('height')) || 700;
      r = { href: 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(c.texte))), w, h };
    } else if (c.type === 'fichier_dxf') { const s = Dxf.versSvg(c.texte); r = { href: 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(s.svg))), w: s.largeur, h: s.hauteur }; }
    else if (c.type === 'fichier_pdf') {
      const pdf = await ImportPdf.ouvrirDocument(new Uint8Array(c.octets));
      try {
        const page = await pdf.getPage(Math.min(pdf.numPages, (+l.page_index || 0) + 1)), vp0 = page.getViewport({ scale: 1 });
        const sc = Math.min(3, 2400 / Math.max(vp0.width, vp0.height)), vp = page.getViewport({ scale: sc });
        const cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
        const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
        await page.render({ canvasContext: ctx, viewport: vp, canvas: cv }).promise;
        r = { href: cv.toDataURL('image/png'), w: vp0.width, h: vp0.height };
      } finally { try { pdf.loadingTask.destroy(); } catch (e) { /* */ } }
    }
    this.cache[l.id] = r;
    return r;
  },
  /* place un calque fichier comme PRV : à l'échelle 1, la largeur du fichier = largeur du plan ; translation, rotation (autour du coin), échelle */
  geometrie(l, c) {
    const d = Doc.d, k = d.largeur / c.w * (+l.scale || 1), w = c.w * k, h = c.h * k, rot = +l.rotation || 0;
    const a = rot * Math.PI / 180, cx = (+l.offset_x || 0) + Math.cos(a) * w / 2 - Math.sin(a) * h / 2, cy = (+l.offset_y || 0) + Math.sin(a) * w / 2 + Math.cos(a) * h / 2;
    return { x: cx - w / 2, y: cy - h / 2, w, h, rot };
  },
  async charger(planId, layers) {
    if (!Doc.d) return;
    layers = layers || await ZB.call('layersFor', planId);
    const fichiers = layers.filter(l => String(l.layer_type).startsWith('fichier_'));
    const objets = [];
    for (const l of fichiers) {
      try { const c = await this.contenu(l); if (c) objets.push({ l, c }); } catch (e) { UI.toast(`Calque « ${l.name} » : ${e.message}`, 'erreur', 5000); }
    }
    const d = Doc.d, modifie = Doc.modifie;
    // reconstruit les calques fichiers (hors historique : ils viennent de la base)
    const anciens = new Set(d.calques.filter(c => c.role === 'fichier').map(c => c.id));
    d.objets = d.objets.filter(o => !anciens.has(o.calque));
    d.calques = d.calques.filter(c => c.role !== 'fichier');
    for (const { l, c } of objets.sort((a, b) => (+a.l.z_order || 0) - (+b.l.z_order || 0))) {
      const cal = { id: 'lf_' + l.id, nom: 'Fichier : ' + l.name, couleur: '#64748b', role: 'fichier', visible: !!+l.visible, verrou: true, motif: '', nommage: false };
      d.calques.splice(Math.min(1, d.calques.length), 0, cal);   // juste au-dessus du fond
      d.objets.push(Object.assign({ id: 'of_' + l.id, type: 'image', calque: cal.id, href: c.href, opacite: +l.opacity, origine: 'fichier', fichier: { layerId: l.id } }, this.geometrie(l, c)));
    }
    View.toutRedessiner(); Panneaux.calques();
    Doc.modifie = modifie;
  },
  async ouvrir() {
    const p = Doc.d && Doc.d.plan; if (!p) return;
    const dessiner = async (m) => {
      const L = (await ZB.call('layersFor', p.id)).filter(l => String(l.layer_type).startsWith('fichier_'));
      $('#lf-liste', m).innerHTML = L.length ? `<table class="grille grille-fichiers"><thead><tr><th>👁</th><th>Nom</th><th>Opacité</th><th>X (mm)</th><th>Y (mm)</th><th>Échelle</th><th>Rotation</th><th></th></tr></thead><tbody>${L.map(l => `<tr data-id="${l.id}">
        <td><input type="checkbox" data-k="visible" ${+l.visible ? 'checked' : ''}></td><td><input data-k="name" value="${esc(l.name)}"><small class="note">${esc(l.layer_type.replace('fichier_', ''))}</small></td>
        <td><input type="range" data-k="opacity" min="0.05" max="1" step="0.05" value="${+l.opacity}"></td><td><input type="number" data-k="offset_x" step="1" value="${Math.round((+l.offset_x || 0) / MM * 10) / 10}" style="width:70px"></td>
        <td><input type="number" data-k="offset_y" step="1" value="${Math.round((+l.offset_y || 0) / MM * 10) / 10}" style="width:70px"></td><td><input type="number" data-k="scale" step="0.01" min="0.001" value="${+l.scale || 1}" style="width:70px"></td>
        <td><input type="number" data-k="rotation" step="1" value="${+l.rotation || 0}" style="width:60px"></td><td><button data-x="${l.id}" class="danger">🗑</button></td></tr>`).join('')}</tbody></table>` : '<p class="note">Aucun calque fichier. Ajoutez un plan de masse, une photo aérienne, un plan DAO (DXF) ou une autre page PDF à superposer.</p>';
      $$('tr[data-id]', m).forEach(tr => $$('[data-k]', tr).forEach(i => i.addEventListener('change', async () => {
        const k = i.dataset.k; let v = i.type === 'checkbox' ? (i.checked ? 1 : 0) : i.value;
        if (k === 'offset_x' || k === 'offset_y') v = (+v || 0) * MM; else if (k !== 'name') v = +v;
        await ZB.run('updateLayer', +tr.dataset.id, { [k]: v });
        await this.charger(p.id);
      })));
      $$('[data-x]', m).forEach(b => b.addEventListener('click', async () => { if (await ZB.run('deleteLayer', +b.dataset.x) !== undefined) { delete this.cache[b.dataset.x]; await this.charger(p.id); dessiner(m); } }));
    };
    await UI.modale({ titre: '🗂 Calques fichiers du plan', html: `<p class="note">Fichiers superposés au plan (partagés avec PDF Room Vectorizer par la base). À l'échelle 1, le fichier occupe la largeur du plan ; X / Y placent son coin haut-gauche.</p><div id="lf-liste"></div><div class="boutons"><button id="lf-ajout" class="primaire">＋ Ajouter un fichier…</button></div>`,
      boutons: [{ id: 'ok', texte: 'Fermer', primaire: true }],
      onOpen: m => { dessiner(m); $('#lf-ajout', m).onclick = async () => { const id = await ZB.run('addLayerFile', p.id); if (id) { await this.charger(p.id); dessiner(m); } }; } });
  }
};
