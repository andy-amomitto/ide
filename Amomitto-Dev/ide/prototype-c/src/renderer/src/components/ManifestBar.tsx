import { useState, useEffect, useCallback, useRef } from 'react';
import type { Manifest } from '../api';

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

interface Props {
    manifest: Manifest | null;
    onClear: () => void;
    engagementPath?: string;
}

export default function ManifestBar({ manifest, onClear, engagementPath }: Props) {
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

        const checkIntegrations = async () => {
            try {
                const [vantaRes, jiraRes] = await Promise.all([
                    fetch(`http://localhost:3000/integrations/vanta/tests?engagement_path=${encodeURIComponent(engagementPath)}`).then(r => r.json()).catch(() => ({ configured: false })),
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
        };

        checkIntegrations();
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
        if (integration.connected) {
            // If connected, could open the integration dashboard
            if (integration.id === 'vanta') window.open('https://app.vanta.com', '_blank');
            if (integration.id === 'jira') {
                // Try to open Jira from CLIENT_SOURCES
                window.open('https://atlassian.net', '_blank');
            }
        } else if (integration.configured && integration.error) {
            // Show error details
            alert(`${integration.name} Error:\n\n${integration.error}`);
        } else {
            // Not configured — prompt to add credentials
            alert(`To connect ${integration.name}, add credentials to CLIENT_SOURCES.yaml in your engagement folder.`);
        }
    }, []);

    const openInEditor = useCallback((_field: string) => {
        if (!engagementPath) return;
        window.dispatchEvent(new CustomEvent('open-document', { detail: { filename: 'CLIENT_SOURCES.yaml' } }));
        setContextMenu(null);
    }, [engagementPath]);

    return (
        <div className="glass-panel-flat flex items-center justify-between h-10 px-5 shrink-0">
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

            {/* Right: clear */}
            <div className="flex items-center gap-3">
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
                            🔗  Open Dashboard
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
