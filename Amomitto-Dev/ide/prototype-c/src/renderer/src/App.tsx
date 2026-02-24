import { useState, useEffect, useCallback } from 'react';
import { Panel, Group, Separator } from 'react-resizable-panels';
import { api, type Manifest } from './api';
import WorkspaceBar from './components/WorkspaceBar';
import WorkspacePicker from './components/WorkspacePicker';
import SkillsPanel from './components/SkillsPanel';
import IntegrationsPanel from './components/IntegrationsPanel';

import DocumentCanvas from './components/DocumentCanvas';
import type { ChatReference } from './components/DocumentViewer';
import ChatPanel from './components/ChatPanel';
import ManifestBar from './components/ManifestBar';
import BrowserTab from './components/BrowserTab';

// ─── Default Workspace ───────────────────────────────────────────────────────
interface Workspace {
    tenant_id: string;
    client_name: string;
    framework: string;
    phase: string;
    engagement_path: string;
    bookmarks?: Array<{ name: string; url: string }>;
}

const DEFAULT_WORKSPACE: Workspace = {
    tenant_id: 'serval',
    client_name: 'Serval',
    framework: 'soc2',
    phase: 'type2_preparation',
    engagement_path: '/Users/andy_amomitto/Amomitto-Dev/Amomitto-Git/serval-engagement',
};

export default function App() {
    const [workspace, setWorkspace] = useState<Workspace>(DEFAULT_WORKSPACE);
    const [manifest, setManifest] = useState<Manifest | null>(null);
    const [backendLive, setBackendLive] = useState(false);
    const [selectedDoc, setSelectedDoc] = useState<string | null>(null);
    const [pendingMessage, setPendingMessage] = useState<string | null>(null);
    const [pickerOpen, setPickerOpen] = useState(false);
    const [folderTree, setFolderTree] = useState<any[]>([]);
    const [contextBanner, setContextBanner] = useState<string | null>(null);
    const [chatReference, setChatReference] = useState<ChatReference | null>(null);
    const [showBrowser, setShowBrowser] = useState(false);

    // Scan engagement folder on mount and workspace change
    useEffect(() => {
        if (workspace.engagement_path) {
            window.electronAPI?.scanEngagementFolder(workspace.engagement_path)
                .then(tree => setFolderTree(tree || []))
                .catch(() => setFolderTree([]));
        }
    }, [workspace.engagement_path]);

    // Listen for open-document events from chat file references
    useEffect(() => {
        const handler = (e: Event) => {
            const filename = (e as CustomEvent).detail?.filename;
            if (!filename || !workspace.engagement_path) return;

            // Recursively find matching file in folder tree
            const findPath = (nodes: any[], target: string): string | null => {
                for (const node of nodes) {
                    if (node.name === target && node.type === 'file') return node.path;
                    if (node.children) {
                        const found = findPath(node.children, target);
                        if (found) return found;
                    }
                }
                return null;
            };

            const fullPath = findPath(folderTree, filename);
            if (fullPath) {
                setSelectedDoc(fullPath);
            } else {
                // Fallback: construct path from engagement root
                setSelectedDoc(`${workspace.engagement_path}/${filename}`);
            }
        };

        window.addEventListener('open-document', handler);
        return () => window.removeEventListener('open-document', handler);
    }, [workspace.engagement_path, folderTree]);

    // Auto-generate CLIENT_CONTEXT.md on workspace change
    useEffect(() => {
        if (workspace.engagement_path && backendLive) {
            api.generateContext(workspace.tenant_id, workspace.engagement_path)
                .then(result => {
                    if (result.status === 'generated') {
                        setContextBanner(`CLIENT_CONTEXT.md generated from ${result.files_scanned} files — review and edit as needed.`);
                        // Pin to context
                        api.addDoc(result.path).then(() => refreshManifest()).catch(() => { });
                        // Auto-dismiss banner after 10s
                        setTimeout(() => setContextBanner(null), 10000);
                    } else if (result.status === 'exists') {
                        // Pin existing context
                        api.addDoc(result.path).then(() => refreshManifest()).catch(() => { });
                    }
                })
                .catch(() => { });
        }
    }, [workspace.engagement_path, workspace.tenant_id, backendLive]);

    // Independent health check — does NOT depend on manifest
    const checkHealth = useCallback(async () => {
        try {
            const h = await api.health();
            setBackendLive(h.status === 'healthy');
        } catch {
            setBackendLive(false);
        }
    }, []);

    const refreshManifest = useCallback(async () => {
        try {
            const m = await api.getManifest();
            setManifest(m);
        } catch {
            // Manifest failure should NOT set backend offline
        }
    }, []);

    // Poll health + manifest every 5s independently
    useEffect(() => {
        checkHealth();
        refreshManifest();
        const healthInterval = setInterval(checkHealth, 5000);
        const manifestInterval = setInterval(refreshManifest, 5000);
        return () => {
            clearInterval(healthInterval);
            clearInterval(manifestInterval);
        };
    }, [checkHealth, refreshManifest]);

    // ─── Workspace Folder Selection ──────────────────────────────────────

    const handleSelectFolder = useCallback(async (folderPath: string) => {
        try {
            const info = await window.electronAPI?.readEngagement(folderPath);
            if (!info) {
                console.error('Could not read engagement at', folderPath);
                return;
            }

            // Update workspace — this triggers folder scan + context generation useEffects
            setWorkspace({
                tenant_id: info.tenant_id,
                client_name: info.client_name,
                framework: info.framework,
                phase: info.phase,
                engagement_path: info.engagement_path,
                bookmarks: info.bookmarks,
            });

            // Clear current selections
            setSelectedDoc(null);
            setPendingMessage(null);

            // Save to recents
            await window.electronAPI?.saveRecent({
                path: folderPath,
                client_name: info.client_name,
                framework: info.framework,
                last_opened: new Date().toISOString(),
            });

            // Clear previous workspace context
            try {
                await api.clearContext();
                refreshManifest();
            } catch { /* Non-blocking */ }

        } catch (err) {
            console.error('Workspace switch failed:', err);
        }
    }, [refreshManifest]);

    return (
        <div className="flex flex-col h-screen w-screen overflow-hidden">
            {/* Workspace Bar — 48px */}
            <WorkspaceBar
                clientName={workspace.client_name}
                framework={workspace.framework}
                phase={workspace.phase}
                backendLive={backendLive}
                onNotebookLM={() => window.electronAPI?.openExternal('https://notebooklm.google.com')}
                onOpenWorkspacePicker={() => setPickerOpen(true)}
                onToggleBrowser={() => {
                    const next = !showBrowser;
                    setShowBrowser(next);
                    if (!next) window.electronAPI?.browserHideAll();
                }}
                showBrowser={showBrowser}
            />

            {/* Context generation banner */}
            {contextBanner && (
                <div className="mx-2 px-4 py-2 rounded-lg bg-accent/15 border border-accent/20 flex items-center justify-between shrink-0">
                    <div className="flex items-center gap-2">
                        <span className="text-[13px]">📋</span>
                        <span className="text-[12px] text-accent">{contextBanner}</span>
                    </div>
                    <button
                        onClick={() => setContextBanner(null)}
                        className="text-[11px] text-accent/60 hover:text-accent transition-colors"
                    >✕</button>
                </div>
            )}

            {/* Main Content Area — Analyst view */}
            <div className="flex-1 overflow-hidden">
                <Group orientation="horizontal" className="h-full">
                    {/* Left Sidebar — Skills + Outputs + Integrations */}
                    <Panel defaultSize="20%" minSize="16%" maxSize="35%">
                        <div className="flex flex-col h-full overflow-hidden">
                            <SkillsPanel
                                manifest={manifest}
                                onRefresh={refreshManifest}
                                onSelectDoc={setSelectedDoc}
                                folderTree={folderTree}
                                engagementPath={workspace.engagement_path}
                            />
                            <IntegrationsPanel />
                        </div>
                    </Panel>
                    <Separator className="resize-handle" />
                    {/* Center — Document Canvas or Browser */}
                    <Panel defaultSize="52%" minSize="30%">
                        {showBrowser ? (
                            <BrowserTab
                                tenantId={workspace.tenant_id}
                                bookmarks={workspace.bookmarks || []}
                            />
                        ) : (
                            <DocumentCanvas
                                selectedDoc={selectedDoc}
                                onSelectDoc={setSelectedDoc}
                                manifest={manifest}
                                onRefresh={refreshManifest}
                                onSendMessage={(msg) => setPendingMessage(msg)}
                                onChatReference={(ref) => setChatReference(ref)}
                                clientName={workspace.client_name}
                                framework={workspace.framework}
                                engagementPath={workspace.engagement_path}
                            />
                        )}
                    </Panel>
                    <Separator className="resize-handle" />
                    {/* Chat Panel — right */}
                    <Panel defaultSize="28%" minSize="22%" maxSize="45%">
                        <ChatPanel
                            tenantId={workspace.tenant_id}
                            manifest={manifest}
                            onRefresh={refreshManifest}
                            framework={workspace.framework}
                            clientName={workspace.client_name}
                            engagementPath={workspace.engagement_path}
                            pendingMessage={pendingMessage}
                            onPendingConsumed={() => setPendingMessage(null)}
                            chatReference={chatReference}
                            onChatReferenceConsumed={() => setChatReference(null)}
                            folderTree={folderTree}
                        />
                    </Panel>
                </Group>
            </div>

            {/* Manifest Bar — 40px */}
            <ManifestBar
                manifest={manifest}
                engagementPath={workspace.engagement_path}
                onClear={async () => {
                    await api.clearContext();
                    refreshManifest();
                }}
            />

            {/* Workspace Picker Modal */}
            <WorkspacePicker
                open={pickerOpen}
                onClose={() => setPickerOpen(false)}
                onSelectFolder={handleSelectFolder}
            />
        </div>
    );
}
