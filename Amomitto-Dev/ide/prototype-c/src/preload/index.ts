import { contextBridge, ipcRenderer } from 'electron'

// Expose electronAPI to renderer — matches window.electronAPI types in electron.d.ts
contextBridge.exposeInMainWorld('electronAPI', {
  openFileDialog: () => ipcRenderer.invoke('openFileDialog'),
  openFile: (path: string) => ipcRenderer.invoke('openFile', path),
  onToggleTerminal: (callback: () => void) => {
    ipcRenderer.on('toggle-terminal', callback)
    return () => ipcRenderer.removeListener('toggle-terminal', callback)
  },
})
