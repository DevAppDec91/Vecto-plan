'use strict';
/* Analyse statique : npm run lint (exécutée aussi par la CI avant la construction) */
const js = require('@eslint/js');
const globals = require('globals');

// objets partagés entre les scripts de l'interface (chargés à la suite dans index.html, sans modules)
const PARTAGES = ['api', 'App', 'UI', 'Doc', 'View', 'Outils', 'Panneaux', 'ImportPdf', 'Config', 'Recap', 'Geom', 'Defaults', 'PdfExtract', 'Vectorize', 'SvgIO', 'Nommage', '$', '$$', 'esc', 'MM', 'SVGNS', 'Tools_contexte',
  'Zonage', 'Dxf', 'Segmentation', 'Redressement', 'ZModele', 'ZExportPanneau', 'Points', 'ZPoints', 'ZSouris', 'ZAide', 'Z', 'ZB', 'Vues', 'ZTableau', 'ZFiche', 'ZFiches', 'ZPlanMini', 'ZCorresp', 'ZEquip', 'ZBase', 'ZPlan', 'ZFichiers', 'ZDetect', 'ZExport'];

module.exports = [
  { ignores: ['node_modules/**', 'dist/**', 'package/**'] },
  js.configs.recommended,
  {
    rules: {
      'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none', varsIgnorePattern: '^_' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-control-regex': 'off',
      'no-useless-escape': 'off',
      'no-cond-assign': ['error', 'except-parens']
    }
  },
  {
    files: ['src/main/**/*.js', 'tools/**/*.js', 'test/**/*.js', 'eslint.config.js'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'commonjs', globals: { ...globals.node } }
  },
  {
    files: ['src/renderer/js/traceworker.js', 'src/renderer/js/segworker.js'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'script', globals: { ...globals.worker } }
  },
  {
    files: ['src/renderer/**/*.js', 'src/shared/**/*.js'],
    ignores: ['src/renderer/js/traceworker.js', 'src/renderer/js/segworker.js'],
    languageOptions: {
      ecmaVersion: 2023, sourceType: 'script',
      globals: { ...globals.browser, ...Object.fromEntries(PARTAGES.map(g => [g, 'writable'])), module: 'readonly', require: 'readonly' }
    },
    // fonctions déclarées dans un script et utilisées par un autre : pas « inutilisées »
    rules: { 'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none', vars: 'local' }], 'no-redeclare': 'off' }
  },
  {
    // fonctions passées à win.evaluate() : exécutées dans la page
    files: ['test/ui_smoke.js', 'test/ui_zonage.js', 'tools/aide_captures.js'],
    languageOptions: { globals: { ...globals.browser, Doc: 'readonly', View: 'readonly', Outils: 'readonly', App: 'readonly', api: 'readonly', ZPlan: 'readonly', ZTableau: 'readonly', ZDetect: 'readonly', SvgIO: 'readonly', ZExportPanneau: 'readonly', Defaults: 'readonly', Points: 'readonly', ZPoints: 'readonly', ZSouris: 'readonly', ZAide: 'readonly', Dxf: 'readonly', MM: 'readonly', Config: 'readonly' } }
  }
];
