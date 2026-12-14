/* Vue « Base » : base locale ou base réseau SQLite partagée (avec PDF Room Vectorizer V6.9 et les autres postes),
   mode hors ligne, synchronisation, emplacement réseau des plans, plans enregistrés. */
'use strict';
const ZBase = {
  init(el) { this.el = el; el.style.overflow = 'auto'; },
  async rafraichir() {
    await ZB.rafraichirEtat();
    const e = ZB.etat, el = this.el;
    if (!e) { el.innerHTML = '<div class="base-carte"><h3>Base indisponible</h3><p>Voir le journal (⚙ Configuration → À propos).</p></div>'; return; }
    const plans = (await ZB.run('listPlans')) || [];
    const libMode = { local: 'Base locale', reseau: 'Base réseau partagée', hors_ligne: 'Hors ligne (copie locale)' }[e.mode];
    el.innerHTML = `
      <div class="base-carte">
        <h3>🗄 Base de zonage</h3>
        <p><span class="mode-pastille ${e.mode}">${libMode}</span> &nbsp; ${esc(e.statut)}</p>
        <div class="champ"><span>Fichier en cours</span><span class="chemin">${esc(e.base)}</span></div>
        <div class="champ"><span>Base réseau</span><span class="chemin">${esc(e.reseau || '— aucune —')}</span></div>
        <div class="champ"><span>Locaux</span><span>${e.nbLocaux}</span></div>
        ${e.message ? `<p class="note">Dernier message : ${esc(e.message)}</p>` : ''}
        ${e.conflit ? `<p style="color:var(--danger)">⚠ Copie hors ligne archivée après conflit : <span class="chemin">${esc(e.conflit)}</span></p>` : ''}
        <p class="note">Même format que PDF Room Vectorizer V6.9 : les deux logiciels peuvent travailler en même temps sur la même base réseau (fichier .sqlite dans un dossier partagé). Chaque modification est écrite directement dans la base réseau ; si le réseau est perdu, Vecto Plans bascule sur une copie locale et renvoie les modifications à la reconnexion (fusion ligne par ligne, la version réseau fait foi en cas de modification des deux côtés).</p>
        <div class="boutons">
          <button data-a="connecter" class="primaire">🔌 Se connecter à une base réseau…</button>
          <button data-a="creer">＋ Créer une base réseau (copie de la base actuelle)…</button>
          ${e.reseau ? '<button data-a="synchroniser">🔄 Synchroniser maintenant</button><button data-a="deconnecter">Ne plus utiliser la base réseau</button>' : ''}
          <button data-a="ouvrirDossier">📂 Dossier des données</button>
        </div>
        ${e.reseau ? `<label><input type="checkbox" id="zb-hl" ${e.horsLigne ? 'checked' : ''}> Mode hors ligne forcé (travail sur la copie locale)</label>` : ''}
      </div>
      <div class="base-carte">
        <h3>📁 Fichiers des plans</h3>
        <div class="champ"><span>Emplacement réseau</span><span class="chemin">${esc(e.planRoot || '— (dossier « v68_plan_assets » à côté de la base réseau) —')}</span></div>
        <label><input type="checkbox" id="zb-copie" ${e.copieAuto ? 'checked' : ''}> Copier automatiquement les fichiers des plans (SVG, DXF, aperçu) vers l'emplacement réseau</label>
        <div class="boutons"><button data-a="dossierPlans">Choisir l'emplacement réseau des plans…</button></div>
      </div>
      <div class="base-carte">
        <h3>🗺 Plans enregistrés (${plans.length})</h3>
        ${plans.length ? `<table class="grille"><thead><tr><th>Bât.</th><th>Niveau</th><th>Plan</th><th>Fichiers</th><th>Modifié</th><th></th></tr></thead><tbody>${plans.map(p => `<tr><td>${esc(p.batiment)}</td><td>${esc(p.niveau)}</td><td><b>${esc(p.plan_name)}</b></td><td>${esc({ synced: '✔ synchronisés', pending_network_sync: '⏳ à synchroniser', local_only: 'locaux' }[p.files_sync_status] || p.files_sync_status || '')}</td><td>${esc((p.updated_at || '').slice(0, 16))}</td>
          <td style="white-space:nowrap"><button data-o="${p.id}">🗺 Ouvrir</button> <button data-s="${p.id}" title="Resynchroniser les fichiers du plan">🔄</button> <button data-v="${p.id}" title="Ouvrir le SVG local dans le logiciel par défaut">SVG</button> <button data-n="${p.id}" title="Ouvrir le SVG réseau" ${p.svg_network_path ? '' : 'disabled'}>SVG réseau</button> <button data-r="${p.id}" title="Rattacher un SVG existant">📎</button> <button data-d="${p.id}" class="danger" title="Supprimer le plan de la base">🗑</button></td></tr>`).join('')}</tbody></table>` : '<p class="note">Aucun plan. Dans la vue Plan : « 🗄 Plans base → Enregistrer dans la base ».</p>'}
      </div>`;
    $$('[data-a]', el).forEach(b => b.addEventListener('click', () => this.action(b.dataset.a)));
    const hl = $('#zb-hl', el); if (hl) hl.addEventListener('change', () => this.action('horsLigne', hl.checked));
    $('#zb-copie', el).addEventListener('change', e2 => this.action('copieAuto', e2.target.checked));
    $$('[data-o]', el).forEach(b => b.onclick = () => { Vues.afficher('plan'); ZPlan.ouvrirDepuisBase(+b.dataset.o); });
    $$('[data-s]', el).forEach(b => b.onclick = async () => { const m = await ZB.run('resyncPlanFiles', +b.dataset.s); if (m) UI.toast(m, 'info', 5000); this.rafraichir(); });
    $$('[data-v]', el).forEach(b => b.onclick = () => ZB.run('ouvrirFichierPlan', +b.dataset.v, 'local'));
    $$('[data-n]', el).forEach(b => b.onclick = () => ZB.run('ouvrirFichierPlan', +b.dataset.n, 'reseau'));
    $$('[data-r]', el).forEach(b => b.onclick = async () => { const f = await ZB.run('rattacherSvg', +b.dataset.r); if (f) UI.toast('SVG rattaché : ' + f, 'ok'); });
    $$('[data-d]', el).forEach(b => b.onclick = async () => {
      const p = plans.find(x => x.id === +b.dataset.d);
      if (!await UI.confirmer('Supprimer le plan', `Supprimer le plan « ${esc(p.plan_name)} » de la base (pièces, correspondances, équipements et calques associés) ? Les fichiers SVG restent sur le disque.`, 'Supprimer')) return;
      await ZB.run('deletePlan', p.id);
      if (Doc.d && Doc.d.plan && Doc.d.plan.id === p.id) { delete Doc.d.plan; Doc.modifie = true; }
      this.rafraichir();
    });
  },
  async action(a, arg) {
    const r = await ZB.run('reseau', a, arg);
    if (r && r.message) UI.toast(r.message, /CONFLIT/.test(r.message) ? 'erreur' : 'ok', 8000);
    await this.rafraichir();
    for (const m of [ZTableau, ZFiches]) if (m._init) m._cle = null;
  }
};
Vues.enregistrer('base', ZBase);
