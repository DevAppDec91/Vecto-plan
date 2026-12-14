/* Zonage radioprotection : champs de la base (schéma PRV69 V6.9), libellés, règle de détermination du zonage.
   Repris à l'identique de PDF Room Vectorizer V6.9 (config.py, zonage_rules.py) pour partager la même base.
   Partagé entre le processus principal (base SQLite, Excel, Word) et l'interface (saisie, calcul en direct). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Zonage = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const FIELD_ORDER = ['numero_fiche', 'situation_travail', 'radionucleide', 'scellee', 'non_scellee_poudre',
    'non_scellee_liquide', 'mode_dispersion_incorporation', 'activite_bq', 'commentaires',
    'batiment', 'local_code', 'niveau', 'type_zone', 'description', 'phase_exploitation',
    'zonage_radioprotection', 'type_exposition', 'zonage_dechets', 'ded_ambiant', 'ded_max'];

  const FIELD_LABELS = {
    numero_fiche: 'N° FICHE zonage', situation_travail: 'Situation travail', radionucleide: 'Radionucléide',
    scellee: 'Scellée', non_scellee_poudre: 'Non scellée Poudre', non_scellee_liquide: 'Non scellée Liquide',
    mode_dispersion_incorporation: 'Mode de dispersion et d’incorporation', activite_bq: 'Activité (Bq)',
    commentaires: 'Commentaires', batiment: 'Bât.', local_code: 'Local', niveau: 'Niveau', type_zone: 'Type de zone',
    description: 'Description', phase_exploitation: "Phase d'exploit.", zonage_radioprotection: 'Zonage radioprotection correspondant',
    type_exposition: "Type d'exposition", zonage_dechets: 'Zonage déchets', ded_ambiant: 'DeD ambiant µSv/h', ded_max: 'DeD max µSv/h'
  };
  const EXCEL_HEADER_TO_FIELD = {};
  for (const f of FIELD_ORDER) EXCEL_HEADER_TO_FIELD[FIELD_LABELS[f]] = f;

  const FILTERABLE_FIELDS = ['batiment', 'niveau', 'local_code', 'type_zone'];
  const BOOLEAN_FIELDS = new Set(['scellee', 'non_scellee_poudre', 'non_scellee_liquide']);

  const ZONE_EXTRA_FIELDS = ['inst', 'date_maj', 'point_irradiant', 'contamination_surfacique', 'contamination_atmospherique',
    'observations', 'dose_mensuelle', 'extremites', 'radon', 'commentaires_zone', 'type_emission',
    'expo_oe', 'nom_equipement', 'n_gisel', 'pulse_continu', 'particules', 'emax_i_p',
    'incident_raisonnable', 'ref_analyse', 'type_incident', 'edmax', 'equipement', 'expo_extremites',
    'typezone_extremites', 'ee_edmax_1h', 'ee_edmax_mois', 'commentaires_eq', 'ref_radon',
    'av_moyenne_300', 'e_sup_6msv', 'commentaires_radon', 'type_emission_fluctuante', 'zonage_manuel', 'statut_ligne'];
  const ALL_RECORD_FIELDS = FIELD_ORDER.concat(ZONE_EXTRA_FIELDS);
  const INTEGER_RECORD_FIELDS = new Set([...BOOLEAN_FIELDS, 'zonage_manuel']);

  /* colonnes de la feuille FICHE (à partir de O) : l'entête est aussi le champ «…» du modèle Word */
  const ZONAGE_RP_ZONE_COLUMNS = [
    ['Bât.', 'batiment'], ['Local', 'local_code'], ['Niveau', 'niveau'], ['Inst', 'inst'],
    ['Type de zone', 'type_zone'], ['Description', 'description'], ["Phase d'exploit.", 'phase_exploitation'],
    ['Zonage radioprotection correspondant', 'zonage_radioprotection'], ["Type d'exposition", 'type_exposition'],
    ['Date de mise à jour', 'date_maj'], ['Zonage déchets', 'zonage_dechets'], ['DeD ambiant µSv/h', 'ded_ambiant'],
    ['DeD max µSv/h', 'ded_max'], ['Point irradiant*', 'point_irradiant'],
    ['Contamination surfacique', 'contamination_surfacique'], ['Contamination atmosphérique', 'contamination_atmospherique'],
    ['Observations', 'observations'], ['Dose mensuelle', 'dose_mensuelle'], ['Extrémités', 'extremites'],
    ['Radon', 'radon'], ['Commentaires', 'commentaires_zone'], ['Type Emission', 'type_emission'],
    ['Expo OE', 'expo_oe'], ['Nom Equipement', 'nom_equipement'], ['N GISEL', 'n_gisel'],
    ['Pulse/Continu', 'pulse_continu'], ['Particules', 'particules'], ['Emax/I/P', 'emax_i_p'],
    ['Incident Raisonnablement', 'incident_raisonnable'], ['Ref Analyse', 'ref_analyse'],
    ['Type incident', 'type_incident'], ['Edmax', 'edmax'], ['Equipement', 'equipement'],
    ['Expo Extremites', 'expo_extremites'], ['TypeZone', 'typezone_extremites'], ['EE-Edmax 1h', 'ee_edmax_1h'],
    ['EE-Edmax mois', 'ee_edmax_mois'], ['Commentaires Eq', 'commentaires_eq'], ['Ref Radon', 'ref_radon'],
    ['Av moyenne <300', 'av_moyenne_300'], ['E>6mSv/an', 'e_sup_6msv'], ['Commentaires Radon', 'commentaires_radon'],
    ['Type emission fluctuante', 'type_emission_fluctuante'],
    ['Dose phases exploitation', '_dose_phases'],
    ['Dose mensuelle totale', '_dose_totale']
  ];
  const FICHE_HEADER_COLUMNS = [['N° FICHE zonage', 'numero_fiche'], ['N° BAT', 'n_bat'], ['Installation', 'installation'],
    ['Batiment', 'batiment'], ['DESIGNATION DES ZONES', 'designation_zones'], ['Pieces', 'pieces'], ['Situation travail', 'situation_travail']];
  const FICHE_SOURCE_COLUMNS = [['Radionucléide', 'radionucleide'], ['Scellée', 'scellee'], ['Non scellée Poudre', 'non_scellee_poudre'],
    ['Non scellée Liquide', 'non_scellee_liquide'], ['Mode de dispersion et d’incorporation', 'mode_dispersion_incorporation'],
    ['Activité (Bq)', 'activite_bq'], ['Commentaires', 'commentaires']];
  const PHASES_SHEET_NAME = 'Phases';
  const PHASES_SHEET_COLUMNS = [['N° FICHE zonage', 'numero_fiche'], ['Bât.', 'batiment'], ['Local', 'local_code'], ['Niveau', 'niveau'],
    ['Description', 'description'], ['Ordre', 'ordre'], ["Phase d'exploitation", 'phase_exploitation'],
    ['ED max/1h (µSv)', 'ed_max_1h'], ['EDmax/1mois (µSv)', 'ed_max_1mois']];

  for (const [h, f] of ZONAGE_RP_ZONE_COLUMNS) if (!f.startsWith('_') && !FIELD_LABELS[f]) FIELD_LABELS[f] = h;
  FIELD_LABELS.commentaires_zone = 'Commentaires (zone)';
  FIELD_LABELS.zonage_manuel = 'Zonage forcé manuellement';
  FIELD_LABELS.statut_ligne = 'Statut';
  if (!EXCEL_HEADER_TO_FIELD['Dose mensuelle']) EXCEL_HEADER_TO_FIELD['Dose mensuelle'] = 'dose_mensuelle';

  const ZONAGE_LABELS = { ZND: 'Zone Non Délimitée', ZS: 'Zone Surveillée', ZCV: 'Zone Contrôlée Verte',
    ZCJ: 'Zone Contrôlée Jaune', ZCO: 'Zone Contrôlée Orange', ZCR: 'Zone Contrôlée Rouge' };
  /* couleurs du zonage dans la fiche Word et la légende du PDF (macro du modèle) */
  const ZONAGE_FILL = { ZS: '#0070C0', ZCV: '#00B050', ZCJ: '#FFFF00', ZCO: '#ED7D31', ZCR: '#C00000' };

  const LINE_STATUSES = {
    a_modifier: ['À modifier', '#E53935', '#FFFFFF'], a_revoir: ['À revoir', '#FB8C00', '#000000'],
    valide: ['Validé', '#43A047', '#FFFFFF'], a_supprimer: ['À supprimer', '#000000', '#FFFFFF']
  };
  const DEFAULT_BALISE_COEFFICIENTS = ['Kp', 'Kd', 'KR', 'RCA', 'S1', 'S2'];
  const FREQUENCES_RELEVE = ['', 'Quotidienne', 'Hebdomadaire', 'Bimensuelle', 'Mensuelle', 'Trimestrielle', 'Semestrielle', 'Annuelle', 'À chaque intervention'];

  /* fenêtre de saisie d'un local (onglets de la V6.9) */
  const TABS = [
    ['Identification', ['numero_fiche', 'batiment', 'local_code', 'niveau', 'inst', 'type_zone', 'description',
      'phase_exploitation', 'type_exposition', 'zonage_dechets', 'date_maj', 'situation_travail',
      'radionucleide', 'scellee', 'non_scellee_poudre', 'non_scellee_liquide', 'mode_dispersion_incorporation',
      'activite_bq', 'commentaires']],
    ['Doses, émission et phases', ['ded_ambiant', 'ded_max', 'dose_mensuelle', 'point_irradiant', 'contamination_surfacique',
      'contamination_atmospherique', 'observations', 'expo_oe', 'type_emission', 'type_emission_fluctuante']],
    ['Incident / équipement / extrémités', ['incident_raisonnable', 'ref_analyse', 'type_incident', 'edmax', 'nom_equipement', 'n_gisel',
      'pulse_continu', 'particules', 'emax_i_p', 'equipement', 'extremites', 'expo_extremites',
      'typezone_extremites', 'ee_edmax_1h', 'ee_edmax_mois', 'commentaires_eq']],
    ['Radon et commentaires', ['radon', 'ref_radon', 'av_moyenne_300', 'e_sup_6msv', 'commentaires_radon', 'commentaires_zone']]
  ];
  const MULTILINE = new Set(['situation_travail', 'commentaires', 'observations', 'commentaires_eq', 'commentaires_radon', 'commentaires_zone']);
  const CHOICES = {
    expo_oe: ['', 'oui', 'non'], type_emission: ['', 'permanent', 'sans objet'], type_emission_fluctuante: ['', 'fluctuante', 'sans objet'],
    incident_raisonnable: ['', 'oui', 'non'], extremites: ['', 'oui', 'non'], expo_extremites: ['', 'oui', 'non'],
    typezone_extremites: ['', 'identifie', 'delimite'], radon: ['', 'oui', 'non'], av_moyenne_300: ['', 'oui', 'non'], e_sup_6msv: ['', 'oui', 'non']
  };
  const HINTS = {
    dose_mensuelle: 'vide = calcul automatique 170 × DeD max',
    edmax: 'ED max / 1 mois de l’incident (µSv), ajoutée à la dose totale',
    type_emission_fluctuante: 'coché « Fluctuante » automatiquement si des phases sont saisies'
  };

  /* ------------------------------------------------------------------ règle de zonage (V6.9)
     dose totale = dose mensuelle (AF) + Edmax incident (AT) + Σ EDmax/1mois des phases
     < 80 ZND, < 1 250 ZS, < 4 000 ZCV, puis DeD ambiant : < 2 000 ZCJ, < 100 000 ZCO, sinon ZCR */
  const DOSE_FACTOR = 170;
  const LESS_THAN_17 = '< 17';
  const NUM_RE = /^[-+]?\d+(?:[.,]\d+)?(?:[eE][-+]?\d+)?$/;
  function toNumber(v) {
    if (v === null || v === undefined || typeof v === 'boolean') return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    const t = String(v).replace(/[\s\u00a0\u202f]/g, '').trim();
    if (!t || !NUM_RE.test(t)) return null;
    return parseFloat(t.replace(',', '.'));
  }
  /* texte « à la française » comme Excel (format Standard) : 1360 / 0,1 / 28,3 */
  function formatNumber(v) {
    if (v === null || v === undefined) return '';
    const r = parseFloat(Number(v).toPrecision(10));
    if (Number.isInteger(r)) return String(r);
    return String(r).replace('.', ',');
  }
  /* valeur de la colonne AF : saisie explicite (nombre ou texte), sinon 170 × DeD max */
  function doseMensuelleEffective(rec) {
    const raw = String(rec.dose_mensuelle ?? '').trim();
    if (raw) { const n = toNumber(raw); return n !== null ? n : raw; }
    const dm = toNumber(rec.ded_max);
    return dm !== null ? DOSE_FACTOR * dm : 0;
  }
  const dosePhases = phases => (phases || []).reduce((t, p) => t + (toNumber(p.ed_max_1mois) || 0), 0);
  function doseTotale(rec, phases = []) {
    const af = doseMensuelleEffective(rec);
    return (typeof af === 'number' ? af : 0) + (toNumber(rec.edmax) || 0) + dosePhases(phases);
  }
  function rateZone(rec) {
    let d = toNumber(rec.ded_ambiant); if (d === null) d = 0;
    return d < 2000 ? 'ZCJ' : d < 100000 ? 'ZCO' : 'ZCR';
  }
  function computeZonage(rec, phases = []) {
    const af = doseMensuelleEffective(rec);
    const extra = (toNumber(rec.edmax) || 0) + dosePhases(phases);
    if (typeof af === 'string') {
      if (af.trim() === LESS_THAN_17 && extra === 0) return 'ZND';
      if (extra === 0) return rateZone(rec);   // comme Excel : texte < nombre est FAUX
    }
    const total = doseTotale(rec, phases);
    if (total < 80) return 'ZND';
    if (total < 1250) return 'ZS';
    if (total < 4000) return 'ZCV';
    return rateZone(rec);
  }
  /* zonage à enregistrer : calculé, sauf s'il a été forcé manuellement */
  function resolveZonage(rec, phases = []) {
    if (+(rec.zonage_manuel || 0) && String(rec.zonage_radioprotection || '').trim()) return String(rec.zonage_radioprotection).trim();
    return computeZonage(rec, phases);
  }
  const excelZonageFormula = r => `IF(AND(AF${r}="< 17",N(AT${r})+N(BF${r})=0),"ZND",IF(BG${r}<80,"ZND",IF(BG${r}<1250,"ZS",IF(BG${r}<4000,"ZCV",IF(Z${r}<2000,"ZCJ",IF(Z${r}<100000,"ZCO","ZCR"))))))`;
  const excelTotalFormula = r => `N(AF${r})+N(AT${r})+N(BF${r})`;

  /* couleurs de repli des pièces sans correspondance */
  const FALLBACK_FILL = '#BFBFBF', FALLBACK_STROKE = '#4A4A4A';
  const COLOR_FIELD_PRIORITY = ['zonage_radioprotection', 'type_zone', 'type_exposition', 'zonage_dechets'];

  /* clé « métier » d'un local (conservation des phases lors d'un réimport) */
  const RECORD_KEY_FIELDS = ['numero_fiche', 'batiment', 'local_code', 'niveau', 'description'];
  const recordKey = row => RECORD_KEY_FIELDS.map(f => String(row[f] ?? '').trim().toLowerCase()).join('\u0001');

  return {
    FIELD_ORDER, FIELD_LABELS, EXCEL_HEADER_TO_FIELD, FILTERABLE_FIELDS, BOOLEAN_FIELDS, ZONE_EXTRA_FIELDS, ALL_RECORD_FIELDS,
    INTEGER_RECORD_FIELDS, ZONAGE_RP_ZONE_COLUMNS, FICHE_HEADER_COLUMNS, FICHE_SOURCE_COLUMNS, PHASES_SHEET_NAME, PHASES_SHEET_COLUMNS,
    ZONAGE_LABELS, ZONAGE_FILL, LINE_STATUSES, DEFAULT_BALISE_COEFFICIENTS, FREQUENCES_RELEVE, TABS, MULTILINE, CHOICES, HINTS,
    DOSE_FACTOR, toNumber, formatNumber, doseMensuelleEffective, dosePhases, doseTotale, computeZonage, resolveZonage,
    excelZonageFormula, excelTotalFormula, FALLBACK_FILL, FALLBACK_STROKE, COLOR_FIELD_PRIORITY, RECORD_KEY_FIELDS, recordKey
  };
});
