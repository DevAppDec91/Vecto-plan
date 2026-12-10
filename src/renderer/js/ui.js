/* Petites fonctions d'interface : sélecteurs, éléments, notifications, fenêtres modales */
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const SVGNS = 'http://www.w3.org/2000/svg';
const MM = 72 / 25.4;

const UI = {
  svg(tag, attrs = {}, parent) {
    const e = document.createElementNS(SVGNS, tag);
    for (const k in attrs) if (attrs[k] !== undefined && attrs[k] !== null) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  },
  toast(msg, cls = '', ms = 3200) {
    const t = document.createElement('div'); t.className = 'toast ' + cls; t.textContent = msg;
    const box = $('#toasts'); box.appendChild(t); setTimeout(() => t.remove(), ms);
    while (box.children.length > 4) box.firstChild.remove();
  },
  erreur(e) { console.error(e); UI.toast('⚠ ' + (e && e.message ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : e), 'erreur', 6000); },
  /* fenêtre modale : renvoie une promesse résolue à la fermeture (valeur du bouton) */
  modale({ titre, html, boutons = [{ id: 'ok', texte: 'Fermer', primaire: true }], petite = false, onOpen, fermable = true }) {
    return new Promise(resolve => {
      const fond = $('#modale-fond'), m = $('#modale');
      m.className = petite ? 'petite' : '';
      m.innerHTML = `<header>${titre}</header><div class="corps">${html}</div><footer>${boutons.map(b => `<button data-r="${b.id}" class="${b.primaire ? 'primaire' : ''} ${b.danger ? 'danger' : ''}">${b.texte}</button>`).join('')}</footer>`;
      fond.hidden = false;
      UI.modaleOuverte = true;
      const fin = (r) => { fond.hidden = true; UI.modaleOuverte = false; m.innerHTML = ''; document.removeEventListener('keydown', kd, true); resolve(r); };
      const kd = (e) => { if (e.key === 'Escape' && fermable) { e.stopPropagation(); fin(null); } };
      document.addEventListener('keydown', kd, true);
      m.querySelectorAll('footer button').forEach(b => b.addEventListener('click', async () => {
        const id = b.dataset.r, def = boutons.find(x => x.id === id);
        if (def && def.avant) { try { const ok = await def.avant(m); if (ok === false) return; } catch (e) { UI.erreur(e); return; } }
        fin(id);
      }));
      UI.fermerModale = fin;
      if (onOpen) onOpen(m, fin);
    });
  },
  async confirmer(titre, texte, oui = 'Oui', non = 'Annuler') {
    const r = await UI.modale({ titre, html: `<p>${texte}</p>`, petite: true, boutons: [{ id: 'non', texte: non }, { id: 'oui', texte: oui, primaire: true }] });
    return r === 'oui';
  },
  async choix(titre, texte, options) {   // options : [{id, texte, primaire}]
    return UI.modale({ titre, html: `<p>${texte}</p>`, petite: true, boutons: options });
  },
  ko(o) { const n = Math.round(o / 1024); return n > 2048 ? (n / 1024).toFixed(1).replace('.', ',') + ' Mo' : n + ' Ko'; },
  nombre(v, d = 1) { return (Math.round(v * Math.pow(10, d)) / Math.pow(10, d)).toLocaleString('fr-FR'); },
  enFocus() { const a = document.activeElement; return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable); }
};
