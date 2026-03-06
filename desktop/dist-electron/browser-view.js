"use strict";
/**
 * Embedded Browser — Per-tenant Chromium sessions via WebContentsView
 *
 * Each tenant gets an isolated session partition (persist:{tenantId}).
 * Cookies, storage, and credentials never cross tenants.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.createClientBrowser = createClientBrowser;
exports.showBrowserView = showBrowserView;
exports.hideBrowserView = hideBrowserView;
exports.hideAllBrowserViews = hideAllBrowserViews;
exports.registerBrowserIPC = registerBrowserIPC;
const electron_1 = require("electron");
const views = new Map();
function createClientBrowser(tenantId, win) {
    // Check if view already exists
    const existing = views.get(tenantId);
    if (existing)
        return existing;
    // Isolated session per tenant
    const clientSession = electron_1.session.fromPartition(`persist:${tenantId}`, {
        cache: true,
    });
    const view = new electron_1.WebContentsView({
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
function showBrowserView(tenantId, win, bounds) {
    const view = views.get(tenantId);
    if (!view)
        return;
    // Add to window if not already
    if (!win.contentView.children.includes(view)) {
        win.contentView.addChildView(view);
    }
    view.setBounds(bounds);
    view.setVisible(true);
}
function hideBrowserView(tenantId, win) {
    const view = views.get(tenantId);
    if (!view)
        return;
    view.setVisible(false);
}
function hideAllBrowserViews(win) {
    for (const view of views.values()) {
        view.setVisible(false);
    }
}
function registerBrowserIPC() {
    electron_1.ipcMain.handle('browser:navigate', (_event, tenantId, url) => {
        const view = views.get(tenantId);
        if (view) {
            // Add protocol if missing
            const fullUrl = url.match(/^https?:\/\//) ? url : `https://${url}`;
            view.webContents.loadURL(fullUrl);
        }
    });
    electron_1.ipcMain.handle('browser:back', (_event, tenantId) => {
        const view = views.get(tenantId);
        if (view?.webContents.canGoBack()) {
            view.webContents.goBack();
        }
    });
    electron_1.ipcMain.handle('browser:forward', (_event, tenantId) => {
        const view = views.get(tenantId);
        if (view?.webContents.canGoForward()) {
            view.webContents.goForward();
        }
    });
    electron_1.ipcMain.handle('browser:refresh', (_event, tenantId) => {
        const view = views.get(tenantId);
        if (view) {
            view.webContents.reload();
        }
    });
    electron_1.ipcMain.handle('browser:getUrl', (_event, tenantId) => {
        const view = views.get(tenantId);
        return view?.webContents.getURL() || '';
    });
    electron_1.ipcMain.handle('browser:getTitle', (_event, tenantId) => {
        const view = views.get(tenantId);
        return view?.webContents.getTitle() || '';
    });
    electron_1.ipcMain.handle('browser:show', (_event, tenantId, bounds) => {
        // We need the focused window
        const win = electron_1.BrowserWindow.getFocusedWindow();
        if (win) {
            showBrowserView(tenantId, win, bounds);
        }
    });
    electron_1.ipcMain.handle('browser:hide', (_event, tenantId) => {
        const win = electron_1.BrowserWindow.getFocusedWindow();
        if (win) {
            hideBrowserView(tenantId, win);
        }
    });
    electron_1.ipcMain.handle('browser:hideAll', () => {
        const win = electron_1.BrowserWindow.getFocusedWindow();
        if (win) {
            hideAllBrowserViews(win);
        }
    });
    electron_1.ipcMain.handle('browser:clearSession', (_event, tenantId) => {
        const sess = electron_1.session.fromPartition(`persist:${tenantId}`);
        return sess.clearStorageData();
    });
}
