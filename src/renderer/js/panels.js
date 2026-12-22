/* Panneau de droite : calques, propriétés de la sélection, palette des miniatures */
'use strict';
const Panneaux = {
  init() {
    $$('#panneau .onglets button').forEach(b => b.addEventListener('click', () => this.onglet(b.dataset.onglet)));
  },
  onglet(n) {
    if (n === 'minis') { n = 'equip'; if (typeof ZPlan !== 'undefined') ZPlan.minisOuverts = true; }
    $$('#panneau .onglets button').forEach(b => b.classList.toggle('actif', b.dataset.onglet === n));
    $$('#panneau .onglet').forEach(o => o.classList.toggle('actif', o.id === 'o-' + n));
    if (n === 'export' && typeof ZExportPanneau !== 'undefined') ZExportPanneau.rendre();
  },
  tout() { this.calques(); this.props(); this.minis(); if (typeof ZExportPanneau !== 'undefined' && $('#o-export.actif')) ZExportPanneau.rendre(); },

  /* ---------- calques ---------- */
  calques() {
    const box = $('#o-calques');
    if (!Doc.d) { box.innerHTML = '<p class="note">Aucun plan ouvert.</p>'; return; }
    const cfg = Doc.cfg, d = Doc.d;
    const compte = new Map(); for (const o of d.objets) compte.set(o.calque, (compte.get(o.calque) || 0) + 1);
    const dispo = cfg.calques.filter(c => !Doc.calqueParCfg(c.id));
    box.innerHTML = `
      <label class="case-nommage" title="Interrupteur général. La coche N de chaque calque active le nommage dans ce calque."><input type="checkbox" id="c-nommage" ${cfg.nommageAuto ? 'checked' : ''}> Prise en compte nommage automatique</label>
      <div id="c-liste">${[...d.calques].reverse().map(c => `
        <div class="ligne-calque ${c.id === d.actif ? 'actif' : ''}" data-id="${c.id}" title="Clic : calque actif · double-clic : propriétés">
          <button data-a="deplier" class="deplier" title="Afficher / masquer les éléments du calque">${this.ouverts.has(c.id) ? '▾' : '▸'}</button>
          <span class="pastille" style="background:${esc(c.couleur || '#ccc')}"></span>
          <label class="nommage-calque" title="Nommage automatique dans ce calque${c.motif ? ' (' + esc(c.motif) + ')' : ''}"><input type="checkbox" data-a="nommage" ${c.nommage ? 'checked' : ''} ${cfg.nommageAuto ? '' : 'disabled'}>N</label>
          <span class="nom" title="${esc(c.nom)}${c.motif ? ' — nommage ' + esc(c.motif) : ''}">${esc(c.nom)} ${c.nommage && c.motif ? `<span class="motif">${esc(c.motif)}</span>` : ''}</span>
          <span class="nb">${compte.get(c.id) || 0}</span>
          <button data-a="vis" title="Afficher / masquer" class="${c.visible === false ? 'masque' : ''}">👁</button>
          <button data-a="verrou" title="Verrouiller / déverrouiller">${c.verrou ? '🔒' : '🔓'}</button>
          <button data-a="monter" title="Monter">▲</button><button data-a="descendre" title="Descendre">▼</button>
          <button data-a="edit" title="Propriétés du calque">✎</button>
          <button data-a="suppr" title="Supprimer le calque">🗑</button>
        </div>${this.ouverts.has(c.id) ? this.objetsCalque(c) : ''}`).join('')}</div>
      <h3>Ajouter un calque</h3>
      <div class="boutons"><select id="c-ajout" style="flex:1">${dispo.map(c => `<option value="${c.id}">${esc(c.nom)}${c.motif ? ' — ' + esc(c.motif) : ''}</option>`).join('')}<option value="__libre">Calque libre…</option></select><button id="c-ajouter" class="primaire">＋ Ajouter</button></div>
      <p class="note">La liste des calques prédéfinis et leur nommage initial se règlent dans ⚙ Configuration → Calques.</p>
      <div class="boutons"><button id="c-tout-voir">Tout afficher</button><button id="c-solo">Isoler le calque actif</button></div>`;
    $('#c-nommage').addEventListener('change', async e => { cfg.nommageAuto = e.target.checked; Tools_contexte(); try { Doc.cfg = await api.setConfig(cfg); } catch (err) { UI.erreur(err); } UI.toast('Nommage automatique ' + (cfg.nommageAuto ? 'activé' : 'désactivé'), 'info', 1500); });
    $$('.ligne-calque', box).forEach(l => {
      const id = l.dataset.id;
      l.addEventListener('click', e => {
        const a = e.target.dataset.a;
        if (!a) { d.actif = id; this.calques(); Tools_contexte(); return; }
        e.stopPropagation();
        const c = Doc.calque(id), L = d.calques, i = L.indexOf(c);
        if (a === 'edit') { this.editerCalque(c); return; }
        if (a === 'deplier') { if (this.ouverts.has(id)) this.ouverts.delete(id); else this.ouverts.add(id); this.calques(); return; }
        if (a === 'suppr') { this.supprimerCalque(c); return; }
        if (a === 'nommage') {
          const on = e.target.checked;
          if (on && !c.motif) c.motif = Defaults.motifPour(c.nom);
          Doc.tx('Nommage du calque', () => { c.nommage = on; });
          // retenu aussi dans la configuration pour les prochains plans
          const k = cfg.calques.find(x => x.id === c.cfg); if (k) { k.nommage = on; if (on && !k.motif) k.motif = c.motif; api.setConfig(cfg).then(r => { Doc.cfg = r; }).catch(UI.erreur); }
          UI.toast(`Nommage automatique ${on ? 'activé' : 'désactivé'} pour « ${c.nom} »${on ? ' (' + c.motif + ')' : ''}`, 'info', 1800);
          Tools_contexte(); return;
        }
        Doc.tx('Calque', () => {
          if (a === 'vis') c.visible = c.visible === false;
          else if (a === 'verrou') c.verrou = !c.verrou;
          else if (a === 'monter' && i < L.length - 1) { L.splice(i, 1); L.splice(i + 1, 0, c); }
          else if (a === 'descendre' && i > 0) { L.splice(i, 1); L.splice(i - 1, 0, c); }
        });
        if (a === 'vis' || a === 'verrou') { for (const o of Outils.objets()) if (o.calque === id) Outils.sel.delete(o.id); Outils.changementSel(); }
      });
      l.addEventListener('dblclick', e => { if (!e.target.dataset.a) this.editerCalque(Doc.calque(id)); });
    });
    this.lierObjets(box);
    $('#c-ajouter').addEventListener('click', async () => {
      const v = $('#c-ajout').value;
      if (v === '__libre') {
        const nom = await this.demander('Nouveau calque', 'Nom du calque', 'Calque ' + (d.calques.length + 1)); if (!nom) return;
        Doc.tx('Nouveau calque', () => { const c = { id: Doc.uid('l'), nom, couleur: '#374151', visible: true, verrou: false, motif: '', nommage: false, role: '', epaisseur: 0.8, remplissage: 'none' }; d.calques.push(c); d.actif = c.id; });
      } else Doc.tx('Ajouter un calque', () => { const c = Doc.ajouterCalqueCfg(v); if (c) d.actif = c.id; });
    });
    $('#c-tout-voir').addEventListener('click', () => Doc.tx('Afficher les calques', () => d.calques.forEach(c => { c.visible = true; })));
    $('#c-solo').addEventListener('click', () => Doc.tx('Isoler le calque', () => d.calques.forEach(c => { c.visible = c.id === d.actif; })));
  },
  /* ---------- éléments d'un calque (comme le panneau Calques et objets d'Inkscape) ---------- */
  ouverts: new Set(),
  MAX_OBJETS: 400,
  iconeType: { path: '〰', rect: '▭', ellipse: '◯', text: 'T', mini: '⚑', image: '🖼', point: '📍' },
  nomObjet(o) {
    if (o.nom) return o.nom;
    if (o.type === 'text') return '« ' + String(o.texte || '').split('\n')[0].slice(0, 30) + ' »';
    return (typeof Nommage !== 'undefined' ? ({ path: 'Chemin', rect: 'Rectangle', ellipse: 'Ellipse', mini: 'Miniature', image: 'Image', point: 'Point' })[o.type] : o.type) || o.type;
  },
  objetsCalque(c) {
    const L = Doc.d.objets.filter(o => o.calque === c.id).reverse();
    const vus = L.slice(0, this.MAX_OBJETS);
    return `<div class="objets-calque" data-cal="${c.id}">${vus.map(o => `<div class="ligne-objet ${Outils.sel.has(o.id) ? 'sel' : ''}" data-obj="${esc(o.id)}" title="Clic : sélectionner (Maj : ajouter) · double-clic sur le nom : renommer">
        <span class="ic">${o.sym ? '⊕' : this.iconeType[o.type] || '•'}</span><span class="nom-o ${o.nom ? '' : 'sans'}">${esc(this.nomObjet(o))}</span>
        <button data-oa="zoom" title="Centrer la vue sur l'élément">⌖</button><button data-oa="suppr" title="Supprimer l'élément">✕</button></div>`).join('')}
      ${L.length > vus.length ? `<p class="note">… et ${L.length - vus.length} autres éléments (sélectionnez-les sur le plan).</p>` : ''}${L.length ? '' : '<p class="note">Calque vide.</p>'}</div>`;
  },
  lierObjets(box) {
    $$('.ligne-objet', box).forEach(l => {
      const id = l.dataset.obj;
      l.addEventListener('click', e => {
        const o = Doc.objet(id); if (!o) return;
        const a = e.target.dataset.oa;
        if (a === 'suppr') { e.stopPropagation(); if (Doc.modifiable(o)) Doc.tx('Supprimer', () => Doc.supprimer([id])); else UI.toast('Calque masqué ou verrouillé.', 'info'); return; }
        if (a === 'zoom') { e.stopPropagation(); const b = View.bbox(o), m = Math.max(b.w, b.h, 40); View.ajuster({ x: b.x - m, y: b.y - m, w: b.w + 2 * m, h: b.h + 2 * m }); }
        if (e.target.tagName === 'INPUT') return;
        if (Outils.outil !== 'select' && Outils.outil !== 'noeuds') Outils.choisir('select');
        if (e.shiftKey || e.ctrlKey) Outils.basculer(id); else Outils.selectionner([id]);
      });
      const nom = l.querySelector('.nom-o');
      nom.addEventListener('dblclick', e => { e.stopPropagation(); this.renommerEnLigne(l, Doc.objet(id)); });
    });
  },
  renommerEnLigne(l, o) {
    if (!o) return;
    const span = l.querySelector('.nom-o');
    const inp = document.createElement('input'); inp.className = 'renommer'; inp.value = o.nom || '';
    span.replaceWith(inp); inp.focus(); inp.select();
    let fait = false;
    const valider = ok => {
      if (fait) return; fait = true;
      const v = inp.value.trim();
      if (ok && v !== (o.nom || '')) this.renommer(o, v); else this.calques();
    };
    inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') valider(true); else if (e.key === 'Escape') valider(false); });
    inp.addEventListener('blur', () => valider(true));
  },
  /* nom d'un élément : c'est aussi le texte de son étiquette (points, équipements) */
  renommer(o, nom) {
    if (nom && Doc.d.objets.some(x => x !== o && x.nom === nom)) UI.toast('⚠ Ce nom est déjà utilisé par un autre élément.', 'erreur');
    Doc.tx('Renommer', () => { Doc.touch(o); if (nom) o.nom = nom; else delete o.nom; o.auto = false; });
    Outils.changementSel();
  },
  /* sélection faite sur le plan : éléments surlignés dans les calques dépliés */
  marquerSel() {
    const box = $('#o-calques'); if (!box) return;
    let premier = null;
    $$('.ligne-objet', box).forEach(l => { const s = Outils.sel.has(l.dataset.obj); l.classList.toggle('sel', s); if (s && !premier) premier = l; });
    if (premier && box.classList.contains('actif')) premier.scrollIntoView({ block: 'nearest' });
  },
  async demander(titre, libelle, val = '') {
    let v = null;
    const r = await UI.modale({ titre, petite: true, html: `<div class="champ"><span>${esc(libelle)}</span><input id="dm-v" value="${esc(val)}"></div>`,
      boutons: [{ id: 'non', texte: 'Annuler' }, { id: 'ok', texte: 'Valider', primaire: true, avant: m => { v = $('#dm-v', m).value.trim(); } }],
      onOpen: (m, fin) => { const i = $('#dm-v', m); i.focus(); i.select(); i.addEventListener('keydown', e => { if (e.key === 'Enter') { v = i.value.trim(); fin('ok'); } }); } });
    return r === 'ok' ? v : null;
  },
  async supprimerCalque(c) {
    const nb = Doc.d.objets.filter(o => o.calque === c.id).length;
    if (Doc.d.calques.length < 2) { UI.toast('Le plan doit garder au moins un calque.', 'erreur'); return; }
    const ok = await UI.confirmer('Supprimer le calque', nb ? `Le calque « ${esc(c.nom)} » contient ${nb} objet(s), qui seront supprimés avec lui (annulable avec Ctrl+Z).` : `Supprimer le calque vide « ${esc(c.nom)} » ?`, 'Supprimer');
    if (!ok) return;
    Doc.tx('Supprimer le calque', () => { Doc.supprimer(Doc.d.objets.filter(o => o.calque === c.id).map(o => o.id)); Doc.d.calques = Doc.d.calques.filter(x => x.id !== c.id); if (Doc.d.actif === c.id) Doc.d.actif = Doc.d.calques[Doc.d.calques.length - 1].id; });
    Outils.vider();
    UI.toast(`Calque « ${c.nom} » supprimé`, 'ok', 2000);
  },
  async editerCalque(c) {
    const roles = Defaults.ROLES;
    const nb = Doc.d.objets.filter(o => o.calque === c.id).length;
    let v;
    const r = await UI.modale({ titre: '✎ Calque « ' + esc(c.nom) + ' »', petite: true, html: `
      <div class="champ"><span>Nom</span><input id="ec-nom" value="${esc(c.nom)}"></div>
      <div class="champ"><span>Couleur</span><input id="ec-coul" type="color" value="${esc(c.couleur || '#374151')}"></div>
      <div class="champ"><span>Épaisseur</span><span><input id="ec-ep" type="number" min="0" step="0.1" value="${c.epaisseur ?? 0.8}"> pt (nouvelles formes)</span></div>
      <div class="champ"><span>Remplissage</span><span><label><input id="ec-plein" type="checkbox" ${c.remplissage && c.remplissage !== 'none' ? 'checked' : ''}> <input id="ec-rempl" type="color" value="${esc(c.remplissage && c.remplissage !== 'none' ? c.remplissage : '#a7f3d0')}"></label></span></div>
      <div class="champ"><span>Motif de nom</span><input id="ec-motif" value="${esc(c.motif || '')}" placeholder="ex. LOC-{n:3}"></div>
      <div class="champ"><span></span><label><input id="ec-nommage" type="checkbox" ${c.nommage ? 'checked' : ''}> Nommage automatique dans ce calque</label></div>
      <div class="champ"><span>Rôle d'import</span><select id="ec-role">${roles.map(x => `<option value="${x.id}" ${x.id === (c.role || '') ? 'selected' : ''}>${esc(x.nom)}</option>`).join('')}</select></div>
      <p class="note">Motif : {n} numéro, {n:3} sur 3 chiffres, {calque}, {nom} (nom de la miniature), {date}.</p>
      <div class="champ"><span></span><label><input id="ec-appl" type="checkbox"> Appliquer la couleur et l'épaisseur aux ${nb} objets du calque</label></div>
      <div class="champ"><span></span><label><input id="ec-renum" type="checkbox"> Renommer tous les objets du calque selon le motif</label></div>`,
    boutons: [{ id: 'suppr', texte: '🗑 Supprimer le calque', danger: true }, { id: 'non', texte: 'Annuler' }, { id: 'ok', texte: 'Enregistrer', primaire: true, avant: m => {
      v = { nom: $('#ec-nom', m).value.trim() || c.nom, couleur: $('#ec-coul', m).value, epaisseur: +$('#ec-ep', m).value || 0, remplissage: $('#ec-plein', m).checked ? $('#ec-rempl', m).value : 'none',
        motif: $('#ec-motif', m).value.trim(), nommage: $('#ec-nommage', m).checked, role: $('#ec-role', m).value, appl: $('#ec-appl', m).checked, renum: $('#ec-renum', m).checked };
    } }] });
    if (r === 'suppr') { this.supprimerCalque(c); return; }
    if (r !== 'ok') return;
    Doc.tx('Propriétés du calque', () => {
      Object.assign(c, { nom: v.nom, couleur: v.couleur, epaisseur: v.epaisseur, remplissage: v.remplissage, motif: v.motif, nommage: v.nommage, role: v.role });
      const objs = Doc.d.objets.filter(o => o.calque === c.id);
      if (v.appl) for (const o of objs) { if (o.type === 'image' || o.type === 'mini') continue; Doc.touch(o); o.style = o.style || {}; if (o.type === 'text') o.style.fill = v.couleur; else { o.style.stroke = v.couleur; o.style.sw = v.epaisseur || o.style.sw; } }
      if (v.renum && v.motif) {
        for (const o of objs) { Doc.touch(o); delete o.nom; }
        for (const o of objs) { const mi = o.type === 'mini' ? Doc.d.minis[o.mini] : null; o.nom = Nommage.prochainNom(mi && mi.motif ? mi.motif : v.motif, { calque: c.nom, groupe: c.nom, nom: mi ? mi.nom : '' }, Doc.noms()); o.auto = true; }
      }
    });
  },

  /* ---------- propriétés ---------- */
  props() {
    const box = $('#o-props');
    if (!Doc.d) { box.innerHTML = ''; return; }
    const objs = Outils.objets();
    const ech = Doc.d.echelle || 100;
    const mm = v => Math.round(v / MM * 100) / 100;
    if (!objs.length) {
      const d = Doc.d;
      box.innerHTML = `<h3>Document</h3>
        <div class="champ"><span>Nom</span><input id="p-dnom" value="${esc(d.nom || '')}"></div>
        <div class="champ"><span>Échelle</span><span>1 : <input id="p-ech" type="number" min="1" step="1" value="${ech}"></span></div>
        <div class="champ"><span>Page</span><span>${UI.nombre(d.largeur / MM, 0)} × ${UI.nombre(d.hauteur / MM, 0)} mm</span></div>
        <div class="champ"><span>Source</span><span class="note">${esc(d.source || '—')}</span></div>
        <div class="champ"><span>Contenu</span><span>${d.objets.length} objets, ${d.calques.length} calques</span></div>
        <p class="note">Sélectionnez un objet pour modifier son nom, son calque, sa taille, son orientation, ses couleurs.</p>`;
      $('#p-dnom').addEventListener('change', e => { Doc.tx('Nom du plan', () => { Doc.d.nom = e.target.value; }); App.titre(); });
      $('#p-ech').addEventListener('change', e => { const v = Math.max(1, +e.target.value || 100); Doc.tx('Échelle', () => { Doc.d.echelle = v; }); });
      return;
    }
    const o = objs[0], un = objs.length === 1;
    const calOpts = Doc.d.calques.map(c => `<option value="${c.id}" ${objs.every(x => x.calque === c.id) ? 'selected' : ''}>${esc(c.nom)}</option>`).join('');
    const st = o.style || {};
    const aStyle = objs.some(x => x.type === 'path' || x.type === 'rect' || x.type === 'ellipse');
    let h = `<h3>${un ? esc(Outils.libelle(o)) : objs.length + ' objets'}</h3>`;
    if (un) h += `<div class="champ"><span>Nom</span><span style="display:flex;gap:4px"><input id="p-nom" value="${esc(o.nom || '')}" placeholder="(sans nom)"><button id="p-auto" title="Nom automatique selon le motif du calque">⟳</button></span></div>`;
    h += `<div class="champ"><span>Calque</span><select id="p-cal">${calOpts}${objs.every(x => x.calque === o.calque) ? '' : '<option selected disabled>(plusieurs)</option>'}</select></div>`;
    if (un) {
      if (o.type === 'rect' || o.type === 'mini' || o.type === 'image') h += `<div class="deux"><div class="champ"><span>X</span><input id="p-x" type="number" step="0.5" value="${mm(o.x)}"></div><div class="champ"><span>Y</span><input id="p-y" type="number" step="0.5" value="${mm(o.y)}"></div>
        <div class="champ"><span>Largeur</span><input id="p-w" type="number" step="0.5" min="0" value="${mm(o.w)}"></div><div class="champ"><span>Hauteur</span><input id="p-h" type="number" step="0.5" min="0" value="${mm(o.h)}"></div></div><p class="note">Dimensions en mm sur le papier (réel : ${UI.nombre(o.w / MM * ech / 1000, 2)} × ${UI.nombre(o.h / MM * ech / 1000, 2)} m)</p>`;
      if (o.type === 'ellipse') h += `<div class="deux"><div class="champ"><span>Centre X</span><input id="p-cx" type="number" step="0.5" value="${mm(o.cx)}"></div><div class="champ"><span>Centre Y</span><input id="p-cy" type="number" step="0.5" value="${mm(o.cy)}"></div>
        <div class="champ"><span>Rayon X</span><input id="p-rx" type="number" step="0.5" min="0" value="${mm(o.rx)}"></div><div class="champ"><span>Rayon Y</span><input id="p-ry" type="number" step="0.5" min="0" value="${mm(o.ry)}"></div></div>`;
      if (o.type === 'rect') h += `<div class="champ"><span>Arrondi</span><input id="p-arr" type="number" step="0.5" min="0" value="${mm(o.rx || 0)}"></div>`;
      if (o.type === 'text') h += `<div class="champ"><span>Texte</span><textarea id="p-txt" rows="3">${esc(o.texte)}</textarea></div>
        <div class="deux"><div class="champ"><span>Taille (pt)</span><input id="p-taille" type="number" step="0.5" min="0.5" value="${Math.round(o.taille * 100) / 100}"></div><div class="champ"><span>Couleur</span><input id="p-tcoul" type="color" value="${esc((o.style && o.style.fill) || '#000000')}"></div></div>
        <div class="deux"><div class="champ"><span>Police</span><select id="p-police">${['Arial', 'Calibri', 'Segoe UI', 'Times New Roman', 'Courier New'].map(f => `<option ${f === (o.police || 'Arial') ? 'selected' : ''}>${f}</option>`).join('')}</select></div><div class="champ"><span></span><label><input id="p-gras" type="checkbox" ${o.gras ? 'checked' : ''}> Gras</label></div></div>`;
      if (o.type === 'point') h += `<div class="champ"><span>Commentaire</span><input id="p-ptxt" value="${esc(o.texte || '')}" placeholder="affiché à côté du repère"></div>
        <div class="champ"><span>Couleur</span><input id="p-pcoul" type="color" value="${esc(Points.style(o).couleur)}"></div>
        <p class="note">Glisser l'étiquette la déplace seule ; glisser le repère déplace le point.</p>`;
      if (o.type !== 'path' && o.type !== 'point') h += `<div class="champ"><span>Orientation</span><span style="display:flex;gap:4px;align-items:center"><input id="p-rot" type="number" step="1" value="${Math.round((o.rot || 0) * 100) / 100}">° <button data-r="-90">⟲</button><button data-r="90">⟳</button><button data-r="0">0°</button></span></div>`;
      if (o.type === 'path') {
        const nb = o.path.sub.reduce((t, s) => t + s.n.length, 0), ferme = o.path.sub.some(s => s.closed);
        const L = Geom.pathLength(o.path) / MM * ech / 1000;
        h += `<div class="champ"><span>Géométrie</span><span>${o.path.sub.length} partie(s), ${nb} nœud(s)</span></div><div class="champ"><span>Longueur</span><span>${UI.nombre(L, 2)} m réels</span></div>`;
        if (ferme) h += `<div class="champ"><span>Surface</span><span>${UI.nombre(App.surface(o), 2)} m² réels</span></div>`;
      }
      if (o.type === 'rect' || o.type === 'ellipse') h += `<div class="champ"><span>Surface</span><span>${UI.nombre(App.surface(o), 2)} m² réels</span></div>`;
      if (o.type === 'mini') { const mi = Doc.d.minis[o.mini] || {}; h += `<div class="champ"><span>Miniature</span><span><img src="${esc(mi.image)}" style="width:22px;height:22px;object-fit:contain;vertical-align:middle"> ${esc(mi.nom || '')}</span></div>`; }
    }
    if (aStyle) {
      const strokeOn = st.stroke && st.stroke !== 'none' && st.sw > 0, fillOn = st.fill && st.fill !== 'none';
      h += `<h3>Style</h3>
        <div class="champ"><span>Contour</span><span><label><input id="p-sOn" type="checkbox" ${strokeOn ? 'checked' : ''}> <input id="p-s" type="color" value="${esc(strokeOn ? st.stroke : '#111827')}"></label> <input id="p-sw" type="number" min="0" step="0.1" value="${st.sw || 0}" title="épaisseur (pt)"> pt</span></div>
        <div class="champ"><span>Remplissage</span><span><label><input id="p-fOn" type="checkbox" ${fillOn ? 'checked' : ''}> <input id="p-f" type="color" value="${esc(fillOn ? st.fill : '#a7f3d0')}"></label></span></div>
        <div class="champ"><span>Transparence remplissage</span><span><input id="p-fo" type="range" min="0" max="1" step="0.05" value="${st.fillOpacity ?? 1}" style="flex:1"> <b id="p-fo-v">${Math.round((st.fillOpacity ?? 1) * 100)} %</b></span></div>
        <div class="champ"><span>Pointillés</span><select id="p-dash"><option value="">continu</option>${['4 2', '2 2', '8 3 2 3', '1 3'].map(v => `<option ${st.dash === v ? 'selected' : ''}>${v}</option>`).join('')}</select></div>`;
    }
    const opac = o.type === 'image' ? (o.opacite ?? 1) : ((o.style && o.style.opacity) ?? 1);
    h += `<div class="champ"><span>Opacité de l'objet</span><span><input id="p-opac" type="range" min="0.05" max="1" step="0.05" value="${opac}" style="flex:1"> <b id="p-opac-v">${Math.round(opac * 100)} %</b></span></div>`;
    if (un) h += `<div class="champ"><span>Note</span><input id="p-note" value="${esc(o.note || '')}" placeholder="(remarque, apparaît dans le récapitulatif)"></div>`;
    if (un && o.cree) h += `<p class="note">Inséré le ${new Date(o.cree).toLocaleString('fr-FR')}${o.auto ? ' · nom automatique' : ''}${o.origine ? ' · origine : ' + esc(o.origine) : ''}</p>`;
    if (objs.some(x => !Doc.modifiable(x))) h += '<p class="note">⚠ Certains objets sont sur un calque verrouillé ou masqué : non modifiables.</p>';
    box.innerHTML = h;
    const maj = (label, fn) => { Doc.tx(label, () => objs.filter(x => Doc.modifiable(x)).forEach(x => { Doc.touch(x); fn(x); })); };
    const num = id => { const e = $('#' + id); return e ? +e.value : NaN; };
    const on = (id, ev, fn) => { const e = $('#' + id); if (e) e.addEventListener(ev, fn); };
    on('p-nom', 'change', e => {
      const v = e.target.value.trim();
      if (v && Doc.d.objets.some(x => x !== o && x.nom === v)) UI.toast('⚠ Ce nom est déjà utilisé par un autre objet.', 'erreur');
      maj('Renommer', x => { x.nom = v || undefined; if (!v) delete x.nom; x.auto = false; }); Outils.changementSel();
    });
    on('p-auto', 'click', () => {
      const c = Doc.calque(o.calque);
      if (!c || !c.motif) { UI.toast('Le calque « ' + (c ? c.nom : '') + ' » n\'a pas de motif de nommage (voir ✎ du calque).', 'info'); return; }
      maj('Nom automatique', x => { const nom = x.nom; delete x.nom; const mi = x.type === 'mini' ? Doc.d.minis[x.mini] : null; x.nom = Nommage.prochainNom(mi && mi.motif ? mi.motif : c.motif, { calque: c.nom, groupe: c.nom, nom: mi ? mi.nom : '' }, Doc.noms().filter(n => n !== nom)); x.auto = true; });
      Outils.changementSel();
    });
    on('p-cal', 'change', e => Outils.versCalque(e.target.value));
    const geo = () => maj('Dimensions', x => {
      if (x.type === 'ellipse') { x.cx = num('p-cx') * MM; x.cy = num('p-cy') * MM; x.rx = Math.max(0, num('p-rx') * MM); x.ry = Math.max(0, num('p-ry') * MM); return; }
      x.x = num('p-x') * MM; x.y = num('p-y') * MM;
      const w = Math.max(0.01, num('p-w') * MM), hh = Math.max(0.01, num('p-h') * MM);
      if (x.type === 'mini') { if (Math.abs(w - x.w) > 1e-6) { x.h = x.h * w / x.w; x.w = w; } else if (Math.abs(hh - x.h) > 1e-6) { x.w = x.w * hh / x.h; x.h = hh; } } else { x.w = w; x.h = hh; }
      if (x.type === 'rect' && $('#p-arr')) x.rx = Math.max(0, num('p-arr') * MM);
    });
    ['p-x', 'p-y', 'p-w', 'p-h', 'p-cx', 'p-cy', 'p-rx', 'p-ry', 'p-arr'].forEach(id => on(id, 'change', () => { geo(); this.props(); }));
    on('p-txt', 'change', e => maj('Texte', x => { x.texte = e.target.value; }));
    on('p-ptxt', 'change', e => maj('Commentaire', x => { x.texte = e.target.value; }));
    on('p-pcoul', 'change', e => maj('Couleur du point', x => { x.pt = Object.assign({}, x.pt, { couleur: e.target.value }); }));
    on('p-taille', 'change', e => maj('Taille du texte', x => { x.taille = Math.max(0.5, +e.target.value || 10); }));
    on('p-tcoul', 'change', e => maj('Couleur du texte', x => { x.style = Object.assign({}, x.style, { fill: e.target.value }); }));
    on('p-police', 'change', e => maj('Police', x => { x.police = e.target.value; }));
    on('p-gras', 'change', e => maj('Gras', x => { x.gras = e.target.checked; }));
    on('p-rot', 'change', e => maj('Orientation', x => { x.rot = +e.target.value || 0; }));
    $$('#o-props [data-r]').forEach(b => b.addEventListener('click', () => { const v = +b.dataset.r; maj('Orientation', x => { x.rot = v === 0 ? 0 : (((x.rot || 0) + v) % 360 + 360) % 360; }); this.props(); }));
    // curseurs de transparence : aperçu en direct, une seule étape d'annulation
    const curseur = (id, label, applique) => {
      const el = $('#' + id); if (!el) return;
      let ouvert = false;
      el.addEventListener('input', () => {
        if (!ouvert) { ouvert = Doc.debut(label); objs.filter(x => Doc.modifiable(x)).forEach(x => Doc.touch(x)); }
        const v = +el.value;
        objs.filter(x => Doc.modifiable(x)).forEach(x => { applique(x, v); View.dessiner(x); });
        const lab = $('#' + id + '-v'); if (lab) lab.textContent = Math.round(v * 100) + ' %';
      });
      el.addEventListener('change', () => { if (ouvert) { ouvert = false; Doc.fin(); } });
    };
    curseur('p-opac', 'Opacité', (x, v) => {
      if (x.type === 'image') { x.opacite = v; return; }
      x.style = Object.assign({}, x.style); if (v < 1) x.style.opacity = v; else delete x.style.opacity;
    });
    curseur('p-fo', 'Transparence du remplissage', (x, v) => {
      if (x.type === 'text' || x.type === 'mini' || x.type === 'image') return;
      x.style = Object.assign({}, x.style); if (v < 1) x.style.fillOpacity = v; else delete x.style.fillOpacity;
    });
    const style = () => maj('Style', x => {
      if (x.type === 'text' || x.type === 'mini' || x.type === 'image') return;
      x.style = Object.assign({}, x.style);
      x.style.stroke = $('#p-sOn').checked ? $('#p-s').value : 'none';
      x.style.sw = $('#p-sOn').checked ? Math.max(0, +$('#p-sw').value || 0.5) : 0;
      x.style.fill = $('#p-fOn').checked ? $('#p-f').value : 'none';
      if ($('#p-dash').value) x.style.dash = $('#p-dash').value; else delete x.style.dash;
    });
    ['p-sOn', 'p-s', 'p-sw', 'p-fOn', 'p-f', 'p-dash'].forEach(id => on(id, 'change', style));
    on('p-note', 'change', e => maj('Note', x => { if (e.target.value.trim()) x.note = e.target.value.trim(); else delete x.note; }));
  },

  /* ---------- miniatures ---------- */
  minis() {
    const box = $('#o-minis');
    const cfg = Doc.cfg; if (!cfg || !box) return;
    const groupes = new Map();
    for (const m of cfg.miniatures) { const k = m.groupe || ''; if (!groupes.has(k)) groupes.set(k, []); groupes.get(k).push(m); }
    const nomG = k => { const c = cfg.calques.find(x => x.id === k); return c ? c.nom : 'Sans groupe (calque actif)'; };
    const coulG = k => { const c = cfg.calques.find(x => x.id === k); return c ? c.couleur : '#999'; };
    box.innerHTML = `<p class="note">Cliquez une miniature puis cliquez sur le plan (ou glissez-la sur le plan). Elle est rangée dans le calque de son groupe et nommée automatiquement.</p>` +
      [...groupes.entries()].map(([k, L]) => `<div class="minis-groupe"><h4><span class="pastille" style="display:inline-block;width:12px;height:12px;border-radius:3px;background:${esc(coulG(k))}"></span>${esc(nomG(k))}</h4>
        <div class="minis-grille">${L.map(m => `<div class="mini-carte ${Outils.miniChoisie === m.id ? 'actif' : ''}" draggable="true" data-id="${m.id}" title="${esc(m.nom)} — ${esc(nomG(k))}"><img src="${esc(m.image)}" alt=""><span>${esc(m.nom)}</span></div>`).join('')}</div></div>`).join('') +
      `<div class="boutons"><button id="m-config">⚙ Gérer les miniatures…</button></div>`;
    $$('.mini-carte', box).forEach(c => {
      c.addEventListener('click', () => Outils.choisirMini(c.dataset.id));
      c.addEventListener('dragstart', e => { e.dataTransfer.setData('text/vp-mini', c.dataset.id); e.dataTransfer.effectAllowed = 'copy'; });
    });
    $('#m-config').addEventListener('click', () => Config.ouvrir('minis'));
  }
};
function Tools_contexte() { Outils.contexte(); }
