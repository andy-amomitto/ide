import ThemeSwitcher from './ThemeSwitcher';

interface Props {
    clientName: string;
    framework: string;
    phase: string;
    backendLive: boolean;
    onNotebookLM: () => void;
    onOpenWorkspacePicker: () => void;
    onToggleBrowser?: () => void;
    showBrowser?: boolean;
}

export default function WorkspaceBar({
    clientName, framework, phase, backendLive, onNotebookLM, onOpenWorkspacePicker, onToggleBrowser, showBrowser
}: Props) {
    const phaseLabel = phase.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

    return (
        <div className="glass-panel-flat drag-region flex items-center justify-between h-12 px-20 shrink-0">
            {/* Left: client info — clickable to open workspace picker */}
            <button
                className="flex items-center gap-3 no-drag hover:opacity-80 transition-opacity"
                onClick={onOpenWorkspacePicker}
                title="Switch workspace"
            >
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
                <span className="text-[10px] text-text-tertiary ml-0.5">▾</span>
            </button>

            {/* Center: Analyst label + NotebookLM link */}
            <div className="flex items-center gap-3 no-drag">
                <span className="text-[13px] font-medium text-white tracking-tight">
                    Analyst
                </span>
                <button
                    onClick={onNotebookLM}
                    className="text-[11px] text-text-tertiary hover:text-white transition-colors"
                    title="Open NotebookLM in browser"
                >
                    NotebookLM ↗
                </button>
                <span className="text-text-tertiary text-[10px]">·</span>
                <button
                    onClick={onToggleBrowser}
                    className={`text-[12px] transition-colors px-2 py-0.5 rounded-md ${showBrowser ? 'bg-accent/20 text-accent' : 'text-text-tertiary hover:text-white'
                        }`}
                    title={showBrowser ? 'Close browser' : 'Open browser'}
                >
                    🌐
                </button>
            </div>

            {/* Right: theme + status */}
            <div className="flex items-center gap-3 no-drag">
                <ThemeSwitcher />
                <div className="w-px h-4 bg-white/[0.06]" />
                <div className={backendLive ? 'dot-live' : 'dot-offline'} />
                <span className="text-[11px] text-text-tertiary">
                    {backendLive ? 'Online' : 'Offline'}
                </span>
            </div>
        </div>
    );
}
