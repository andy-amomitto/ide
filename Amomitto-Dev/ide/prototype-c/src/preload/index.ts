import { contextBridge, ipcRenderer } from 'electron'

// Expose electronAPI to renderer — matches window.electronAPI types in electron.d.ts
contextBridge.exposeInMainWorld('electronAPI', {
  openFileDialog: () => ipcRenderer.invoke('openFileDialog'),
  openFile: (path: string) => ipcRenderer.invoke('openFile', path),
  saveFile: (defaultName: string, buffer: ArrayBuffer) => ipcRenderer.invoke('saveFile', defaultName, buffer),
  onToggleTerminal: (callback: () => void) => {
    ipcRenderer.on('toggle-terminal', callback)
    return () => ipcRenderer.removeListener('toggle-terminal', callback)
  },
  // Browser view management
  showBrowserView: (tenantId: string, type: 'notebooklm' | 'browser', url?: string) =>
    ipcRenderer.invoke('showBrowserView', tenantId, type, url),
  hideBrowserViews: () => ipcRenderer.invoke('hideBrowserViews'),
  navigateBrowser: (tenantId: string, url: string) => ipcRenderer.invoke('navigateBrowser', tenantId, url),
  browserGoBack: (tenantId: string) => ipcRenderer.invoke('browserGoBack', tenantId),
  browserGoForward: (tenantId: string) => ipcRenderer.invoke('browserGoForward', tenantId),
  browserReload: (tenantId: string) => ipcRenderer.invoke('browserReload', tenantId),
  getBrowserUrl: (tenantId: string) => ipcRenderer.invoke('getBrowserUrl', tenantId),
  openExternal: (url: string) => ipcRenderer.invoke('openExternal', url),
})
