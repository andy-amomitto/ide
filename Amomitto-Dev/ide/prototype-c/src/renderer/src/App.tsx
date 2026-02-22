import { useState, useEffect, useCallback } from 'react';
import { Panel, Group, Separator } from 'react-resizable-panels';
import { api, type Manifest } from './api';
import WorkspaceBar from './components/WorkspaceBar';
import SkillsPanel from './components/SkillsPanel';
import IntegrationsPanel from './components/IntegrationsPanel';
import OutputsPanel from './components/OutputsPanel';
import DocumentCanvas from './components/DocumentCanvas';
import ChatPanel from './components/ChatPanel';
import ManifestBar from './components/ManifestBar';

// ─── Workspace Config ────────────────────────────────────────────────────────
const workspace = {
    tenant_id: 'serval',
    client_name: 'Serval',
    framework: 'soc2',
    phase: 'type2_preparation',
    engagement_path: '/Users/andy_amomitto/Amomitto-Dev/Amomitto-Git/serval-engagement',
};

export default function App() {
    const [manifest, setManifest] = useState<Manifest | null>(null);
    const [backendLive, setBackendLive] = useState(false);
    const [selectedDoc, setSelectedDoc] = useState<string | null>(null);
    const [pendingMessage, setPendingMessage] = useState<string | null>(null);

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

    return (
        <div className="flex flex-col h-screen w-screen overflow-hidden">
            {/* Workspace Bar — 48px */}
            <WorkspaceBar
                clientName={workspace.client_name}
                framework={workspace.framework}
                phase={workspace.phase}
                backendLive={backendLive}
                onNotebookLM={() => window.electronAPI?.openExternal('https://notebooklm.google.com')}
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
        </div>
    );
}
