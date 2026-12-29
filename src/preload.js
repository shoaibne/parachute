'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('parachute', {
  do: (what, arg) => ipcRenderer.invoke('do', String(what), arg),
  on: (f) => { ipcRenderer.on('state', (_e, s) => f(s)); },
  onNote: (f) => { ipcRenderer.on('note', (_e, s) => f(s)); }
});
