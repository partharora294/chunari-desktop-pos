const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopAPI', {
  isDesktop: true,
  loadDB: () => ipcRenderer.invoke('chunari:load-db'),
  saveDB: (payload) => ipcRenderer.invoke('chunari:save-db', payload),
  exportFile: (filename, content) => ipcRenderer.invoke('chunari:export-file', { filename, content }),
  openDataFolder: () => ipcRenderer.invoke('chunari:open-data-folder'),
  getPrinters: () => ipcRenderer.invoke('chunari:get-printers'),
  printBluetooth: (rawEscPosData, comPort) => ipcRenderer.invoke('chunari:print-bluetooth', rawEscPosData, comPort),
  openExternal: (url) => ipcRenderer.invoke('chunari:open-external', url)
});
