/**
 * Browser Manager — BrowserView per tenant with isolated sessions
 *
 * Manages embedded browser views overlaid on the Electron BrowserWindow.
 * Each tenant gets its own persistent session via partition.
 * Uses BrowserView API (Electron 28 compatible).
 */

import { BrowserWindow, BrowserView, ipcMain, session } from 'electron'

interface ManagedView {
    view: BrowserView
    tenantId: string
    visible: boolean
}

const views = new Map<string, ManagedView>()

let mainWindow: BrowserWindow | null = null

function getOrCreateView(tenantId: string): ManagedView {
    const existing = views.get(tenantId)
    if (existing) return existing

    const partition = `persist:${tenantId}`
    const ses = session.fromPartition(partition)

    const view = new BrowserView({
        webPreferences: {
            session: ses,
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
        }
    })

    // Default to NotebookLM
    view.webContents.loadURL('https://notebooklm.google.com')

    const mv: ManagedView = { view, tenantId, visible: false }
    views.set(tenantId, mv)

    return mv
}

export function initBrowserManager(win: BrowserWindow): void {
    mainWindow = win

    ipcMain.handle('browserNavigate', async (_e, tenantId: string, url: string) => {
        const mv = getOrCreateView(tenantId)
        await mv.view.webContents.loadURL(url)
    })

    ipcMain.handle('browserBack', async (_e, tenantId: string) => {
        const mv = getOrCreateView(tenantId)
        if (mv.view.webContents.canGoBack()) {
            mv.view.webContents.goBack()
        }
    })

    ipcMain.handle('browserForward', async (_e, tenantId: string) => {
        const mv = getOrCreateView(tenantId)
        if (mv.view.webContents.canGoForward()) {
            mv.view.webContents.goForward()
        }
    })

    ipcMain.handle('browserRefresh', async (_e, tenantId: string) => {
        const mv = getOrCreateView(tenantId)
        mv.view.webContents.reload()
    })

    ipcMain.handle('browserGetUrl', async (_e, tenantId: string) => {
        const mv = views.get(tenantId)
        return mv?.view.webContents.getURL() || ''
    })

    ipcMain.handle('browserGetTitle', async (_e, tenantId: string) => {
        const mv = views.get(tenantId)
        return mv?.view.webContents.getTitle() || ''
    })

    ipcMain.handle('browserShow', async (_e, tenantId: string, bounds: { x: number; y: number; width: number; height: number }) => {
        if (!mainWindow) return
        const mv = getOrCreateView(tenantId)

        if (!mv.visible) {
            mainWindow.addBrowserView(mv.view)
            mv.visible = true
        }

        mv.view.setBounds({
            x: Math.round(bounds.x),
            y: Math.round(bounds.y),
            width: Math.round(bounds.width),
            height: Math.round(bounds.height),
        })
    })

    ipcMain.handle('browserHide', async (_e, tenantId: string) => {
        if (!mainWindow) return
        const mv = views.get(tenantId)
        if (mv?.visible) {
            mainWindow.removeBrowserView(mv.view)
            mv.visible = false
        }
    })

    ipcMain.handle('browserHideAll', async () => {
        if (!mainWindow) return
        for (const mv of views.values()) {
            if (mv.visible) {
                mainWindow.removeBrowserView(mv.view)
                mv.visible = false
            }
        }
    })

    ipcMain.handle('browserClearSession', async (_e, tenantId: string) => {
        const partition = `persist:${tenantId}`
        const ses = session.fromPartition(partition)
        await ses.clearStorageData()
    })

    // ─── NotebookLM — dedicated view per tenant ─────────────────────

    ipcMain.handle('notebookLMShow', async (_e, tenantId: string, bounds: { x: number; y: number; width: number; height: number }) => {
        if (!mainWindow) return
        const key = `notebooklm:${tenantId}`
        let mv = views.get(key)

        if (!mv) {
            const partition = `persist:notebooklm-${tenantId}`
            const ses = session.fromPartition(partition)
            const view = new BrowserView({
                webPreferences: {
                    session: ses,
                    sandbox: true,
                    contextIsolation: true,
                    nodeIntegration: false,
                }
            })
            // Google blocks Electron's default user agent — spoof Chrome
            view.webContents.setUserAgent(
                'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
            )
            view.webContents.loadURL('https://notebooklm.google.com')
            mv = { view, tenantId, visible: false }
            views.set(key, mv)
        }

        if (!mv.visible) {
            mainWindow.addBrowserView(mv.view)
            mv.visible = true
        }

        mv.view.setBounds({
            x: Math.round(bounds.x),
            y: Math.round(bounds.y),
            width: Math.round(bounds.width),
            height: Math.round(bounds.height),
        })
    })

    ipcMain.handle('notebookLMHide', async (_e, tenantId: string) => {
        if (!mainWindow) return
        const mv = views.get(`notebooklm:${tenantId}`)
        if (mv?.visible) {
            mainWindow.removeBrowserView(mv.view)
            mv.visible = false
        }
    })
}

export function cleanupBrowserManager(): void {
    for (const mv of views.values()) {
        if (mainWindow && mv.visible) {
            mainWindow.removeBrowserView(mv.view)
        }
        mv.view.webContents.close()
    }
    views.clear()
}
