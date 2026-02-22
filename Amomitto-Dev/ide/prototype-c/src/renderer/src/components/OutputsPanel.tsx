import { useState, useEffect } from 'react';
import { api } from '../api';

interface Output {
    id: string;
    filename: string;
    file_path: string;
    file_type: string | null;
    size_bytes: number | null;
    created_at: string;
}

interface Props {
    tenantId: string;
    onOpenFile: (path: string) => void;
}

function timeAgo(dateStr: string): string {
    const now = Date.now();
    const then = new Date(dateStr).getTime();
    const diff = Math.floor((now - then) / 1000);
    if (diff < 60) return `${diff}s ago`;
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
}

export default function OutputsPanel({ tenantId, onOpenFile }: Props) {
    const [outputs, setOutputs] = useState<Output[]>([]);
    const [collapsed, setCollapsed] = useState(false);
    const [contextMenu, setContextMenu] = useState<{ x: number; y: number; output: Output } | null>(null);

    useEffect(() => {
        loadOutputs();
        // Poll every 30s for new outputs
        const interval = setInterval(loadOutputs, 30000);
        return () => clearInterval(interval);
    }, [tenantId]);

    const loadOutputs = () => {
        api.getOutputs(tenantId).then(res => setOutputs(res.outputs)).catch(() => { });
    };

    const handleContextMenu = (e: React.MouseEvent, output: Output) => {
        e.preventDefault();
        setContextMenu({ x: e.clientX, y: e.clientY, output });
    };

    const handleDelete = async (id: string) => {
        await api.deleteOutput(id);
        setOutputs(prev => prev.filter(o => o.id !== id));
        setContextMenu(null);
    };

    const icon = (filename: string) => {
        if (filename.endsWith('.pdf')) return '📕';
        if (filename.endsWith('.docx')) return '📘';
        if (filename.endsWith('.zip')) return '📦';
        return '📄';
    };

    return (
        <div className="border-t border-white/[0.06]">
            {/* Header */}
            <div
                className="flex items-center justify-between px-3 py-2 cursor-pointer hover:bg-white/[0.03]"
                onClick={() => setCollapsed(!collapsed)}
            >
                <div className="flex items-center gap-1.5">
                    <span className={`text-[9px] text-text-tertiary transition-transform ${collapsed ? '' : 'rotate-90'}`}>▸</span>
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-text-secondary">
                        Outputs
                    </span>
                    {outputs.length > 0 && (
                        <span className="text-[9px] text-text-tertiary">({outputs.length})</span>
                    )}
                </div>
            </div>

            {/* File list */}
            {!collapsed && (
                <div className="pb-1">
                    {outputs.length === 0 ? (
                        <div className="px-3 py-2 text-[10px] text-text-tertiary italic">
                            No outputs yet
                        </div>
                    ) : (
                        outputs.map(output => (
                            <div
                                key={output.id}
                                className="flex items-center justify-between px-3 h-6 cursor-pointer hover:bg-white/[0.05] text-[11px] group"
                                onClick={() => onOpenFile(output.file_path)}
                                onContextMenu={e => handleContextMenu(e, output)}
                            >
                                <div className="flex items-center gap-1.5 truncate min-w-0">
                                    <span className="text-[10px]">{icon(output.filename)}</span>
                                    <span className="text-text-secondary truncate group-hover:text-white transition-colors">
                                        {output.filename}
                                    </span>
                                </div>
                                <span className="text-[9px] text-text-tertiary shrink-0 ml-2">
                                    {timeAgo(output.created_at)}
                                </span>
                            </div>
                        ))
                    )}
                </div>
            )}

            {/* Context menu */}
            {contextMenu && (
                <>
                    <div
                        className="fixed inset-0 z-50"
                        onClick={() => setContextMenu(null)}
                    />
                    <div
                        className="fixed z-50 glass-card py-1 min-w-[140px]"
                        style={{ top: contextMenu.y, left: contextMenu.x }}
                    >
                        <button
                            className="w-full text-left px-3 py-1.5 text-[11px] text-text-secondary hover:bg-white/[0.06] hover:text-white"
                            onClick={() => { onOpenFile(contextMenu.output.file_path); setContextMenu(null); }}
                        >
                            Open in Canvas
                        </button>
                        <button
                            className="w-full text-left px-3 py-1.5 text-[11px] text-text-secondary hover:bg-white/[0.06] hover:text-white"
                            onClick={() => { navigator.clipboard.writeText(contextMenu.output.file_path); setContextMenu(null); }}
                        >
                            Copy Path
                        </button>
                        <div className="border-t border-white/[0.06] my-0.5" />
                        <button
                            className="w-full text-left px-3 py-1.5 text-[11px] text-red-400 hover:bg-red-500/10"
                            onClick={() => handleDelete(contextMenu.output.id)}
                        >
                            Delete
                        </button>
                    </div>
                </>
            )}
        </div>
    );
}
