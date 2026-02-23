/**
 * Type declarations for Electron IPC exposed via preload
 */

interface EngagementInfo {
    client_name: string;
    framework: string;
    phase: string;
    tenant_id: string;
    engagement_path: string;
    has_client_context: boolean;
    file_count: number;
    bookmarks?: Array<{ name: string; url: string }>;
}

interface RecentFolder {
    path: string;
    client_name: string;
    framework: string;
    last_opened: string;
}

interface FileTreeNode {
    name: string;
    path: string;
    type: 'file' | 'directory';
    children?: FileTreeNode[];
}

interface ElectronAPI {
    openFileDialog: () => Promise<string[]>;
    openFile: (path: string) => Promise<ArrayBuffer>;
    saveFile: (defaultName: string, buffer: ArrayBuffer) => Promise<boolean>;
    openExternal: (url: string) => Promise<void>;
    openDirectoryDialog: () => Promise<string | null>;
    readEngagement: (folderPath: string) => Promise<EngagementInfo | null>;
    getRecents: () => Promise<RecentFolder[]>;
    saveRecent: (entry: RecentFolder) => Promise<RecentFolder[]>;
    readTextFile: (filePath: string) => Promise<string | null>;
    writeTextFile: (filePath: string, content: string) => Promise<boolean>;
    renameFile: (oldPath: string, newPath: string) => Promise<boolean>;
    scanEngagementFolder: (folderPath: string) => Promise<FileTreeNode[]>;

    // Browser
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
