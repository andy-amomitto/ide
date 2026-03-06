import { useState, useEffect } from 'react';
import { api, type Manifest } from '../api';
import { trackDocumentViewed, trackSkillManuallyLoaded } from '../analytics';
import DocumentViewer, { type ChatReference } from './DocumentViewer';
import PolicyPicker from './PolicyPicker';
import AnalystDashboard from './AnalystDashboard';

interface Props {
    selectedDoc: string | null;
    onSelectDoc: (doc: string | null) => void;
    manifest: Manifest | null;
    onRefresh: () => void;
    onSendMessage?: (msg: string) => void;
    onChatReference?: (ref: ChatReference) => void;
    onOpenInBrowser?: (url: string) => void;
    clientName?: string;
    framework?: string;
    engagementPath?: string;
}

export default function DocumentCanvas({ selectedDoc, onSelectDoc, manifest, onRefresh, onSendMessage, onChatReference, onOpenInBrowser, clientName = 'Serval', framework = 'soc2', engagementPath }: Props) {
    const [policyPickerOpen, setPolicyPickerOpen] = useState(false);

    // Track document view (extension only — no file path)
    // Must be called before any conditional returns (Rules of Hooks)
    useEffect(() => {
        if (selectedDoc && engagementPath) {
            const ext = selectedDoc.split('.').pop() || 'unknown';
            trackDocumentViewed(ext, engagementPath);
        }
    }, [selectedDoc, engagementPath]);

    const handlePolicySelect = async (policyType: string) => {
        const skills = await api.getSkills().then(r => r.skills).catch(() => []);
        const policy = skills.find((s: any) => s.id.includes('policy'));
        if (policy) {
            await api.loadSkill(policy.id);
            onRefresh();
            if (engagementPath) trackSkillManuallyLoaded(policy.id, engagementPath);
        }
        const labels: Record<string, string> = {
            'access-control': 'Access Control',
            'information-security': 'Information Security',
            'acceptable-use': 'Acceptable Use',
            'vendor-management': 'Vendor Management',
        };
        const label = labels[policyType] || policyType;
        onSendMessage?.(`Draft a comprehensive ${label} Policy for ${clientName} aligned to ${framework.toUpperCase()} requirements. Include scope, policy statements with control references, roles and responsibilities, enforcement, and review schedule. Save as ${policyType}-policy.md`);
    };

    // Dashboard — shown when no document is selected
    if (!selectedDoc) {
        return (
            <>
                <AnalystDashboard
                    manifest={manifest}
                    onRefresh={onRefresh}
                    onSendMessage={onSendMessage}
                    onSelectDoc={(doc) => onSelectDoc(doc)}
                    onOpenInBrowser={onOpenInBrowser}
                    clientName={clientName}
                    framework={framework}
                    engagementPath={engagementPath}
                />
                <PolicyPicker
                    open={policyPickerOpen}
                    onClose={() => setPolicyPickerOpen(false)}
                    onSelect={handlePolicySelect}
                />
            </>
        );
    }

    // Document view — DocumentViewer with tab bar
    return (
        <div className="glass-panel flex-1 flex flex-col overflow-hidden h-full">
            <DocumentViewer selectedDoc={selectedDoc} onSelectDoc={onSelectDoc} onChatReference={onChatReference} />
        </div>
    );
}
