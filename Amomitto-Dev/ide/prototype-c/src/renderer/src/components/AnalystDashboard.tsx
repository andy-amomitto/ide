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
import JiraTicketPanel from './JiraTicketPanel';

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
    onOpenInBrowser?: (url: string) => void;
    clientName: string;
    framework: string;
    engagementPath?: string;
}

// ─── Component ──────────────────────────────────────────────────────────────

export default function AnalystDashboard({ manifest, onRefresh, onSendMessage, onSelectDoc, onOpenInBrowser, clientName, framework, engagementPath }: Props) {
    const [vantaTests, setVantaTests] = useState<VantaTest[]>([]);
    const [vantaState, setVantaState] = useState<{ configured: boolean; error?: string }>({ configured: false });
    const [jiraTickets, setJiraTickets] = useState<JiraTicket[]>([]);
    const [jiraState, setJiraState] = useState<{ configured: boolean; error?: string }>({ configured: false });
    const [recentFiles, setRecentFiles] = useState<RecentFile[]>([]);
    const [expandedTest, setExpandedTest] = useState<string | null>(null);
    const [skills, setSkills] = useState<{ id: string; name: string; description: string }[]>([]);
    const [selectedTicket, setSelectedTicket] = useState<JiraTicket | null>(null);

    // Load skills for dynamic quick actions
    useEffect(() => {
        api.getSkills().then(res => setSkills(res.skills)).catch(() => { });
    }, []);

    // Load real integrations from CLIENT_SOURCES.yaml via backend proxy
    useEffect(() => {
        if (!engagementPath) return;

        // Vanta — delay to avoid OAuth token race with integration engine sync
        const vantaTimer = setTimeout(() => {
            const fetchVanta = (attempt = 1) => {
                fetch(`http://localhost:3000/integrations/vanta/tests?engagement_path=${encodeURIComponent(engagementPath)}`)
                    .then(r => r.json())
                    .then(data => {
                        if (data.error && attempt < 3) {
                            // Retry after delay (OAuth token may have been invalidated by parallel sync)
                            setTimeout(() => fetchVanta(attempt + 1), 3000);
                            return;
                        }
                        setVantaState({ configured: data.configured, error: data.error });
                        if (data.tests) setVantaTests(data.tests);
                    })
                    .catch(() => { });
            };
            fetchVanta();
        }, 3000);

        // Jira
        fetch(`http://localhost:3000/integrations/jira/tickets?engagement_path=${encodeURIComponent(engagementPath)}`)
            .then(r => r.json())
            .then(data => {
                setJiraState({ configured: data.configured, error: data.error });
                if (data.tickets) setJiraTickets(data.tickets);
            })
            .catch(() => { });

        return () => clearTimeout(vantaTimer);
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

    // Build dynamic quick actions directly from available skills
    const quickActions = useMemo(() => {
        // Each skill becomes a quick action — no hardcoded matching
        const actions = skills.map(skill => ({
            label: skill.name,
            icon: '⚡',
            description: skill.description || skill.id,
            action: async () => {
                await api.loadSkill(skill.id);
                onRefresh();
                onSendMessage?.(`I've loaded the "${skill.name}" skill. ${skill.description ? skill.description + '.' : ''} How can I help ${clientName} with this?`);
            },
        }));

        // Always available: Ask Agent (no skill required)
        actions.push({
            label: 'Ask Agent',
            icon: '💬',
            description: 'Open-ended compliance question',
            action: async () => {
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
                        {vantaTests.length > 0 && <span className="text-[10px] text-text-tertiary">{vantaTests.length} failing</span>}
                    </div>
                    {vantaTests.length === 0 ? (
                        <div className="glass-card px-4 py-4 text-center">
                            <div className="text-[20px] mb-1 opacity-40">{vantaState.configured ? (vantaState.error ? '⚠️' : '✅') : '🔗'}</div>
                            <div className="text-[11px] text-text-tertiary">
                                {vantaState.error
                                    ? <span className="text-orange-400">{vantaState.error}</span>
                                    : vantaState.configured
                                        ? 'All tests passing'
                                        : <>Add <span className="font-mono text-text-secondary">client_id</span> + <span className="font-mono text-text-secondary">client_secret</span> to <span className="font-mono text-text-secondary">grc_platform</span> in <span className="font-mono text-text-secondary">CLIENT_SOURCES.yaml</span></>
                                }
                            </div>
                        </div>
                    ) : (
                        <div className="space-y-1">
                            {vantaTests.map(test => (
                                <div key={test.id}>
                                    <button
                                        onClick={() => setExpandedTest(expandedTest === test.id ? null : test.id)}
                                        className="w-full flex items-center gap-2 px-3 py-2 glass-card hover:bg-white/[0.06] transition-colors text-left cursor-pointer"
                                    >
                                        <span className={`text-[8px] transition-transform duration-150 ${expandedTest === test.id ? 'rotate-90' : ''}`}>▸</span>
                                        <span className="text-[11px] text-text-primary flex-1 truncate">{test.title}</span>
                                        <span className={`text-[9px] px-1.5 py-0.5 rounded border ${test.severity === 'critical' ? 'bg-red-500/20 text-red-400 border-red-500/30' :
                                            test.severity === 'high' ? 'bg-orange-500/15 text-orange-400 border-orange-500/25' :
                                                test.severity === 'medium' ? 'bg-yellow-500/15 text-yellow-400 border-yellow-500/25' :
                                                    'bg-blue-500/15 text-blue-400 border-blue-500/25'
                                            }`}>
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
                    )}
                </div>

                {/* Jira Tickets */}
                <div className="mb-4">
                    <div className="flex items-center justify-between mb-2">
                        <h2 className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider flex items-center gap-1.5">
                            <span className="text-accent">●</span> Jira — Open Tickets
                        </h2>
                        {jiraTickets.length > 0 && <span className="text-[10px] text-text-tertiary">{jiraTickets.length} open</span>}
                    </div>
                    {jiraTickets.length === 0 ? (
                        <div className="glass-card px-4 py-4 text-center">
                            <div className="text-[20px] mb-1 opacity-40">{jiraState.configured ? (jiraState.error ? '⚠️' : '✅') : '🔗'}</div>
                            <div className="text-[11px] text-text-tertiary">
                                {jiraState.error
                                    ? <span className="text-orange-400">{jiraState.error}</span>
                                    : jiraState.configured
                                        ? 'No open tickets'
                                        : <>Add <span className="font-mono text-text-secondary">url</span>, <span className="font-mono text-text-secondary">email</span>, <span className="font-mono text-text-secondary">api_token</span> to <span className="font-mono text-text-secondary">internal_jira</span> in <span className="font-mono text-text-secondary">CLIENT_SOURCES.yaml</span></>
                                }
                            </div>
                        </div>
                    ) : (
                        <div className="space-y-1">
                            {jiraTickets.map(ticket => (
                                <button
                                    key={ticket.key}
                                    onClick={() => {
                                        setSelectedTicket(ticket);
                                    }}
                                    className="w-full flex items-center gap-2 px-3 py-2 glass-card hover:bg-white/[0.06] transition-colors text-left cursor-pointer"
                                >
                                    <span className={`text-[10px] ${ticket.priority === 'Highest' ? 'text-red-400' :
                                        ticket.priority === 'High' ? 'text-orange-400' :
                                            ticket.priority === 'Medium' ? 'text-yellow-400' :
                                                'text-blue-400'
                                        }`}>
                                        {ticket.priority === 'Highest' ? '⬆️' : ticket.priority === 'High' ? '↑' : ticket.priority === 'Medium' ? '→' : '↓'}
                                    </span>
                                    <span className="text-[10px] text-accent/70 font-mono shrink-0">{ticket.key}</span>
                                    <span className="text-[11px] text-text-primary flex-1 truncate">{ticket.summary}</span>
                                    <span className="text-[9px] text-text-tertiary px-1.5 py-0.5 rounded bg-white/[0.04]">{ticket.status}</span>
                                    <span className="text-[9px] text-text-tertiary">{ticket.updated}</span>
                                </button>
                            ))}
                        </div>
                    )}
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

            {/* Jira Ticket Detail Panel */}
            {selectedTicket && engagementPath && (
                <JiraTicketPanel
                    ticket={selectedTicket}
                    engagementPath={engagementPath}
                    onClose={() => setSelectedTicket(null)}
                    onRefresh={() => {
                        // Re-fetch tickets
                        fetch(`http://localhost:3000/integrations/jira/tickets?engagement_path=${encodeURIComponent(engagementPath)}`)
                            .then(r => r.json())
                            .then(data => {
                                if (data.tickets) setJiraTickets(data.tickets);
                            })
                            .catch(() => { });
                        setSelectedTicket(null);
                    }}
                    onOpenExternal={(url) => window.electronAPI?.openExternal(url)}
                />
            )}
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
