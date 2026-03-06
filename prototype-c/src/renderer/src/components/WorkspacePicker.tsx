import { useState, useEffect } from 'react';

interface RecentFolder {
    path: string;
    client_name: string;
    framework: string;
    last_opened: string;
}

interface Props {
    open: boolean;
    onClose: () => void;
    onSelectFolder: (folderPath: string) => void;
}

export default function WorkspacePicker({ open, onClose, onSelectFolder }: Props) {
    const [recents, setRecents] = useState<RecentFolder[]>([]);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (open) {
            window.electronAPI?.getRecents().then(setRecents).catch(() => { });
        }
    }, [open]);

    if (!open) return null;

    const handleBrowse = async () => {
        setLoading(true);
        try {
            const folderPath = await window.electronAPI?.openDirectoryDialog();
            if (folderPath) {
                onSelectFolder(folderPath);
                onClose();
            }
        } catch (err) {
            console.error('Directory dialog error:', err);
        } finally {
            setLoading(false);
        }
    };

    const handleRecentClick = (recent: RecentFolder) => {
        onSelectFolder(recent.path);
        onClose();
    };

    const formatDate = (iso: string) => {
        try {
            const d = new Date(iso);
            return `${d.getMonth() + 1}/${d.getDate()}`;
        } catch {
            return '';
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center" onClick={onClose}>
            <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" />
            <div
                className="relative glass-panel w-[420px] overflow-hidden flex flex-col"
                onClick={e => e.stopPropagation()}
            >
                {/* Header */}
                <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.06]">
                    <div className="flex items-center gap-2">
                        <span className="text-[14px]">📂</span>
                        <span className="text-[13px] font-semibold text-white">
                            Open Engagement Folder
                        </span>
                    </div>
                    <button
                        onClick={onClose}
                        className="text-text-tertiary hover:text-white transition-colors text-[14px]"
                    >
                        ✕
                    </button>
                </div>

                {/* Recents */}
                {recents.length > 0 && (
                    <div className="px-5 pt-4 pb-2">
                        <h3 className="text-[10px] font-semibold text-text-tertiary uppercase tracking-wider mb-2">
                            Recent
                        </h3>
                        <div className="space-y-1">
                            {recents.map(recent => (
                                <button
                                    key={recent.path}
                                    onClick={() => handleRecentClick(recent)}
                                    className="w-full text-left flex items-center justify-between px-3 py-2.5 rounded-lg hover:bg-white/[0.06] transition-colors group"
                                >
                                    <div className="flex items-center gap-2.5">
                                        <span className="text-[13px] opacity-60">📁</span>
                                        <div>
                                            <div className="text-[12px] font-medium text-white group-hover:text-accent transition-colors">
                                                {recent.path.split('/').pop()}
                                            </div>
                                            <div className="text-[10px] text-text-tertiary">
                                                {recent.client_name} · {recent.framework.toUpperCase()}
                                            </div>
                                        </div>
                                    </div>
                                    <span className="text-[10px] text-text-tertiary">
                                        {formatDate(recent.last_opened)}
                                    </span>
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                {/* Browse button */}
                <div className="px-5 py-4 border-t border-white/[0.06]">
                    <button
                        onClick={handleBrowse}
                        disabled={loading}
                        className="w-full px-4 py-2.5 rounded-lg border border-white/[0.1] hover:bg-white/[0.06] transition-colors text-[12px] text-text-secondary hover:text-white disabled:opacity-50"
                    >
                        {loading ? 'Opening...' : 'Browse for folder...'}
                    </button>
                </div>
            </div>
        </div>
    );
}
