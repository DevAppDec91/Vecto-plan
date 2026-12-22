'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const inv = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);
contextBridge.exposeInMainWorld('api', {
  getConfig: inv('config:get'), setConfig: inv('config:set'), resetConfig: inv('config:reset'),
  exportConfig: inv('config:export'), importConfig: inv('config:import'),
  info: inv('app:info'), pret: inv('app:pret'), quitter: inv('app:quitter'), openDataDir: inv('app:openDataDir'), shortcut: inv('app:shortcut'), log: inv('log'),
  openPdf: inv('pdf:open'), openSvg: inv('svg:open'), saveSvg: inv('svg:save'), saveCsv: inv('csv:save'), openImage: inv('image:open'),
  majEtat: inv('maj:etat'), majCheck: inv('maj:check'), majDossier: inv('maj:dossier'), majTelecharger: inv('maj:telecharger'),
  z: (methode, ...a) => ipcRenderer.invoke('zonage:call', methode, ...a),
  aide: inv('aide:ouvrir'),
  majFichier: inv('maj:fichier'), majInstaller: inv('maj:installer'), majRetour: inv('maj:retour'),
  on: (ch, fn) => { if (!['maj-progress', 'maj-dispo', 'fermeture-demandee', 'zonage-change'].includes(ch)) return; ipcRenderer.on(ch, (e, p) => fn(p)); }
});
