/**
 * Electron Main Process — macOS glass UI shell
 *
 * Vibrancy, auto-launch backend, hiddenInset titlebar,
 * per-tenant browser sessions (WebContentsView).
 */

import { app, BrowserWindow, globalShortcut, WebContentsView, session, ipcMain } from 'electron';
import { spawn, type ChildProcess } from 'child_process';
import path from 'path';

let mainWindow: BrowserWindow | null = null;
let backendProcess: ChildProcess | null = null;

// ─── Browser Views ──────────────────────────────────────────────────────────

const views = new Map<string, WebContentsView>();

function createClientBrowser(tenantId: string, win: BrowserWindow): WebContentsView {
    const existing = views.get(tenantId);
    if (existing) return existing;

    const clientSession = session.fromPartition(`persist:${tenantId}`, { cache: true });
    const view = new WebContentsView({
        webPreferences: {
            session: clientSession,
            nodeIntegration: false,
            contextIsolation: true,
        },
    });
    view.webContents.loadURL('https://www.google.com');
    views.set(tenantId, view);
    return view;
}

function registerBrowserIPC() {
    ipcMain.handle('browser:navigate', (_e, tenantId: string, url: string) => {
        const view = views.get(tenantId);
        if (view) {
            const fullUrl = url.match(/^https?:\/\//) ? url : `https://${url}`;
            view.webContents.loadURL(fullUrl);
        }
    });

    ipcMain.handle('browser:back', (_e, tenantId: string) => {
        const view = views.get(tenantId);
        if (view?.webContents.canGoBack()) view.webContents.goBack();
    });

    ipcMain.handle('browser:forward', (_e, tenantId: string) => {
        const view = views.get(tenantId);
        if (view?.webContents.canGoForward()) view.webContents.goForward();
    });

    ipcMain.handle('browser:refresh', (_e, tenantId: string) => {
        const view = views.get(tenantId);
        if (view) view.webContents.reload();
    });

    ipcMain.handle('browser:getUrl', (_e, tenantId: string) => {
        return views.get(tenantId)?.webContents.getURL() || '';
    });

    ipcMain.handle('browser:getTitle', (_e, tenantId: string) => {
        return views.get(tenantId)?.webContents.getTitle() || '';
    });

    ipcMain.handle('browser:show', (_e, tenantId: string, bounds: { x: number; y: number; width: number; height: number }) => {
        if (!mainWindow) return;
        let view = views.get(tenantId);
        if (!view) {
            view = createClientBrowser(tenantId, mainWindow);
        }
        if (!mainWindow.contentView.children.includes(view)) {
            mainWindow.contentView.addChildView(view);
        }
        view.setBounds(bounds);
        view.setVisible(true);
    });

    ipcMain.handle('browser:hide', (_e, tenantId: string) => {
        const view = views.get(tenantId);
        if (view) view.setVisible(false);
    });

    ipcMain.handle('browser:hideAll', () => {
        for (const view of views.values()) {
            view.setVisible(false);
        }
    });

    ipcMain.handle('browser:clearSession', (_e, tenantId: string) => {
        return session.fromPartition(`persist:${tenantId}`).clearStorageData();
    });
}

// ─── Window ─────────────────────────────────────────────────────────────────

function createWindow() {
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
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            preload: path.join(__dirname, 'preload.js'),
        },
    });

    if (process.env.VITE_DEV_SERVER_URL) {
        mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
        mainWindow.webContents.openDevTools({ mode: 'detach' });
    } else {
        mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
    }

    // Pre-create browser view for default tenant
    createClientBrowser('firmscribe', mainWindow);

    mainWindow.on('closed', () => { mainWindow = null; });
}

// ─── Backend ────────────────────────────────────────────────────────────────

async function startBackend() {
    try {
        const res = await fetch('http://localhost:3000/health');
        if (res.ok) { console.log('[Electron] Backend already running'); return; }
    } catch { /* not running */ }

    console.log('[Electron] Starting backend...');
    const projectRoot = path.resolve(__dirname, '../..');
    backendProcess = spawn('npx', ['tsx', 'src/api/server.ts'], {
        cwd: projectRoot,
        stdio: 'pipe',
        env: { ...process.env, API_PORT: '3000' },
    });

    backendProcess.stdout?.on('data', (d) => console.log(`[Backend] ${d}`));
    backendProcess.stderr?.on('data', (d) => console.error(`[Backend] ${d}`));
    backendProcess.on('exit', (code) => { backendProcess = null; });

    for (let i = 0; i < 30; i++) {
        await new Promise(r => setTimeout(r, 1000));
        try {
            const res = await fetch('http://localhost:3000/health');
            if (res.ok) { console.log('[Electron] Backend ready'); return; }
        } catch { /* not ready */ }
    }
}

// ─── App Lifecycle ──────────────────────────────────────────────────────────

app.whenReady().then(async () => {
    registerBrowserIPC();
    await startBackend();
    createWindow();

    globalShortcut.register('CommandOrControl+`', () => {
        mainWindow?.webContents.send('toggle-terminal');
    });
});

app.on('window-all-closed', () => {
    globalShortcut.unregisterAll();
    app.quit();
});

app.on('quit', () => {
    if (backendProcess) { backendProcess.kill(); backendProcess = null; }
});
