import { useState } from 'react';
import { api } from '../api';

interface Props {
    filename: string;
    content: string;
    tenantId: string;
    engagementPath: string;
}

export default function SaveCard({ filename, content, tenantId, engagementPath }: Props) {
    const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
    const [savedPath, setSavedPath] = useState('');
    const [error, setError] = useState('');
    const [expanded, setExpanded] = useState(false);

    // Determine subfolder based on filename
    const subfolder = filename.includes('evidence') ? 'evidence'
        : filename.includes('checklist') ? 'evidence'
            : 'deliverables';

    const handleSave = async () => {
        setStatus('saving');
        try {
            const result = await api.saveDocument(tenantId, filename, content, engagementPath, subfolder);
            if (result.status === 'saved') {
                setStatus('saved');
                setSavedPath(result.path);
            } else {
                setStatus('error');
                setError(result.error || 'Unknown error');
            }
        } catch (err) {
            setStatus('error');
            setError(err instanceof Error ? err.message : 'Save failed');
        }
    };

    const lines = content.split('\n').length;
    const sizeKb = (new TextEncoder().encode(content).length / 1024).toFixed(1);

    return (
        <div className="my-3 rounded-lg border border-white/[0.08] bg-white/[0.03] overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.06]">
                <div className="flex items-center gap-2">
                    <span className="text-[14px]">📄</span>
                    <span className="text-[12px] font-medium text-white">{filename}</span>
                    <span className="text-[10px] text-text-tertiary">{lines} lines · {sizeKb} KB</span>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        onClick={() => setExpanded(!expanded)}
                        className="text-[10px] text-text-tertiary hover:text-white transition-colors"
                    >
                        {expanded ? 'Collapse' : 'Preview'}
                    </button>
                    {status === 'idle' && (
                        <button
                            onClick={handleSave}
                            className="px-3 py-1 rounded-md bg-accent/20 text-accent text-[11px] font-medium hover:bg-accent/30 transition-colors"
                        >
                            Save to Engagement
                        </button>
                    )}
                    {status === 'saving' && (
                        <span className="text-[11px] text-accent animate-pulse">Saving...</span>
                    )}
                    {status === 'saved' && (
                        <span className="text-[11px] text-green-400">✓ Saved</span>
                    )}
                    {status === 'error' && (
                        <span className="text-[11px] text-red-400">✗ {error}</span>
                    )}
                </div>
            </div>

            {/* Preview — first 10 lines */}
            {expanded && (
                <div className="px-4 py-3 max-h-[200px] overflow-y-auto">
                    <pre className="text-[11px] text-text-secondary font-mono whitespace-pre-wrap leading-relaxed">
                        {content.split('\n').slice(0, 20).join('\n')}
                        {lines > 20 ? `\n... (${lines - 20} more lines)` : ''}
                    </pre>
                </div>
            )}

            {/* Saved path */}
            {status === 'saved' && savedPath && (
                <div className="px-4 py-2 border-t border-white/[0.06]">
                    <span className="text-[10px] text-text-tertiary">
                        → {savedPath}
                    </span>
                </div>
            )}
        </div>
    );
}
