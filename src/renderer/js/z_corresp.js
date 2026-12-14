/* Vue « Correspondance » : pièces du plan ↔ lignes du tableau de zonage (auto + manuel), validation,
   couleurs de zonage appliquées aux pièces, règles de couleur. Contient aussi l'aperçu de plan réutilisé ailleurs. */
'use strict';
const ZPlanMini = {
  contour(room) { try { return JSON.parse(room.contour_json || '[]'); } catch (e) { return []; } },
  /* dessine les pièces d'un plan (couleurs de zonage), sélection et clic */
  dessiner(box, snap, { roomSel = null, recordsSel = null, onClic = null } = {}) {
    const p = snap.plan, W = +p.width || 1000, H = +p.height || 700;
    const lies = new Map(); for (const m of snap.matches || []) lies.set(+m.plan_room_id, +m.zonage_record_id);
    const svg = UI.svg('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'xMidYMid meet' });
    UI.svg('rect', { x: 0, y: 0, width: W, height: H, fill: '#fff', stroke: '#9aa4b1', 'stroke-width': 0.5 }, svg);
    const fs = Math.max(6, Math.min(W, H) / 90);
    for (const r of snap.rooms || []) {
      const pts = this.contour(r); if (pts.length < 3) continue;
      const g = UI.svg('g', { class: 'piece' + ((roomSel && roomSel === r.id) || (recordsSel && recordsSel.has(lies.get(+r.id))) ? ' sel' : '') }, svg);
      g.dataset.id = r.id;
      UI.svg('path', { d: 'M' + pts.map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join('L') + 'Z', fill: r.fill_color || '#e5e7eb', 'fill-opacity': r.fill_color ? 0.55 : 0.35, stroke: r.stroke_color || '#4b5563', 'stroke-width': Math.max(0.6, W / 1500) }, g);
      const c = pts.reduce((a, q) => [a[0] + q[0] / pts.length, a[1] + q[1] / pts.length], [0, 0]);
      const t = UI.svg('text', { x: c[0], y: c[1], class: 'etiquette-piece', 'font-size': fs }, g);
      t.textContent = r.display_name || r.room_label || '';
      const tt = UI.svg('title', {}, g); tt.textContent = `${r.display_name || r.room_label || r.room_id_vector}${lies.has(+r.id) ? ' — lié' : ' — sans correspondance'}`;
      if (onClic) g.addEventListener('click', () => onClic(r));
    }
    box.textContent = ''; box.appendChild(svg);
  }
};

const ZCorresp = {
  planId: null, snap: null, roomSel: null, recSel: null,
  init(el) {
    this.el = el;
    el.innerHTML = `
      <div class="z-barre">
        <label>Plan <select id="zc-plan" style="max-width:360px"></select></label>
        <button id="zc-auto" title="Associer automatiquement pièces et lignes (code local, étiquette, description). Les liens manuels et validés sont conservés.">⚙ Correspondances automatiques</button>
        <button id="zc-couleurs" class="primaire" title="Colorer les pièces selon le zonage des lignes associées (règles de couleur)">🎨 Appliquer les couleurs</button>
        <button id="zc-regles" title="Couleur par valeur de champ (zonage, type de zone…)">Règles de couleur…</button>
        <span class="sep"></span>
        <button id="zc-lier" title="Lier la pièce et la ligne sélectionnées">🔗 Lier la sélection</button>
        <span class="espace"></span>
        <button id="zc-ouvrir" title="Ouvrir ce plan dans la vue Plan">🗺 Ouvrir le plan</button>
      </div>
      <div class="z-corps">
        <div class="z-col"><div class="z-titre">Pièces du plan <span class="note" id="zc-nbp"></span></div><div class="z-scroll"><div class="z-liste" id="zc-pieces"></div></div></div>
        <div class="z-plan-apercu" id="zc-apercu"></div>
        <div class="z-col" style="border-left:1px solid var(--bord);border-right:0;width:360px"><div class="z-titre">Lignes du niveau <span class="note" id="zc-nbr"></span></div><div class="z-scroll"><div class="z-liste" id="zc-recs"></div></div></div>
      </div>`;
    $('#zc-plan', el).addEventListener('change', e => { this.planId = +e.target.value || null; this.roomSel = this.recSel = null; this.charger(); });
    $('#zc-auto', el).onclick = async () => { if (!this.planId) return; const r = await ZB.run('autoMatch', this.planId); if (r) { UI.toast(r.length + ' correspondance(s).', 'ok'); this.charger(); } };
    $('#zc-couleurs', el).onclick = () => this.couleurs();
    $('#zc-regles', el).onclick = () => this.regles();
    $('#zc-lier', el).onclick = () => this.lier();
    $('#zc-ouvrir', el).onclick = () => { if (this.planId) { Vues.afficher('plan'); ZPlan.ouvrirDepuisBase(this.planId); } };
  },
  async rafraichir() {
    const plans = await ZB.run('listPlans'); if (!plans) return;
    if (!this.planId && Doc.d && Doc.d.plan && Doc.d.plan.id) this.planId = Doc.d.plan.id;
    if (this.planId && !plans.some(p => p.id === this.planId)) this.planId = null;
    if (!this.planId && plans.length) this.planId = plans[0].id;
    $('#zc-plan', this.el).innerHTML = plans.length ? plans.map(p => `<option value="${p.id}" ${p.id === this.planId ? 'selected' : ''}>Bât. ${esc(p.batiment)} · ${esc(p.niveau)} — ${esc(p.plan_name)}</option>`).join('') : '<option value="">(aucun plan dans la base)</option>';
    this.charger();
  },
  async charger() {
    if (!this.planId) {
      $('#zc-apercu', this.el).innerHTML = '<div class="z-vide"><h3>Aucun plan</h3><p>Enregistrez un plan dans la base depuis la vue 🗺 Plan (« 🗄 Plans base → Enregistrer dans la base ») : ses pièces (calque Pièces) pourront être associées aux lignes du tableau.</p></div>';
      $('#zc-pieces', this.el).innerHTML = ''; $('#zc-recs', this.el).innerHTML = ''; return;
    }
    const s = await ZB.run('snapshot', this.planId); if (!s) return;
    this.snap = s;
    this.dessiner();
  },
  dessiner() {
    const s = this.snap, parRoom = new Map(), parRec = new Map();
    for (const m of s.matches) { parRoom.set(+m.plan_room_id, m); parRec.set(+m.zonage_record_id, m); }
    const recs = new Map(s.records.map(r => [+r.id, r]));
    $('#zc-nbp', this.el).textContent = `(${s.rooms.length}, ${s.matches.length} liée(s))`;
    $('#zc-nbr', this.el).textContent = `(${s.records.length}) — Bât. ${s.plan.batiment} · ${s.plan.niveau}`;
    const pieces = s.rooms.slice().sort((a, b) => String(a.display_name || a.room_label).localeCompare(String(b.display_name || b.room_label), 'fr', { numeric: true }));
    $('#zc-pieces', this.el).innerHTML = pieces.map(r => {
      const m = parRoom.get(+r.id), rec = m && recs.get(+m.zonage_record_id);
      return `<div class="item ${this.roomSel === r.id ? 'actif' : ''}" data-r="${r.id}"><span class="pastille-statut" style="background:${r.fill_color || '#e5e7eb'}"></span>
        <span class="t"><b>${esc(r.display_name || r.room_label || r.room_id_vector)}</b><br><small>${rec ? `↔ ${esc(rec.local_code)} ${esc(rec.description)}` : 'sans correspondance'}</small></span>
        ${m ? `<span class="score ${m.match_status !== 'auto' ? 'manuel' : ''}" title="${esc(m.match_method)}">${m.match_status === 'auto' ? Math.round((m.score_auto || 0) * 100) + ' %' : '✓'}</span>
        ${m.match_status === 'auto' ? `<button data-v="${m.id}" title="Valider la correspondance">✓</button>` : ''}<button data-u="${m.id}" title="Délier">✕</button>` : ''}</div>`;
    }).join('') || '<p class="note">Ce plan n\'a pas de pièces. Dans la vue Plan, créez des pièces (outil ⬠ Pièce ou « Détecter les pièces ») puis enregistrez le plan dans la base.</p>';
    $('#zc-recs', this.el).innerHTML = s.records.map(r => {
      const m = parRec.get(+r.id);
      return `<div class="item ${this.recSel === r.id ? 'actif' : ''}" data-z="${r.id}">${ZB.badge(r.zonage_radioprotection)}<span class="t"><b>${esc(r.local_code)}</b> ${esc(r.description)}<br><small>fiche ${esc(r.numero_fiche || '—')}${m ? ' · ↔ ' + esc(m.display_name || m.room_label) : ''}</small></span>${m ? '🔗' : ''}</div>`;
    }).join('') || '<p class="note">Aucune ligne du tableau pour ce bâtiment et ce niveau.</p>';
    $$('#zc-pieces .item', this.el).forEach(i => i.addEventListener('click', e => {
      if (e.target.dataset.v) { ZB.run('validate', +e.target.dataset.v, 1).then(() => this.charger()); return; }
      if (e.target.dataset.u) { ZB.run('unlink', +e.target.dataset.u).then(() => this.charger()); return; }
      this.roomSel = +i.dataset.r; const m = parRoom.get(this.roomSel); if (m) this.recSel = +m.zonage_record_id; this.dessiner();
    }));
    $$('#zc-recs .item', this.el).forEach(i => i.addEventListener('click', () => { this.recSel = +i.dataset.z; const m = parRec.get(this.recSel); if (m) this.roomSel = +m.plan_room_id; this.dessiner(); }));
    $$('#zc-recs .item', this.el).forEach(i => i.addEventListener('dblclick', () => { this.recSel = +i.dataset.z; this.lier(); }));
    ZPlanMini.dessiner($('#zc-apercu', this.el), s, { roomSel: this.roomSel, onClic: r => { this.roomSel = r.id; const m = parRoom.get(+r.id); if (m) this.recSel = +m.zonage_record_id; this.dessiner(); } });
    const a = $('.item.actif', $('#zc-recs', this.el)); if (a) a.scrollIntoView({ block: 'nearest' });
  },
  async lier() {
    if (!this.roomSel || !this.recSel) { UI.toast('Sélectionnez une pièce (liste ou plan) et une ligne du tableau.', 'info'); return; }
    if (await ZB.run('link', this.recSel, this.roomSel) === undefined) return;
    UI.toast('Pièce liée.', 'ok', 1500); this.charger();
  },
  async couleurs() {
    if (!this.planId) return;
    const s = await ZB.run('applyColors', this.planId); if (!s) return;
    this.snap = s; this.dessiner();
    const n = s.rooms.filter(r => r.linked_zonage_record_id).length;
    UI.toast(`Couleurs appliquées à ${n} pièce(s).`, 'ok');
    if (Doc.d && Doc.d.plan && Doc.d.plan.id === this.planId) ZPlan.appliquerCouleurs(s);
  },
  async regles() {
    let regles = await ZB.run('colorRules'); if (!regles) return;
    const champs = Z.COLOR_FIELD_PRIORITY;
    const ligne = r => `<tr><td><select data-k="field_name">${champs.map(c => `<option value="${c}" ${c === r.field_name ? 'selected' : ''}>${esc(Z.FIELD_LABELS[c] || c)}</option>`).join('')}</select></td>
      <td><input data-k="field_value" value="${esc(r.field_value || '')}"></td><td><input type="color" data-k="fill_color" value="${esc(/^#[0-9a-f]{6}$/i.test(r.fill_color) ? r.fill_color : '#bfbfbf')}"></td>
      <td><input type="color" data-k="stroke_color" value="${esc(/^#[0-9a-f]{6}$/i.test(r.stroke_color) ? r.stroke_color : '#4a4a4a')}"></td><td><input type="number" data-k="priority" value="${esc(r.priority ?? 100)}" style="width:70px"></td>
      <td><input type="checkbox" data-k="is_active" ${+r.is_active !== 0 ? 'checked' : ''}></td><td><button class="x">✕</button></td></tr>`;
    const r = await UI.modale({ titre: '🎨 Règles de couleur des pièces', html: `<p class="note">Pour chaque pièce liée, le premier champ renseigné de la ligne (zonage, puis type de zone, type d'exposition, zonage déchets) qui correspond à une règle active donne la couleur. Règles partagées par tous les postes (base).</p>
      <table class="grille" id="cr"><thead><tr><th>Champ</th><th>Valeur</th><th>Remplissage</th><th>Contour</th><th>Priorité</th><th>Active</th><th></th></tr></thead><tbody>${regles.map(ligne).join('')}</tbody></table>
      <div class="boutons"><button id="cr-ajout">＋ Ajouter une règle</button></div>`,
    boutons: [{ id: 'non', texte: 'Annuler' }, { id: 'ok', texte: '💾 Enregistrer', primaire: true, avant: async m => {
      const L = $$('#cr tbody tr', m).map(tr => { const o = {}; $$('[data-k]', tr).forEach(i => { o[i.dataset.k] = i.type === 'checkbox' ? i.checked : i.value; }); return o; });
      regles = await ZB.call('saveColorRules', L);
    } }],
    onOpen: m => {
      const lier = () => $$('#cr .x', m).forEach(b => { b.onclick = () => b.closest('tr').remove(); });
      $('#cr-ajout', m).onclick = () => { $('#cr tbody', m).insertAdjacentHTML('beforeend', ligne({ field_name: 'zonage_radioprotection', priority: 100, is_active: 1 })); lier(); };
      lier();
    } });
    if (r === 'ok') { UI.toast('Règles enregistrées.', 'ok'); if (this.planId) this.couleurs(); }
  }
};
Vues.enregistrer('corresp', ZCorresp);
