import { useState, useEffect, useCallback } from 'react';
import { Panel, Group, Separator } from 'react-resizable-panels';
import { api, type Manifest } from './api';
import { type SessionCost, emptySessionCost, accumulateCost } from './costCalculator';
import { initAnalytics, trackAppOpened, trackEngagementSwitched, trackPanelOpened } from './analytics';
import WorkspaceBar from './components/WorkspaceBar';
import WorkspacePicker from './components/WorkspacePicker';
import SkillsPanel from './components/SkillsPanel';
import IntegrationPanel from './components/IntegrationPanel';

import DocumentCanvas from './components/DocumentCanvas';
import type { ChatReference } from './components/DocumentViewer';
import ChatPanel from './components/ChatPanel';
import ManifestBar from './components/ManifestBar';
import BrowserTab from './components/BrowserTab';
import EngagementRail from './components/EngagementRail';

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
    const [browserUrl, setBrowserUrl] = useState<string | undefined>(undefined);
    const [engagements, setEngagements] = useState<any[]>([]);
    const [integrationConfigs, setIntegrationConfigs] = useState<any[]>([]);
    const [integrationManifest, setIntegrationManifest] = useState<any>(null);
    const [integrationPanelOpen, setIntegrationPanelOpen] = useState(false);
    const [sessionCost, setSessionCost] = useState<SessionCost>(emptySessionCost());
    const [monthlyCost, setMonthlyCost] = useState<{ totalCost: number; callCount: number; totalInputTokens: number; totalOutputTokens: number; byModel: Record<string, { cost: number; calls: number }> } | null>(null);

    // Load monthly cost on mount + init analytics
    useEffect(() => {
        api.getUsage().then(u => setMonthlyCost(u)).catch(() => { });
        initAnalytics();
        trackAppOpened('0.1.0');
    }, []);

    const handleCostUpdate = useCallback((model: string, inputTokens: number, outputTokens: number, costUsd: number) => {
        console.log('[COST-DEBUG] handleCostUpdate called:', { model, inputTokens, outputTokens, costUsd });
        setSessionCost(prev => accumulateCost(prev, model, inputTokens, outputTokens, costUsd));
        // Persist to backend
        api.recordUsage(model, inputTokens, outputTokens, costUsd).then(() => {
            api.getUsage().then(u => setMonthlyCost(u)).catch(() => { });
        }).catch((err) => { console.error('[COST-DEBUG] recordUsage error:', err); });
    }, []);

    // Discover engagement repos on mount and periodically (catches new repos mid-session)
    const refreshEngagements = useCallback(async () => {
        try {
            const list = await window.electronAPI?.discoverEngagements(workspace.engagement_path);
            if (list) setEngagements(list);
        } catch { /* non-blocking */ }
    }, [workspace.engagement_path]);

    useEffect(() => {
        refreshEngagements();
        const interval = setInterval(refreshEngagements, 30000);
        return () => clearInterval(interval);
    }, [refreshEngagements]);

    // Detect integrations and sync on workspace load
    useEffect(() => {
        async function detectAndSync() {
            if (!workspace.engagement_path) return;
            try {
                const configs = await window.electronAPI?.integrationsDetect(workspace.engagement_path);
                if (configs) setIntegrationConfigs(configs);
                // Read existing manifest first for immediate UI
                const manifest = await window.electronAPI?.integrationsReadManifest(workspace.engagement_path);
                if (manifest) setIntegrationManifest(manifest);
                // Background sync — don't block UI
                window.electronAPI?.integrationsSyncAll(workspace.engagement_path).then(async () => {
                    const updated = await window.electronAPI?.integrationsReadManifest(workspace.engagement_path);
                    if (updated) setIntegrationManifest(updated);
                }).catch(() => { });
            } catch { /* non-blocking */ }
        }
        detectAndSync();
    }, [workspace.engagement_path]);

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
        // Also rescan the folder tree so file moves/renames/creates show up
        if (workspace.engagement_path) {
            window.electronAPI?.scanEngagementFolder(workspace.engagement_path)
                .then(tree => setFolderTree(tree || []))
                .catch(() => { });
        }
    }, [workspace.engagement_path]);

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

            // Analytics: engagement switched (hashed ID only)
            trackEngagementSwitched(info.engagement_path);

        } catch (err) {
            console.error('Workspace switch failed:', err);
        }
    }, [refreshManifest]);

    return (
        <div className="flex h-screen w-screen overflow-hidden">
            {/* Engagement Rail — 60px far left */}
            <EngagementRail
                engagements={engagements}
                activePath={workspace.engagement_path}
                onSwitch={handleSelectFolder}
                onOpenPicker={() => setPickerOpen(true)}
            />

            {/* Main content area */}
            <div className="flex flex-col flex-1 overflow-hidden">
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
                            </div>
                        </Panel>
                        <Separator className="resize-handle" />
                        {/* Center — Document Canvas or Browser */}
                        <Panel defaultSize="52%" minSize="30%">
                            {showBrowser ? (
                                <BrowserTab
                                    tenantId={workspace.tenant_id}
                                    bookmarks={workspace.bookmarks || []}
                                    initialUrl={browserUrl}
                                />
                            ) : (
                                <DocumentCanvas
                                    selectedDoc={selectedDoc}
                                    onSelectDoc={setSelectedDoc}
                                    manifest={manifest}
                                    onRefresh={refreshManifest}
                                    onSendMessage={(msg) => setPendingMessage(msg)}
                                    onChatReference={(ref) => setChatReference(ref)}
                                    onOpenInBrowser={(url) => {
                                        setBrowserUrl(url);
                                        setShowBrowser(true);
                                    }}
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
                                onCostUpdate={handleCostUpdate}
                            />
                        </Panel>
                    </Group>
                </div>

                {/* Manifest Bar — 40px */}
                <ManifestBar
                    manifest={manifest}
                    engagementPath={workspace.engagement_path}
                    sessionCost={sessionCost}
                    monthlyCost={monthlyCost}
                    onClear={async () => {
                        await api.clearContext();
                        refreshManifest();
                    }}
                    onOpenIntegrationPanel={() => { setIntegrationPanelOpen(true); trackPanelOpened('integrations'); }}
                />

                {/* Workspace Picker Modal */}
                <WorkspacePicker
                    open={pickerOpen}
                    onClose={() => setPickerOpen(false)}
                    onSelectFolder={handleSelectFolder}
                />

                {/* Integration Panel Slide-out */}
                <IntegrationPanel
                    open={integrationPanelOpen}
                    onClose={() => setIntegrationPanelOpen(false)}
                    engagementPath={workspace.engagement_path}
                    clientName={workspace.client_name}
                    integrationConfigs={integrationConfigs}
                />
            </div>{/* end main content */}
        </div>
    );
}
