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

export default function App() {
    const [manifest, setManifest] = useState<Manifest | null>(null);
    const [backendLive, setBackendLive] = useState(false);
    const [selectedDoc, setSelectedDoc] = useState<string | null>(null);

    // Workspace config
    const workspace = {
        tenant_id: 'firmscribe',
        client_name: 'Firmscribe Inc',
        framework: 'soc2',
        phase: 'type2_preparation',
    };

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
            <div className="flex-1 flex flex-col p-2 pt-0 overflow-hidden">
                <Group orientation="horizontal" className="h-full">
                    {/* Left Sidebar — Skills + Outputs + Integrations */}
                    <Panel id="left" defaultSize={18} minSize={15} maxSize={35}>
                        <div className="left-panel flex flex-col gap-[1px] h-full overflow-hidden">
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
                    <Panel id="center" defaultSize={55} minSize={30}>
                        <DocumentCanvas
                            selectedDoc={selectedDoc}
                            onSelectDoc={setSelectedDoc}
                            manifest={manifest}
                            onRefresh={refreshManifest}
                        />
                    </Panel>
                    <Separator className="resize-handle" />
                    {/* Chat Panel — right */}
                    <Panel id="right" defaultSize={27} minSize={20} maxSize={45}>
                        <ChatPanel
                            tenantId={workspace.tenant_id}
                            manifest={manifest}
                            onRefresh={refreshManifest}
                            framework={workspace.framework}
                            clientName={workspace.client_name}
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
