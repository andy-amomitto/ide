import { useState, useEffect, useCallback } from 'react';
import { api, type Manifest } from './api';
import WorkspaceBar, { type WorkspaceTab } from './components/WorkspaceBar';
import SkillsPanel from './components/SkillsPanel';
import DocumentCanvas from './components/DocumentCanvas';
import ChatPanel from './components/ChatPanel';
import ManifestBar from './components/ManifestBar';
import BrowserTab from './components/BrowserTab';

export default function App() {
    const [manifest, setManifest] = useState<Manifest | null>(null);
    const [backendLive, setBackendLive] = useState(false);
    const [selectedDoc, setSelectedDoc] = useState<string | null>(null);
    const [activeTab, setActiveTab] = useState<WorkspaceTab>('analyst');

    // Workspace config
    const workspace = {
        tenant_id: 'firmscribe',
        client_name: 'Firmscribe Inc',
        framework: 'soc2',
        phase: 'type2_preparation',
        bookmarks: [
            { name: 'Vanta', url: 'https://app.vanta.com' },
            { name: 'AWS Console', url: 'https://console.aws.amazon.com' },
            { name: 'Google Admin', url: 'https://admin.google.com' },
        ],
    };

    const refreshManifest = useCallback(async () => {
        try {
            const m = await api.getManifest();
            setManifest(m);
            setBackendLive(true);
        } catch {
            setBackendLive(false);
        }
    }, []);

    // Poll manifest every 5s
    useEffect(() => {
        refreshManifest();
        const interval = setInterval(refreshManifest, 5000);
        return () => clearInterval(interval);
    }, [refreshManifest]);

    // Hide browser view when switching away from browser tab
    useEffect(() => {
        if (activeTab !== 'browser' && window.electronAPI) {
            window.electronAPI.browserHideAll();
        }
    }, [activeTab]);

    return (
        <div className="flex flex-col h-screen w-screen overflow-hidden">
            {/* Workspace Bar — 48px */}
            <WorkspaceBar
                clientName={workspace.client_name}
                framework={workspace.framework}
                phase={workspace.phase}
                backendLive={backendLive}
                activeTab={activeTab}
                onTabChange={setActiveTab}
            />

            {/* Main Content Area */}
            <div className="flex flex-1 gap-[1px] p-2 pt-0 overflow-hidden">
                {/* Skills Panel — always visible, 240px fixed */}
                <SkillsPanel
                    manifest={manifest}
                    onRefresh={refreshManifest}
                />

                {/* Tab content */}
                {activeTab === 'analyst' && (
                    <>
                        <DocumentCanvas
                            selectedDoc={selectedDoc}
                            onSelectDoc={setSelectedDoc}
                        />
                        <ChatPanel
                            tenantId={workspace.tenant_id}
                            manifest={manifest}
                            onRefresh={refreshManifest}
                        />
                    </>
                )}

                {activeTab === 'research' && (
                    <>
                        <DocumentCanvas
                            selectedDoc={selectedDoc}
                            onSelectDoc={setSelectedDoc}
                        />
                        <ChatPanel
                            tenantId={workspace.tenant_id}
                            manifest={manifest}
                            onRefresh={refreshManifest}
                        />
                    </>
                )}

                {activeTab === 'browser' && (
                    <BrowserTab
                        tenantId={workspace.tenant_id}
                        bookmarks={workspace.bookmarks}
                    />
                )}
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
