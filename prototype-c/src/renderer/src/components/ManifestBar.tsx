import { useState, useEffect, useCallback, useRef } from 'react';
import type { Manifest } from '../api';
import type { SessionCost } from '../costCalculator';
import { formatCost, formatTokens } from '../costCalculator';

// ─── Integration definitions ─────────────────────────────────────────────────

interface Integration {
    id: string;
    name: string;
    icon: React.ReactNode;
    configured: boolean;
    connected: boolean;
    error?: string;
}

// Simple SVG icons for each integration (16x16, inline)
const VantaIcon = ({ active }: { active: boolean }) => (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
        <path d="M8 2l6 12H2L8 2z" fill={active ? '#4ec9b0' : '#6b7280'} opacity={active ? 0.8 : 0.3} stroke={active ? '#4ec9b0' : '#6b7280'} strokeWidth="0.8" />
    </svg>
);

const JiraIcon = ({ active }: { active: boolean }) => (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
        <path d="M8 1l7 7-7 7-7-7 7-7z" fill={active ? '#4a9eff' : '#6b7280'} opacity={active ? 0.7 : 0.3} stroke={active ? '#4a9eff' : '#6b7280'} strokeWidth="0.8" />
        <path d="M8 5v6M5 8h6" stroke={active ? '#fff' : '#6b7280'} strokeWidth="1.2" opacity={active ? 0.9 : 0.3} />
    </svg>
);

const GoogleIcon = ({ active }: { active: boolean }) => (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
        <circle cx="8" cy="8" r="5.5" fill="none" stroke={active ? '#e5a832' : '#6b7280'} strokeWidth="1.2" opacity={active ? 0.7 : 0.3} />
        <text x="8" y="11" textAnchor="middle" fill={active ? '#e5a832' : '#6b7280'} fontSize="7" fontWeight="bold" fontFamily="system-ui" opacity={active ? 0.9 : 0.3}>G</text>
    </svg>
);

const GitHubIcon = ({ active }: { active: boolean }) => (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
        <circle cx="8" cy="8" r="6" fill={active ? '#e6edf3' : '#6b7280'} opacity={active ? 0.15 : 0.1} stroke={active ? '#e6edf3' : '#6b7280'} strokeWidth="0.8" />
        <path d="M6 10c-1 .5-1-1-2-1M10 12v-1.5c0-.8-.3-1.2-.8-1.3 2-.2 2.8-1 2.8-2.7 0-.6-.2-1.1-.5-1.5.1-.4.1-1-.1-1.5 0 0-.5 0-1.4.6a5 5 0 00-4 0C5.1 3.5 4.5 3.5 4.5 3.5c-.2.5-.2 1.1-.1 1.5-.3.4-.5.9-.5 1.5 0 1.7.9 2.5 2.8 2.7-.4.1-.7.4-.7 1V12" stroke={active ? '#e6edf3' : '#6b7280'} strokeWidth="0.8" strokeLinecap="round" strokeLinejoin="round" opacity={active ? 0.8 : 0.3} />
    </svg>
);

const SlackIcon = ({ active }: { active: boolean }) => (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
        <rect x="3" y="6" width="2.5" height="4" rx="1" fill={active ? '#e01e5a' : '#6b7280'} opacity={active ? 0.7 : 0.3} />
        <rect x="6" y="3" width="4" height="2.5" rx="1" fill={active ? '#36c5f0' : '#6b7280'} opacity={active ? 0.7 : 0.3} />
        <rect x="10.5" y="6" width="2.5" height="4" rx="1" fill={active ? '#2eb67d' : '#6b7280'} opacity={active ? 0.7 : 0.3} />
        <rect x="6" y="10.5" width="4" height="2.5" rx="1" fill={active ? '#ecb22e' : '#6b7280'} opacity={active ? 0.7 : 0.3} />
    </svg>
);

// ─── Component ──────────────────────────────────────────────────────────────

interface MonthlyCostData {
    totalCost: number;
    callCount: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    byModel: Record<string, { cost: number; calls: number }>;
}

interface Props {
    manifest: Manifest | null;
    onClear: () => void;
    engagementPath?: string;
    onOpenIntegrationPanel?: () => void;
    sessionCost?: SessionCost;
    monthlyCost?: MonthlyCostData | null;
}

export default function ManifestBar({ manifest, onClear, engagementPath, onOpenIntegrationPanel, sessionCost, monthlyCost }: Props) {
    const tokenCount = manifest?.token_count || 0;
    const tokenLimit = manifest?.token_limit || 200000;
    const skillCount = manifest?.skills_loaded?.length || 0;
    const tokenPercent = Math.round((tokenCount / tokenLimit) * 100);

    // Token bar color
    let barColor = '#4a9eff';
    if (tokenPercent > 75) barColor = '#f44747';
    else if (tokenPercent > 40) barColor = '#e5a832';

    // ─── Integration status ──────────────────────────────────────────────────
    const [integrations, setIntegrations] = useState<Integration[]>([
        { id: 'vanta', name: 'Vanta', icon: <VantaIcon active={false} />, configured: false, connected: false },
        { id: 'jira', name: 'Jira', icon: <JiraIcon active={false} />, configured: false, connected: false },
        { id: 'google', name: 'Google Workspace', icon: <GoogleIcon active={false} />, configured: false, connected: false },
        { id: 'github', name: 'GitHub', icon: <GitHubIcon active={false} />, configured: false, connected: false },
        { id: 'slack', name: 'Slack', icon: <SlackIcon active={false} />, configured: false, connected: false },
    ]);
    const [contextMenu, setContextMenu] = useState<{ x: number; y: number; integration: Integration } | null>(null);
    const menuRef = useRef<HTMLDivElement>(null);

    // Check integration status from backend
    useEffect(() => {
        if (!engagementPath) return;

        // Delay to avoid OAuth token race with integration engine sync
        const timer = setTimeout(async () => {
            const fetchWithRetry = async (url: string, attempts = 2): Promise<any> => {
                const res = await fetch(url).then(r => r.json()).catch(() => ({ configured: false }));
                if (res.error && attempts > 1) {
                    await new Promise(r => setTimeout(r, 3000));
                    return fetchWithRetry(url, attempts - 1);
                }
                return res;
            };

            try {
                const [vantaRes, jiraRes] = await Promise.all([
                    fetchWithRetry(`http://localhost:3000/integrations/vanta/tests?engagement_path=${encodeURIComponent(engagementPath)}`),
                    fetch(`http://localhost:3000/integrations/jira/tickets?engagement_path=${encodeURIComponent(engagementPath)}`).then(r => r.json()).catch(() => ({ configured: false })),
                ]);

                setIntegrations(prev => prev.map(i => {
                    if (i.id === 'vanta') {
                        const active = vantaRes.configured && !vantaRes.error;
                        return { ...i, configured: vantaRes.configured, connected: active, error: vantaRes.error, icon: <VantaIcon active={active} /> };
                    }
                    if (i.id === 'jira') {
                        const active = jiraRes.configured && !jiraRes.error;
                        return { ...i, configured: jiraRes.configured, connected: active, error: jiraRes.error, icon: <JiraIcon active={active} /> };
                    }
                    return i;
                }));
            } catch { /* ignore */ }
        }, 4000);

        return () => clearTimeout(timer);
    }, [engagementPath]);

    // Close context menu on click outside
    useEffect(() => {
        const handler = (e: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
                setContextMenu(null);
            }
        };
        if (contextMenu) document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [contextMenu]);

    const handleRightClick = useCallback((e: React.MouseEvent, integration: Integration) => {
        e.preventDefault();
        setContextMenu({ x: e.clientX, y: e.clientY - 120, integration });
    }, []);

    const handleClick = useCallback((integration: Integration) => {
        if (integration.connected || integration.configured) {
            // Open the slide-out integration panel
            onOpenIntegrationPanel?.();
        } else {
            // Not configured — prompt to add credentials
            alert(`To connect ${integration.name}, add credentials to CLIENT_SOURCES.yaml in your engagement folder.`);
        }
    }, [onOpenIntegrationPanel]);

    const openInEditor = useCallback((_field: string) => {
        if (!engagementPath) return;
        window.dispatchEvent(new CustomEvent('open-document', { detail: { filename: 'CLIENT_SOURCES.yaml' } }));
        setContextMenu(null);
    }, [engagementPath]);

    return (
        <div className="flex items-center justify-between h-10 px-5 shrink-0" style={{ background: 'var(--surface-2)' }}>
            {/* Left: Integration icons */}
            <div className="flex items-center gap-1">
                {integrations.map(i => (
                    <button
                        key={i.id}
                        className={`relative flex items-center justify-center w-7 h-7 rounded transition-all ${i.connected ? 'hover:bg-white/[0.08]' :
                            i.configured ? 'hover:bg-white/[0.06] opacity-60' :
                                'hover:bg-white/[0.04] opacity-30'
                            }`}
                        onClick={() => handleClick(i)}
                        onContextMenu={(e) => handleRightClick(e, i)}
                        title={`${i.name}: ${i.connected ? 'Connected' : i.configured ? (i.error || 'Error') : 'Not configured'}`}
                    >
                        {i.icon}
                        {/* Status dot */}
                        <span className={`absolute bottom-0.5 right-0.5 w-1.5 h-1.5 rounded-full ${i.connected ? 'bg-emerald-400' :
                            i.configured ? 'bg-amber-400' :
                                'bg-transparent'
                            }`} />
                    </button>
                ))}
            </div>

            {/* Center: skill count + token bar */}
            <div className="flex items-center gap-4">
                <span className="text-[11px] text-text-secondary">
                    {skillCount} skill{skillCount !== 1 ? 's' : ''}
                </span>
                <div className="flex items-center gap-2">
                    <div className="w-32 h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                        <div
                            className="h-full rounded-full transition-all duration-500 ease-out"
                            style={{
                                width: `${Math.min(tokenPercent, 100)}%`,
                                backgroundColor: barColor,
                            }}
                        />
                    </div>
                    <span className="text-[10px] text-text-tertiary font-mono">
                        {(tokenCount / 1000).toFixed(1)}k / {(tokenLimit / 1000).toFixed(0)}k
                    </span>
                </div>
            </div>

            {/* Right: cost + clear */}
            <div className="flex items-center gap-3">
                {/* Cost indicator */}
                {sessionCost && sessionCost.callCount > 0 && (
                    <CostIndicator sessionCost={sessionCost} monthlyCost={monthlyCost} />
                )}
                <button
                    onClick={onClear}
                    className="glass-button-secondary px-3 py-1 text-[10px] font-medium"
                >
                    Clear
                </button>
            </div>

            {/* Context menu */}
            {contextMenu && (
                <div
                    ref={menuRef}
                    className="fixed z-50 glass-panel rounded-lg shadow-xl border border-white/[0.08] py-1 min-w-[180px]"
                    style={{ left: contextMenu.x, top: contextMenu.y }}
                >
                    <div className="px-3 py-1.5 text-[11px] text-text-secondary font-semibold border-b border-white/[0.06]">
                        {contextMenu.integration.name}
                    </div>
                    <button
                        className="w-full text-left px-3 py-1.5 text-[11px] text-text-primary hover:bg-white/[0.06] transition-colors"
                        onClick={() => openInEditor(`${contextMenu.integration.id}_credentials`)}
                    >
                        ✏️  Edit Credentials
                    </button>
                    {contextMenu.integration.connected && (
                        <button
                            className="w-full text-left px-3 py-1.5 text-[11px] text-text-primary hover:bg-white/[0.06] transition-colors"
                            onClick={() => {
                                handleClick(contextMenu.integration);
                                setContextMenu(null);
                            }}
                        >
                            🔗  Open Integrations
                        </button>
                    )}
                    {contextMenu.integration.error && (
                        <div className="px-3 py-1.5 text-[10px] text-orange-400 border-t border-white/[0.06]">
                            ⚠️ {contextMenu.integration.error.slice(0, 60)}
                        </div>
                    )}
                    {!contextMenu.integration.configured && (
                        <div className="px-3 py-1.5 text-[10px] text-text-tertiary border-t border-white/[0.06]">
                            Not configured — add credentials to CLIENT_SOURCES.yaml
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

// ─── Cost Indicator (click to expand) ────────────────────────────────────────

function CostIndicator({ sessionCost, monthlyCost }: {
    sessionCost: SessionCost;
    monthlyCost?: MonthlyCostData | null;
}) {
    const [open, setOpen] = useState(false);
    const popupRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        const handler = (e: MouseEvent) => {
            if (popupRef.current && !popupRef.current.contains(e.target as Node)) {
                setOpen(false);
            }
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [open]);

    return (
        <div className="relative">
            <button
                onClick={() => setOpen(!open)}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-md hover:bg-white/[0.06] transition-colors"
                title="LLM API Cost"
            >
                <span className="text-[11px]">💲</span>
                <span className="text-[10px] font-mono text-emerald-400">
                    {formatCost(sessionCost.totalCost)}
                </span>
                <span className="text-[10px] text-text-tertiary">
                    · {sessionCost.callCount} call{sessionCost.callCount !== 1 ? 's' : ''}
                </span>
            </button>

            {open && (
                <div
                    ref={popupRef}
                    className="absolute bottom-full right-0 mb-2 glass-panel rounded-lg shadow-xl border border-white/[0.08] py-3 px-4 min-w-[280px] z-50"
                >
                    {/* Session */}
                    <div className="text-[11px] font-semibold text-text-primary mb-2">This Session</div>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[10px] mb-3">
                        <span className="text-text-secondary">Cost</span>
                        <span className="text-emerald-400 font-mono text-right">{formatCost(sessionCost.totalCost)}</span>
                        <span className="text-text-secondary">Calls</span>
                        <span className="text-text-primary font-mono text-right">{sessionCost.callCount}</span>
                        <span className="text-text-secondary">Input tokens</span>
                        <span className="text-text-primary font-mono text-right">{formatTokens(sessionCost.totalInputTokens)}</span>
                        <span className="text-text-secondary">Output tokens</span>
                        <span className="text-text-primary font-mono text-right">{formatTokens(sessionCost.totalOutputTokens)}</span>
                    </div>

                    {/* Monthly */}
                    {monthlyCost && monthlyCost.callCount > 0 && (
                        <>
                            <div className="border-t border-white/[0.06] pt-2 mb-2">
                                <div className="text-[11px] font-semibold text-text-primary mb-2">
                                    Monthly Total ({new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' })})
                                </div>
                                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[10px] mb-3">
                                    <span className="text-text-secondary">Cost</span>
                                    <span className="text-amber-400 font-mono text-right">{formatCost(monthlyCost.totalCost)}</span>
                                    <span className="text-text-secondary">Calls</span>
                                    <span className="text-text-primary font-mono text-right">{monthlyCost.callCount}</span>
                                    <span className="text-text-secondary">Tokens</span>
                                    <span className="text-text-primary font-mono text-right">
                                        {formatTokens(monthlyCost.totalInputTokens + monthlyCost.totalOutputTokens)}
                                    </span>
                                </div>
                            </div>

                            {/* Per-model breakdown */}
                            {Object.keys(monthlyCost.byModel).length > 0 && (
                                <div className="border-t border-white/[0.06] pt-2">
                                    <div className="text-[10px] text-text-tertiary mb-1.5">By Model</div>
                                    {Object.entries(monthlyCost.byModel)
                                        .sort(([, a], [, b]) => b.cost - a.cost)
                                        .map(([model, data]) => (
                                            <div key={model} className="flex items-center justify-between text-[10px] py-0.5">
                                                <span className="text-text-secondary truncate mr-3" title={model}>
                                                    {model.replace('claude-', '').replace('-20250514', '')}
                                                </span>
                                                <span className="text-text-primary font-mono shrink-0">
                                                    {formatCost(data.cost)} · {data.calls}
                                                </span>
                                            </div>
                                        ))}
                                </div>
                            )}
                        </>
                    )}
                </div>
            )}
        </div>
    );
}
