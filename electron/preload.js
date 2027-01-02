const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mashal', {
  desktop: {
    getStartup: () => ipcRenderer.invoke('desktop:get-startup'),
    setStartup: enabled => ipcRenderer.invoke('desktop:set-startup', enabled),
    notify: (title, body) => ipcRenderer.invoke('desktop:notify', title, body),
    openExternal: url => ipcRenderer.invoke('desktop:open-external', url),
    showWindow: () => ipcRenderer.invoke('desktop:show-window'),
    setTheme: theme => ipcRenderer.invoke('desktop:set-theme', theme),
    openFiles: kind => ipcRenderer.invoke('desktop:open-files', kind),
    onUpdateStatus: callback => {
      if (typeof callback !== 'function') return () => {};
      const handler = (_event, status) => callback(status);
      ipcRenderer.on('desktop:update-status', handler);
      return () => ipcRenderer.removeListener('desktop:update-status', handler);
    }
  }
});
