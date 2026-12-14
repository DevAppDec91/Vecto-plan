/* Vue « Fiches de zonage » : en-tête de fiche, sources, locaux ; Excel Zonage RP ; fiches Word F2-PR-026-K */
'use strict';
const ZFiches = {
  liste: [], courant: null, data: null,
  init(el) {
    this.el = el;
    el.innerHTML = `
      <div class="z-barre">
        <button id="zfi-nouv">＋ Nouvelle fiche</button>
        <span class="sep"></span>
        <button id="zfi-word" class="primaire" title="Générer la fiche Word de la fiche sélectionnée (modèle F2-PR-026-K)">📄 Générer la fiche Word</button>
        <button id="zfi-toutes" title="Générer les fiches Word de toutes les fiches">📚 Générer toutes les fiches</button>
        <button id="zfi-dossier" title="Ouvrir le dossier des fiches Word">📂 Dossier des fiches</button>
        <span class="sep"></span>
        <button id="zfi-imp" title="Importer un classeur au format Zonage RP (une feuille par fiche + onglet Phases)">📥 Importer Zonage RP</button>
        <button id="zfi-exp" title="Exporter toutes les fiches au format Zonage RP (formules de zonage V6.9)">📤 Exporter Zonage RP</button>
        <span class="espace"></span>
        <input id="zfi-cherche" type="search" placeholder="🔍 Filtrer les fiches…" style="width:200px">
      </div>
      <div class="z-corps">
        <div class="z-col"><div class="z-titre">Fiches <span class="note" id="zfi-nb"></span></div><div class="z-scroll"><div class="z-liste" id="zfi-liste"></div></div></div>
        <div class="z-gauche" style="overflow:auto;background:#fff;padding:10px 14px" id="zfi-detail"></div>
      </div>`;
    const b = (id, f) => $('#' + id, el).addEventListener('click', f);
    b('zfi-nouv', () => this.afficher({ fiche: { numero_fiche: '' }, sources: [], locaux: [] }));
    b('zfi-word', () => this.word());
    b('zfi-toutes', () => this.toutes());
    b('zfi-dossier', () => ZB.run('ouvrirDossierFiches'));
    b('zfi-imp', async () => { const r = await ZB.run('importExcel'); if (r) { UI.toast(`${r.format} : ${r.locaux} locaux importés${r.fiches ? `, ${r.fiches} fiches` : ''}.`, 'ok', 5000); this.rafraichir(); } });
    b('zfi-exp', async () => { const f = await ZB.run('exportRp'); if (f) UI.toast('Exporté : ' + f, 'ok', 6000); });
    $('#zfi-cherche', el).addEventListener('input', () => this.dessinerListe());
  },
  async rafraichir() {
    const l = await ZB.run('listFiches'); if (!l) return;
    this.liste = l;
    this.dessinerListe();
    if (this.courant && l.some(f => f.numero_fiche === this.courant)) this.charger(this.courant, true);
    else if (!this.data && l.length) this.charger(l[0].numero_fiche);
    else if (!l.length) $('#zfi-detail', this.el).innerHTML = '<div class="z-vide"><h3>Aucune fiche</h3><p>Les fiches sont créées automatiquement à partir des numéros de fiche du tableau de zonage, ou par import d\'un classeur Zonage RP.</p></div>';
  },
  dessinerListe() {
    const t = $('#zfi-cherche', this.el).value.trim().toLowerCase();
    const L = this.liste.filter(f => !t || [f.numero_fiche, f.nom_feuille, f.batiment, f.designation_zones, f.installation].some(v => String(v || '').toLowerCase().includes(t)));
    $('#zfi-nb', this.el).textContent = `(${L.length})`;
    $('#zfi-liste', this.el).innerHTML = L.map(f => `<div class="item ${f.numero_fiche === this.courant ? 'actif' : ''}" data-n="${esc(f.numero_fiche)}">
      <b style="min-width:34px">${esc(f.numero_fiche)}</b><span class="t">${esc(f.designation_zones || f.nom_feuille || '')}<br><small>Bât. ${esc(f.batiment || '—')} · ${f.nb_locaux} local(aux) · ${f.nb_sources} source(s)</small></span></div>`).join('');
    $$('#zfi-liste .item', this.el).forEach(i => i.addEventListener('click', () => this.charger(i.dataset.n)));
  },
  async charger(n, silencieux) {
    const d = await ZB.run('getFiche', n); if (!d) return;
    this.courant = n;
    if (!silencieux) this.dessinerListe(); else $$('#zfi-liste .item', this.el).forEach(i => i.classList.toggle('actif', i.dataset.n === n));
    this.afficher(d);
  },
  afficher(d) {
    this.data = d;
    const f = d.fiche, el = $('#zfi-detail', this.el);
    const champs = [['nom_feuille', 'Nom de la feuille (et du fichier Word)']].concat(Z.FICHE_HEADER_COLUMNS.map(([h, k]) => [k, h]));
    el.innerHTML = `
      <h3 style="margin:0 0 8px;color:var(--accent)">${f.id ? 'Fiche ' + esc(f.numero_fiche) : 'Nouvelle fiche'}</h3>
      <div class="z-form">${champs.map(([k, h]) => `<div class="champ${k === 'situation_travail' ? ' large' : ''}"><span>${esc(h)}</span>${k === 'situation_travail' ? `<textarea data-h="${k}" rows="3">${esc(f[k] || '')}</textarea>` : `<input data-h="${k}" value="${esc(f[k] || '')}">`}</div>`).join('')}</div>
      <h4>Sources <button id="zfi-src-ajout" style="min-height:24px;padding:0 8px">＋</button></h4>
      <table class="grille" id="zfi-sources"><thead><tr>${Z.FICHE_SOURCE_COLUMNS.map(([h]) => `<th>${esc(h)}</th>`).join('')}<th style="width:36px"></th></tr></thead><tbody></tbody></table>
      <div class="boutons"><button id="zfi-save" class="primaire">💾 Enregistrer la fiche</button>${f.id ? '<button id="zfi-del" class="danger">🗑 Supprimer la fiche</button>' : ''}</div>
      <h4>Locaux de la fiche (${d.locaux.length}) <span class="note">— double-clic pour modifier</span></h4>
      <table class="grille"><thead><tr><th>Bât.</th><th>Local</th><th>Niveau</th><th>Description</th><th>DeD amb.</th><th>DeD max</th><th>Zonage</th><th>Statut</th></tr></thead><tbody>
      ${d.locaux.map(r => `<tr class="cliquable" data-id="${r.id}"><td>${esc(r.batiment)}</td><td>${esc(r.local_code)}</td><td>${esc(r.niveau)}</td><td>${esc(r.description)}</td><td class="num">${esc(r.ded_ambiant)}</td><td class="num">${esc(r.ded_max)}</td><td>${ZB.badge(r.zonage_radioprotection)}${+r.zonage_manuel ? ' ✋' : ''}</td><td>${r.statut_ligne ? `<span class="pastille-statut" style="background:${(Z.LINE_STATUSES[r.statut_ligne] || [])[1]}"></span> ${esc((Z.LINE_STATUSES[r.statut_ligne] || [''])[0])}` : ''}</td></tr>`).join('') || '<tr><td colspan="8" class="note">Aucun local avec ce numéro de fiche.</td></tr>'}
      </tbody></table>`;
    const tb = $('#zfi-sources tbody', el);
    const ligneSrc = s => {
      const tr = document.createElement('tr');
      tr.innerHTML = Z.FICHE_SOURCE_COLUMNS.map(([, k]) => `<td><input data-s="${k}" value="${esc(s[k] ?? '')}"></td>`).join('') + '<td><button title="Supprimer la source">✕</button></td>';
      tr.querySelector('button').onclick = () => tr.remove();
      tb.appendChild(tr);
    };
    (d.sources.length ? d.sources : []).forEach(ligneSrc);
    $('#zfi-src-ajout', el).onclick = () => ligneSrc({});
    $('#zfi-save', el).onclick = () => this.enregistrer();
    if ($('#zfi-del', el)) $('#zfi-del', el).onclick = () => this.supprimer();
    $$('tr[data-id]', el).forEach(tr => tr.addEventListener('dblclick', async () => { await ZTableau.editer(+tr.dataset.id); this.charger(this.courant, true); }));
  },
  async enregistrer() {
    const el = $('#zfi-detail', this.el), v = {};
    $$('[data-h]', el).forEach(i => { v[i.dataset.h] = i.value.trim(); });
    if (!v.numero_fiche) { UI.toast('Le numéro de fiche est obligatoire.', 'erreur'); return; }
    const sources = $$('#zfi-sources tbody tr', el).map(tr => { const s = {}; $$('[data-s]', tr).forEach(i => { s[i.dataset.s] = i.value.trim(); }); return s; }).filter(s => Object.values(s).some(Boolean));
    const r = await ZB.run('saveFiche', v, sources); if (!r) return;
    UI.toast('Fiche enregistrée. ' + (r.message || ''), 'ok');
    this.courant = v.numero_fiche;
    this.rafraichir();
  },
  async supprimer() {
    const f = this.data && this.data.fiche; if (!f || !f.id) return;
    if (!await UI.confirmer('Supprimer la fiche', `Supprimer la fiche ${esc(f.numero_fiche)} (en-tête et sources) ? Les locaux du tableau de zonage sont conservés.`, 'Supprimer')) return;
    if (await ZB.run('deleteFiche', f.id) === undefined) return;
    this.courant = null; this.data = null; this.rafraichir();
  },
  async word() {
    if (!this.courant) { UI.toast('Sélectionnez une fiche.', 'info'); return; }
    UI.toast('Génération de la fiche Word…', 'info', 1500);
    const r = await ZB.run('genererFiche', this.courant); if (!r) return;
    const ouvrir = await UI.choix('📄 Fiche Word générée', `<b>${esc(r.path.split(/[\\/]/).pop())}</b><br>${r.locaux} local(aux), ${r.sources} source(s), ${r.phases} phase(s)${r.sans_objet ? ', équipements « Sans Objet »' : ''}.${r.warnings.length ? '<br><span class="note">' + r.warnings.map(esc).join('<br>') + '</span>' : ''}`,
      [{ id: 'dossier', texte: '📂 Dossier' }, { id: 'ouvrir', texte: 'Ouvrir dans Word', primaire: true }]);
    if (ouvrir === 'ouvrir') ZB.run('ouvrirFichierGenere', r.path); else if (ouvrir === 'dossier') ZB.run('ouvrirDossierFiches');
  },
  async toutes() {
    if (!await UI.confirmer('Générer toutes les fiches', `Générer les fiches Word des ${this.liste.filter(f => +f.nb_locaux).length} fiches contenant des locaux ?`, 'Générer')) return;
    UI.toast('Génération des fiches Word…', 'info', 2000);
    const r = await ZB.run('genererToutes'); if (!r) return;
    const ouvrir = await UI.choix('📚 Fiches Word générées', `${r.fichiers.length} fiche(s) générée(s) dans<br><span class="chemin">${esc(r.dossier)}</span>${r.erreurs.length ? '<br><br><b>Erreurs :</b><br>' + r.erreurs.map(esc).join('<br>') : ''}`, [{ id: 'non', texte: 'Fermer' }, { id: 'dossier', texte: '📂 Ouvrir le dossier', primaire: true }]);
    if (ouvrir === 'dossier') ZB.run('ouvrirDossierFiches');
  }
};
Vues.enregistrer('fiches', ZFiches);
