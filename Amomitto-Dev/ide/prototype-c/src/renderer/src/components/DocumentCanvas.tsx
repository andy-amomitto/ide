import { useState, useEffect } from 'react';
import { api, type Manifest } from '../api';
import DocumentViewer, { type ChatReference } from './DocumentViewer';
import PolicyPicker from './PolicyPicker';

interface Props {
    selectedDoc: string | null;
    onSelectDoc: (doc: string | null) => void;
    manifest: Manifest | null;
    onRefresh: () => void;
    onSendMessage?: (msg: string) => void;
    onChatReference?: (ref: ChatReference) => void;
    clientName?: string;
}

export default function DocumentCanvas({ selectedDoc, onSelectDoc, manifest, onRefresh, onSendMessage, onChatReference, clientName = 'Serval' }: Props) {
    const [skills, setSkills] = useState<{ id: string; name: string; token_count: number }[]>([]);
    const [policyPickerOpen, setPolicyPickerOpen] = useState(false);

    useEffect(() => {
        api.getSkills().then(res => setSkills(res.skills)).catch(() => { });
    }, []);

    const quickActions = [
        {
            label: 'Load Evidence Skill',
            icon: '📋',
            action: async () => {
                const evidence = skills.find(s => s.id.includes('evidence'));
                if (evidence) {
                    await api.loadSkill(evidence.id);
                    onRefresh();
                    onSendMessage?.(`✅ SOC 2 Evidence skill loaded (${evidence.name}). Ready for evidence review, gap analysis, or compliance checks. What would you like to do?`);
                }
            },
        },
        {
            label: 'Start Gap Assessment',
            icon: '🔍',
            action: async () => {
                // Load both evidence and policy skills
                const evidence = skills.find(s => s.id.includes('evidence'));
                const policy = skills.find(s => s.id.includes('policy'));
                if (evidence) await api.loadSkill(evidence.id);
                if (policy) await api.loadSkill(policy.id);
                onRefresh();
                const today = new Date().toISOString().split('T')[0];
                onSendMessage?.(`Analyze the loaded documents and produce a SOC 2 gap analysis report for ${clientName}. Structure by Trust Services Category, show covered controls, gaps, and remediation priority. Save as gap-analysis-${today}.md`);
            },
        },
        {
            label: 'Draft Policy',
            icon: '📝',
            action: async () => {
                setPolicyPickerOpen(true);
            },
        },
    ];

    const handlePolicySelect = async (policyType: string) => {
        const policy = skills.find(s => s.id.includes('policy'));
        if (policy) {
            await api.loadSkill(policy.id);
            onRefresh();
        }
        const labels: Record<string, string> = {
            'access-control': 'Access Control',
            'information-security': 'Information Security',
            'acceptable-use': 'Acceptable Use',
            'vendor-management': 'Vendor Management',
        };
        const label = labels[policyType] || policyType;
        onSendMessage?.(`Draft a comprehensive ${label} Policy for ${clientName} aligned to SOC 2 requirements. Include scope, policy statements with control references (CC6.x, CC7.x as appropriate), roles and responsibilities, enforcement, and review schedule. Save as ${policyType}-policy.md`);
    };

    // Dashboard — shown when no document is selected
    if (!selectedDoc) {
        const skillsLoaded = manifest?.skills_loaded?.length || 0;
        const docsInScope = manifest?.docs_in_scope?.length || 0;
        const tokenUsage = manifest ? Math.round((manifest.token_count / manifest.token_limit) * 100) : 0;
        const confidence = manifest ? Math.round(manifest.confidence * 100) : 0;

        return (
            <div className="glass-panel flex-1 flex flex-col overflow-hidden h-full">
                <div className="flex-1 overflow-y-auto px-8 py-8">
                    {/* Header */}
                    <div className="flex items-center gap-3 mb-8">
                        <svg width="36" height="36" viewBox="0 0 100 100" fill="none" className="opacity-50">
                            <path d="M50 10 L85 30 L85 70 L50 90 L15 70 L15 30 Z" stroke="currentColor" strokeWidth="3" fill="none" opacity="0.6" />
                            <path d="M50 25 L72 38 L72 62 L50 75 L28 62 L28 38 Z" stroke="currentColor" strokeWidth="2" fill="none" opacity="0.4" />
                            <circle cx="50" cy="50" r="8" fill="currentColor" opacity="0.3" />
                        </svg>
                        <div>
                            <h1 className="text-[18px] font-semibold text-white tracking-tight">
                                Analyst Workspace
                            </h1>
                            <p className="text-[12px] text-text-secondary mt-0.5">
                                SOC 2 Type II · {clientName}
                            </p>
                        </div>
                    </div>

                    {/* Status Cards */}
                    <div className="grid grid-cols-3 gap-3 mb-6">
                        <div className="glass-card px-4 py-3">
                            <div className="text-[10px] text-text-tertiary uppercase tracking-wider mb-1">
                                Confidence
                            </div>
                            <div className="text-[24px] font-semibold text-white leading-none">
                                {confidence}<span className="text-[14px] text-text-secondary">%</span>
                            </div>
                            <div className="mt-2 h-1 rounded-full bg-white/[0.06] overflow-hidden">
                                <div
                                    className="h-full rounded-full transition-all duration-500"
                                    style={{
                                        width: `${confidence}%`,
                                        background: confidence > 70 ? '#4ec9b0' : confidence > 40 ? '#dcdcaa' : '#f44747',
                                    }}
                                />
                            </div>
                        </div>
                        <div className="glass-card px-4 py-3">
                            <div className="text-[10px] text-text-tertiary uppercase tracking-wider mb-1">
                                Skills Loaded
                            </div>
                            <div className="text-[24px] font-semibold text-white leading-none">
                                {skillsLoaded}
                            </div>
                            <div className="text-[11px] text-text-tertiary mt-1">
                                {docsInScope} doc{docsInScope !== 1 ? 's' : ''} in scope
                            </div>
                        </div>
                        <div className="glass-card px-4 py-3">
                            <div className="text-[10px] text-text-tertiary uppercase tracking-wider mb-1">
                                Token Budget
                            </div>
                            <div className="text-[24px] font-semibold text-white leading-none">
                                {tokenUsage}<span className="text-[14px] text-text-secondary">%</span>
                            </div>
                            <div className="mt-2 h-1 rounded-full bg-white/[0.06] overflow-hidden">
                                <div
                                    className="h-full rounded-full bg-accent transition-all duration-500"
                                    style={{ width: `${tokenUsage}%` }}
                                />
                            </div>
                        </div>
                    </div>

                    {/* Quick Actions */}
                    <div className="mb-6">
                        <h2 className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider mb-3">
                            Quick Actions
                        </h2>
                        <div className="grid grid-cols-3 gap-3">
                            {quickActions.map(qa => (
                                <button
                                    key={qa.label}
                                    onClick={qa.action}
                                    className="glass-card px-4 py-4 text-left hover:bg-white/[0.08] transition-all cursor-pointer group"
                                >
                                    <div className="text-[20px] mb-2">{qa.icon}</div>
                                    <div className="text-[12px] font-medium text-text-primary group-hover:text-white transition-colors">
                                        {qa.label}
                                    </div>
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Framework info */}
                    <div className="glass-card px-4 py-3">
                        <div className="flex items-center justify-between">
                            <div>
                                <div className="text-[10px] text-text-tertiary uppercase tracking-wider mb-1">
                                    Active Framework
                                </div>
                                <div className="text-[13px] font-medium text-white">
                                    SOC 2 — Type II Preparation
                                </div>
                            </div>
                            <span className="pill-badge pill-badge-green text-[10px]">
                                Active
                            </span>
                        </div>
                    </div>
                </div>
                <PolicyPicker
                    open={policyPickerOpen}
                    onClose={() => setPolicyPickerOpen(false)}
                    onSelect={handlePolicySelect}
                />
            </div>
        );
    }

    // Document view — DocumentViewer with tab bar
    return (
        <div className="glass-panel flex-1 flex flex-col overflow-hidden h-full">
            <DocumentViewer selectedDoc={selectedDoc} onSelectDoc={onSelectDoc} onChatReference={onChatReference} />
        </div>
    );
}
