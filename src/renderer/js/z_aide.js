/* Aide : fichier d'aide Windows (VectoPlans.chm, F1, ouvert à la page de l'outil en cours) et la même aide dans l'application
   (pages HTML avec tutoriels, utilisables sur tous les postes et quand le .chm est bloqué). */
'use strict';
const ZAide = {
  PAGES: [
    ['index', '🏠 Accueil et sommaire'], ['demarrage', '🚀 Premiers pas'], ['interface', '🖥 L\'écran de Vecto Plans'],
    ['import', '📄 Importer et vectoriser un PDF'], ['dessin', '✒ Outils de dessin'], ['calques', '🗂 Calques et nommage'],
    ['equipements', '⊕ Équipements'], ['points', '📍 Points repérés et modèle'], ['zonage', '☢ Zonage radioprotection'],
    ['export', '⬇ Exporter'], ['raccourcis', '🖱 Souris et raccourcis clavier'], ['configuration', '⚙ Configuration'],
    ['mise-a-jour', '⬆ Mise à jour'], ['depannage', '🛟 Dépannage'],
    ['tuto-vectoriser', '🎓 Tutoriel 1 · Vectoriser un plan'], ['tuto-points', '🎓 Tutoriel 2 · Points de mesure'],
    ['tuto-equipements', '🎓 Tutoriel 3 · Équipements'], ['tuto-hachures', '🎓 Tutoriel 4 · Zones hachurées'],
    ['tuto-export', '🎓 Tutoriel 5 · Exporter une partie'], ['tuto-mise-a-jour', '🎓 Tutoriel 6 · Mettre à jour par zip']
  ],
  init() {
    const b = $('#b-aide'); if (b) b.addEventListener('click', ev => this.menu(ev));
  },
  /* page de l'aide correspondant à ce que l'on fait */
  sujetCourant() {
    if (UI.modaleOuverte) return 'index';
    if (typeof Vues !== 'undefined' && Vues.courante && Vues.courante !== 'plan') return 'zonage';
    const o = { select: 'dessin', noeuds: 'dessin', rect: 'dessin', cercle: 'dessin', ellipse: 'dessin', bezier: 'dessin', texte: 'dessin', crayon: 'dessin', pot: 'dessin', gomme: 'dessin',
      hachure: 'tuto-hachures', point: 'points', symbole: 'equipements', mini: 'equipements', piece: 'zonage', mesure: 'import', main: 'interface' };
    if (!Doc.d) return 'demarrage';
    return o[Outils.outil] || 'index';
  },
  menu(ev) {
    const r = ev.currentTarget.getBoundingClientRect();
    ZB.menu(r.left, r.bottom + 4, [
      { texte: '📘 Aide complète (F1)', action: () => this.ouvrir(this.sujetCourant()) },
      { texte: '🎓 Tutoriels', action: () => this.integree('tuto-vectoriser') },
      { texte: '🖱 Souris et raccourcis', action: () => this.integree('raccourcis') },
      { texte: '📖 Aide dans l\'application', action: () => this.integree('index') },
      { sep: true },
      { texte: 'ℹ À propos de Vecto Plans', action: () => this.aPropos() }
    ]);
  },
  /* F1 : le .chm sous Windows, sinon (ou s'il ne s'ouvre pas) l'aide intégrée */
  async ouvrir(sujet = 'index') {
    try { const r = await api.aide(sujet); if (r && r.ok) { UI.toast('Aide ouverte : ' + this.titre(sujet), '', 1500); return; } } catch (e) { /* aide intégrée */ }
    this.integree(sujet);
  },
  titre(s) { const p = this.PAGES.find(x => x[0] === s); return p ? p[1].replace(/^\S+\s/, '') : s; },
  /* lecteur d'aide intégré : sommaire à gauche, page à droite (mêmes pages que le .chm) */
  integree(sujet = 'index') {
    UI.modale({ titre: '❓ Aide de Vecto Plans', html: `<div class="aide-lecteur">
        <nav>${this.PAGES.map(([id, t]) => `<a href="#" data-p="${id}" class="${id === sujet ? 'actif' : ''} ${id.startsWith('tuto') ? 'tuto' : ''}">${esc(t)}</a>`).join('')}
          <button id="ah-chm" title="Ouvrir le même contenu dans l'aide Windows (.chm), avec recherche plein texte">📘 Ouvrir le fichier d'aide .chm</button></nav>
        <iframe id="ah-page" title="Page d'aide" src="aide/${encodeURIComponent(sujet)}.html"></iframe></div>`,
    boutons: [{ id: 'ok', texte: 'Fermer', primaire: true }],
    onOpen: m => {
      m.classList.add('large');
      const f = $('#ah-page', m);
      const aller = id => { f.src = 'aide/' + id + '.html'; $$('nav a', m).forEach(a => a.classList.toggle('actif', a.dataset.p === id)); };
      $$('nav a', m).forEach(a => a.addEventListener('click', ev => { ev.preventDefault(); aller(a.dataset.p); }));
      f.addEventListener('load', () => { try { const id = (f.contentWindow.location.pathname.split('/').pop() || '').replace(/\.html$/, ''); $$('nav a', m).forEach(a => a.classList.toggle('actif', a.dataset.p === id)); } catch (e) { /* page externe */ } });
      $('#ah-chm', m).onclick = async () => { const r = await api.aide(sujet).catch(() => null); if (!r || !r.ok) UI.toast('Le fichier .chm ne s\'ouvre que sous Windows : utilisez cette aide intégrée.', 'info', 4000); };
    } });
  },
  async aPropos() {
    const i = await api.info();
    UI.modale({ titre: 'ℹ À propos', petite: true, html: `<p><b>Vecto Plans ${esc(i.version)}</b> — vectorisation de plans PDF, zonage radioprotection, équipements et points de mesure.</p>
      <p class="note">Moteur Electron ${esc(i.electron)} · données : <code>${esc(i.dataDir)}</code></p>
      <p class="note">Aide : F1 (fichier VectoPlans.chm) · tutoriels : menu ❓.</p>` });
  }
};
