/**
 * Electron Main Process — macOS glass UI shell
 *
 * Vibrancy, auto-launch backend, hiddenInset titlebar.
 * NotebookLM opens in system browser via shell.openExternal.
 */

import { app, BrowserWindow, globalShortcut, dialog, ipcMain, shell } from 'electron'
import { join } from 'path'
import { spawn, type ChildProcess } from 'child_process'
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'fs'
import { homedir } from 'os'

let mainWindow: BrowserWindow | null = null
let backendProcess: ChildProcess | null = null

const isDev = process.env.NODE_ENV === 'development' || !!process.env['ELECTRON_RENDERER_URL']

// ─── Recents ─────────────────────────────────────────────────────────────────

const RECENTS_DIR = join(homedir(), '.amomitto')
const RECENTS_FILE = join(RECENTS_DIR, 'recents.json')

interface RecentFolder {
  path: string
  client_name: string
  framework: string
  last_opened: string
}

function getRecents(): RecentFolder[] {
  try {
    if (existsSync(RECENTS_FILE)) {
      return JSON.parse(readFileSync(RECENTS_FILE, 'utf-8'))
    }
  } catch { /* corrupt file */ }
  return []
}

function saveRecent(entry: RecentFolder): RecentFolder[] {
  if (!existsSync(RECENTS_DIR)) mkdirSync(RECENTS_DIR, { recursive: true })
  let recents = getRecents().filter(r => r.path !== entry.path)
  recents.unshift(entry)
  recents = recents.slice(0, 10) // max 10
  writeFileSync(RECENTS_FILE, JSON.stringify(recents, null, 2), 'utf-8')
  return recents
}

// ─── Engagement Reader ───────────────────────────────────────────────────────

interface EngagementInfo {
  client_name: string
  framework: string
  phase: string
  tenant_id: string
  engagement_path: string
  has_client_context: boolean
  file_count: number
  bookmarks?: Array<{ name: string; url: string }>
}

interface FileTreeNode {
  name: string
  path: string
  type: 'file' | 'directory'
  children?: FileTreeNode[]
}

function deriveClientName(folderPath: string): string {
  const folderName = folderPath.split('/').pop() || 'Unknown'
  return folderName
    .replace(/-engagement$/, '')
    .replace(/-/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase())
}

function scanFolder(dirPath: string, maxDepth = 4, depth = 0): FileTreeNode[] {
  if (depth >= maxDepth) return []
  try {
    const entries = readdirSync(dirPath).filter(e => !e.startsWith('.')).sort()
    const nodes: FileTreeNode[] = []
    // Directories first, then files
    const dirs: string[] = []
    const files: string[] = []
    for (const entry of entries) {
      const full = join(dirPath, entry)
      try {
        if (statSync(full).isDirectory()) dirs.push(entry)
        else files.push(entry)
      } catch { /* skip */ }
    }
    for (const d of dirs) {
      const full = join(dirPath, d)
      nodes.push({ name: d, path: full, type: 'directory', children: scanFolder(full, maxDepth, depth + 1) })
    }
    for (const f of files) {
      nodes.push({ name: f, path: join(dirPath, f), type: 'file' })
    }
    return nodes
  } catch { return [] }
}

function readEngagement(folderPath: string): EngagementInfo | null {
  if (!existsSync(folderPath)) return null

  let clientName = deriveClientName(folderPath)
  let framework = 'soc2'
  let phase = 'active'

  // Parse ENGAGEMENT.md for client name
  const engPath = join(folderPath, 'ENGAGEMENT.md')
  if (existsSync(engPath)) {
    try {
      const content = readFileSync(engPath, 'utf-8')
      // Extract from "# Engagement Tracking: ClientName"
      const titleMatch = content.match(/^#\s+Engagement\s+Tracking:\s+(.+)$/m)
      if (titleMatch) {
        const parsed = titleMatch[1].trim()
        // Fall back to folder-derived name if placeholder
        if (parsed && parsed !== '[CLIENT NAME]' && !parsed.startsWith('[')) {
          clientName = parsed
        }
      }

      // Detect framework from content
      const lower = content.toLowerCase()
      if (lower.includes('iso 27001') && lower.includes('soc 2')) framework = 'soc2+iso27001'
      else if (lower.includes('iso 27001')) framework = 'iso27001'
      else if (lower.includes('soc 2')) framework = 'soc2'
      else if (lower.includes('hipaa')) framework = 'hipaa'
      else if (lower.includes('nist')) framework = 'nist'

      // Detect phase
      if (lower.includes('type 2') || lower.includes('type2') || lower.includes('type ii')) {
        phase = 'type2_preparation'
      } else if (lower.includes('type 1') || lower.includes('type1') || lower.includes('type i')) {
        phase = 'type1_preparation'
      } else if (lower.includes('gap analysis') || lower.includes('gap_analysis')) {
        phase = 'gap_analysis'
      }
    } catch { /* parse error */ }
  }

  const hasClientContext = existsSync(join(folderPath, 'CLIENT_CONTEXT.md'))

  // Parse bookmarks from .amomitto/workspace.yaml if exists
  let bookmarks: Array<{ name: string; url: string }> = []
  const wsYaml = join(folderPath, '.amomitto', 'workspace.yaml')
  if (existsSync(wsYaml)) {
    try {
      const wsContent = readFileSync(wsYaml, 'utf-8')
      // Simple YAML parsing for bookmarks array
      const bmMatch = wsContent.match(/bookmarks:\n((?:\s+-\s+.*\n?)*)/)
      if (bmMatch) {
        const lines = bmMatch[1].split('\n').filter(l => l.trim())
        let current: any = null
        for (const line of lines) {
          const nameMatch = line.match(/name:\s*(.+)/)
          const urlMatch = line.match(/url:\s*(.+)/)
          if (nameMatch) { current = { name: nameMatch[1].trim() }; }
          if (urlMatch && current) { current.url = urlMatch[1].trim(); bookmarks.push(current); current = null; }
        }
      }
    } catch { /* skip yaml parse errors */ }
  }
  // Default bookmarks if none configured
  if (bookmarks.length === 0) {
    bookmarks = [
      { name: 'Vanta', url: 'https://app.vanta.com' },
      { name: 'AWS Console', url: 'https://console.aws.amazon.com' },
      { name: 'Google Admin', url: 'https://admin.google.com' },
    ]
  }

  // Count files (non-hidden, top-level + one level deep)
  let fileCount = 0
  try {
    const entries = readdirSync(folderPath)
    for (const entry of entries) {
      if (entry.startsWith('.')) continue
      const full = join(folderPath, entry)
      const st = statSync(full)
      if (st.isFile()) fileCount++
      else if (st.isDirectory()) {
        try {
          fileCount += readdirSync(full).filter(f => !f.startsWith('.')).length
        } catch { /* permission */ }
      }
    }
  } catch { /* read error */ }

  const tenantId = clientName.toLowerCase().replace(/[^a-z0-9]/g, '')

  return {
    client_name: clientName,
    framework,
    phase,
    tenant_id: tenantId,
    engagement_path: folderPath,
    has_client_context: hasClientContext,
    file_count: fileCount,
    bookmarks,
  }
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
      sandbox: false,
      webviewTag: true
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

  // ─── Webview popup handling ─────────────────────────────────────────
  // Intercept new windows from webviews (OAuth, Google Sheets, etc.)
  // and redirect them back into the same webview instead of opening
  // a new Electron window
  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(({ url }) => {
      // If this webContents is a webview, load the URL inline
      if (contents.getType() === 'webview') {
        contents.loadURL(url)
        return { action: 'deny' }
      }
      // For the main window, allow normal behavior
      return { action: 'allow' }
    })
  })

  // ─── External Links ──────────────────────────────────────────────────

  ipcMain.handle('openExternal', (_e, url: string) => {
    shell.openExternal(url)
  })

  // ─── Workspace IPC ───────────────────────────────────────────────────

  ipcMain.handle('openDirectoryDialog', async () => {
    const result = await dialog.showOpenDialog(mainWindow!, {
      properties: ['openDirectory'],
      title: 'Select Engagement Folder',
    })
    if (result.canceled || result.filePaths.length === 0) return null
    return result.filePaths[0]
  })

  ipcMain.handle('readEngagement', (_e, folderPath: string) => {
    return readEngagement(folderPath)
  })

  ipcMain.handle('getRecents', () => {
    return getRecents()
  })

  ipcMain.handle('saveRecent', (_e, entry: RecentFolder) => {
    return saveRecent(entry)
  })

  ipcMain.handle('readTextFile', (_e, filePath: string) => {
    try {
      if (existsSync(filePath)) return readFileSync(filePath, 'utf-8')
    } catch { /* read error */ }
    return null
  })

  ipcMain.handle('writeTextFile', (_e, filePath: string, content: string) => {
    try {
      const { writeFileSync } = require('fs')
      writeFileSync(filePath, content, 'utf-8')
      return true
    } catch {
      return false
    }
  })

  ipcMain.handle('renameFile', (_e, oldPath: string, newPath: string) => {
    try {
      const { renameSync } = require('fs')
      renameSync(oldPath, newPath)
      return true
    } catch {
      return false
    }
  })

  ipcMain.handle('scanEngagementFolder', (_e, folderPath: string) => {
    if (!existsSync(folderPath)) return []
    return scanFolder(folderPath)
  })

  // ─── Browser IPC ────────────────────────────────────────────────────
  const { registerBrowserIPC } = await import('./browser-view')
  registerBrowserIPC(mainWindow!)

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
    const { readFileSync: readFS } = await import('fs')
    return readFS(filePath)
  })

  ipcMain.handle('saveFile', async (_e, defaultName: string, buffer: ArrayBuffer) => {
    const result = await dialog.showSaveDialog(mainWindow!, {
      defaultPath: defaultName,
      filters: [{ name: 'ZIP', extensions: ['zip'] }],
    })
    if (result.canceled || !result.filePath) return false
    const { writeFileSync: writeFS } = await import('fs')
    writeFS(result.filePath, Buffer.from(buffer))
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
