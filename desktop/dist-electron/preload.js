'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
    browserNavigate: (tenantId, url) => ipcRenderer.invoke('browser:navigate', tenantId, url),
    browserBack: (tenantId) => ipcRenderer.invoke('browser:back', tenantId),
    browserForward: (tenantId) => ipcRenderer.invoke('browser:forward', tenantId),
    browserRefresh: (tenantId) => ipcRenderer.invoke('browser:refresh', tenantId),
    browserGetUrl: (tenantId) => ipcRenderer.invoke('browser:getUrl', tenantId),
    browserGetTitle: (tenantId) => ipcRenderer.invoke('browser:getTitle', tenantId),
    browserShow: (tenantId, bounds) => ipcRenderer.invoke('browser:show', tenantId, bounds),
    browserHide: (tenantId) => ipcRenderer.invoke('browser:hide', tenantId),
    browserHideAll: () => ipcRenderer.invoke('browser:hideAll'),
    browserClearSession: (tenantId) => ipcRenderer.invoke('browser:clearSession', tenantId),
    onToggleTerminal: (callback) => {
        ipcRenderer.on('toggle-terminal', callback);
        return () => ipcRenderer.removeListener('toggle-terminal', callback);
    },
});
