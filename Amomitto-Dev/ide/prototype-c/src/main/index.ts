/**
 * Electron Main Process — macOS glass UI shell
 *
 * Vibrancy, auto-launch backend, hiddenInset titlebar.
 * WebContentsView management for NotebookLM + Browser tabs.
 * Uses contentView.addChildView() API.
 */

import { app, BrowserWindow, globalShortcut, dialog, ipcMain, WebContentsView, session } from 'electron'
import { join } from 'path'
import { spawn, type ChildProcess } from 'child_process'

let mainWindow: BrowserWindow | null = null
let backendProcess: ChildProcess | null = null

const isDev = process.env.NODE_ENV === 'development' || !!process.env['ELECTRON_RENDERER_URL']

// Chrome user agent — set BEFORE loadURL on all BrowserViews
const CHROME_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'

// ─── WebContentsView Management ──────────────────────────────────────────────

// Cache views by key: "tenantId:type"
const viewCache = new Map<string, WebContentsView>()

function viewKey(tenantId: string, type: string): string {
  return `${tenantId}:${type}`
}

function getOrCreateView(tenantId: string, type: 'notebooklm' | 'browser', url?: string): WebContentsView {
  const key = viewKey(tenantId, type)
  let view = viewCache.get(key)
  if (view) return view

  // Per-tenant isolated session
  const partition = `persist:${type}-${tenantId}`
  const sess = session.fromPartition(partition)

  view = new WebContentsView({
    webPreferences: {
      session: sess,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  // Set user agent BEFORE loading any URL
  view.webContents.setUserAgent(CHROME_UA)

  const targetUrl =
    type === 'notebooklm'
      ? 'https://notebooklm.google.com'
      : url || 'about:blank'

  view.webContents.loadURL(targetUrl)

  viewCache.set(key, view)
  return view
}

function removeAllViews(): void {
  if (!mainWindow) return
  // Remove all attached child views
  for (const child of [...mainWindow.contentView.children]) {
    try {
      mainWindow.contentView.removeChildView(child as WebContentsView)
    } catch { /* view may not be attached */ }
  }
}

function setBoundsForView(view: WebContentsView): void {
  if (!mainWindow) return
  const bounds = mainWindow.getContentBounds()
  // 48px workspace bar top, 40px manifest bar bottom
  view.setBounds({
    x: 0,
    y: 48,
    width: bounds.width,
    height: bounds.height - 48 - 40,
  })
}

// ─── Window Creation ─────────────────────────────────────────────────────────

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 600,
    vibrancy: 'fullscreen-ui',
    visualEffectState: 'active',
    transparent: true,
    backgroundColor: '#00000000',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 16, y: 16 },
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow!.show()
  })

  if (isDev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

// ─── Backend ─────────────────────────────────────────────────────────────────

async function startBackend(): Promise<void> {
  try {
    const res = await fetch('http://localhost:3000/health')
    if (res.ok) {
      console.log('[Electron] Backend already running')
      return
    }
  } catch {
    /* not running */
  }

  console.log('[Electron] Starting backend...')
  const projectRoot = join(__dirname, '../../..')
  backendProcess = spawn('npx', ['tsx', 'src/api/server.ts'], {
    cwd: projectRoot,
    stdio: 'pipe',
    env: { ...process.env, API_PORT: '3000' }
  })

  backendProcess.stdout?.on('data', (d) => console.log(`[Backend] ${d}`))
  backendProcess.stderr?.on('data', (d) => console.error(`[Backend] ${d}`))
  backendProcess.on('exit', () => {
    backendProcess = null
  })

  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 1000))
    try {
      const res = await fetch('http://localhost:3000/health')
      if (res.ok) {
        console.log('[Electron] Backend ready')
        return
      }
    } catch {
      /* not ready */
    }
  }
}

// ─── App Ready ───────────────────────────────────────────────────────────────

app.whenReady().then(async () => {
  await startBackend()
  createWindow()

  // ─── Browser View IPC ────────────────────────────────────────────────

  ipcMain.handle('showBrowserView', (_e, tenantId: string, type: 'notebooklm' | 'browser', url?: string) => {
    if (!mainWindow) return
    removeAllViews()
    const view = getOrCreateView(tenantId, type, url)
    mainWindow.contentView.addChildView(view)
    setBoundsForView(view)
  })

  ipcMain.handle('hideBrowserViews', () => {
    removeAllViews()
  })

  ipcMain.handle('navigateBrowser', (_e, tenantId: string, url: string) => {
    const key = viewKey(tenantId, 'browser')
    const view = viewCache.get(key)
    if (view) {
      view.webContents.setUserAgent(CHROME_UA)
      view.webContents.loadURL(url)
    }
  })

  ipcMain.handle('browserGoBack', (_e, tenantId: string) => {
    const key = viewKey(tenantId, 'browser')
    const view = viewCache.get(key)
    if (view?.webContents.canGoBack()) view.webContents.goBack()
  })

  ipcMain.handle('browserGoForward', (_e, tenantId: string) => {
    const key = viewKey(tenantId, 'browser')
    const view = viewCache.get(key)
    if (view?.webContents.canGoForward()) view.webContents.goForward()
  })

  ipcMain.handle('browserReload', (_e, tenantId: string) => {
    const key = viewKey(tenantId, 'browser')
    const view = viewCache.get(key)
    view?.webContents.reload()
  })

  ipcMain.handle('getBrowserUrl', (_e, tenantId: string) => {
    const key = viewKey(tenantId, 'browser')
    const view = viewCache.get(key)
    return view?.webContents.getURL() || ''
  })

  // ─── File IPC ────────────────────────────────────────────────────────

  ipcMain.handle('openFileDialog', async () => {
    const result = await dialog.showOpenDialog(mainWindow!, {
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Documents', extensions: ['md', 'pdf', 'docx', 'txt', 'yaml', 'yml', 'json'] },
      ],
    })
    return result.canceled ? [] : result.filePaths
  })

  ipcMain.handle('openFile', async (_e, filePath: string) => {
    const { readFileSync } = await import('fs')
    return readFileSync(filePath)
  })

  ipcMain.handle('saveFile', async (_e, defaultName: string, buffer: ArrayBuffer) => {
    const result = await dialog.showSaveDialog(mainWindow!, {
      defaultPath: defaultName,
      filters: [{ name: 'ZIP', extensions: ['zip'] }],
    })
    if (result.canceled || !result.filePath) return false
    const { writeFileSync } = await import('fs')
    writeFileSync(result.filePath, Buffer.from(buffer))
    return true
  })

  // ─── Shortcuts ───────────────────────────────────────────────────────

  globalShortcut.register('CommandOrControl+`', () => {
    mainWindow?.webContents.send('toggle-terminal')
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  globalShortcut.unregisterAll()
  app.quit()
})

app.on('quit', () => {
  if (backendProcess) {
    backendProcess.kill()
    backendProcess = null
  }
})
