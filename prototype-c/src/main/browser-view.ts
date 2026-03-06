/**
 * Embedded Browser — Per-tenant Chromium sessions via WebContentsView
 *
 * Each tenant gets an isolated session partition (persist:{tenantId}).
 * Cookies, storage, and credentials never cross tenants.
 */

import { WebContentsView, session, BrowserWindow, ipcMain } from 'electron';

const views = new Map<string, WebContentsView>();
let _mainWindow: BrowserWindow | null = null;

function getWindow(): BrowserWindow | null {
    return _mainWindow || BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0] || null;
}

export function createClientBrowser(tenantId: string): WebContentsView {
    const existing = views.get(tenantId);
    if (existing) return existing;

    // Isolated session per tenant
    const clientSession = session.fromPartition(`persist:${tenantId}`, {
        cache: true,
    });

    const view = new WebContentsView({
        webPreferences: {
            session: clientSession,
            nodeIntegration: false,
            contextIsolation: true,
        },
    });

    // Default page
    view.webContents.loadURL('https://www.google.com');

    views.set(tenantId, view);
    return view;
}

export function showBrowserView(tenantId: string, bounds: { x: number; y: number; width: number; height: number }) {
    const win = getWindow();
    if (!win) return;

    let view = views.get(tenantId);
    if (!view) {
        view = createClientBrowser(tenantId);
        if (!view) return;
    }

    // Add to window if not already
    if (!win.contentView.children.includes(view)) {
        win.contentView.addChildView(view);
    }
    view.setBounds(bounds);
    view.setVisible(true);
}

export function hideBrowserView(tenantId: string) {
    const view = views.get(tenantId);
    if (!view) return;
    view.setVisible(false);
}

export function hideAllBrowserViews() {
    for (const view of views.values()) {
        view.setVisible(false);
    }
}

export function registerBrowserIPC(mainWindow: BrowserWindow) {
    _mainWindow = mainWindow;

    ipcMain.handle('browser:navigate', (_event, tenantId: string, url: string) => {
        const view = views.get(tenantId);
        if (view) {
            const fullUrl = url.match(/^https?:\/\//) ? url : `https://${url}`;
            view.webContents.loadURL(fullUrl);
        }
    });

    ipcMain.handle('browser:back', (_event, tenantId: string) => {
        const view = views.get(tenantId);
        if (view?.webContents.canGoBack()) {
            view.webContents.goBack();
        }
    });

    ipcMain.handle('browser:forward', (_event, tenantId: string) => {
        const view = views.get(tenantId);
        if (view?.webContents.canGoForward()) {
            view.webContents.goForward();
        }
    });

    ipcMain.handle('browser:refresh', (_event, tenantId: string) => {
        const view = views.get(tenantId);
        if (view) {
            view.webContents.reload();
        }
    });

    ipcMain.handle('browser:getUrl', (_event, tenantId: string) => {
        const view = views.get(tenantId);
        return view?.webContents.getURL() || '';
    });

    ipcMain.handle('browser:getTitle', (_event, tenantId: string) => {
        const view = views.get(tenantId);
        return view?.webContents.getTitle() || '';
    });

    ipcMain.handle('browser:show', (_event, tenantId: string, bounds: { x: number; y: number; width: number; height: number }) => {
        showBrowserView(tenantId, bounds);
    });

    ipcMain.handle('browser:hide', (_event, tenantId: string) => {
        hideBrowserView(tenantId);
    });

    ipcMain.handle('browser:hideAll', () => {
        hideAllBrowserViews();
    });

    ipcMain.handle('browser:clearSession', (_event, tenantId: string) => {
        const sess = session.fromPartition(`persist:${tenantId}`);
        return sess.clearStorageData();
    });
}
