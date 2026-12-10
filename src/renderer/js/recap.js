/* Tableau récapitulatif des insertions et des noms (objets nommés et miniatures), export CSV pour Excel */
'use strict';
const Recap = {
  tous: false,
  async ouvrir() {
    if (!Doc.d) return;
    await UI.modale({ titre: '📋 Récapitulatif des insertions et des noms', html: '<div id="rc"></div>',
      boutons: [{ id: 'csv', texte: '⤓ Exporter en CSV (Excel)', avant: async () => { await this.exporter(); return false; } }, { id: 'ok', texte: 'Fermer', primaire: true }],
      onOpen: (m) => { this.m = m; this.rendre(); } });
  },
  donnees() { return Nommage.recap(Doc.d, { tous: this.tous, surface: o => Math.round(App.surface(o) * 100) / 100 }); },
  rendre() {
    const r = this.donnees(), box = $('#rc', this.m);
    const ech = Doc.d.echelle || 100;
    box.innerHTML = `<div class="boutons" style="align-items:center"><label><input id="rc-tous" type="checkbox" ${this.tous ? 'checked' : ''}> Inclure les formes sans nom</label>
        <span class="note">${r.lignes.length} ligne(s) · échelle 1:${ech} · cliquez une ligne pour la montrer sur le plan · le nom est modifiable ici</span></div>
      <div style="max-height:52vh;overflow:auto"><table class="grille"><thead><tr><th>N°</th><th>Nom</th><th>Type</th><th>Élément</th><th>Calque / groupe</th><th>Nommage</th><th>X (mm)</th><th>Y (mm)</th><th>Surface (m²)</th><th>Inséré le</th></tr></thead>
      <tbody>${r.lignes.map((l, i) => `<tr class="cliquable" data-id="${l.id}"><td class="num">${i + 1}</td><td><input data-id="${l.id}" value="${esc(l.nom)}" placeholder="(sans nom)"></td><td>${esc(l.type)}</td><td>${esc(l.element)}</td><td>${esc(l.calque)}</td><td>${l.auto ? 'auto' : 'manuel'}</td>
        <td class="num">${UI.nombre(l.x)}</td><td class="num">${UI.nombre(l.y)}</td><td class="num">${l.surface === null ? '' : UI.nombre(l.surface, 2)}</td><td>${l.cree ? new Date(l.cree).toLocaleString('fr-FR') : ''}</td></tr>`).join('') || '<tr><td colspan="10" class="note">Aucun objet nommé ni miniature. Cochez « Prise en compte nommage automatique » et insérez des miniatures ou dessinez des locaux.</td></tr>'}</tbody></table></div>
      <h3>Totaux</h3><table class="grille" style="width:auto"><tbody>${r.totaux.map(t => `<tr><td>${esc(t.libelle)}</td><td class="num"><b>${t.nombre}</b></td></tr>`).join('')}</tbody></table>`;
    $('#rc-tous', box).addEventListener('change', e => { this.tous = e.target.checked; this.rendre(); });
    $$('tbody tr.cliquable', box).forEach(tr => tr.addEventListener('click', e => {
      if (e.target.tagName === 'INPUT') return;
      const o = Doc.objet(tr.dataset.id); if (!o) return;
      Outils.choisir('select'); Outils.selectionner([o.id]);
      const b = View.bbox(o); View.ajuster({ x: b.x - b.w * 2 - 20, y: b.y - b.h * 2 - 20, w: b.w * 5 + 40, h: b.h * 5 + 40 });
      UI.fermerModale('ok');
    }));
    $$('tbody input[data-id]', box).forEach(inp => inp.addEventListener('change', () => {
      const o = Doc.objet(inp.dataset.id); if (!o) return;
      const v = inp.value.trim();
      if (v && Doc.d.objets.some(x => x !== o && x.nom === v)) UI.toast('⚠ Nom déjà utilisé : ' + v, 'erreur');
      Doc.tx('Renommer', () => { Doc.touch(o); if (v) o.nom = v; else delete o.nom; o.auto = false; });
    }));
  },
  async exporter() {
    try {
      const f = await api.saveCsv({ contenu: Nommage.csv(this.donnees(), { echelle: Doc.d.echelle }), nom: (Doc.d.nom || 'plan') + ' - recapitulatif.csv' });
      if (f) UI.toast('Récapitulatif exporté : ' + f, 'ok');
    } catch (e) { UI.erreur(e); }
  }
};
