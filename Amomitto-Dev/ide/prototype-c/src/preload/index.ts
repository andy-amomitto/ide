import { contextBridge, ipcRenderer, webUtils } from 'electron'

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
  moveFile: (sourcePath: string, destDir: string) => ipcRenderer.invoke('moveFile', sourcePath, destDir),
  showInFinder: (filePath: string) => ipcRenderer.invoke('showInFinder', filePath),
  trashItem: (filePath: string) => ipcRenderer.invoke('trashItem', filePath),
  copyFilesToDir: (filePaths: string[], destDir: string) => ipcRenderer.invoke('copyFilesToDir', filePaths, destDir),
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
  scanEngagementFolder: (folderPath: string) => ipcRenderer.invoke('scanEngagementFolder', folderPath),
  discoverEngagements: (currentPath?: string) => ipcRenderer.invoke('discoverEngagements', currentPath),

  // Integrations
  integrationsDetect: (engagementPath?: string) => ipcRenderer.invoke('integrations:detect', engagementPath),
  integrationsSyncAll: (engagementPath: string) => ipcRenderer.invoke('integrations:sync-all', engagementPath),
  integrationsSyncOne: (engagementPath: string, integrationId: string) => ipcRenderer.invoke('integrations:sync-one', engagementPath, integrationId),
  integrationsReadCache: (engagementPath: string, integrationId: string) => ipcRenderer.invoke('integrations:read-cache', engagementPath, integrationId),
  integrationsReadManifest: (engagementPath: string) => ipcRenderer.invoke('integrations:read-manifest', engagementPath),
  integrationsWriteJira: (engagementPath: string, operation: string, payload: any) => ipcRenderer.invoke('integrations:write-jira', engagementPath, operation, payload),

  // Browser
  browserNavigate: (tenantId: string, url: string) => ipcRenderer.invoke('browser:navigate', tenantId, url),
  browserBack: (tenantId: string) => ipcRenderer.invoke('browser:back', tenantId),
  browserForward: (tenantId: string) => ipcRenderer.invoke('browser:forward', tenantId),
  browserRefresh: (tenantId: string) => ipcRenderer.invoke('browser:refresh', tenantId),
  browserGetUrl: (tenantId: string) => ipcRenderer.invoke('browser:getUrl', tenantId),
  browserGetTitle: (tenantId: string) => ipcRenderer.invoke('browser:getTitle', tenantId),
  browserShow: (tenantId: string, bounds: { x: number; y: number; width: number; height: number }) =>
    ipcRenderer.invoke('browser:show', tenantId, bounds),
  browserHide: (tenantId: string) => ipcRenderer.invoke('browser:hide', tenantId),
  browserHideAll: () => ipcRenderer.invoke('browser:hideAll'),
  browserClearSession: (tenantId: string) => ipcRenderer.invoke('browser:clearSession', tenantId),
  onToggleTerminal: (callback: () => void) => {
    ipcRenderer.on('toggle-terminal', callback)
    return () => ipcRenderer.removeListener('toggle-terminal', callback)
  },
})
