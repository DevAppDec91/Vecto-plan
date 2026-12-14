/* Zonage : accès à la base (processus principal), changement de vue, état de la base, menus flottants */
'use strict';
const Z = Zonage;
const ZB = {
  etat: null,
  async call(m, ...a) { return api.z(m, ...a); },
  /* appel avec affichage de l'erreur ; renvoie undefined en cas d'échec */
  async run(m, ...a) { try { return await api.z(m, ...a); } catch (e) { UI.erreur(e); return undefined; } },
  async rafraichirEtat() {
    try { this.etat = await api.z('etat'); } catch (e) { this.etat = null; }
    const b = $('#z-statut'); if (!b) return;
    const e = this.etat;
    b.className = e ? e.mode : '';
    b.textContent = !e ? 'Base indisponible' : e.mode === 'reseau' ? '🟢 Base réseau' : e.mode === 'hors_ligne' ? '🟠 Hors ligne' : '⚪ Base locale';
    b.title = e ? e.statut + (e.message ? '\n' + e.message : '') : '';
  },
  couleurZonage(code) { return Z.ZONAGE_FILL[String(code || '').toUpperCase()] || (String(code).toUpperCase() === 'ZND' ? '#E5E7EB' : ''); },
  texteSur(fond) {
    const m = /^#?([0-9a-f]{6})$/i.exec(fond || ''); if (!m) return '#111827';
    const v = parseInt(m[1], 16), r = v >> 16, g = (v >> 8) & 255, b = v & 255;
    return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? '#111827' : '#ffffff';
  },
  badge(code) {
    if (!code) return '';
    const f = this.couleurZonage(code);
    return `<span class="badge-z" style="background:${f || '#fff'};color:${this.texteSur(f)}">${esc(code)}</span>`;
  },
  /* menu contextuel : items [{texte, action, coche, sep, couleur}] */
  menu(x, y, items) {
    $$('.menu-flottant').forEach(m => m.remove());
    const m = document.createElement('div'); m.className = 'menu-flottant';
    for (const it of items) {
      if (it.sep) { m.appendChild(document.createElement('hr')); continue; }
      const b = document.createElement('button');
      b.innerHTML = (it.coche !== undefined ? `<span class="coche">${it.coche ? '✓' : ''}</span>` : '') + (it.couleur ? `<span class="pastille-statut" style="background:${it.couleur}"></span>` : '') + esc(it.texte);
      b.addEventListener('click', ev => { ev.stopPropagation(); if (!it.garder) m.remove(); it.action && it.action(b); });
      m.appendChild(b);
    }
    document.body.appendChild(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.min(x, innerWidth - r.width - 6) + 'px'; m.style.top = Math.min(y, innerHeight - r.height - 6) + 'px';
    setTimeout(() => document.addEventListener('mousedown', function f(ev) { if (!m.contains(ev.target)) { m.remove(); document.removeEventListener('mousedown', f); } }), 0);
    return m;
  },
  options(liste, val) { return liste.map(v => `<option value="${esc(v)}" ${String(v) === String(val ?? '') ? 'selected' : ''}>${esc(v)}</option>`).join(''); }
};

/* ---------- vues : Plan | Zonage | Fiches | Correspondance | Équipements | Base ---------- */
const Vues = {
  courante: 'plan',
  modules: {},
  init() {
    document.body.classList.add('vue-plan');
    $$('#vues button').forEach(b => b.addEventListener('click', () => this.afficher(b.dataset.vue)));
    $('#z-statut').addEventListener('click', () => this.afficher('base'));
    api.on('zonage-change', p => {
      ZB.rafraichirEtat();
      if (p && p.message) UI.toast('🗄 ' + p.message, 'info', 7000);
      const mod = this.modules[this.courante];
      if (mod && mod.rafraichir) mod.rafraichir(true);
    });
    ZB.rafraichirEtat();
    setInterval(() => ZB.rafraichirEtat(), 60000);
  },
  enregistrer(nom, mod) { this.modules[nom] = mod; },
  afficher(nom) {
    if (nom === this.courante) { const mod = this.modules[nom]; if (mod && mod.rafraichir) mod.rafraichir(); return; }
    if (typeof Outils !== 'undefined' && nom !== 'plan') { Outils.fermerSaisie && Outils.fermerSaisie(); }
    this.courante = nom;
    $$('#vues button').forEach(b => b.classList.toggle('actif', b.dataset.vue === nom));
    document.body.classList.toggle('vue-plan', nom === 'plan');
    $('#vue-plan').hidden = nom !== 'plan';
    $('#vue-plan').style.display = nom === 'plan' ? '' : 'none';
    for (const v of ['zonage', 'fiches', 'corresp', 'equip', 'base']) $('#vue-' + v).hidden = v !== nom;
    const mod = this.modules[nom];
    if (mod) { if (!mod._init) { mod._init = true; mod.init && mod.init($('#vue-' + nom)); } mod.rafraichir && mod.rafraichir(); }
    if (nom === 'plan' && typeof View !== 'undefined') requestAnimationFrame(() => View.redessinerOverlay());
  }
};
