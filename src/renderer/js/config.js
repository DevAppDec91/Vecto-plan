/* Configuration : calques prédéfinis et nommage initial, miniatures (nom, groupe, image), import, mise à jour, général */
'use strict';
const Config = {
  tmp: null,
  async ouvrir(onglet = 'calques') {
    this.tmp = structuredClone(Doc.cfg);
    this.ong = onglet;
    const r = await UI.modale({ titre: '⚙ Configuration', html: '<div class="m-onglets" id="cf-ong"></div><div id="cf-corps"></div>',
      boutons: [{ id: 'non', texte: 'Annuler' }, { id: 'ok', texte: 'Enregistrer', primaire: true, avant: () => this.valider() }],
      onOpen: (m) => { this.m = m; this.rendre(); } });
    if (r === 'ok') {
      try { Doc.cfg = await api.setConfig(this.tmp); } catch (e) { UI.erreur(e); return; }
      Outils.chargerRatios(); Outils.suggestionsCouleurs(); Panneaux.tout(); Outils.contexte();
      UI.toast('Configuration enregistrée', 'ok');
    }
  },
  valider() {
    const noms = new Set();
    for (const c of this.tmp.calques) { if (!c.nom.trim()) { UI.toast('Un calque n\'a pas de nom.', 'erreur'); return false; } if (noms.has(c.nom)) { UI.toast('Deux calques portent le nom « ' + c.nom + ' ».', 'erreur'); return false; } noms.add(c.nom); }
    for (const m of this.tmp.miniatures) if (!m.nom.trim() || !m.image) { UI.toast('Chaque miniature doit avoir un nom et une image.', 'erreur'); return false; }
    return true;
  },
  rendre() {
    const tabs = [['calques', '🗂 Calques et nommage'], ['minis', '⚑ Miniatures'], ['modele', '🧩 Modèle de plan'], ['palette', '🎨 Palette'], ['import', '📄 Import PDF'], ['general', '🔧 Général'], ['maj', '⬆ Mise à jour']];
    $('#cf-ong', this.m).innerHTML = tabs.map(([k, t]) => `<button data-k="${k}" class="${k === this.ong ? 'actif' : ''}">${t}</button>`).join('');
    $$('#cf-ong button', this.m).forEach(b => b.addEventListener('click', () => { this.ong = b.dataset.k; this.rendre(); }));
    this['o_' + this.ong]($('#cf-corps', this.m));
  },

  o_modele(box) { ZModele.onglet(box, this.tmp, () => this.rendre()); },
  o_calques(box) {
    const c = this.tmp;
    const roles = Defaults.ROLES;
    box.innerHTML = `<p class="note">Liste des calques proposés dans les plans. « Par défaut » : présent dans chaque nouveau plan ; les autres s'ajoutent depuis le panneau Calques (＋ Ajouter un calque) ou automatiquement à l'insertion d'une miniature de leur groupe.
      <br>Nommage initial : motif appliqué aux formes et miniatures insérées quand le nommage automatique est coché — {n} numéro, {n:3} numéro sur 3 chiffres, {calque}, {nom} (nom de la miniature), {date}.</p>
      <table class="grille"><thead><tr><th></th><th>Nom</th><th>Couleur</th><th>Rôle à l'import</th><th>Motif de nommage</th><th title="Nommage automatique">Auto</th><th>Épaisseur (pt)</th><th>Remplissage</th><th title="Présent dans les nouveaux plans">Par défaut</th><th></th></tr></thead>
      <tbody>${c.calques.map((k, i) => `<tr data-i="${i}">
        <td><button data-a="up" title="Monter">▲</button><button data-a="down" title="Descendre">▼</button></td>
        <td><input data-f="nom" value="${esc(k.nom)}"></td><td><input data-f="couleur" type="color" value="${esc(k.couleur)}"></td>
        <td><select data-f="role">${roles.map(r => `<option value="${r.id}" ${r.id === (k.role || '') ? 'selected' : ''}>${esc(r.nom)}</option>`).join('')}</select></td>
        <td><input data-f="motif" value="${esc(k.motif || '')}" placeholder="ex. LOC-{n:3}"></td>
        <td><input data-f="nommage" type="checkbox" ${k.nommage ? 'checked' : ''}></td>
        <td><input data-f="epaisseur" type="number" min="0" step="0.1" value="${k.epaisseur ?? 0.8}" style="width:64px"></td>
        <td><input data-f="pleinOn" type="checkbox" ${k.remplissage && k.remplissage !== 'none' ? 'checked' : ''}> <input data-f="remplissage" type="color" value="${esc(k.remplissage && k.remplissage !== 'none' ? k.remplissage : '#e5e7eb')}"></td>
        <td><input data-f="defaut" type="checkbox" ${k.defaut ? 'checked' : ''}></td>
        <td><button data-a="del" class="danger" title="Supprimer">🗑</button></td></tr>`).join('')}</tbody></table>
      <div class="boutons"><button id="cf-add" class="primaire">＋ Nouveau calque</button></div>
      <p class="note">L'ordre de la liste est l'ordre d'empilement (le premier est au fond). Un rôle d'import ne doit être donné qu'à un seul calque.</p>`;
    $$('tbody tr', box).forEach(tr => {
      const k = c.calques[+tr.dataset.i];
      tr.querySelectorAll('[data-f]').forEach(inp => inp.addEventListener('change', () => {
        const f = inp.dataset.f;
        if (f === 'nommage' || f === 'defaut') k[f] = inp.checked;
        else if (f === 'epaisseur') k[f] = Math.max(0, +inp.value || 0);
        else if (f === 'pleinOn' || f === 'remplissage') { const on = tr.querySelector('[data-f=pleinOn]').checked; k.remplissage = on ? tr.querySelector('[data-f=remplissage]').value : 'none'; }
        else if (f === 'role') { if (inp.value) c.calques.forEach(x => { if (x !== k && x.role === inp.value) x.role = ''; }); k.role = inp.value; this.rendre(); }
        else k[f] = inp.value;
      }));
      tr.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', () => {
        const i = +tr.dataset.i, L = c.calques;
        if (b.dataset.a === 'up' && i > 0) [L[i - 1], L[i]] = [L[i], L[i - 1]];
        if (b.dataset.a === 'down' && i < L.length - 1) [L[i + 1], L[i]] = [L[i], L[i + 1]];
        if (b.dataset.a === 'del') {
          const n = c.miniatures.filter(m => m.groupe === k.id).length;
          if (n && !confirm(`${n} miniature(s) utilisent ce calque comme groupe : elles passeront « sans groupe ». Supprimer ?`)) return;
          c.miniatures.forEach(m => { if (m.groupe === k.id) m.groupe = ''; });
          L.splice(i, 1);
        }
        this.rendre();
      }));
    });
    $('#cf-add', box).addEventListener('click', () => { c.calques.push({ id: 'c_' + Date.now().toString(36), nom: 'Nouveau calque ' + (c.calques.length + 1), couleur: '#2563eb', role: '', motif: '', nommage: false, epaisseur: 0.8, remplissage: 'none', defaut: false }); this.rendre(); });
  },

  o_minis(box) {
    const c = this.tmp;
    box.innerHTML = `<p class="note">Miniatures (symboles) à insérer sur les plans. Le <b>groupe</b> est un calque de la liste : la miniature y est rangée et nommée selon le motif du calque (ou son propre motif). Images acceptées : PNG, JPG, SVG (3 Mo max.).</p>
      <table class="grille"><thead><tr><th>Image</th><th>Nom</th><th>Groupe (calque)</th><th>Largeur (mm papier)</th><th>Motif propre (facultatif)</th><th></th></tr></thead>
      <tbody>${c.miniatures.map((m, i) => `<tr data-i="${i}">
        <td><img class="vignette" src="${esc(m.image)}" data-a="img" title="Changer l'image"></td>
        <td><input data-f="nom" value="${esc(m.nom)}"></td>
        <td><select data-f="groupe"><option value="">— calque actif —</option>${c.calques.map(k => `<option value="${k.id}" ${k.id === m.groupe ? 'selected' : ''}>${esc(k.nom)}</option>`).join('')}</select></td>
        <td><input data-f="largeur" type="number" min="1" step="0.5" value="${m.largeur || 8}" style="width:70px"></td>
        <td><input data-f="motif" value="${esc(m.motif || '')}" placeholder="sinon celui du calque, ou {nom}-{n:2}"></td>
        <td><button data-a="up">▲</button><button data-a="down">▼</button><button data-a="del" class="danger" title="Supprimer">🗑</button></td></tr>`).join('')}</tbody></table>
      <div class="boutons"><button id="cf-madd" class="primaire">＋ Nouvelle miniature (choisir une image)</button></div>`;
    $$('tbody tr', box).forEach(tr => {
      const m = c.miniatures[+tr.dataset.i];
      tr.querySelectorAll('[data-f]').forEach(inp => inp.addEventListener('change', () => { const f = inp.dataset.f; m[f] = f === 'largeur' ? Math.max(1, +inp.value || 8) : inp.value; }));
      tr.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', async () => {
        const i = +tr.dataset.i, L = c.miniatures, a = b.dataset.a;
        if (a === 'img') { try { const im = await api.openImage(); if (im) { m.image = im.dataUrl; delete Outils.ratioMini[m.id]; } } catch (e) { UI.erreur(e); } }
        if (a === 'up' && i > 0) [L[i - 1], L[i]] = [L[i], L[i - 1]];
        if (a === 'down' && i < L.length - 1) [L[i + 1], L[i]] = [L[i], L[i + 1]];
        if (a === 'del') L.splice(i, 1);
        this.rendre();
      }));
    });
    $('#cf-madd', box).addEventListener('click', async () => {
      try {
        const im = await api.openImage(); if (!im) return;
        const grp = (c.calques.find(k => k.nommage && !k.role) || {}).id || '';
        c.miniatures.push({ id: 'm_' + Date.now().toString(36), nom: im.nom, groupe: grp, largeur: 8, image: im.dataUrl, motif: '' });
        this.rendre();
      } catch (e) { UI.erreur(e); }
    });
  },

  o_palette(box) {
    const c = this.tmp;
    if (!Array.isArray(c.palette)) c.palette = Defaults.PALETTE.slice();
    box.innerHTML = `<h3>Couleurs du zonage radioprotection</h3>
      <p class="note">Toujours proposées en tête de la barre du pot de peinture, du crayon et des hachures, et dans tous les sélecteurs de couleur de l'application.</p>
      <div class="boutons">${Defaults.COULEURS_RP.map(r => `<span style="display:inline-flex;align-items:center;gap:6px;border:1px solid var(--bord);border-radius:6px;padding:3px 8px"><i style="display:inline-block;width:26px;height:18px;border-radius:3px;border:1px solid rgba(0,0,0,.3);background:${r.couleur}"></i><b>${r.code}</b> ${esc(r.nom.split(' — ')[0])} <small>${r.couleur}</small></span>`).join('')}</div>
      <div class="boutons"><button id="pl-rp">＋ Ajouter aussi ces couleurs à ma palette</button></div>
      <h3>Ma palette</h3>
      <p class="note">Couleurs proposées par le pot de peinture et le crayon. Cliquez une couleur pour la modifier ; ✕ pour la retirer. Dans la barre de l'outil, ＋ ajoute la couleur personnalisée choisie et un clic droit retire une couleur.</p>
      <div class="boutons" id="pl-liste">${c.palette.map((col, i) => `<span style="display:inline-flex;align-items:center;gap:2px;border:1px solid var(--bord);border-radius:6px;padding:3px"><input type="color" data-i="${i}" value="${esc(col)}"><button data-del="${i}" title="Retirer">✕</button></span>`).join('')}</div>
      <div class="boutons"><input type="color" id="pl-new" value="#38bdf8"><button id="pl-add" class="primaire">＋ Ajouter à la palette</button><button id="pl-raz">↺ Palette d'origine</button></div>`;
    $$('#pl-liste input', box).forEach(i => i.addEventListener('change', () => { c.palette[+i.dataset.i] = i.value; }));
    $$('#pl-liste [data-del]', box).forEach(b => b.addEventListener('click', () => { if (c.palette.length > 1) c.palette.splice(+b.dataset.del, 1); this.rendre(); }));
    $('#pl-add', box).addEventListener('click', () => { const v = $('#pl-new', box).value; if (!c.palette.includes(v)) c.palette.push(v); this.rendre(); });
    $('#pl-rp', box).addEventListener('click', () => { for (const r of Defaults.COULEURS_RP) if (!c.palette.some(x => x.toLowerCase() === r.couleur.toLowerCase())) c.palette.push(r.couleur); this.rendre(); });
    $('#pl-raz', box).addEventListener('click', () => { c.palette = Defaults.PALETTE.slice(); this.rendre(); });
  },

  o_import(box) {
    const o = this.tmp.import;
    box.innerHTML = `<p class="note">Valeurs proposées à chaque import (modifiables dans la fenêtre d'import, qui retient les derniers choix).</p>
      <div class="grille2"><div>
        <div class="champ"><span>Méthode</span><select data-f="mode"><option value="auto">Automatique</option><option value="vecteur">Tracés du PDF</option><option value="image">Tracé de l'image</option></select></div>
        <div class="champ"><span>Échelle</span><span>1 : <input data-f="echelle" type="number" min="1"></span></div>
        <div class="champ"><span></span><label><input data-f="calquesAuto" type="checkbox"> Ranger dans les calques prédéfinis</label></div>
        <div class="champ"><span></span><label><input data-f="textes" type="checkbox"> Importer les textes</label></div>
        <div class="champ"><span></span><label><input data-f="fondPdf" type="checkbox"> Garder l'image du PDF en fond</label></div>
        <div class="champ"><span></span><label><input data-f="fermeture" type="checkbox"> Fermeture automatique des portes</label></div>
        <div class="champ"><span>Largeur max.</span><span><input data-f="largeurPorte" type="number" min="0.1" step="0.1"> m réels</span></div>
        <div class="champ"><span></span><label><input data-f="alignement" type="checkbox"> Seulement dans le prolongement des murs</label></div>
      </div><div>
        <div class="champ"><span></span><label><input data-f="allegement" type="checkbox"> Alléger en fin d'import</label></div>
        <div class="champ"><span>Précision</span><span><input data-f="precision" type="number" min="0" max="4"> décimales</span></div>
        <div class="champ"><span>Micro-segments</span><span>&lt; <input data-f="microSegment" type="number" min="0" step="0.1"> pt supprimés</span></div>
        <div class="champ"><span>Simplification</span><span><input data-f="toleranceSimplif" type="number" min="0" step="0.05"> pt</span></div>
        <div class="champ"><span></span><label><input data-f="regrouper" type="checkbox"> Regrouper en un chemin par calque et par style (sinon : formes séparées)</label></div>
        <div class="champ"><span></span><label><input data-f="nommerImport" type="checkbox"> Nommer les formes importées</label></div>
        <div class="champ"><span>Seuil (scan)</span><input data-f="seuilImage" type="number" min="0" max="255"></div>
        <div class="champ"><span>Résolution (scan)</span><input data-f="resolutionImage" type="number" min="1" max="4" step="0.5"></div>
      </div></div>`;
    $$('[data-f]', box).forEach(inp => {
      const f = inp.dataset.f;
      if (inp.type === 'checkbox') inp.checked = !!o[f]; else inp.value = o[f];
      inp.addEventListener('change', () => { o[f] = inp.type === 'checkbox' ? inp.checked : (inp.type === 'number' ? +inp.value : inp.value); });
    });
  },

  o_general(box) {
    const c = this.tmp;
    box.innerHTML = `<div class="champ"><span></span><label><input id="cf-nom" type="checkbox" ${c.nommageAuto ? 'checked' : ''}> Prise en compte nommage automatique (aussi dans le panneau Calques)</label></div>
      <div class="encart"><h4>Sauvegarde de la configuration</h4><p class="note">Pour retrouver les mêmes calques et miniatures sur un autre poste.</p>
      <div class="boutons"><button id="cf-exp">⤓ Exporter (.json)</button><button id="cf-imp">⤒ Importer (.json)</button><button id="cf-raz" class="danger">↺ Configuration d'origine</button></div></div>
      <div class="encart"><h4>Application</h4><p class="note" id="cf-info"></p><div class="boutons"><button id="cf-dir">📁 Ouvrir le dossier de données</button><button id="cf-lnk">🖥 Créer un raccourci sur le Bureau</button></div></div>`;
    $('#cf-nom', box).addEventListener('change', e => { c.nommageAuto = e.target.checked; });
    $('#cf-exp', box).addEventListener('click', async () => { try { await api.setConfig(c); const f = await api.exportConfig(); if (f) UI.toast('Configuration exportée : ' + f, 'ok'); } catch (e) { UI.erreur(e); } });
    $('#cf-imp', box).addEventListener('click', async () => { try { const n = await api.importConfig(); if (n) { this.tmp = Object.assign(structuredClone(Defaults.config()), n); UI.toast('Configuration importée : vérifiez puis enregistrez.', 'info'); this.rendre(); } } catch (e) { UI.erreur(e); } });
    $('#cf-raz', box).addEventListener('click', () => { if (!confirm('Revenir aux calques et miniatures d\'origine ?')) return; this.tmp = Defaults.config(); this.rendre(); });
    $('#cf-dir', box).addEventListener('click', () => api.openDataDir());
    $('#cf-lnk', box).addEventListener('click', async () => { const r = await api.shortcut(); UI.toast(r.ok ? 'Raccourci créé sur le Bureau' : (r.msg || 'Raccourci impossible'), r.ok ? 'ok' : 'erreur'); });
    api.info().then(i => { $('#cf-info', box).innerHTML = `Vecto Plans <b>${esc(i.version)}</b> · moteur Electron ${esc(i.electron)}<br>Données : ${esc(i.dataDir)}`; });
  },

  /* plan modifié avant un redémarrage (mise à jour) : l'enregistrer, ou confirmer la perte des modifications */
  async planAvantRedemarrage() {
    if (!Doc.d || !Doc.modifie) return true;
    if (confirm(`Le plan « ${Doc.d.nom || 'sans titre'} » a des modifications non enregistrées.\n\nOK : l'enregistrer avant le redémarrage\nAnnuler : choisir de continuer sans enregistrer`)) return await App.enregistrer(false);
    return confirm('Redémarrer sans enregistrer ? Les modifications du plan seront perdues.');
  },
  o_maj(box) {
    const c = this.tmp;
    box.innerHTML = `<div class="encart" id="mj-etat">…</div>
      <div class="champ"><span>Source</span><span><label><input type="radio" name="mj-src" value="github" ${c.majSource !== 'dossier' ? 'checked' : ''}> GitHub (releases « plans-v… »)</label><br>
        <label><input type="radio" name="mj-src" value="dossier" ${c.majSource === 'dossier' ? 'checked' : ''}> Dossier réseau :</label> <input id="mj-dir" value="${esc(c.majDossier || '')}" style="width:280px"> <button id="mj-choisir">…</button></span></div>
      <div class="champ"><span></span><label><input id="mj-auto" type="checkbox" ${c.majAuto ? 'checked' : ''}> Rechercher automatiquement au démarrage</label></div>
      <div class="boutons"><button id="mj-check" class="primaire">🔍 Rechercher une mise à jour</button><button id="mj-dl" disabled>⤓ Télécharger</button><button id="mj-zip">📦 Installer depuis un fichier .zip…</button><button id="mj-inst" disabled>⚡ Installer et redémarrer</button><button id="mj-retour">↶ Revenir à la version précédente</button></div>
      <div class="progres" id="mj-prog" hidden><div></div></div>
      <p class="note">La mise à jour remplace uniquement <code>resources\\app.asar</code> (le programme Vecto_Plans.exe n'est pas remplacé : pas de nouvelle analyse antivirus). Fichier attendu : <code>Vecto_Plans-x.y.z-mise-a-jour.zip</code> (ou le zip complet <code>-windows-x64.zip</code>). Si un fichier <code>.sha256</code> est à côté du zip, l'empreinte est vérifiée. Vos plans et votre configuration ne sont pas touchés.</p>`;
    const sync = () => { c.majSource = $('input[name=mj-src]:checked', box).value; c.majDossier = $('#mj-dir', box).value.trim(); c.majAuto = $('#mj-auto', box).checked; };
    box.querySelectorAll('input').forEach(i => i.addEventListener('change', sync));
    const etat = (txt) => { $('#mj-etat', box).innerHTML = txt; };
    const msg = e => esc(String((e && e.message) || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
    let prete = null;
    const pret = (v) => {
      prete = v; $('#mj-inst', box).disabled = !v; if (!v) return;
      etat(v.plusRecente
        ? `✅ Version <b>${esc(v.version)}</b> prête à installer${v.sha ? ' (empreinte SHA-256 vérifiée)' : ' <span class="note">(pas de fichier .sha256 à côté du zip : empreinte non vérifiée)</span>'}. Cliquez sur « Installer et redémarrer ».`
        : `⚠ Le zip contient la version <b>${esc(v.version)}</b>, qui n'est <b>pas plus récente</b> que la version installée. L'installer quand même la remplacera (retour possible avec « Revenir à la version précédente »).`);
    };
    api.majEtat().then(e => etat(`Version installée : <b>${esc(e.actuelle)}</b> (Electron ${esc(e.electron)})${e.precedente ? ' · version précédente conservée : ' + esc(e.precedente) : ''}${e.prete ? ' · <b>' + esc(e.prete) + ' prête à installer</b>' : ''}${!e.installable ? '<br><span class="note">Installation possible uniquement depuis l\'application Windows.</span>' : ''}`));
    $('#mj-choisir', box).addEventListener('click', async () => { const d = await api.majDossier(); if (d) { $('#mj-dir', box).value = d; $('input[value=dossier]', box).checked = true; sync(); } });
    $('#mj-check', box).addEventListener('click', async () => {
      sync(); etat('Recherche…');
      try {
        await api.setConfig(Object.assign({}, Doc.cfg, { majSource: c.majSource, majDossier: c.majDossier, majAuto: c.majAuto }));
        const r = await api.majCheck();
        if (r.erreur) { etat('⚠ ' + esc(r.erreur)); return; }
        if (!r.dispo) { etat('Aucune mise à jour trouvée.'); return; }
        etat(r.nouvelle ? `🆕 Version <b>${esc(r.dispo.version)}</b> disponible (${UI.ko(r.dispo.taille || 0)}).` : `Vous avez la dernière version (${esc(r.actuelle)}).`);
        $('#mj-dl', box).disabled = !r.nouvelle;
      } catch (e) { etat('⚠ ' + esc(e.message)); }
    });
    // un seul écouteur de progression pour toute la session (l'onglet peut être ouvert plusieurs fois)
    Config.progMaj = p => { const b = $('#mj-prog'); if (!b) return; b.hidden = false; $('div', b).style.width = (p.t ? Math.round(p.d / p.t * 100) : 50) + '%'; };
    if (!Config.ecouteProg) { Config.ecouteProg = true; api.on('maj-progress', p => Config.progMaj && Config.progMaj(p)); }
    $('#mj-dl', box).addEventListener('click', async () => { try { etat('Téléchargement…'); pret(await api.majTelecharger()); } catch (e) { etat('⚠ ' + msg(e)); } });
    $('#mj-zip', box).addEventListener('click', async () => { try { etat('Lecture et contrôle du zip…'); const r = await api.majFichier(); if (r) pret(r); else etat('Aucun fichier choisi.'); } catch (e) { etat('⚠ ' + msg(e)); } });
    $('#mj-inst', box).addEventListener('click', async () => {
      // confirmations natives : la configuration est déjà une fenêtre modale (une seconde la remplacerait)
      if (prete && !prete.plusRecente && !confirm(`La version ${prete.version} n'est pas plus récente que la version installée. L'installer quand même ?`)) return;
      if (!await Config.planAvantRedemarrage()) return;
      try { const r = await api.majInstaller(); if (!r.ok) etat('⚠ ' + esc(r.msg)); else etat('Installation… l\'application va redémarrer.'); } catch (e) { etat('⚠ ' + msg(e)); }
    });
    $('#mj-retour', box).addEventListener('click', async () => {
      if (!confirm('Revenir à la version précédente ? L\'application va redémarrer.')) return;
      if (!await Config.planAvantRedemarrage()) return;
      try { const r = await api.majRetour(); if (!r.ok) etat('⚠ ' + esc(r.msg)); } catch (e) { etat('⚠ ' + msg(e)); }
    });
  }
};
