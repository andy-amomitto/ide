import { contextBridge, ipcRenderer } from 'electron'

// Expose electronAPI to renderer — matches window.electronAPI types in electron.d.ts
contextBridge.exposeInMainWorld('electronAPI', {
  openFileDialog: () => ipcRenderer.invoke('openFileDialog'),
  openFile: (path: string) => ipcRenderer.invoke('openFile', path),
  saveFile: (defaultName: string, buffer: ArrayBuffer) => ipcRenderer.invoke('saveFile', defaultName, buffer),
  openExternal: (url: string) => ipcRenderer.invoke('openExternal', url),
  openDirectoryDialog: () => ipcRenderer.invoke('openDirectoryDialog'),
  readEngagement: (folderPath: string) => ipcRenderer.invoke('readEngagement', folderPath),
  getRecents: () => ipcRenderer.invoke('getRecents'),
  saveRecent: (entry: { path: string; client_name: string; framework: string; last_opened: string }) => ipcRenderer.invoke('saveRecent', entry),
  readTextFile: (filePath: string) => ipcRenderer.invoke('readTextFile', filePath),
  writeTextFile: (filePath: string, content: string) => ipcRenderer.invoke('writeTextFile', filePath, content),
  renameFile: (oldPath: string, newPath: string) => ipcRenderer.invoke('renameFile', oldPath, newPath),
  scanEngagementFolder: (folderPath: string) => ipcRenderer.invoke('scanEngagementFolder', folderPath),
  onToggleTerminal: (callback: () => void) => {
    ipcRenderer.on('toggle-terminal', callback)
    return () => ipcRenderer.removeListener('toggle-terminal', callback)
  },
})
