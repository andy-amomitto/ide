


type Tab = 'analyst' | 'notebooklm' | 'browser';

interface Props {
    clientName: string;
    framework: string;
    phase: string;
    backendLive: boolean;
    activeTab: Tab;
    onTabChange: (tab: Tab) => void;
}

const TABS: { id: Tab; label: string }[] = [
    { id: 'analyst', label: 'Analyst' },
    { id: 'notebooklm', label: 'NotebookLM' },
    { id: 'browser', label: 'Browser' },
];

export default function WorkspaceBar({
    clientName, framework, phase, backendLive, activeTab, onTabChange
}: Props) {
    const phaseLabel = phase.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

    return (
        <div className="glass-panel-flat drag-region flex items-center justify-between h-12 px-20 shrink-0">
            {/* Left: client info */}
            <div className="flex items-center gap-3 no-drag">
                <span className="text-[15px] font-semibold text-white tracking-tight">
                    {clientName}
                </span>
                <span className="text-text-tertiary">·</span>
                <span className="pill-badge pill-badge-blue uppercase text-[10px] tracking-wider">
                    {framework}
                </span>
                <span className="text-text-tertiary">·</span>
                <span className="text-[12px] text-text-secondary">
                    {phaseLabel}
                </span>
            </div>

            {/* Center: Tab switcher */}
            <div className="flex items-center gap-1 no-drag">
                {TABS.map(tab => (
                    <button
                        key={tab.id}
                        onClick={() => onTabChange(tab.id)}
                        className={`px-3 py-1 rounded-md text-[12px] font-medium transition-all ${activeTab === tab.id
                            ? 'bg-white/[0.12] text-white'
                            : 'text-text-tertiary hover:text-text-secondary hover:bg-white/[0.04]'
                            }`}
                    >
                        {tab.label}{tab.id === 'notebooklm' ? ' ↗' : ''}
                    </button>
                ))}
            </div>

            {/* Right: status */}
            <div className="flex items-center gap-2 no-drag">
                <div className={backendLive ? 'dot-live' : 'dot-offline'} />
                <span className="text-[11px] text-text-tertiary">
                    {backendLive ? 'Online' : 'Offline'}
                </span>
            </div>
        </div>
    );
}
