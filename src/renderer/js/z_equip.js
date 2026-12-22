/* Vue « Équipements » : listing des symboles numérotés de tous les plans (repère, champs, coefficients),
   modification, renumérotation, export Excel, catalogue des types d'équipement. */
'use strict';
const ZEquip = {
  lignes: [], types: [], planId: '',
  repere(s) { const t = this.types.find(x => x.code === s.type_code) || {}; const pre = s.prefix || t.prefix || ''; const n = String(parseInt(s.numero, 10) || 0).padStart(2, '0'); return pre ? `${pre}-${n}` : n; },
  init(el) {
    this.el = el;
    el.innerHTML = `
      <div class="z-barre">
        <label>Plan <select id="ze-plan" style="max-width:340px"></select></label>
        <button id="ze-renum" title="Renuméroter les équipements du plan (par type, puis de haut en bas et de gauche à droite)">🔢 Renuméroter</button>
        <button id="ze-export" class="primaire" title="Exporter le listing (une colonne par coefficient)">📤 Exporter le listing Excel</button>
        <span class="sep"></span>
        <button id="ze-types" title="Types d'équipement : libellé, préfixe du repère, couleur, coefficients par défaut">Catalogue des types…</button>
        <span class="espace"></span>
        <input id="ze-cherche" type="search" placeholder="🔍 Filtrer…" style="width:200px">
      </div>
      <div class="z-gauche"><div class="z-table-wrap" id="ze-wrap"></div><div class="z-pied" id="ze-pied"></div></div>`;
    $('#ze-plan', el).addEventListener('change', e => { this.planId = e.target.value; this.charger(); });
    $('#ze-cherche', el).addEventListener('input', () => this.dessiner());
    $('#ze-export', el).onclick = async () => { const f = await ZB.run('exportListing', +this.planId || null); if (f) UI.toast('Exporté : ' + f, 'ok', 6000); };
    $('#ze-renum', el).onclick = async () => {
      if (!this.planId) { UI.toast('Choisissez un plan.', 'info'); return; }
      if (Doc.d && Doc.d.plan && +Doc.d.plan.id === +this.planId && Doc.modifie) { UI.toast('Le plan est ouvert et modifié : enregistrez-le dans la base d\'abord, ou renumérotez depuis la vue Plan.', 'erreur', 6000); return; }
      const n = await ZB.run('renumber', +this.planId); if (n !== undefined) { UI.toast(n + ' équipement(s) renuméroté(s).', 'ok'); this.charger(); }
    };
    $('#ze-types', el).onclick = () => this.catalogue();
  },
  async rafraichir() {
    const [plans, types] = await Promise.all([ZB.run('listPlans'), ZB.run('symbolTypes')]);
    if (!plans || !types) return;
    this.types = types;
    $('#ze-plan', this.el).innerHTML = '<option value="">(tous les plans)</option>' + plans.map(p => `<option value="${p.id}" ${String(p.id) === String(this.planId) ? 'selected' : ''}>Bât. ${esc(p.batiment)} · ${esc(p.niveau)} — ${esc(p.plan_name)}</option>`).join('');
    this.charger();
  },
  async charger() { const l = await ZB.run('listing', +this.planId || null); if (!l) return; this.lignes = l; this.dessiner(); },
  coefNoms() { const n = []; for (const r of this.lignes) for (const c of r.coefficients) if (!n.includes(c.nom)) n.push(c.nom); return n; },
  dessiner() {
    const t = $('#ze-cherche', this.el).value.trim().toLowerCase();
    const L = this.lignes.filter(r => !t || [this.repere(r), r.type_label, r.description, r.lieu, r.plan_name, r.batiment, r.niveau, r.commentaires].some(v => String(v || '').toLowerCase().includes(t)));
    const noms = this.coefNoms();
    const wrap = $('#ze-wrap', this.el);
    if (!this.lignes.length) { wrap.innerHTML = '<div class="z-vide"><h3>Aucun équipement</h3><p>Placez des équipements sur un plan (vue 🗺 Plan, outil ⊕ Équipement) puis enregistrez le plan dans la base.</p></div>'; $('#ze-pied', this.el).textContent = ''; return; }
    wrap.innerHTML = `<table class="z-table"><thead><tr><th>Repère</th><th>N°</th><th>Type</th><th>Bâtiment</th><th>Niveau</th><th>Plan</th><th>Description</th><th>Lieu</th><th>Fréquence de relevé</th><th>Critère de conformité</th><th>Commentaires</th>${noms.map(n => `<th>${esc(n)}</th>`).join('')}</tr></thead><tbody>
      ${L.map(r => { const v = Object.fromEntries(r.coefficients.map(c => [c.nom, c.valeur])); return `<tr data-id="${r.id}"><td><b>${esc(this.repere(r))}</b></td><td class="num">${esc(r.numero)}</td><td>${esc(r.type_label || r.type_code)}</td><td>${esc(r.batiment)}</td><td>${esc(r.niveau)}</td><td>${esc(r.plan_name)}</td><td>${esc(r.description)}</td><td>${esc(r.lieu)}</td><td>${esc(r.frequence_releve)}</td><td>${esc(r.critere_conformite)}</td><td>${esc(r.commentaires)}</td>${noms.map(n => `<td class="num">${esc(v[n] ?? '')}</td>`).join('')}</tr>`; }).join('')}
      </tbody></table>`;
    $('#ze-pied', this.el).innerHTML = `<span>${L.length} équipement(s)</span><span class="note">Double-clic : modifier · clic droit : supprimer</span>`;
    $$('tr[data-id]', wrap).forEach(tr => {
      tr.addEventListener('dblclick', () => this.editer(this.lignes.find(r => r.id === +tr.dataset.id)));
      tr.addEventListener('contextmenu', e => { e.preventDefault(); const r = this.lignes.find(x => x.id === +tr.dataset.id); ZB.menu(e.clientX, e.clientY, [{ texte: 'Modifier…', action: () => this.editer(r) }, { texte: 'Supprimer l\'équipement', action: () => this.supprimer(r) }]); });
    });
  },
  ouvertModifie(r) { return Doc.d && Doc.d.plan && +Doc.d.plan.id === +r.plan_id; },
  async editer(r) {
    const v = await ZEquip.dialogue(r, this.types);
    if (!v) return;
    if (await ZB.run('updateSymbol', r.id, v) === undefined) return;
    if (this.ouvertModifie(r)) ZPlan.majSymboleDepuisBase(r.id, v);
    UI.toast('Équipement modifié.', 'ok'); this.charger();
  },
  async supprimer(r) {
    if (!await UI.confirmer('Supprimer', `Supprimer l'équipement ${esc(this.repere(r))} du plan ${esc(r.plan_name)} ?`, 'Supprimer')) return;
    if (await ZB.run('deleteSymbol', r.id) === undefined) return;
    if (this.ouvertModifie(r)) ZPlan.supprimerSymboleDepuisBase(r.id);
    this.charger();
  },
  /* fenêtre de saisie d'un équipement (utilisée aussi depuis le plan) */
  async dialogue(s, types, nom) {
    const t = (types || this.types).find(x => x.code === s.type_code) || {};
    let coefs = (s.coefficients || []).map(c => ({ nom: c.nom, valeur: c.valeur }));
    let out = null;
    const r = await UI.modale({ titre: `⊕ Équipement ${esc(this.repere(Object.assign({ prefix: t.prefix }, s)))} — ${esc(t.label || s.type_code)}`, html: `
      <div class="z-form">
        ${nom !== undefined ? `<div class="champ large"><span>Nom (étiquette sur le plan)</span><input id="sy-nom" value="${esc(nom)}" title="Même nom que l'élément dans son calque : le modifier ici renomme l'équipement"></div>` : ''}
        <div class="champ"><span>Type</span><select id="sy-type">${(types || this.types).map(x => `<option value="${esc(x.code)}" ${x.code === s.type_code ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select></div>
        <div class="champ"><span>Numéro</span><input id="sy-num" type="number" min="1" value="${esc(s.numero || 1)}"></div>
        <div class="champ large"><span>Description</span><input id="sy-desc" value="${esc(s.description || '')}"></div>
        <div class="champ large"><span>Lieu</span><input id="sy-lieu" value="${esc(s.lieu || '')}"></div>
        <div class="champ"><span>Fréquence de relevé</span><select id="sy-freq">${ZB.options(Z.FREQUENCES_RELEVE.includes(s.frequence_releve || '') ? Z.FREQUENCES_RELEVE : Z.FREQUENCES_RELEVE.concat([s.frequence_releve]), s.frequence_releve || '')}</select></div>
        <div class="champ"><span>Critère de conformité</span><input id="sy-crit" value="${esc(s.critere_conformite || '')}"></div>
        <div class="champ large"><span>Commentaires</span><textarea id="sy-com" rows="2">${esc(s.commentaires || '')}</textarea></div>
      </div>
      <h4>Coefficients <button id="sy-cajout" style="min-height:24px;padding:0 8px">＋</button> <button id="sy-cdef" style="min-height:24px;padding:0 8px" title="Coefficients par défaut du type">↺ par défaut</button></h4>
      <div class="coefs" id="sy-coefs"></div>`,
    boutons: [{ id: 'non', texte: 'Annuler' }, { id: 'ok', texte: '💾 Enregistrer', primaire: true, avant: m => {
      const lus = $$('#sy-coefs .c', m).map(d => ({ nom: $('[data-k=nom]', d).value.trim(), valeur: $('[data-k=valeur]', d).value.trim() })).filter(c => c.nom);
      out = { type_code: $('#sy-type', m).value, numero: parseInt($('#sy-num', m).value, 10) || 1, description: $('#sy-desc', m).value, lieu: $('#sy-lieu', m).value,
        frequence_releve: $('#sy-freq', m).value, critere_conformite: $('#sy-crit', m).value, commentaires: $('#sy-com', m).value, coefficients: lus };
      if ($('#sy-nom', m)) out.nom = $('#sy-nom', m).value.trim();
    } }],
    onOpen: m => {
      const dessiner = () => {
        $('#sy-coefs', m).innerHTML = '<b>Nom</b><b>Valeur</b><span></span>' + coefs.map((c, i) => `<span class="c" style="display:contents"><input data-k="nom" value="${esc(c.nom)}"><input data-k="valeur" value="${esc(c.valeur)}"><button data-i="${i}" title="Retirer">✕</button></span>`).join('');
        $$('#sy-coefs button', m).forEach(b => { b.onclick = () => { lire(); coefs.splice(+b.dataset.i, 1); dessiner(); }; });
      };
      const lire = () => { coefs = $$('#sy-coefs .c', m).map(d => ({ nom: $('[data-k=nom]', d).value, valeur: $('[data-k=valeur]', d).value })); };
      $('#sy-cajout', m).onclick = () => { lire(); coefs.push({ nom: '', valeur: '' }); dessiner(); };
      $('#sy-cdef', m).onclick = () => {
        lire();
        const tt = (types || this.types).find(x => x.code === $('#sy-type', m).value) || {};
        for (const n of String(tt.coefficients_defaut || '').split(',').map(x => x.trim()).filter(Boolean)) if (!coefs.some(c => c.nom === n)) coefs.push({ nom: n, valeur: '' });
        dessiner();
      };
      dessiner();
    } });
    return r === 'ok' ? out : null;
  },
  /* image d'un équipement : PNG de 128 px au plus (le SVG léger est gardé tel quel), enregistrée dans la base partagée */
  async choisirImage() {
    const f = await api.openImage(); if (!f) return null;
    if (/^data:image\/svg/.test(f.dataUrl) && f.dataUrl.length < 80000) return f.dataUrl;
    const im = new Image();
    await new Promise((ok, ko) => { im.onload = ok; im.onerror = () => ko(new Error('Image illisible.')); im.src = f.dataUrl; });
    const k = Math.min(1, 128 / Math.max(im.naturalWidth || 128, im.naturalHeight || 128));
    const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round((im.naturalWidth || 128) * k)); cv.height = Math.max(1, Math.round((im.naturalHeight || 128) * k));
    cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
    return cv.toDataURL('image/png');
  },
  async catalogue() {
    let types = await ZB.run('symbolTypes'); if (!types) return;
    const icones = {};
    for (const t of types) icones[t.code] = (typeof ZPlan !== 'undefined' && ZPlan.icones[t.code]) || (t.icon_file ? await ZB.run('symbolIcon', t.icon_file) : '') || '';
    const images = {};
    let nouvelleImage = '';
    // calque où se place chaque équipement : réglage du poste (configuration), « automatique » = calque du même nom
    const choixCal = Doc.cfg.calques.filter(c => !['fond', 'fichier'].includes(c.role));
    const selCal = (val, attr) => `<select ${attr} title="Calque où l'équipement est placé sur le plan"><option value="">Automatique</option>${choixCal.map(c => `<option value="${esc(c.id)}" ${c.id === val ? 'selected' : ''}>${esc(c.nom)}</option>`).join('')}</select>`;
    const cals = Doc.cfg.equipCalques || {};
    const ligne = t => `<tr data-code="${esc(t.code)}"><td><img class="ct-ic" src="${esc(icones[t.code] || '')}" alt=""> <button data-img="${esc(t.code)}" title="Choisir l'image de l'équipement">🖼</button></td><td><code>${esc(t.code)}</code></td><td><input data-k="label" value="${esc(t.label)}"></td><td>${selCal(cals[t.code] || '', 'data-cal')}</td><td><input data-k="prefix" value="${esc(t.prefix || '')}" style="width:70px"></td>
      <td><input type="color" data-k="color" value="${/^#[0-9a-f]{6}$/i.test(t.color || '') ? t.color : '#ff0000'}"></td><td><input type="checkbox" data-k="is_balise" ${+t.is_balise ? 'checked' : ''}></td>
      <td><input data-k="coefficients_defaut" value="${esc(t.coefficients_defaut || '')}" placeholder="Kp,Kd,…"></td><td><input type="number" data-k="ordre" value="${esc(t.ordre || 0)}" style="width:60px"></td></tr>`;
    const r = await UI.modale({ titre: 'Catalogue des types d\'équipement', html: `<p class="note">Partagé par tous les postes (base). Le préfixe forme le repère (ex. BG-03). Les types sans icône sont dessinés par un disque de la couleur choisie.</p>
      <table class="grille" id="ct"><thead><tr><th>Image</th><th>Code</th><th>Libellé</th><th>Calque</th><th>Préfixe</th><th>Couleur</th><th>Balise</th><th>Coefficients par défaut</th><th>Ordre</th></tr></thead><tbody>${types.map(ligne).join('')}</tbody></table>
      <h4>＋ Nouvel équipement</h4><div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap"><img class="ct-ic" id="ct-img" src="" alt="" hidden><button id="ct-imgb">🖼 Image…</button><input id="ct-label" placeholder="libellé (ex. Balise neutron)" style="flex:1">${selCal('', 'id="ct-cal"')}<input id="ct-prefix" placeholder="préfixe" style="width:80px"><input id="ct-code" placeholder="code (facultatif)" style="width:150px"></div>`,
    onOpen: m => {
      $$('[data-img]', m).forEach(b => { b.onclick = async () => { try { const u = await this.choisirImage(); if (u) { images[b.dataset.img] = u; b.previousElementSibling.src = u; } } catch (e) { UI.erreur(e); } }; });
      $('#ct-imgb', m).onclick = async () => { try { const u = await this.choisirImage(); if (u) { nouvelleImage = u; $('#ct-img', m).src = u; $('#ct-img', m).hidden = false; } } catch (e) { UI.erreur(e); } };
    },
    boutons: [{ id: 'non', texte: 'Annuler' }, { id: 'ok', texte: '💾 Enregistrer', primaire: true, avant: async m => {
      const map = {};
      for (const tr of $$('#ct tbody tr', m)) {
        const t = Object.assign({}, types.find(x => x.code === tr.dataset.code));
        const sc = $('[data-cal]', tr); if (sc && sc.value) map[t.code] = sc.value;
        $$('[data-k]', tr).forEach(i => { t[i.dataset.k] = i.type === 'checkbox' ? (i.checked ? 1 : 0) : i.value; });
        t.icon_file = images[t.code] || t.icon_file || '';
        await ZB.call('saveSymbolType', t);
      }
      const label = $('#ct-label', m).value.trim();
      let code = $('#ct-code', m).value.trim() || label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      code = code.replace(/[^\w-]+/g, '_').replace(/^_|_$/g, '');
      if (label && code) {
        while (types.some(x => x.code === code)) code += '_2';
        const prefix = $('#ct-prefix', m).value.trim() || label.split(/\s+/).map(w => w[0]).join('').toUpperCase().slice(0, 4);
        await ZB.call('saveSymbolType', { code, label, prefix, color: '#2563eb', is_balise: 0, coefficients_defaut: '', ordre: types.length + 1, icon_file: nouvelleImage });
        if ($('#ct-cal', m).value) map[code] = $('#ct-cal', m).value;
      }
      const cfg = structuredClone(Doc.cfg); cfg.equipCalques = map;
      Doc.cfg = await api.setConfig(cfg);
    } }] });
    if (r === 'ok') {
      UI.toast('Catalogue enregistré.', 'ok'); this.types = await ZB.run('symbolTypes') || this.types;
      ZPlan.typesSymboles = null; for (const c of Object.keys(images)) delete ZPlan.icones[c];
      if (ZPlan.panneauEquip) { const b = $('#o-equip'); if (b) delete b.dataset.ok; await ZPlan.panneauEquip(); }
      if (this.el) this.dessiner();
    }
  }
};
Vues.enregistrer('equip', ZEquip);
