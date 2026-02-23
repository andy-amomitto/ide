/**
 * AnalystDashboard — Main center pane when no document is open
 * 
 * Live compliance analyst dashboard with:
 *   - Status cards (Confidence, Skills, Tokens)
 *   - Vanta failing tests
 *   - Jira open tickets
 *   - Recent file changes
 *   - Dynamic Quick Actions from loaded skills
 */

import { useState, useEffect, useMemo } from 'react';
import { api, type Manifest } from '../api';

// ─── Types ──────────────────────────────────────────────────────────────────

interface VantaTest {
    id: string;
    title: string;
    status: 'failing' | 'disabled' | 'error';
    domain: string;
    description?: string;
    remediation?: string;
    severity: 'critical' | 'high' | 'medium' | 'low';
    lastChecked?: string;
}

interface JiraTicket {
    key: string;
    summary: string;
    status: string;
    priority: 'Highest' | 'High' | 'Medium' | 'Low' | 'Lowest';
    assignee?: string;
    updated: string;
    url: string;
}

interface RecentFile {
    name: string;
    path: string;
    modified: string;
    size: number;
}

interface Props {
    manifest: Manifest | null;
    onRefresh: () => void;
    onSendMessage?: (msg: string) => void;
    onSelectDoc: (doc: string) => void;
    clientName: string;
    framework: string;
    engagementPath?: string;
}

// ─── Stubbed Data (replaced by API calls when keys are configured) ──────────

const STUB_VANTA_TESTS: VantaTest[] = [
    { id: 'v1', title: 'Access Reviews Configured', status: 'failing', domain: 'Access Control', severity: 'high', description: 'Quarterly access reviews not configured for production systems', remediation: 'Enable access review workflow in Vanta for all production system groups' },
    { id: 'v2', title: 'MFA on All Accounts', status: 'failing', domain: 'Access Control', severity: 'critical', description: '2 accounts without MFA enabled', remediation: 'Enforce MFA for users: ops-deploy@, legacy-api@' },
    { id: 'v3', title: 'Vulnerability Scanning', status: 'failing', domain: 'Risk Management', severity: 'high', description: 'No vulnerability scanning tool connected', remediation: 'Connect Snyk, Dependabot, or similar scanner to Vanta' },
    { id: 'v4', title: 'Security Awareness Training', status: 'failing', domain: 'People', severity: 'medium', description: '3 employees have not completed annual security training', remediation: 'Send training reminders to outstanding employees' },
    { id: 'v5', title: 'Encryption at Rest', status: 'failing', domain: 'Encryption', severity: 'high', description: 'S3 bucket "legacy-exports" not encrypted', remediation: 'Enable SSE-S3 or SSE-KMS on the legacy-exports bucket' },
    { id: 'v6', title: 'Incident Response Plan', status: 'failing', domain: 'Incident Response', severity: 'medium', description: 'IR plan not uploaded or last reviewed >12 months ago', remediation: 'Upload current IR plan document to Vanta' },
];

const STUB_JIRA_TICKETS: JiraTicket[] = [
    { key: 'AMO-156', summary: 'Complete access control policy for SOC 2', status: 'In Progress', priority: 'High', assignee: 'Andy', updated: '2h ago', url: '#' },
    { key: 'AMO-153', summary: 'Upload MFA evidence screenshots', status: 'To Do', priority: 'Highest', assignee: 'Andy', updated: '4h ago', url: '#' },
    { key: 'AMO-149', summary: 'Vendor risk assessment — AWS', status: 'In Progress', priority: 'Medium', updated: '1d ago', url: '#' },
    { key: 'AMO-147', summary: 'Draft incident response runbook', status: 'To Do', priority: 'High', assignee: 'Andy', updated: '2d ago', url: '#' },
    { key: 'AMO-142', summary: 'Configure vulnerability scanning pipeline', status: 'To Do', priority: 'Medium', updated: '3d ago', url: '#' },
];

// ─── Severity Badges ────────────────────────────────────────────────────────

const SEVERITY_COLORS: Record<string, string> = {
    critical: 'bg-red-500/20 text-red-400 border-red-500/30',
    high: 'bg-orange-500/15 text-orange-400 border-orange-500/25',
    medium: 'bg-yellow-500/15 text-yellow-400 border-yellow-500/25',
    low: 'bg-blue-500/15 text-blue-400 border-blue-500/25',
};

const PRIORITY_COLORS: Record<string, string> = {
    Highest: 'text-red-400',
    High: 'text-orange-400',
    Medium: 'text-yellow-400',
    Low: 'text-blue-400',
    Lowest: 'text-text-tertiary',
};

const PRIORITY_ICONS: Record<string, string> = {
    Highest: '⬆️',
    High: '↑',
    Medium: '→',
    Low: '↓',
    Lowest: '⬇️',
};

// ─── Component ──────────────────────────────────────────────────────────────

export default function AnalystDashboard({ manifest, onRefresh, onSendMessage, onSelectDoc, clientName, framework, engagementPath }: Props) {
    const [vantaTests, setVantaTests] = useState<VantaTest[]>(STUB_VANTA_TESTS);
    const [jiraTickets, setJiraTickets] = useState<JiraTicket[]>(STUB_JIRA_TICKETS);
    const [recentFiles, setRecentFiles] = useState<RecentFile[]>([]);
    const [expandedTest, setExpandedTest] = useState<string | null>(null);
    const [skills, setSkills] = useState<{ id: string; name: string; description: string }[]>([]);

    // Load skills for dynamic quick actions
    useEffect(() => {
        api.getSkills().then(res => setSkills(res.skills)).catch(() => { });
    }, []);

    // Try loading real integrations (falls back to stubs)
    useEffect(() => {
        if (!engagementPath) return;
        // Try Vanta
        fetch(`http://localhost:3000/integrations/vanta/tests?engagement_path=${encodeURIComponent(engagementPath)}`)
            .then(r => r.ok ? r.json() : null)
            .then(data => { if (data?.tests) setVantaTests(data.tests); })
            .catch(() => { /* keep stubs */ });
        // Try Jira
        fetch(`http://localhost:3000/integrations/jira/tickets?engagement_path=${encodeURIComponent(engagementPath)}`)
            .then(r => r.ok ? r.json() : null)
            .then(data => { if (data?.tickets) setJiraTickets(data.tickets); })
            .catch(() => { /* keep stubs */ });
    }, [engagementPath]);

    // Scan recent files from engagement folder
    useEffect(() => {
        if (!engagementPath) return;
        window.electronAPI?.scanEngagementFolder(engagementPath)
            .then((tree: any[]) => {
                // Flatten tree and sort by modification time
                const files: RecentFile[] = [];
                const flatten = (nodes: any[]) => {
                    for (const node of nodes) {
                        if (node.type === 'file' && node.modified) {
                            files.push({ name: node.name, path: node.path, modified: node.modified, size: node.size || 0 });
                        }
                        if (node.children) flatten(node.children);
                    }
                };
                flatten(tree);
                files.sort((a, b) => new Date(b.modified).getTime() - new Date(a.modified).getTime());
                setRecentFiles(files.slice(0, 8));
            })
            .catch(() => { });
    }, [engagementPath]);

    // Build dynamic quick actions from skills
    const quickActions = useMemo(() => {
        const actions: Array<{ label: string; icon: string; description: string; action: () => void }> = [];

        // Find skills and create contextual actions
        const gapSkill = skills.find(s => s.id.includes('gap') || s.name.toLowerCase().includes('gap'));
        const policySkill = skills.find(s => s.id.includes('policy') || s.name.toLowerCase().includes('policy'));
        const evidenceSkill = skills.find(s => s.id.includes('evidence') || s.name.toLowerCase().includes('evidence'));
        const reconcileSkill = skills.find(s => s.id.includes('reconcile') || s.name.toLowerCase().includes('reconcile'));

        if (gapSkill) {
            actions.push({
                label: 'Gap Assessment',
                icon: '🔍',
                description: 'Assess controls against framework',
                action: async () => {
                    await api.loadSkill(gapSkill.id);
                    onRefresh();
                    const today = new Date().toISOString().split('T')[0];
                    onSendMessage?.(`Run a ${framework.toUpperCase()} gap assessment for ${clientName}. Read the engagement files, identify covered and uncovered controls, and save as gap-analysis-${today}.md`);
                },
            });
        }

        if (policySkill) {
            actions.push({
                label: 'Draft Policy',
                icon: '📝',
                description: 'Generate compliance policy',
                action: async () => {
                    await api.loadSkill(policySkill.id);
                    onRefresh();
                    onSendMessage?.(`What policy should I draft for ${clientName}? I have templates for: Access Control, Information Security, Acceptable Use, Vendor Management, Incident Response, Change Management, Data Classification.`);
                },
            });
        }

        if (evidenceSkill) {
            actions.push({
                label: 'Evidence Review',
                icon: '📋',
                description: 'Review uploaded evidence',
                action: async () => {
                    await api.loadSkill(evidenceSkill.id);
                    onRefresh();
                    onSendMessage?.(`Review the evidence in the engagement folder for ${clientName}. List what's present, identify gaps, and suggest what additional evidence is needed for ${framework.toUpperCase()} compliance.`);
                },
            });
        }

        if (reconcileSkill) {
            actions.push({
                label: 'Reconcile SOW',
                icon: '⚖️',
                description: 'Compare deliverables to SOW',
                action: async () => {
                    await api.loadSkill(reconcileSkill.id);
                    onRefresh();
                    onSendMessage?.(`Start a SOW reconciliation for ${clientName}. Read the contracts/ folder and compare deliverables against the statement of work.`);
                },
            });
        }

        // Always available: Ask Agent
        actions.push({
            label: 'Ask Agent',
            icon: '💬',
            description: 'Open-ended question',
            action: () => {
                onSendMessage?.(`Analyze my engagement folder and tell me: what's the current state of ${clientName}'s ${framework.toUpperCase()} readiness? What are the top 3 things I should work on today?`);
            },
        });

        return actions;
    }, [skills, clientName, framework, onRefresh, onSendMessage]);

    // ─── Status Cards ────────────────────────────────────────────────────
    const skillsLoaded = manifest?.skills_loaded?.length || 0;
    const docsInScope = manifest?.docs_in_scope?.length || 0;
    const tokenUsage = manifest ? Math.round((manifest.token_count / manifest.token_limit) * 100) : 0;
    const confidence = manifest ? Math.round(manifest.confidence * 100) : 0;

    return (
        <div className="glass-panel flex-1 flex flex-col overflow-hidden h-full">
            <div className="flex-1 overflow-y-auto px-6 py-6">
                {/* Header */}
                <div className="flex items-center gap-3 mb-5">
                    <svg width="28" height="28" viewBox="0 0 100 100" fill="none" className="opacity-50">
                        <path d="M50 10 L85 30 L85 70 L50 90 L15 70 L15 30 Z" stroke="currentColor" strokeWidth="3" fill="none" opacity="0.6" />
                        <path d="M50 25 L72 38 L72 62 L50 75 L28 62 L28 38 Z" stroke="currentColor" strokeWidth="2" fill="none" opacity="0.4" />
                        <circle cx="50" cy="50" r="8" fill="currentColor" opacity="0.3" />
                    </svg>
                    <div>
                        <h1 className="text-[16px] font-semibold text-white tracking-tight">{clientName}</h1>
                        <p className="text-[11px] text-text-secondary">{framework.toUpperCase()} · Analyst Dashboard</p>
                    </div>
                </div>

                {/* Status Cards */}
                <div className="grid grid-cols-3 gap-2.5 mb-5">
                    <div className="glass-card px-3 py-2.5">
                        <div className="text-[9px] text-text-tertiary uppercase tracking-wider mb-0.5">Confidence</div>
                        <div className="text-[20px] font-semibold text-white leading-none">
                            {confidence}<span className="text-[12px] text-text-secondary">%</span>
                        </div>
                        <div className="mt-1.5 h-1 rounded-full bg-white/[0.06] overflow-hidden">
                            <div className="h-full rounded-full transition-all duration-500" style={{
                                width: `${confidence}%`,
                                background: confidence > 70 ? '#4ec9b0' : confidence > 40 ? '#dcdcaa' : '#f44747',
                            }} />
                        </div>
                    </div>
                    <div className="glass-card px-3 py-2.5">
                        <div className="text-[9px] text-text-tertiary uppercase tracking-wider mb-0.5">Skills</div>
                        <div className="text-[20px] font-semibold text-white leading-none">{skillsLoaded}</div>
                        <div className="text-[10px] text-text-tertiary mt-0.5">{docsInScope} doc{docsInScope !== 1 ? 's' : ''} in scope</div>
                    </div>
                    <div className="glass-card px-3 py-2.5">
                        <div className="text-[9px] text-text-tertiary uppercase tracking-wider mb-0.5">Tokens</div>
                        <div className="text-[20px] font-semibold text-white leading-none">
                            {tokenUsage}<span className="text-[12px] text-text-secondary">%</span>
                        </div>
                        <div className="mt-1.5 h-1 rounded-full bg-white/[0.06] overflow-hidden">
                            <div className="h-full rounded-full bg-accent transition-all duration-500" style={{ width: `${tokenUsage}%` }} />
                        </div>
                    </div>
                </div>

                {/* Vanta Failing Tests */}
                <div className="mb-4">
                    <div className="flex items-center justify-between mb-2">
                        <h2 className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider flex items-center gap-1.5">
                            <span className="text-red-400">●</span> Vanta — Failing Tests
                        </h2>
                        <span className="text-[10px] text-text-tertiary">{vantaTests.length} failing</span>
                    </div>
                    <div className="space-y-1">
                        {vantaTests.map(test => (
                            <div key={test.id}>
                                <button
                                    onClick={() => setExpandedTest(expandedTest === test.id ? null : test.id)}
                                    className="w-full flex items-center gap-2 px-3 py-2 glass-card hover:bg-white/[0.06] transition-colors text-left cursor-pointer"
                                >
                                    <span className={`text-[8px] transition-transform duration-150 ${expandedTest === test.id ? 'rotate-90' : ''}`}>▸</span>
                                    <span className="text-[11px] text-text-primary flex-1 truncate">{test.title}</span>
                                    <span className={`text-[9px] px-1.5 py-0.5 rounded border ${SEVERITY_COLORS[test.severity]}`}>
                                        {test.severity}
                                    </span>
                                    <span className="text-[9px] text-text-tertiary">{test.domain}</span>
                                </button>
                                {expandedTest === test.id && (
                                    <div className="mx-3 mb-1 px-3 py-2 text-[10px] text-text-tertiary leading-relaxed"
                                        style={{ borderLeft: '2px solid rgba(244, 71, 71, 0.2)', background: 'rgba(244, 71, 71, 0.03)' }}>
                                        <div className="mb-1">{test.description}</div>
                                        {test.remediation && (
                                            <div className="text-text-secondary">
                                                <span className="text-[9px] text-text-tertiary">Fix: </span>{test.remediation}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                </div>

                {/* Jira Tickets */}
                <div className="mb-4">
                    <div className="flex items-center justify-between mb-2">
                        <h2 className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider flex items-center gap-1.5">
                            <span className="text-accent">●</span> Jira — Open Tickets
                        </h2>
                        <span className="text-[10px] text-text-tertiary">{jiraTickets.length} open</span>
                    </div>
                    <div className="space-y-1">
                        {jiraTickets.map(ticket => (
                            <button
                                key={ticket.key}
                                onClick={() => {
                                    if (ticket.url !== '#') window.electronAPI?.openExternal(ticket.url);
                                }}
                                className="w-full flex items-center gap-2 px-3 py-2 glass-card hover:bg-white/[0.06] transition-colors text-left cursor-pointer"
                            >
                                <span className={`text-[10px] ${PRIORITY_COLORS[ticket.priority]}`}>
                                    {PRIORITY_ICONS[ticket.priority]}
                                </span>
                                <span className="text-[10px] text-accent/70 font-mono shrink-0">{ticket.key}</span>
                                <span className="text-[11px] text-text-primary flex-1 truncate">{ticket.summary}</span>
                                <span className="text-[9px] text-text-tertiary px-1.5 py-0.5 rounded bg-white/[0.04]">{ticket.status}</span>
                                <span className="text-[9px] text-text-tertiary">{ticket.updated}</span>
                            </button>
                        ))}
                    </div>
                </div>

                {/* Recent File Changes */}
                {recentFiles.length > 0 && (
                    <div className="mb-4">
                        <h2 className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider mb-2 flex items-center gap-1.5">
                            <span className="text-green-400">●</span> Recent Changes
                        </h2>
                        <div className="space-y-0.5">
                            {recentFiles.map(file => (
                                <button
                                    key={file.path}
                                    onClick={() => onSelectDoc(file.path)}
                                    className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-white/[0.04] transition-colors text-left cursor-pointer rounded"
                                >
                                    <span className="text-[10px]">📄</span>
                                    <span className="text-[10px] text-text-primary flex-1 truncate font-mono">{file.name}</span>
                                    <span className="text-[9px] text-text-tertiary">{formatRelativeTime(file.modified)}</span>
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                {/* Dynamic Quick Actions */}
                <div className="mb-4">
                    <h2 className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider mb-2">
                        Quick Actions
                    </h2>
                    <div className="grid grid-cols-3 gap-2">
                        {quickActions.map(qa => (
                            <button
                                key={qa.label}
                                onClick={qa.action}
                                className="glass-card px-3 py-3 text-left hover:bg-white/[0.08] transition-all cursor-pointer group"
                            >
                                <div className="text-[16px] mb-1">{qa.icon}</div>
                                <div className="text-[11px] font-medium text-text-primary group-hover:text-white transition-colors">
                                    {qa.label}
                                </div>
                                <div className="text-[9px] text-text-tertiary mt-0.5">{qa.description}</div>
                            </button>
                        ))}
                    </div>
                </div>

                {/* Framework info */}
                <div className="glass-card px-3 py-2.5">
                    <div className="flex items-center justify-between">
                        <div>
                            <div className="text-[9px] text-text-tertiary uppercase tracking-wider mb-0.5">Active Framework</div>
                            <div className="text-[12px] font-medium text-white">{framework.toUpperCase()} — Type II Preparation</div>
                        </div>
                        <span className="pill-badge pill-badge-green text-[9px]">Active</span>
                    </div>
                </div>
            </div>
        </div>
    );
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatRelativeTime(dateStr: string): string {
    const diff = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
}
