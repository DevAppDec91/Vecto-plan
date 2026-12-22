/* Modèle de plan (SVG Inkscape) appliqué à chaque plan vectorisé :
   - les calques du modèle (dans son ordre, Locaux au fond…) remplacent les calques par défaut ; le plan vectorisé va dans « Locaux » ;
   - les pictogrammes du calque « Légende VLT » deviennent des miniatures (onglet Miniatures, outil ⚑) plaçables sur tous les plans,
     rangées dans le calque du modèle qui porte leur nom (Balise Gamma, APA, CMP = Contrôleur main pied…) ;
   - la légende (pictogrammes + libellés) est reproduite dans le calque « Légende VLT » de chaque nouveau plan. */
'use strict';
const ZModele = {
  INKNS: 'http://www.inkscape.org/namespaces/inkscape',
  norm: s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ''),
  initiales: s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[\s\-_']+/).filter(Boolean).map(m => m[0]).join('').toLowerCase(),
  slug: s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'x',

  /* modèle d'origine fourni avec l'application, installé au premier lancement */
  async initialiser() {
    if (!Doc.cfg || Doc.cfg.modele !== undefined) return;
    try {
      const txt = await (await fetch('modeles/Modele.svg')).text();
      const cfg = structuredClone(Doc.cfg);
      await this.installer(cfg, txt, 'Modele.svg');
      Doc.cfg = await api.setConfig(cfg);
      Outils.chargerRatios(); Panneaux.tout();
    } catch (e) { console.error('Modèle de plan :', e); }
  },

  /* analyse du SVG : calques, pictogrammes et libellés de la légende (positions dans le repère du modèle) */
  async analyser(texte) {
    const doc = new DOMParser().parseFromString(texte, 'image/svg+xml');
    const src = doc.documentElement;
    if (!src || src.nodeName.toLowerCase() !== 'svg') throw new Error('Ce fichier n\'est pas un SVG.');
    const vb = (src.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    const W = vb.length === 4 ? vb[2] : parseFloat(src.getAttribute('width')) || 1190, H = vb.length === 4 ? vb[3] : parseFloat(src.getAttribute('height')) || 842;
    // rendu hors écran pour mesurer (getBBox / getCTM)
    const hote = document.createElement('div');
    hote.style.cssText = 'position:fixed;left:-20000px;top:0;width:10px;height:10px;overflow:hidden;visibility:hidden';
    const svg = document.importNode(src, true);
    svg.setAttribute('width', W); svg.setAttribute('height', H);
    hote.appendChild(svg); document.body.appendChild(hote);
    try {
      const calques = [], legende = { items: [] };
      const couches = Array.from(svg.children).filter(e => e.localName === 'g' && e.getAttributeNS(this.INKNS, 'groupmode') === 'layer');
      for (const g of couches) {
        const nom = g.getAttributeNS(this.INKNS, 'label') || g.id || 'Calque';
        calques.push({ nom, visible: !/display\s*:\s*none/.test(g.getAttribute('style') || '') });
      }
      const gLeg = couches.find(g => /legende|l[ée]gende/i.test(this.norm(g.getAttributeNS(this.INKNS, 'label')))) || null;
      if (gLeg) {
        legende.calque = gLeg.getAttributeNS(this.INKNS, 'label');
        const montrer = g => { g.style.display = 'inline'; };
        montrer(gLeg);
        // éléments de la légende : on descend tant qu'il n'y a qu'un seul groupe enveloppe
        let cont = gLeg;
        while (cont.children.length === 1 && cont.children[0].localName === 'g') cont = cont.children[0];
        const defs = Array.from(svg.querySelectorAll(':scope > defs')).map(d => new XMLSerializer().serializeToString(d)).join('');
        const textes = [], pictos = [];
        for (const el of Array.from(cont.children)) {
          if (['defs', 'title', 'desc', 'metadata'].includes(el.localName)) continue;
          const b = this.boite(el); if (!b || b.w <= 0 || b.h <= 0) continue;
          if (el.localName === 'text') {
            const t = (el.textContent || '').replace(/\s+/g, ' ').trim(); if (!t) continue;
            const cs = getComputedStyle(el.querySelector('tspan') || el), k = this.echelle(el);
            // texte contouré (Inkscape : remplissage orange + contour noir épais) : rendu comme il apparaît, en gras de la couleur du contour
            const contour = this.couleur(cs.stroke), fond = this.couleur(cs.fill);
            textes.push({ type: 'text', texte: t, x: b.x, y: b.y + b.h * 0.8, taille: Math.round(parseFloat(cs.fontSize) * k * 100) / 100 || b.h,
              gras: !!contour || +cs.fontWeight >= 600 || cs.fontWeight === 'bold', police: (cs.fontFamily || 'Arial').split(',')[0].replace(/['"]/g, '').trim(),
              fill: contour || fond || '#111827', b });
          } else pictos.push({ el, b });
        }
        let i = 0;
        for (const p of pictos) {
          // libellé : texte sur la même ligne, à droite du pictogramme
          const cy = p.b.y + p.b.h / 2;
          const lib = textes.filter(t => t.b.x >= p.b.x + p.b.w * 0.5 && Math.abs((t.b.y + t.b.h / 2) - cy) <= Math.max(p.b.h, t.b.h) * 0.75)
            .sort((a, c) => Math.abs((a.b.y + a.b.h / 2) - cy) - Math.abs((c.b.y + c.b.h / 2) - cy))[0];
          const nom = lib ? lib.texte : 'Pictogramme ' + (++i);
          legende.items.push({ type: 'mini', nom, x: p.b.x, y: p.b.y, w: p.b.w, h: p.b.h, image: await this.image(p.el, p.b, defs) });
        }
        for (const t of textes) { delete t.b; legende.items.push(t); }
      }
      return { largeur: W, hauteur: H, calques, legende };
    } finally { hote.remove(); }
  },
  boite(el) {
    let bb; try { bb = el.getBBox(); } catch (e) { return null; }
    const m = el.getCTM(); if (!m) return null;
    const pts = [[bb.x, bb.y], [bb.x + bb.width, bb.y], [bb.x, bb.y + bb.height], [bb.x + bb.width, bb.y + bb.height]].map(([x, y]) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]);
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  },
  echelle(el) { const m = el.getCTM(); return m ? Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) : 1; },
  couleur(c) { const m = /rgb\((\d+),\s*(\d+),\s*(\d+)/.exec(c || ''); return m ? '#' + [m[1], m[2], m[3]].map(v => (+v).toString(16).padStart(2, '0')).join('') : null; },
  /* pictogramme seul : SVG (léger) ou PNG 256 px (pictogrammes très détaillés, des centaines de Ko de tracés) */
  async image(el, b, defs) {
    const m = el.getCTM(), pad = Math.max(b.w, b.h) * 0.02;
    const clone = el.cloneNode(true); clone.removeAttribute('transform');
    const txt = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${b.x - pad} ${b.y - pad} ${b.w + 2 * pad} ${b.h + 2 * pad}" width="${(b.w + 2 * pad).toFixed(3)}" height="${(b.h + 2 * pad).toFixed(3)}">${defs}<g transform="matrix(${m.a},${m.b},${m.c},${m.d},${m.e},${m.f})">${new XMLSerializer().serializeToString(clone)}</g></svg>`;
    const svgUrl = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(txt)));
    if (txt.length < 60000) return svgUrl;
    const im = new Image();
    await new Promise((ok, ko) => { im.onload = ok; im.onerror = () => ko(new Error('pictogramme illisible')); im.src = svgUrl; });
    const k = 256 / Math.max(b.w, b.h), cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round((b.w + 2 * pad) * k)); cv.height = Math.max(1, Math.round((b.h + 2 * pad) * k));
    cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
    return cv.toDataURL('image/png');
  },

  /* installation dans la configuration : calques (repris ou créés), miniatures de la légende, modèle actif */
  async installer(cfg, texte, nomFichier) {
    const a = await this.analyser(texte);
    // calques : un calque de la configuration du même nom est réutilisé (Locaux…), sinon il est créé
    const ids = [];
    for (const c of a.calques) {
      let k = cfg.calques.find(x => this.norm(x.nom) === this.norm(c.nom));
      if (!k) {
        k = { id: 'c_mod_' + this.slug(c.nom), nom: c.nom, couleur: '#374151', role: '', motif: '', nommage: false, epaisseur: 0.8, remplissage: 'none', defaut: false, modele: true };
        while (cfg.calques.some(x => x.id === k.id)) k.id += '_';
        cfg.calques.push(k);
      }
      ids.push({ cfg: k.id, nom: c.nom, visible: c.visible });
    }
    const locaux = ids.find(c => this.norm(c.nom) === 'locaux') || ids[0];
    const legCal = ids.find(c => c.nom === a.legende.calque);
    // miniatures : groupe = calque du modèle du même nom ou des mêmes initiales (CMP = Contrôleur main pied)
    cfg.miniatures = cfg.miniatures.filter(m => !m.modele);
    const items = [];
    for (const it of a.legende.items) {
      if (it.type !== 'mini') { items.push(it); continue; }
      const n = this.norm(it.nom), ini = this.initiales(it.nom);
      const g = ids.find(c => c !== legCal && c !== locaux && (this.norm(c.nom) === n || this.norm(c.nom) === ini || n.startsWith(this.norm(c.nom)) && this.norm(c.nom).length > 3));
      const id = 'm_vlt_' + this.slug(it.nom);
      cfg.miniatures.push({ id, nom: it.nom, groupe: g ? g.cfg : '', largeur: Math.max(3, Math.round(it.w / MM * 10) / 10), image: it.image, motif: '', modele: true });
      items.push({ type: 'mini', mini: id, x: it.x, y: it.y, w: it.w, h: it.h });
    }
    const anc = cfg.modele && cfg.modele.elements ? { elements: cfg.modele.elements, nomElements: cfg.modele.nomElements } : null;
    cfg.modele = Object.assign({ nom: nomFichier, actif: true, largeur: a.largeur, hauteur: a.hauteur, calques: ids, locaux: locaux ? locaux.cfg : null, legende: { calque: legCal ? legCal.cfg : null, items } }, anc || {});
    if (anc && typeof ZPoints !== 'undefined') ZPoints.appliquer(cfg);
    return cfg.modele;
  },

  actif() { return !!(Doc.cfg && Doc.cfg.modele && Doc.cfg.modele.actif && Doc.cfg.modele.calques && Doc.cfg.modele.calques.length); },
  /* calques d'un nouveau plan d'après le modèle (fond PDF en dessous si demandé) */
  calquesPlan(d, avecFond) {
    const M = Doc.cfg.modele, out = [];
    if (avecFond) { const f = Doc.cfg.calques.find(c => c.role === 'fond'); if (f) out.push(Doc.calqueDepuisCfg(f)); }
    for (const c of M.calques) {
      const k = Doc.cfg.calques.find(x => x.id === c.cfg); if (!k) continue;
      const l = Doc.calqueDepuisCfg(k); l.nom = c.nom; l.visible = true;
      out.push(l);
    }
    // calques à mettre dans tous les plans (Frottis, Piaff, Balise CCAG, Barboteur…), s'ils ne sont pas déjà dans le modèle
    for (const k of Doc.cfg.calques.filter(c => c.defaut && c.partout)) {
      if (out.some(c => c.cfg === k.id || this.norm(c.nom) === this.norm(k.nom))) continue;
      out.push(Doc.calqueDepuisCfg(k));
    }
    d.calques = out;
    const loc = out.find(c => c.cfg === M.locaux) || out[0];
    d.actif = loc.id;
    return loc;
  },
  /* légende du modèle (pictogrammes et libellés) dans le calque « Légende VLT » du plan ouvert, à l'échelle de la page */
  ajouterLegende() {
    const M = Doc.cfg.modele, d = Doc.d;
    if (!M || !M.legende || !M.legende.items.length) return 0;
    let cal = M.legende.calque ? (Doc.calqueParCfg(M.legende.calque) || Doc.ajouterCalqueCfg(M.legende.calque)) : null;
    if (!cal) cal = Doc.calqueActif();
    const k = Math.min(d.largeur / M.largeur, d.hauteur / M.hauteur);
    let n = 0;
    for (const it of M.legende.items) {
      if (it.type === 'mini') {
        const m = Doc.cfg.miniatures.find(x => x.id === it.mini); if (!m) continue;
        if (!d.minis[m.id]) d.minis[m.id] = { id: m.id, nom: m.nom, groupe: m.groupe, largeur: m.largeur, image: m.image, motif: '' };
        Doc.ajouter({ type: 'mini', mini: m.id, calque: cal.id, x: it.x * k, y: it.y * k, w: it.w * k, h: it.h * k, rot: 0, nom: m.nom, origine: 'modele' }, { nommer: false });
      } else {
        const st = M.legende.style || {};
        Doc.ajouter({ type: 'text', calque: cal.id, x: it.x * k, y: it.y * k, taille: st.taille ? st.taille * MM : it.taille * k, gras: st.gras ?? !!it.gras, police: st.police || it.police || 'Arial', texte: it.texte, rot: 0, style: { fill: st.fill || it.fill || '#111827', stroke: 'none', sw: 0 }, origine: 'modele' }, { nommer: false });
      }
      n++;
    }
    return n;
  },

  /* onglet de la configuration */
  onglet(box, tmp, rendre) {
    const M = tmp.modele;
    const minis = tmp.miniatures.filter(m => m.modele);
    const nomCal = id => (tmp.calques.find(c => c.id === id) || {}).nom || '—';
    box.innerHTML = `<p class="note">Le modèle est appliqué à chaque plan vectorisé : ses calques remplacent les calques par défaut, le plan vectorisé est placé dans « Locaux » et la légende est reproduite. Les pictogrammes de la légende sont des miniatures plaçables sur tous les plans (outil ⚑ Miniature), rangées dans le calque du même nom.</p>
      ${M ? `<div class="encart"><b>${esc(M.nom)}</b> — ${M.calques.length} calques, ${minis.length} pictogrammes
        <br><label><input id="mo-actif" type="checkbox" ${M.actif ? 'checked' : ''}> Appliquer ce modèle aux plans vectorisés</label></div>
        <h4>Calques du modèle (du fond vers le dessus)</h4><p>${M.calques.map(c => `<span class="badge">${esc(c.nom)}${c.cfg === M.locaux ? ' ← plan vectorisé' : ''}${M.legende && c.cfg === M.legende.calque ? ' ← légende' : ''}</span>`).join(' ')}</p>
        <h4>Pictogrammes</h4><div class="minis-grille">${minis.map(m => `<div class="mini-carte" title="Calque : ${esc(nomCal(m.groupe))}"><img src="${m.image}"><span>${esc(m.nom)}</span><small class="note">${esc(nomCal(m.groupe))}</small></div>`).join('')}</div>`
      : '<div class="encart">Aucun modèle : les plans vectorisés utilisent les calques par défaut.</div>'}
      ${M && M.elements ? `<h4>Éléments des calques (${esc(M.nomElements || '')})</h4><p class="note">Forme, couleurs, étiquette et nommage repris pour chaque élément placé dans ces calques (outil 📍 Point, touche O).</p>
        <div class="z-liste">${Object.values(M.elements).map(e => `<div class="item"><b>${esc(e.nom)}</b><span class="t">${e.type === 'point' ? `<span class="pt-apercu" style="background:${esc(e.pt.couleur)}">${esc((e.motif || '').replace('{n}', '1'))}</span> point repéré, étiquette ${UI.nombre(e.pt.w, 2)} × ${UI.nombre(e.pt.h, 2)} mm, texte ${esc(e.pt.police || '')} ${UI.nombre(e.pt.taille, 1)} mm${e.pt.gras ? ' gras' : ''}, nommage ${esc(e.motif || '—')}` : e.type === 'forme' ? `<span class="pt-forme" style="background:${esc(e.forme.fill)};opacity:${e.forme.opacity}"></span> ellipse ${UI.nombre(e.forme.rx * 2, 1)} × ${UI.nombre(e.forme.ry * 2, 1)} mm` : `⚑ pictogramme ${UI.nombre(e.picto.largeur, 1)} mm`}</span></div>`).join('')}</div>` : ''}
      <div class="boutons"><button id="mo-imp" class="primaire">📥 Importer un modèle SVG…</button><button id="mo-el">📥 Importer un modèle d'éléments…</button><button id="mo-el-orig">↺ Éléments d'origine</button><button id="mo-orig">↺ Modèle d'origine</button>${M ? '<button id="mo-del" class="danger">Supprimer le modèle</button>' : ''}</div>`;
    const charger = async (txt, nom) => {
      try { await this.installer(tmp, txt, nom); UI.toast(`Modèle « ${nom} » chargé : enregistrez la configuration.`, 'ok'); rendre(); } catch (e) { UI.erreur(e); }
    };
    const a = $('#mo-actif', box); if (a) a.addEventListener('change', () => { tmp.modele.actif = a.checked; });
    $('#mo-imp', box).onclick = async () => { const f = await api.z('openText', { titre: 'Modèle de plan (SVG Inkscape)', ext: 'svg' }); if (f) charger(f.texte, f.nom); };
    $('#mo-orig', box).onclick = async () => charger(await (await fetch('modeles/Modele.svg')).text(), 'Modele.svg');
    const chargerEl = async (txt, nom) => {
      try { await ZPoints.installer(tmp, txt, nom); UI.toast(`Éléments du modèle « ${nom} » chargés : enregistrez la configuration.`, 'ok'); rendre(); } catch (e) { UI.erreur(e); }
    };
    $('#mo-el', box).onclick = async () => { const f = await api.z('openText', { titre: 'Modèle des éléments (SVG Inkscape)', ext: 'svg' }); if (f) chargerEl(f.texte, f.nom); };
    $('#mo-el-orig', box).onclick = async () => chargerEl(await (await fetch('modeles/Elements.svg')).text(), 'Modele2.svg');
    const del = $('#mo-del', box);
    if (del) del.onclick = () => { tmp.modele = null; tmp.miniatures = tmp.miniatures.filter(m => !m.modele); tmp.calques = tmp.calques.filter(c => !c.modele); rendre(); };
  }
};
