import { contextBridge, ipcRenderer } from 'electron'

// Expose electronAPI to renderer — matches window.electronAPI types in electron.d.ts
contextBridge.exposeInMainWorld('electronAPI', {
  openFileDialog: () => ipcRenderer.invoke('openFileDialog'),
  openFile: (path: string) => ipcRenderer.invoke('openFile', path),
  saveFile: (defaultName: string, buffer: ArrayBuffer) => ipcRenderer.invoke('saveFile', defaultName, buffer),
  openExternal: (url: string) => ipcRenderer.invoke('openExternal', url),
  onToggleTerminal: (callback: () => void) => {
    ipcRenderer.on('toggle-terminal', callback)
    return () => ipcRenderer.removeListener('toggle-terminal', callback)
  },
})
