/**
 * Type declarations for Electron IPC exposed via preload
 */

interface ElectronAPI {
    openFileDialog: () => Promise<string[]>;
    openFile: (path: string) => Promise<ArrayBuffer>;
    saveFile: (defaultName: string, buffer: ArrayBuffer) => Promise<boolean>;
    onToggleTerminal: (callback: () => void) => () => void;
    // Browser view management
    showBrowserView: (tenantId: string, type: 'notebooklm' | 'browser', url?: string) => Promise<void>;
    hideBrowserViews: () => Promise<void>;
    navigateBrowser: (tenantId: string, url: string) => Promise<void>;
    browserGoBack: (tenantId: string) => Promise<void>;
    browserGoForward: (tenantId: string) => Promise<void>;
    browserReload: (tenantId: string) => Promise<void>;
    getBrowserUrl: (tenantId: string) => Promise<string>;
    openExternal: (url: string) => Promise<void>;
}

declare global {
    interface Window {
        electronAPI?: ElectronAPI;
    }
}

export { };
