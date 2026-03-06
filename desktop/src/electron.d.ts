/**
 * Type declarations for Electron IPC exposed via preload
 */

interface ElectronAPI {
    browserNavigate: (tenantId: string, url: string) => Promise<void>;
    browserBack: (tenantId: string) => Promise<void>;
    browserForward: (tenantId: string) => Promise<void>;
    browserRefresh: (tenantId: string) => Promise<void>;
    browserGetUrl: (tenantId: string) => Promise<string>;
    browserGetTitle: (tenantId: string) => Promise<string>;
    browserShow: (tenantId: string, bounds: { x: number; y: number; width: number; height: number }) => Promise<void>;
    browserHide: (tenantId: string) => Promise<void>;
    browserHideAll: () => Promise<void>;
    browserClearSession: (tenantId: string) => Promise<void>;
    onToggleTerminal: (callback: () => void) => () => void;
}

declare global {
    interface Window {
        electronAPI?: ElectronAPI;
    }
}

export { };
