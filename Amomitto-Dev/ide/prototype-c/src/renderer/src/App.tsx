import { useState, useEffect, useCallback } from 'react';
import { Panel, Group, Separator } from 'react-resizable-panels';
import { api, type Manifest } from './api';
import WorkspaceBar from './components/WorkspaceBar';
import WorkspacePicker from './components/WorkspacePicker';
import SkillsPanel from './components/SkillsPanel';
import IntegrationsPanel from './components/IntegrationsPanel';
import OutputsPanel from './components/OutputsPanel';
import DocumentCanvas from './components/DocumentCanvas';
import ChatPanel from './components/ChatPanel';
import ManifestBar from './components/ManifestBar';

// ─── Default Workspace ───────────────────────────────────────────────────────
interface Workspace {
    tenant_id: string;
    client_name: string;
    framework: string;
    phase: string;
    engagement_path: string;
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

    // Scan engagement folder on mount and workspace change
    useEffect(() => {
        if (workspace.engagement_path) {
            window.electronAPI?.scanEngagementFolder(workspace.engagement_path)
                .then(tree => setFolderTree(tree || []))
                .catch(() => setFolderTree([]));
        }
    }, [workspace.engagement_path]);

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

            // Update workspace
            setWorkspace({
                tenant_id: info.tenant_id,
                client_name: info.client_name,
                framework: info.framework,
                phase: info.phase,
                engagement_path: info.engagement_path,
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

            // Pin CLIENT_CONTEXT.md to context if it exists
            if (info.has_client_context) {
                try {
                    const contextPath = `${folderPath}/CLIENT_CONTEXT.md`;
                    await api.addDoc(contextPath);
                    refreshManifest();
                } catch {
                    // Context pinning failure is non-blocking
                }
            }

            // Clear context from previous workspace and refresh
            try {
                await api.clearContext();
                refreshManifest();
            } catch {
                // Non-blocking
            }

            // Re-pin client context after clearing
            if (info.has_client_context) {
                try {
                    await api.addDoc(`${folderPath}/CLIENT_CONTEXT.md`);
                    refreshManifest();
                } catch { /* non-blocking */ }
            }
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
            />

            {/* Main Content Area — Analyst view */}
            <div className="flex-1 p-2 pt-0 overflow-hidden">
                <Group orientation="horizontal" className="h-full">
                    {/* Left Sidebar — Skills + Outputs + Integrations */}
                    <Panel defaultSize="20%" minSize="16%" maxSize="35%">
                        <div className="flex flex-col gap-[1px] h-full overflow-hidden">
                            <SkillsPanel
                                manifest={manifest}
                                onRefresh={refreshManifest}
                                onSelectDoc={setSelectedDoc}
                                folderTree={folderTree}
                            />
                            <OutputsPanel
                                tenantId={workspace.tenant_id}
                                onOpenFile={setSelectedDoc}
                            />
                            <IntegrationsPanel />
                        </div>
                    </Panel>
                    <Separator className="resize-handle" />
                    {/* Document Canvas — center */}
                    <Panel defaultSize="52%" minSize="30%">
                        <DocumentCanvas
                            selectedDoc={selectedDoc}
                            onSelectDoc={setSelectedDoc}
                            manifest={manifest}
                            onRefresh={refreshManifest}
                            onSendMessage={(msg) => setPendingMessage(msg)}
                            clientName={workspace.client_name}
                        />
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
                        />
                    </Panel>
                </Group>
            </div>

            {/* Manifest Bar — 40px */}
            <ManifestBar
                manifest={manifest}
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
