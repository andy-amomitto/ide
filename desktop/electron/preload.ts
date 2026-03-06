/**
 * Preload script — exposes IPC to renderer
 */

import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
    // Browser tab
    browserNavigate: (tenantId: string, url: string) =>
        ipcRenderer.invoke('browser:navigate', tenantId, url),
    browserBack: (tenantId: string) =>
        ipcRenderer.invoke('browser:back', tenantId),
    browserForward: (tenantId: string) =>
        ipcRenderer.invoke('browser:forward', tenantId),
    browserRefresh: (tenantId: string) =>
        ipcRenderer.invoke('browser:refresh', tenantId),
    browserGetUrl: (tenantId: string) =>
        ipcRenderer.invoke('browser:getUrl', tenantId),
    browserGetTitle: (tenantId: string) =>
        ipcRenderer.invoke('browser:getTitle', tenantId),
    browserShow: (tenantId: string, bounds: { x: number; y: number; width: number; height: number }) =>
        ipcRenderer.invoke('browser:show', tenantId, bounds),
    browserHide: (tenantId: string) =>
        ipcRenderer.invoke('browser:hide', tenantId),
    browserHideAll: () =>
        ipcRenderer.invoke('browser:hideAll'),
    browserClearSession: (tenantId: string) =>
        ipcRenderer.invoke('browser:clearSession', tenantId),

    // Terminal toggle listener
    onToggleTerminal: (callback: () => void) => {
        ipcRenderer.on('toggle-terminal', callback);
        return () => ipcRenderer.removeListener('toggle-terminal', callback);
    },
});
