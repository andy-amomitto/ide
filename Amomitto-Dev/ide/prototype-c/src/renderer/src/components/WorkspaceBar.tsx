export type WorkspaceTab = 'analyst' | 'research' | 'browser';

interface Props {
    clientName: string;
    framework: string;
    phase: string;
    backendLive: boolean;
    activeTab: WorkspaceTab;
    onTabChange: (tab: WorkspaceTab) => void;
}

export default function WorkspaceBar({
    clientName, framework, phase, backendLive, activeTab, onTabChange
}: Props) {
    const phaseLabel = phase.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

    const tabs: { id: WorkspaceTab; label: string }[] = [
        { id: 'analyst', label: 'Analyst' },
        { id: 'research', label: 'Research' },
        { id: 'browser', label: 'Browser' },
    ];

    return (
        <div className="glass-panel-flat drag-region flex items-center justify-between h-12 px-20 shrink-0">
            {/* Left: client info */}
            <div className="flex items-center gap-3">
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

            {/* Center: tabs */}
            <div className="flex items-center gap-1 bg-white/[0.04] rounded-lg p-0.5">
                {tabs.map(tab => (
                    <button
                        key={tab.id}
                        onClick={() => onTabChange(tab.id)}
                        className={`px-4 py-1 rounded-md text-[11px] font-medium transition-all ${activeTab === tab.id
                                ? 'bg-white/[0.10] text-white shadow-sm'
                                : 'text-text-secondary hover:text-text-primary'
                            }`}
                    >
                        {tab.label}
                    </button>
                ))}
            </div>

            {/* Right: status */}
            <div className="flex items-center gap-3">
                <div className="flex items-center gap-2">
                    <div className={backendLive ? 'dot-live' : 'dot-offline'} />
                    <span className="text-[11px] text-text-secondary">
                        {backendLive ? 'Live' : 'Offline'}
                    </span>
                </div>
            </div>
        </div>
    );
}
