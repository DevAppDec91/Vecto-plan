/* Vue « Tableau de zonage » : filtres, tri, colonnes affichées / figées / largeurs (mémorisées sur le poste),
   statut des lignes, ajout / modification / suppression, import et export Excel, plan du niveau sélectionné. */
'use strict';
const ZTableau = {
  champs: ['statut_ligne'].concat(Z.FIELD_ORDER),
  lignes: [], affichees: [], sel: new Set(), dernierClic: null,
  filtres: { batiment: '', niveau: '', local_code: '', type_zone: '', statut_ligne: '' }, texte: '',
  tri: null,
  etat: { cachees: [], figees: 2, largeurs: {}, plan: true },
  init(el) {
    this.el = el;
    try { Object.assign(this.etat, JSON.parse(localStorage.getItem('vp_zonage_table') || '{}')); } catch (e) { /* */ }
    el.innerHTML = `
      <div class="z-barre">
        <button id="zt-ajout" class="primaire" title="Ajouter un local">＋ Ajouter</button>
        <button id="zt-modif" title="Modifier la ligne sélectionnée (double-clic)">✎ Modifier</button>
        <button id="zt-suppr" class="danger" title="Supprimer les lignes sélectionnées">🗑 Supprimer</button>
        <button id="zt-statut" title="Couleur de fond des lignes sélectionnées">Statut ▾</button>
        <button id="zt-colonnes" title="Afficher / masquer, figer / libérer les colonnes, ajuster les largeurs">Colonnes ▾</button>
        <span class="sep"></span>
        <button id="zt-import" title="Importer un classeur Excel (format Complet ou Zonage RP, détecté automatiquement)">📥 Importer Excel</button>
        <button id="zt-export" title="Exporter dans le classeur Excel d'origine (format Complet)">📤 Exporter Excel</button>
        <button id="zt-recalc" title="Recalculer le zonage de toutes les lignes (règle V6.9)">∑ Recalculer</button>
        <span class="sep"></span>
        <label>Bât. <select id="zf-batiment"></select></label>
        <label>Niveau <select id="zf-niveau"></select></label>
        <label>Local <select id="zf-local_code"></select></label>
        <label>Type de zone <select id="zf-type_zone"></select></label>
        <label>Statut <select id="zf-statut_ligne"></select></label>
        <input id="zf-texte" type="search" placeholder="🔍 Rechercher…" style="width:180px">
        <span class="espace"></span>
        <label title="Afficher le plan du niveau de la ligne sélectionnée"><input id="zt-plan" type="checkbox"> Plan</label>
      </div>
      <div class="z-corps">
        <div class="z-gauche"><div class="z-table-wrap" id="zt-wrap"></div><div class="z-pied" id="zt-pied"></div></div>
        <div class="z-droite" id="zt-droite"></div>
      </div>`;
    const b = (id, f) => $('#' + id, el).addEventListener('click', f);
    b('zt-ajout', () => this.editer(null));
    b('zt-modif', () => { const r = this.selection()[0]; if (r) this.editer(r.id); else UI.toast('Sélectionnez une ligne.', 'info'); });
    b('zt-suppr', () => this.supprimer());
    b('zt-statut', e => this.menuStatut(e.currentTarget.getBoundingClientRect()));
    b('zt-colonnes', e => { const r = e.currentTarget.getBoundingClientRect(); this.menuColonnes(r.left, r.bottom, -1); });
    b('zt-import', () => this.importer());
    b('zt-export', async () => { const f = await ZB.run('exportComplet'); if (f) UI.toast('Exporté : ' + f, 'ok', 6000); });
    b('zt-recalc', async () => { const n = await ZB.run('recomputeAll'); if (n !== undefined) { UI.toast(n + ' ligne(s) recalculée(s).', 'ok'); this.rafraichir(); } });
    for (const f of Object.keys(this.filtres)) $('#zf-' + f, el).addEventListener('change', e => { this.filtres[f] = e.target.value; this.appliquer(); });
    $('#zf-texte', el).addEventListener('input', e => { this.texte = e.target.value; clearTimeout(this._t); this._t = setTimeout(() => this.appliquer(), 150); });
    $('#zt-plan', el).checked = this.etat.plan !== false;
    $('#zt-plan', el).addEventListener('change', e => { this.etat.plan = e.target.checked; this.sauver(); this.panneau(); });
    const wrap = $('#zt-wrap', el);
    wrap.addEventListener('mousedown', e => this.clic(e));
    wrap.addEventListener('dblclick', e => { const tr = e.target.closest('tr[data-id]'); if (tr) this.editer(+tr.dataset.id); });
    wrap.addEventListener('contextmenu', e => this.menuContexte(e));
    el.addEventListener('keydown', e => {
      if (UI.modaleOuverte || UI.enFocus()) return;
      if (e.key === 'Delete') this.supprimer();
      else if (e.key === 'Enter') { const r = this.selection()[0]; if (r) this.editer(r.id); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); this.sel = new Set(this.affichees.map(r => r.id)); this.dessinerSel(); }
    });
    el.tabIndex = 0;
  },
  sauver() { try { localStorage.setItem('vp_zonage_table', JSON.stringify(this.etat)); } catch (e) { /* */ } },
  async rafraichir() {
    const r = await ZB.run('listRecords', {}, '');
    if (!r) return;
    this.lignes = r;
    const ids = new Set(r.map(x => x.id));
    this.sel = new Set([...this.sel].filter(i => ids.has(i)));
    this.remplirFiltres();
    this.appliquer();
  },
  remplirFiltres() {
    const nat = (a, b) => a.localeCompare(b, 'fr', { numeric: true });
    for (const f of ['batiment', 'niveau', 'local_code', 'type_zone']) {
      const s = $('#zf-' + f, this.el), vals = [...new Set(this.lignes.map(r => String(r[f] ?? '')).filter(Boolean))].sort(nat);
      if (this.filtres[f] && !vals.includes(this.filtres[f])) this.filtres[f] = '';
      s.innerHTML = '<option value="">(tous)</option>' + vals.map(v => `<option ${v === this.filtres[f] ? 'selected' : ''}>${esc(v)}</option>`).join('');
    }
    $('#zf-statut_ligne', this.el).innerHTML = `<option value="">(tous)</option><option value="__aucun__" ${this.filtres.statut_ligne === '__aucun__' ? 'selected' : ''}>Sans statut</option>` +
      Object.entries(Z.LINE_STATUSES).map(([k, v]) => `<option value="${k}" ${this.filtres.statut_ligne === k ? 'selected' : ''}>${esc(v[0])}</option>`).join('');
  },
  appliquer() {
    const f = this.filtres, t = this.texte.trim().toLowerCase();
    let L = this.lignes.filter(r => {
      for (const k of ['batiment', 'niveau', 'local_code', 'type_zone']) if (f[k] && String(r[k] ?? '') !== f[k]) return false;
      if (f.statut_ligne === '__aucun__' ? !!r.statut_ligne : (f.statut_ligne && r.statut_ligne !== f.statut_ligne)) return false;
      if (t && !this.champs.some(c => String(r[c] ?? '').toLowerCase().includes(t))) return false;
      return true;
    });
    if (this.tri) {
      const { champ, sens } = this.tri;
      L = L.slice().sort((a, b) => {
        const x = a[champ] ?? '', y = b[champ] ?? '';
        const nx = Z.toNumber(x), ny = Z.toNumber(y);
        const c = nx !== null && ny !== null ? nx - ny : String(x).localeCompare(String(y), 'fr', { numeric: true });
        return c * sens;
      });
    }
    this.affichees = L;
    this.dessiner();
  },
  colonnes() { return this.champs.filter(c => !this.etat.cachees.includes(c)); },
  largeur(c) { return this.etat.largeurs[c] || ({ statut_ligne: 100, numero_fiche: 70, batiment: 60, local_code: 70, niveau: 70, description: 240, situation_travail: 220, zonage_radioprotection: 90, commentaires: 200, mode_dispersion_incorporation: 180 }[c] || 110); },
  valeur(r, c) {
    if (c === 'statut_ligne') return r.statut_ligne ? (Z.LINE_STATUSES[r.statut_ligne] || [r.statut_ligne])[0] : '';
    if (Z.BOOLEAN_FIELDS.has(c)) return +r[c] ? 'X' : '';
    return r[c] ?? '';
  },
  dessiner() {
    const cols = this.colonnes(), wrap = $('#zt-wrap', this.el);
    if (!this.lignes.length) {
      wrap.innerHTML = `<div class="z-vide"><h3>Tableau de zonage vide</h3><p>Importez un classeur Excel (format « Complet » ou « Zonage RP »), connectez-vous à la base réseau partagée avec PDF Room Vectorizer (vue 🗄 Base), ou ajoutez un local.</p>
        <p><button id="zt-v-import" class="primaire">📥 Importer un classeur Excel</button> <button id="zt-v-modele">Charger le classeur modèle (exemple)</button> <button id="zt-v-base">🗄 Base réseau…</button></p></div>`;
      $('#zt-v-import', wrap).onclick = () => this.importer();
      $('#zt-v-modele', wrap).onclick = async () => { const r = await ZB.run('importModele'); if (r) { UI.toast(`${r.locaux} locaux importés.`, 'ok'); this.rafraichir(); } };
      $('#zt-v-base', wrap).onclick = () => Vues.afficher('base');
      $('#zt-pied', this.el).textContent = '';
      this.panneau();
      return;
    }
    let left = 0;
    const fix = cols.slice(0, this.etat.figees).map(c => { const l = left; left += this.largeur(c); return l; });
    const thFig = (i) => (i < this.etat.figees ? ` class="fige${i === this.etat.figees - 1 ? ' dernier' : ''}" style="left:${fix[i]}px;min-width:${this.largeur(cols[i])}px;max-width:${this.largeur(cols[i])}px"` : ` style="min-width:${this.largeur(cols[i])}px;max-width:${this.largeur(cols[i])}px"`);
    const h = ['<table class="z-table"><thead><tr>'];
    cols.forEach((c, i) => h.push(`<th data-c="${c}"${thFig(i)} title="${esc(Z.FIELD_LABELS[c] || c)}">${esc(Z.FIELD_LABELS[c] || c)}${this.tri && this.tri.champ === c ? `<span class="tri"> ${this.tri.sens > 0 ? '▲' : '▼'}</span>` : ''}<span class="poignee" data-c="${c}"></span></th>`));
    h.push('</tr></thead><tbody>');
    for (const r of this.affichees) {
      const st = Z.LINE_STATUSES[r.statut_ligne];
      const sty = st ? ` style="--bg:${st[1]};--fg:${st[2]}"` : '';
      h.push(`<tr data-id="${r.id}" class="${this.sel.has(r.id) ? 'sel' : ''}"${sty}>`);
      cols.forEach((c, i) => {
        const v = this.valeur(r, c);
        let style = i < this.etat.figees ? `left:${fix[i]}px;` : '';
        if (st) style += `background:${st[1]};color:${st[2]};`;
        let cls = i < this.etat.figees ? 'fige' + (i === this.etat.figees - 1 ? ' dernier' : '') : '';
        let contenu = esc(v);
        if (c === 'zonage_radioprotection') { cls += ' zon'; contenu = ZB.badge(v) + (+r.zonage_manuel ? ' <span title="zonage forcé manuellement">✋</span>' : ''); }
        else if (['ded_ambiant', 'ded_max', 'activite_bq', 'numero_fiche'].includes(c)) cls += ' num';
        h.push(`<td class="${cls}" style="${style}" title="${esc(v)}">${contenu}</td>`);
      });
      h.push('</tr>');
    }
    h.push('</tbody></table>');
    wrap.innerHTML = h.join('');
    $$('th', wrap).forEach(th => {
      th.addEventListener('click', e => {
        if (e.target.classList.contains('poignee')) return;
        const c = th.dataset.c;
        this.tri = !this.tri || this.tri.champ !== c ? { champ: c, sens: 1 } : this.tri.sens > 0 ? { champ: c, sens: -1 } : null;
        this.appliquer();
      });
      th.addEventListener('contextmenu', e => { e.preventDefault(); this.menuColonnes(e.clientX, e.clientY, cols.indexOf(th.dataset.c)); });
    });
    $$('.poignee', wrap).forEach(p => p.addEventListener('mousedown', e => {
      e.preventDefault(); e.stopPropagation();
      const c = p.dataset.c, x0 = e.clientX, w0 = this.largeur(c);
      const mv = ev => { this.etat.largeurs[c] = Math.max(40, Math.min(900, w0 + ev.clientX - x0)); const th = p.parentElement; th.style.minWidth = th.style.maxWidth = this.etat.largeurs[c] + 'px'; };
      const up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); this.sauver(); this.dessiner(); };
      document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
    }));
    this.pied();
    this.panneau();
  },
  pied() {
    const comptes = {};
    for (const r of this.affichees) { const z = r.zonage_radioprotection || '—'; comptes[z] = (comptes[z] || 0) + 1; }
    $('#zt-pied', this.el).innerHTML = `<span>${this.affichees.length} / ${this.lignes.length} ligne(s)</span><span>${this.sel.size} sélectionnée(s)</span><span>${Object.entries(comptes).sort().map(([k, n]) => `${ZB.badge(k)} ${n}`).join(' &nbsp;')}</span>`;
  },
  selection() { return this.affichees.filter(r => this.sel.has(r.id)); },
  dessinerSel() { $$('tr[data-id]', this.el).forEach(tr => tr.classList.toggle('sel', this.sel.has(+tr.dataset.id))); this.pied(); this.panneau(); },
  clic(e) {
    const tr = e.target.closest('tr[data-id]'); if (!tr || e.button === 1) return;
    const id = +tr.dataset.id;
    if (e.button === 2 && this.sel.has(id)) return;
    if (e.shiftKey && this.dernierClic !== null) {
      const ids = this.affichees.map(r => r.id), a = ids.indexOf(this.dernierClic), b = ids.indexOf(id);
      if (a >= 0 && b >= 0) { if (!(e.ctrlKey || e.metaKey)) this.sel.clear(); for (let i = Math.min(a, b); i <= Math.max(a, b); i++) this.sel.add(ids[i]); }
    } else if (e.ctrlKey || e.metaKey) { if (this.sel.has(id)) this.sel.delete(id); else this.sel.add(id); this.dernierClic = id; }
    else { this.sel = new Set([id]); this.dernierClic = id; }
    this.el.focus({ preventScroll: true });
    this.dessinerSel();
  },
  menuContexte(e) {
    e.preventDefault();
    const items = [{ texte: 'Modifier la ligne…', action: () => { const r = this.selection()[0]; if (r) this.editer(r.id); } },
      { texte: 'Supprimer la ligne', action: () => this.supprimer() }, { sep: true }];
    for (const [k, v] of Object.entries(Z.LINE_STATUSES)) items.push({ texte: v[0], couleur: v[1], action: () => this.statut(k) });
    items.push({ texte: 'Aucun statut', action: () => this.statut('') });
    ZB.menu(e.clientX, e.clientY, items);
  },
  menuStatut(r) {
    const items = Object.entries(Z.LINE_STATUSES).map(([k, v]) => ({ texte: v[0], couleur: v[1], action: () => this.statut(k) }));
    items.push({ sep: true }, { texte: 'Aucun statut', action: () => this.statut('') });
    ZB.menu(r.left, r.bottom, items);
  },
  async statut(k) {
    const ids = [...this.sel]; if (!ids.length) { UI.toast('Sélectionnez une ou plusieurs lignes.', 'info'); return; }
    if (await ZB.run('setStatus', ids, k) === undefined) return;
    for (const r of this.lignes) if (this.sel.has(r.id)) r.statut_ligne = k;
    this.appliquer();
  },
  menuColonnes(x, y, idx) {
    const cols = this.colonnes(), items = [];
    if (idx >= 0) {
      const c = cols[idx], nom = Z.FIELD_LABELS[c] || c;
      items.push({ texte: `Masquer la colonne « ${nom} »`, action: () => { if (cols.length > 1) { this.etat.cachees.push(c); this.sauver(); this.dessiner(); } } });
      items.push({ texte: `Figer jusqu'à « ${nom} » (incluse)`, action: () => { this.etat.figees = idx + 1; this.sauver(); this.dessiner(); } });
    }
    if (this.etat.figees) items.push({ texte: `Libérer les colonnes figées (${this.etat.figees})`, action: () => { this.etat.figees = 0; this.sauver(); this.dessiner(); } });
    items.push({ sep: true });
    for (const c of this.champs) items.push({ texte: Z.FIELD_LABELS[c] || c, coche: !this.etat.cachees.includes(c), garder: true, action: (b) => {
      const i = this.etat.cachees.indexOf(c);
      if (i >= 0) this.etat.cachees.splice(i, 1); else if (this.colonnes().length > 1) this.etat.cachees.push(c);
      b.querySelector('.coche').textContent = this.etat.cachees.includes(c) ? '' : '✓';
      this.sauver(); this.dessiner();
    } });
    items.push({ sep: true });
    items.push({ texte: 'Afficher toutes les colonnes', action: () => { this.etat.cachees = []; this.sauver(); this.dessiner(); } });
    items.push({ texte: 'Ajuster la largeur des colonnes au contenu', action: () => this.ajusterLargeurs() });
    items.push({ texte: "Réinitialiser l'affichage du tableau", action: () => { this.etat = { cachees: [], figees: 2, largeurs: {}, plan: this.etat.plan }; this.sauver(); this.dessiner(); } });
    ZB.menu(x, y, items);
  },
  ajusterLargeurs() {
    const cv = document.createElement('canvas').getContext('2d'); cv.font = '12px Segoe UI, sans-serif';
    for (const c of this.colonnes()) {
      let w = cv.measureText(Z.FIELD_LABELS[c] || c).width + 24;
      for (const r of this.affichees.slice(0, 400)) w = Math.max(w, cv.measureText(String(this.valeur(r, c))).width + 16);
      this.etat.largeurs[c] = Math.max(50, Math.min(320, Math.round(w)));
    }
    this.etat.largeurs.statut_ligne = Math.max(this.etat.largeurs.statut_ligne || 0, 105);
    this.sauver(); this.dessiner();
  },
  async supprimer() {
    const rows = this.selection(); if (!rows.length) { UI.toast('Sélectionnez une ligne à supprimer.', 'info'); return; }
    const txt = rows.length === 1 ? `le local ${esc(rows[0].batiment)} ${esc(rows[0].local_code)} « ${esc(rows[0].description)} »` : `${rows.length} lignes`;
    if (!await UI.confirmer('Suppression', `Supprimer ${txt} du tableau de zonage ?`, 'Supprimer')) return;
    if (await ZB.run('deleteRecords', rows.map(r => r.id)) === undefined) return;
    this.sel.clear(); UI.toast('Supprimé.', 'ok'); this.rafraichir();
  },
  async importer() {
    const r = await ZB.run('importExcel'); if (!r) return;
    UI.modale({ titre: '📥 Import terminé', petite: true, html: `<p>Classeur <b>${esc(r.fichier)}</b> — format <b>${esc(r.format)}</b>.</p>
      <div class="stats" style="grid-template-columns:repeat(${r.fiches ? 4 : 1},1fr)"><div><b>${r.locaux}</b>locaux</div>${r.fiches ? `<div><b>${r.fiches}</b>fiches</div><div><b>${r.sources}</b>sources</div><div><b>${r.phases}</b>phases</div>` : ''}</div>
      <p class="note">${esc(r.message || '')}</p>` });
    this.rafraichir();
    ZB.rafraichirEtat();
  },
  /* plan du niveau de la ligne sélectionnée, pièces correspondantes surlignées */
  async panneau() {
    const d = $('#zt-droite', this.el);
    d.hidden = this.etat.plan === false || !this.lignes.length;
    if (d.hidden) return;
    const r = this.selection()[0];
    const bat = r ? r.batiment : this.filtres.batiment, niv = r ? r.niveau : this.filtres.niveau;
    const cle = bat + '\u0001' + niv + '\u0001' + this.selection().map(x => x.id).join(',');
    if (cle === this._cle) return; this._cle = cle;
    if (!bat || !niv) { d.innerHTML = '<p class="note">Sélectionnez une ligne (ou filtrez un bâtiment et un niveau) pour afficher le plan du niveau.</p>'; return; }
    const plans = (await ZB.run('listPlans')) || [];
    const p = plans.filter(x => x.batiment === bat && x.niveau === niv).pop();
    if (!p) { d.innerHTML = `<h3 style="margin:0 0 6px;color:var(--accent)">Bât. ${esc(bat)} · niveau ${esc(niv)}</h3><p class="note">Aucun plan enregistré dans la base pour ce niveau. Ouvrez ou vectorisez le plan dans la vue 🗺 Plan puis « 🗄 Plans base → Enregistrer dans la base ».</p>`; return; }
    const snap = await ZB.run('snapshot', p.id); if (!snap) return;
    const codes = new Set(this.selection().map(x => x.id));
    d.innerHTML = `<h3 style="margin:0 0 6px;color:var(--accent)">${esc(p.plan_name)} <small class="note">Bât. ${esc(bat)} · ${esc(niv)}</small></h3><div class="z-plan-apercu" style="height:calc(100% - 70px);min-height:300px"></div>
      <div class="boutons"><button id="zt-ouvrir-plan">🗺 Ouvrir le plan</button><button id="zt-corresp">🔗 Correspondance</button></div>`;
    ZPlanMini.dessiner($('.z-plan-apercu', d), snap, { recordsSel: codes });
    $('#zt-ouvrir-plan', d).onclick = () => { Vues.afficher('plan'); ZPlan.ouvrirDepuisBase(p.id); };
    $('#zt-corresp', d).onclick = () => { ZCorresp.planId = p.id; Vues.afficher('corresp'); };
  },

  /* ---------- fenêtre de saisie d'un local ---------- */
  async editer(id) {
    let rec = { batiment: this.filtres.batiment, niveau: this.filtres.niveau, phases: [] };
    if (id) { rec = await ZB.run('getRecord', id); if (!rec) return; }
    const res = await ZFiche.saisie(rec);
    if (!res) return;
    const r = await ZB.run('saveRecord', res.values, res.phases);
    if (!r) return;
    UI.toast(`Local enregistré — zonage ${r.record ? r.record.zonage_radioprotection : ''}. ${r.message || ''}`, 'ok', 4500);
    this.sel = new Set([r.id]);
    this.rafraichir();
  }
};
Vues.enregistrer('zonage', ZTableau);

/* fenêtre de saisie d'un local (4 onglets V6.9 + phases d'exploitation + zonage calculé en direct) */
const ZFiche = {
  async saisie(rec) {
    const L = ZTableau.lignes;
    const listes = {}; for (const f of ['numero_fiche', 'batiment', 'niveau', 'type_zone', 'phase_exploitation', 'type_exposition', 'zonage_dechets', 'radionucleide', 'inst'])
      listes[f] = [...new Set(L.map(r => String(r[f] ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true })).slice(0, 300);
    let phases = (rec.phases || []).map(p => Object.assign({}, p));
    const champ = f => {
      const v = rec[f] ?? '', lab = esc(Z.FIELD_LABELS[f] || f), large = Z.MULTILINE.has(f) ? ' large' : '';
      let input;
      if (Z.BOOLEAN_FIELDS.has(f)) input = `<label><input type="checkbox" data-f="${f}" ${+v ? 'checked' : ''}> oui</label>`;
      else if (Z.CHOICES[f]) input = `<select data-f="${f}">${ZB.options(Z.CHOICES[f].includes(String(v)) ? Z.CHOICES[f] : Z.CHOICES[f].concat([String(v)]), v)}</select>`;
      else if (Z.MULTILINE.has(f)) input = `<textarea data-f="${f}" rows="2">${esc(v)}</textarea>`;
      else input = `<input data-f="${f}" value="${esc(v)}"${listes[f] ? ` list="dl-${f}"` : ''}>`;
      return `<div class="champ${large}"><span>${lab}</span>${input}</div>${Z.HINTS[f] ? `<div class="aide">${esc(Z.HINTS[f])}</div>` : ''}`;
    };
    const onglets = Z.TABS.map(([t], i) => `<button data-t="${i}" class="${i ? '' : 'actif'}">${esc(t)}</button>`).join('');
    const pages = Z.TABS.map(([, fs], i) => `<div class="z-page" data-t="${i}" ${i ? 'hidden' : ''}><div class="z-form">${fs.map(champ).join('')}</div>${i === 1 ? '<h4>Phases d\'exploitation</h4><div id="zf-phases"></div><button id="zf-ajout-phase">＋ Ajouter une phase</button>' : ''}</div>`).join('');
    const dl = Object.entries(listes).map(([f, vs]) => `<datalist id="dl-${f}">${vs.map(v => `<option value="${esc(v)}">`).join('')}</datalist>`).join('');
    let out = null;
    const lire = m => {
      const v = {};
      for (const e of $$('[data-f]', m)) v[e.dataset.f] = e.type === 'checkbox' ? (e.checked ? 1 : 0) : e.value;
      return v;
    };
    const lirePhases = m => $$('#zf-phases tr[data-i]', m).map((tr, i) => ({ ordre: i + 1, phase_exploitation: $('[data-p=phase_exploitation]', tr).value, ed_max_1h: $('[data-p=ed_max_1h]', tr).value, ed_max_1mois: $('[data-p=ed_max_1mois]', tr).value }))
      .filter(p => p.phase_exploitation || p.ed_max_1h || p.ed_max_1mois);
    const r = await UI.modale({
      titre: rec.id ? `✎ Local ${esc(rec.batiment || '')} ${esc(rec.local_code || '')}` : '＋ Nouveau local',
      html: `<div class="z-calcul"><span>Dose mensuelle totale : <b id="zc-dose">—</b> µSv</span><span>Zonage calculé : <b id="zc-zon"></b></span>
          <label><input type="checkbox" id="zc-manuel" ${+rec.zonage_manuel ? 'checked' : ''}> Forcer le zonage</label>
          <select id="zc-force" ${+rec.zonage_manuel ? '' : 'disabled'}>${ZB.options(['ZND', 'ZS', 'ZCV', 'ZCJ', 'ZCO', 'ZCR'], rec.zonage_radioprotection || 'ZND')}</select>
          <span class="note" id="zc-detail"></span></div>
        <div class="m-onglets">${onglets}</div>${pages}${dl}`,
      boutons: [{ id: 'non', texte: 'Annuler' }, { id: 'ok', texte: '💾 Enregistrer', primaire: true, avant: m => {
        const v = lire(m);
        if (!String(v.batiment || '').trim() && !String(v.local_code || '').trim() && !String(v.description || '').trim()) { UI.toast('Renseignez au moins le bâtiment, le local ou la description.', 'erreur'); return false; }
        const man = $('#zc-manuel', m).checked;
        v.zonage_manuel = man ? 1 : 0;
        v.zonage_radioprotection = man ? $('#zc-force', m).value : Z.computeZonage(v, lirePhases(m));
        if (rec.id) v.id = rec.id;
        v.statut_ligne = rec.statut_ligne || '';
        out = { values: v, phases: lirePhases(m) };
      } }],
      onOpen: m => {
        $$('.m-onglets button', m).forEach(b => b.addEventListener('click', () => {
          $$('.m-onglets button', m).forEach(x => x.classList.toggle('actif', x === b));
          $$('.z-page', m).forEach(p => { p.hidden = p.dataset.t !== b.dataset.t; });
        }));
        const dessinerPhases = () => {
          $('#zf-phases', m).innerHTML = `<table class="grille"><thead><tr><th>Phase d'exploitation</th><th style="width:150px">ED max/1h (µSv)</th><th style="width:150px">EDmax/1mois (µSv)</th><th style="width:40px"></th></tr></thead><tbody>` +
            phases.map((p, i) => `<tr data-i="${i}"><td><input data-p="phase_exploitation" value="${esc(p.phase_exploitation || '')}"></td><td><input data-p="ed_max_1h" value="${esc(p.ed_max_1h || '')}"></td><td><input data-p="ed_max_1mois" value="${esc(p.ed_max_1mois || '')}"></td><td><button data-x="${i}" title="Supprimer">✕</button></td></tr>`).join('') +
            (phases.length ? '' : '<tr><td colspan="4" class="note">Aucune phase : le zonage dépend de la dose mensuelle et de l\'Edmax incident.</td></tr>') + '</tbody></table>';
          $$('[data-x]', m).forEach(b => b.addEventListener('click', () => { phases = lirePhasesBrutes(); phases.splice(+b.dataset.x, 1); dessinerPhases(); calcul(); }));
          $$('#zf-phases input', m).forEach(i => i.addEventListener('input', calcul));
        };
        const lirePhasesBrutes = () => $$('#zf-phases tr[data-i]', m).map(tr => ({ phase_exploitation: $('[data-p=phase_exploitation]', tr).value, ed_max_1h: $('[data-p=ed_max_1h]', tr).value, ed_max_1mois: $('[data-p=ed_max_1mois]', tr).value }));
        $('#zf-ajout-phase', m).addEventListener('click', () => { phases = lirePhasesBrutes(); phases.push({}); dessinerPhases(); calcul(); });
        const calcul = () => {
          const v = lire(m), ph = lirePhases(m);
          const z = Z.computeZonage(v, ph), af = Z.doseMensuelleEffective(v);
          $('#zc-dose', m).textContent = Z.formatNumber(Z.doseTotale(v, ph));
          $('#zc-zon', m).innerHTML = ZB.badge(z) + ' ' + esc(Z.ZONAGE_LABELS[z] || '');
          $('#zc-detail', m).textContent = `AF ${typeof af === 'number' ? Z.formatNumber(af) : af} + Edmax ${Z.formatNumber(Z.toNumber(v.edmax) || 0)} + phases ${Z.formatNumber(Z.dosePhases(ph))}`;
          if (!$('#zc-manuel', m).checked) $('#zc-force', m).value = z;
        };
        $('#zc-manuel', m).addEventListener('change', e => { $('#zc-force', m).disabled = !e.target.checked; calcul(); });
        $$('[data-f]', m).forEach(e => e.addEventListener('input', calcul));
        $$('[data-f]', m).forEach(e => e.addEventListener('change', calcul));
        dessinerPhases(); calcul();
        setTimeout(() => { const f = $('[data-f=local_code]', m); if (f) f.focus(); }, 50);
      }
    });
    return r === 'ok' ? out : null;
  }
};
