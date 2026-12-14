PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS import_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_path TEXT,
    source_type TEXT NOT NULL DEFAULT 'excel',
    started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at TEXT,
    status TEXT NOT NULL DEFAULT 'running',
    message TEXT
);

CREATE TABLE IF NOT EXISTS excel_templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    template_name TEXT NOT NULL,
    file_path TEXT NOT NULL,
    main_sheet_name TEXT NOT NULL DEFAULT 'Complet',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS excel_columns (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    template_id INTEGER NOT NULL,
    sheet_name TEXT NOT NULL,
    column_index INTEGER NOT NULL,
    column_letter TEXT NOT NULL,
    header_label TEXT NOT NULL,
    sqlite_field TEXT,
    is_formula_column INTEGER NOT NULL DEFAULT 0,
    is_editable INTEGER NOT NULL DEFAULT 1,
    UNIQUE(template_id, sheet_name, column_index),
    FOREIGN KEY(template_id) REFERENCES excel_templates(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS excel_formula_rules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    template_id INTEGER NOT NULL,
    sheet_name TEXT NOT NULL,
    column_letter TEXT NOT NULL,
    formula_anchor_row INTEGER NOT NULL,
    formula_template TEXT NOT NULL,
    copy_mode TEXT NOT NULL DEFAULT 'fill_down',
    UNIQUE(template_id, sheet_name, column_letter),
    FOREIGN KEY(template_id) REFERENCES excel_templates(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS zonage_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    import_session_id INTEGER,
    source_sheet TEXT NOT NULL DEFAULT 'Complet',
    source_row_index INTEGER,
    numero_fiche TEXT,
    situation_travail TEXT,
    radionucleide TEXT,
    scellee INTEGER NOT NULL DEFAULT 0,
    non_scellee_poudre INTEGER NOT NULL DEFAULT 0,
    non_scellee_liquide INTEGER NOT NULL DEFAULT 0,
    mode_dispersion_incorporation TEXT,
    activite_bq TEXT,
    commentaires TEXT,
    batiment TEXT,
    local_code TEXT,
    niveau TEXT,
    type_zone TEXT,
    description TEXT,
    phase_exploitation TEXT,
    zonage_radioprotection TEXT,
    type_exposition TEXT,
    zonage_dechets TEXT,
    ded_ambiant TEXT,
    ded_max TEXT,
    inst TEXT,
    date_maj TEXT,
    point_irradiant TEXT,
    contamination_surfacique TEXT,
    contamination_atmospherique TEXT,
    observations TEXT,
    dose_mensuelle TEXT,
    extremites TEXT,
    radon TEXT,
    commentaires_zone TEXT,
    type_emission TEXT,
    expo_oe TEXT,
    nom_equipement TEXT,
    n_gisel TEXT,
    pulse_continu TEXT,
    particules TEXT,
    emax_i_p TEXT,
    incident_raisonnable TEXT,
    ref_analyse TEXT,
    type_incident TEXT,
    edmax TEXT,
    equipement TEXT,
    expo_extremites TEXT,
    typezone_extremites TEXT,
    ee_edmax_1h TEXT,
    ee_edmax_mois TEXT,
    commentaires_eq TEXT,
    ref_radon TEXT,
    av_moyenne_300 TEXT,
    e_sup_6msv TEXT,
    commentaires_radon TEXT,
    type_emission_fluctuante TEXT,
    zonage_manuel INTEGER NOT NULL DEFAULT 0,
    is_deleted INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(import_session_id) REFERENCES import_sessions(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_zonage_batiment_niveau ON zonage_records(batiment, niveau);
CREATE INDEX IF NOT EXISTS idx_zonage_local_code ON zonage_records(local_code);
CREATE INDEX IF NOT EXISTS idx_zonage_numero_fiche ON zonage_records(numero_fiche);
CREATE INDEX IF NOT EXISTS idx_zonage_is_deleted ON zonage_records(is_deleted);

CREATE TABLE IF NOT EXISTS plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plan_name TEXT NOT NULL,
    batiment TEXT NOT NULL,
    niveau TEXT NOT NULL,
    source_pdf_path TEXT,
    svg_path TEXT,
    dxf_path TEXT,
    preview_path TEXT,
    svg_network_path TEXT,
    dxf_network_path TEXT,
    preview_network_path TEXT,
    files_sync_status TEXT NOT NULL DEFAULT 'local_only',
    last_file_sync_at TEXT,
    svg_last_modified_at TEXT,
    dxf_last_modified_at TEXT,
    preview_last_modified_at TEXT,
    width REAL,
    height REAL,
    unit_name TEXT,
    reference_plan_length_pt REAL NOT NULL DEFAULT 0,
    reference_real_length_cm REAL NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(plan_name, batiment, niveau)
);

CREATE INDEX IF NOT EXISTS idx_plans_batiment_niveau ON plans(batiment, niveau);
CREATE INDEX IF NOT EXISTS idx_plans_files_sync_status ON plans(files_sync_status);

CREATE TABLE IF NOT EXISTS plan_rooms (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plan_id INTEGER NOT NULL,
    room_id_vector TEXT NOT NULL,
    room_label TEXT,
    display_name TEXT,
    local_code_guess TEXT,
    description_guess TEXT,
    contour_json TEXT,
    bbox_json TEXT,
    area REAL,
    source TEXT,
    fill_color TEXT,
    stroke_color TEXT,
    color_source_field TEXT,
    color_source_value TEXT,
    linked_zonage_record_id INTEGER,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(plan_id) REFERENCES plans(id) ON DELETE CASCADE,
    FOREIGN KEY(linked_zonage_record_id) REFERENCES zonage_records(id) ON DELETE SET NULL,
    UNIQUE(plan_id, room_id_vector)
);

CREATE INDEX IF NOT EXISTS idx_plan_rooms_plan_id ON plan_rooms(plan_id);
CREATE INDEX IF NOT EXISTS idx_plan_rooms_local_guess ON plan_rooms(local_code_guess);
CREATE INDEX IF NOT EXISTS idx_plan_rooms_linked_record ON plan_rooms(linked_zonage_record_id);

CREATE TABLE IF NOT EXISTS room_record_matches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    zonage_record_id INTEGER NOT NULL,
    plan_room_id INTEGER NOT NULL,
    match_status TEXT NOT NULL,
    score_auto REAL,
    match_method TEXT,
    validated_by_user INTEGER NOT NULL DEFAULT 0,
    applied_color TEXT,
    applied_stroke_color TEXT,
    color_source_field TEXT,
    color_source_value TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(zonage_record_id) REFERENCES zonage_records(id) ON DELETE CASCADE,
    FOREIGN KEY(plan_room_id) REFERENCES plan_rooms(id) ON DELETE CASCADE,
    UNIQUE(zonage_record_id, plan_room_id)
);

CREATE INDEX IF NOT EXISTS idx_matches_record ON room_record_matches(zonage_record_id);
CREATE INDEX IF NOT EXISTS idx_matches_room ON room_record_matches(plan_room_id);
CREATE INDEX IF NOT EXISTS idx_matches_status ON room_record_matches(match_status);

CREATE TABLE IF NOT EXISTS zonage_color_rules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    field_name TEXT NOT NULL,
    field_value TEXT NOT NULL,
    fill_color TEXT NOT NULL,
    stroke_color TEXT,
    priority INTEGER NOT NULL DEFAULT 100,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(field_name, field_value)
);

CREATE INDEX IF NOT EXISTS idx_zonage_color_rules_field
ON zonage_color_rules(field_name, field_value, is_active);

INSERT OR IGNORE INTO zonage_color_rules(field_name, field_value, fill_color, stroke_color, priority) VALUES
('zonage_radioprotection', 'zone non classée', '#D9D9D9', '#7A7A7A', 10),
('zonage_radioprotection', 'zone surveillée', '#70AD47', '#3F6F28', 10),
('zonage_radioprotection', 'zone contrôlée verte', '#00B050', '#0B5F32', 10),
('zonage_radioprotection', 'zone contrôlée jaune', '#FFD966', '#8A6D1D', 10),
('zonage_radioprotection', 'zone contrôlée orange', '#F4B183', '#A95718', 10),
('zonage_radioprotection', 'zone contrôlée rouge', '#FF0000', '#8E0000', 10),
('type_zone', 'surveillée', '#70AD47', '#3F6F28', 20),
('type_zone', 'contrôlée verte', '#00B050', '#0B5F32', 20),
('type_zone', 'contrôlée jaune', '#FFD966', '#8A6D1D', 20),
('type_zone', 'contrôlée orange', '#F4B183', '#A95718', 20),
('type_zone', 'contrôlée rouge', '#FF0000', '#8E0000', 20),
('zonage_radioprotection', 'ZND', '#D9D9D9', '#7A7A7A', 10),
('zonage_radioprotection', 'ZNC', '#D9D9D9', '#7A7A7A', 10),
('zonage_radioprotection', 'ZS', '#70AD47', '#3F6F28', 10),
('zonage_radioprotection', 'ZC', '#00B050', '#0B5F32', 10),
('zonage_radioprotection', 'ZCV', '#00B050', '#0B5F32', 10),
('zonage_radioprotection', 'ZCJ', '#FFD966', '#8A6D1D', 10),
('zonage_radioprotection', 'ZCO', '#F4B183', '#A95718', 10),
('zonage_radioprotection', 'ZCR', '#FF0000', '#8E0000', 10);

CREATE VIEW IF NOT EXISTS v_zonage_active AS
SELECT * FROM zonage_records WHERE is_deleted = 0;

CREATE VIEW IF NOT EXISTS v_unmatched_records AS
SELECT zr.*
FROM zonage_records zr
LEFT JOIN room_record_matches m ON m.zonage_record_id = zr.id
WHERE zr.is_deleted = 0 AND m.id IS NULL;

CREATE TRIGGER IF NOT EXISTS trg_zonage_records_updated_at
AFTER UPDATE ON zonage_records
FOR EACH ROW
WHEN NEW.updated_at = OLD.updated_at
BEGIN
    UPDATE zonage_records SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS trg_plans_updated_at
AFTER UPDATE ON plans
FOR EACH ROW
WHEN NEW.updated_at = OLD.updated_at
BEGIN
    UPDATE plans SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS trg_plan_rooms_updated_at
AFTER UPDATE ON plan_rooms
FOR EACH ROW
WHEN NEW.updated_at = OLD.updated_at
BEGIN
    UPDATE plan_rooms SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS trg_room_record_matches_updated_at
AFTER UPDATE ON room_record_matches
FOR EACH ROW
WHEN NEW.updated_at = OLD.updated_at
BEGIN
    UPDATE room_record_matches SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS trg_zonage_color_rules_updated_at
AFTER UPDATE ON zonage_color_rules
FOR EACH ROW
WHEN NEW.updated_at = OLD.updated_at
BEGIN
    UPDATE zonage_color_rules SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
END;


-- ===========================================================================
-- V6.9 : fiches de zonage (format « Zonage RP »), sources, phases d'exploitation
-- ===========================================================================
CREATE TABLE IF NOT EXISTS fiches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    numero_fiche TEXT NOT NULL UNIQUE,
    nom_feuille TEXT,
    n_bat TEXT,
    installation TEXT,
    batiment TEXT,
    designation_zones TEXT,
    pieces TEXT,
    situation_travail TEXT,
    is_deleted INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS fiche_sources (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fiche_id INTEGER NOT NULL,
    ordre INTEGER NOT NULL DEFAULT 0,
    radionucleide TEXT,
    scellee TEXT,
    non_scellee_poudre TEXT,
    non_scellee_liquide TEXT,
    mode_dispersion_incorporation TEXT,
    activite_bq TEXT,
    commentaires TEXT,
    FOREIGN KEY(fiche_id) REFERENCES fiches(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_fiche_sources_fiche ON fiche_sources(fiche_id, ordre);

-- Plusieurs phases d'exploitation par pièce (affichées les unes sous les autres
-- dans le tableau « Phase d'exploitation / ED max/1h / EDmax/1mois » de la fiche).
CREATE TABLE IF NOT EXISTS zonage_phases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    record_id INTEGER NOT NULL,
    ordre INTEGER NOT NULL DEFAULT 0,
    phase_exploitation TEXT,
    ed_max_1h TEXT,
    ed_max_1mois TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(record_id) REFERENCES zonage_records(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_zonage_phases_record ON zonage_phases(record_id, ordre);

-- Calques d'un plan (V6.9) : calques de base (aperçu, SVG, pièces colorées, étiquettes)
-- et calques ajoutés (image, SVG, PDF, DXF). Position / échelle / rotation en unités du plan.
CREATE TABLE IF NOT EXISTS plan_layers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plan_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    layer_type TEXT NOT NULL,
    source_path TEXT,
    page_index INTEGER NOT NULL DEFAULT 0,
    visible INTEGER NOT NULL DEFAULT 1,
    opacity REAL NOT NULL DEFAULT 1.0,
    offset_x REAL NOT NULL DEFAULT 0,
    offset_y REAL NOT NULL DEFAULT 0,
    scale REAL NOT NULL DEFAULT 1.0,
    rotation REAL NOT NULL DEFAULT 0,
    z_order INTEGER NOT NULL DEFAULT 0,
    locked INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(plan_id) REFERENCES plans(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_plan_layers_plan ON plan_layers(plan_id, z_order);

-- Symboles (équipements de radioprotection) placés sur les plans (V6.9)
CREATE TABLE IF NOT EXISTS symbol_types (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    label TEXT NOT NULL,
    prefix TEXT,
    icon_file TEXT,
    color TEXT,
    is_balise INTEGER NOT NULL DEFAULT 0,
    coefficients_defaut TEXT,
    ordre INTEGER NOT NULL DEFAULT 0
);

-- Listing numéroté des symboles d'un plan (description, lieu, fréquence de relevé,
-- critère de conformité) ; coefficients dans symbol_coefficients.
CREATE TABLE IF NOT EXISTS plan_symbols (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plan_id INTEGER NOT NULL,
    type_code TEXT NOT NULL,
    numero INTEGER NOT NULL DEFAULT 0,
    x REAL NOT NULL DEFAULT 0,
    y REAL NOT NULL DEFAULT 0,
    taille REAL NOT NULL DEFAULT 0,
    rotation REAL NOT NULL DEFAULT 0,
    description TEXT,
    lieu TEXT,
    frequence_releve TEXT,
    critere_conformite TEXT,
    commentaires TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(plan_id) REFERENCES plans(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_plan_symbols_plan ON plan_symbols(plan_id, numero);

CREATE TABLE IF NOT EXISTS symbol_coefficients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    symbol_id INTEGER NOT NULL,
    ordre INTEGER NOT NULL DEFAULT 0,
    nom TEXT NOT NULL,
    valeur TEXT,
    FOREIGN KEY(symbol_id) REFERENCES plan_symbols(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_symbol_coefficients_symbol ON symbol_coefficients(symbol_id, ordre);

-- Métadonnées de base : identifiant unique et compteur de révisions (incrémenté par
-- déclencheurs). Sert à réconcilier sans perte la base réseau et la copie hors ligne.
CREATE TABLE IF NOT EXISTS db_meta (
    key TEXT PRIMARY KEY,
    value TEXT
);
INSERT OR IGNORE INTO db_meta (key, value) VALUES ('schema_version', '6.9');
INSERT OR IGNORE INTO db_meta (key, value) VALUES ('revision', '0');
INSERT OR IGNORE INTO db_meta (key, value) VALUES ('base_uuid', lower(hex(randomblob(16))));

CREATE TRIGGER IF NOT EXISTS trg_fiches_updated_at
AFTER UPDATE ON fiches
FOR EACH ROW
WHEN NEW.updated_at = OLD.updated_at
BEGIN
    UPDATE fiches SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS trg_rev_zonage_records_insert AFTER INSERT ON zonage_records
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;

CREATE TRIGGER IF NOT EXISTS trg_rev_zonage_records_update AFTER UPDATE ON zonage_records
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;

CREATE TRIGGER IF NOT EXISTS trg_rev_zonage_records_delete AFTER DELETE ON zonage_records
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;

CREATE TRIGGER IF NOT EXISTS trg_rev_fiches_insert AFTER INSERT ON fiches
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;

CREATE TRIGGER IF NOT EXISTS trg_rev_fiches_update AFTER UPDATE ON fiches
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;

CREATE TRIGGER IF NOT EXISTS trg_rev_fiches_delete AFTER DELETE ON fiches
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;

CREATE TRIGGER IF NOT EXISTS trg_rev_fiche_sources_insert AFTER INSERT ON fiche_sources
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;

CREATE TRIGGER IF NOT EXISTS trg_rev_fiche_sources_update AFTER UPDATE ON fiche_sources
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;

CREATE TRIGGER IF NOT EXISTS trg_rev_fiche_sources_delete AFTER DELETE ON fiche_sources
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;

CREATE TRIGGER IF NOT EXISTS trg_rev_zonage_phases_insert AFTER INSERT ON zonage_phases
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;

CREATE TRIGGER IF NOT EXISTS trg_rev_zonage_phases_update AFTER UPDATE ON zonage_phases
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;

CREATE TRIGGER IF NOT EXISTS trg_rev_zonage_phases_delete AFTER DELETE ON zonage_phases
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;

CREATE TRIGGER IF NOT EXISTS trg_rev_plans_insert AFTER INSERT ON plans
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;

CREATE TRIGGER IF NOT EXISTS trg_rev_plans_update AFTER UPDATE ON plans
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;

CREATE TRIGGER IF NOT EXISTS trg_rev_plans_delete AFTER DELETE ON plans
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;

CREATE TRIGGER IF NOT EXISTS trg_rev_plan_rooms_insert AFTER INSERT ON plan_rooms
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;

CREATE TRIGGER IF NOT EXISTS trg_rev_plan_rooms_update AFTER UPDATE ON plan_rooms
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;

CREATE TRIGGER IF NOT EXISTS trg_rev_plan_rooms_delete AFTER DELETE ON plan_rooms
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;

CREATE TRIGGER IF NOT EXISTS trg_rev_room_record_matches_insert AFTER INSERT ON room_record_matches
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;

CREATE TRIGGER IF NOT EXISTS trg_rev_room_record_matches_update AFTER UPDATE ON room_record_matches
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;

CREATE TRIGGER IF NOT EXISTS trg_rev_room_record_matches_delete AFTER DELETE ON room_record_matches
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;

CREATE TRIGGER IF NOT EXISTS trg_rev_zonage_color_rules_insert AFTER INSERT ON zonage_color_rules
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;

CREATE TRIGGER IF NOT EXISTS trg_rev_zonage_color_rules_update AFTER UPDATE ON zonage_color_rules
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;

CREATE TRIGGER IF NOT EXISTS trg_rev_zonage_color_rules_delete AFTER DELETE ON zonage_color_rules
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;
CREATE TRIGGER IF NOT EXISTS trg_rev_plan_layers_insert AFTER INSERT ON plan_layers
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;
CREATE TRIGGER IF NOT EXISTS trg_rev_plan_layers_update AFTER UPDATE ON plan_layers
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;
CREATE TRIGGER IF NOT EXISTS trg_rev_plan_layers_delete AFTER DELETE ON plan_layers
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;
CREATE TRIGGER IF NOT EXISTS trg_rev_symbol_types_insert AFTER INSERT ON symbol_types
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;
CREATE TRIGGER IF NOT EXISTS trg_rev_symbol_types_update AFTER UPDATE ON symbol_types
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;
CREATE TRIGGER IF NOT EXISTS trg_rev_symbol_types_delete AFTER DELETE ON symbol_types
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;
CREATE TRIGGER IF NOT EXISTS trg_rev_plan_symbols_insert AFTER INSERT ON plan_symbols
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;
CREATE TRIGGER IF NOT EXISTS trg_rev_plan_symbols_update AFTER UPDATE ON plan_symbols
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;
CREATE TRIGGER IF NOT EXISTS trg_rev_plan_symbols_delete AFTER DELETE ON plan_symbols
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;
CREATE TRIGGER IF NOT EXISTS trg_rev_symbol_coefficients_insert AFTER INSERT ON symbol_coefficients
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;
CREATE TRIGGER IF NOT EXISTS trg_rev_symbol_coefficients_update AFTER UPDATE ON symbol_coefficients
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;
CREATE TRIGGER IF NOT EXISTS trg_rev_symbol_coefficients_delete AFTER DELETE ON symbol_coefficients
BEGIN
    UPDATE db_meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision';
END;
