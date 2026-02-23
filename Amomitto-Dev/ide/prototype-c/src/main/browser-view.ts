/**
 * Embedded Browser — Per-tenant Chromium sessions via WebContentsView
 *
 * Each tenant gets an isolated session partition (persist:{tenantId}).
 * Cookies, storage, and credentials never cross tenants.
 */

import { WebContentsView, session, BrowserWindow, ipcMain } from 'electron';

const views = new Map<string, WebContentsView>();

export function createClientBrowser(tenantId: string, win: BrowserWindow): WebContentsView {
    // Check if view already exists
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

export function showBrowserView(tenantId: string, win: BrowserWindow, bounds: { x: number; y: number; width: number; height: number }) {
    const view = views.get(tenantId);
    if (!view) return;

    // Add to window if not already
    if (!win.contentView.children.includes(view)) {
        win.contentView.addChildView(view);
    }
    view.setBounds(bounds);
    view.setVisible(true);
}

export function hideBrowserView(tenantId: string, win: BrowserWindow) {
    const view = views.get(tenantId);
    if (!view) return;
    view.setVisible(false);
}

export function hideAllBrowserViews(win: BrowserWindow) {
    for (const view of views.values()) {
        view.setVisible(false);
    }
}

export function registerBrowserIPC() {
    ipcMain.handle('browser:navigate', (_event, tenantId: string, url: string) => {
        const view = views.get(tenantId);
        if (view) {
            // Add protocol if missing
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
        const win = BrowserWindow.getFocusedWindow();
        if (win) {
            // Auto-create the view if it doesn't exist yet
            if (!views.has(tenantId)) {
                createClientBrowser(tenantId, win);
            }
            showBrowserView(tenantId, win, bounds);
        }
    });

    ipcMain.handle('browser:hide', (_event, tenantId: string) => {
        const win = BrowserWindow.getFocusedWindow();
        if (win) {
            hideBrowserView(tenantId, win);
        }
    });

    ipcMain.handle('browser:hideAll', () => {
        const win = BrowserWindow.getFocusedWindow();
        if (win) {
            hideAllBrowserViews(win);
        }
    });

    ipcMain.handle('browser:clearSession', (_event, tenantId: string) => {
        const sess = session.fromPartition(`persist:${tenantId}`);
        return sess.clearStorageData();
    });
}
