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
    priorities?: string[];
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

type IntegrationId = 'amomitto_jira' | 'client_jira' | 'client_linear' | 'vanta'
type SyncStatus = 'ok' | 'error' | 'not_configured' | 'syncing' | 'stale'

interface IntegrationConfig {
    id: IntegrationId;
    label: string;
    configured: boolean;
    detectedKeys: string[];
}

interface SyncResult {
    integration_id: IntegrationId;
    success: boolean;
    error?: string;
    pulled_at?: string;
}

interface SyncManifest {
    last_sync: Record<IntegrationId, string | null>;
    status: Record<IntegrationId, SyncStatus>;
    sync_interval_hours: number;
}

interface JiraWriteResult {
    success: boolean;
    key?: string;
    error?: string;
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
    moveFile: (sourcePath: string, destDir: string) => Promise<boolean>;
    showInFinder: (filePath: string) => Promise<void>;
    trashItem: (filePath: string) => Promise<boolean>;
    copyFilesToDir: (filePaths: string[], destDir: string) => Promise<{ success: boolean; copied?: string[]; error?: string }>;
    getPathForFile: (file: File) => string;
    scanEngagementFolder: (folderPath: string) => Promise<FileTreeNode[]>;
    discoverEngagements: (currentPath?: string) => Promise<EngagementInfo[]>;

    // Integrations
    integrationsDetect: (engagementPath?: string) => Promise<IntegrationConfig[]>;
    integrationsSyncAll: (engagementPath: string) => Promise<SyncResult[]>;
    integrationsSyncOne: (engagementPath: string, integrationId: string) => Promise<SyncResult>;
    integrationsReadCache: (engagementPath: string, integrationId: string) => Promise<any>;
    integrationsReadManifest: (engagementPath: string) => Promise<SyncManifest>;
    integrationsWriteJira: (engagementPath: string, operation: string, payload: any) => Promise<JiraWriteResult>;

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
