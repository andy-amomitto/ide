/**
 * Electron Main Process — macOS glass UI shell
 *
 * Vibrancy, auto-launch backend, hiddenInset titlebar.
 * No @electron-toolkit deps (module resolution issue).
 */

import { app, BrowserWindow, globalShortcut } from 'electron'
import { join } from 'path'
import { spawn, type ChildProcess } from 'child_process'

let mainWindow: BrowserWindow | null = null
let backendProcess: ChildProcess | null = null

const isDev = process.env.NODE_ENV === 'development' || !!process.env['ELECTRON_RENDERER_URL']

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

app.whenReady().then(async () => {
  await startBackend()
  createWindow()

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
