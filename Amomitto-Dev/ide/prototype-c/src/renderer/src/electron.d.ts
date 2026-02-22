/**
 * Type declarations for Electron IPC exposed via preload
 */

interface ElectronAPI {
    openFileDialog: () => Promise<string[]>;
    openFile: (path: string) => Promise<ArrayBuffer>;
    saveFile: (defaultName: string, buffer: ArrayBuffer) => Promise<boolean>;
    openExternal: (url: string) => Promise<void>;
    onToggleTerminal: (callback: () => void) => () => void;
}

declare global {
    interface Window {
        electronAPI?: ElectronAPI;
    }
}

export { };
