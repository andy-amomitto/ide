import { useState, useEffect } from 'react';

interface JiraTicket {
    key: string;
    summary: string;
    status: string;
    priority: 'Highest' | 'High' | 'Medium' | 'Low' | 'Lowest';
    assignee?: string;
    updated: string;
    url: string;
}

interface Transition {
    id: string;
    name: string;
}

interface Props {
    ticket: JiraTicket;
    engagementPath: string;
    onClose: () => void;
    onRefresh: () => void;
    onOpenExternal: (url: string) => void;
}

const priorityConfig: Record<string, { color: string; icon: string }> = {
    Highest: { color: '#ef4444', icon: '⬆️' },
    High: { color: '#f97316', icon: '↑' },
    Medium: { color: '#eab308', icon: '→' },
    Low: { color: '#3b82f6', icon: '↓' },
    Lowest: { color: '#6b7280', icon: '⬇️' },
};

const statusColors: Record<string, string> = {
    'To Do': '#6b7280',
    'In Progress': '#eab308',
    'Client Review': '#f97316',
    'Amomitto Review': '#a855f7',
    'Done': '#22c55e',
    'Cancelled': '#ef4444',
    'Backlog': '#6b7280',
};

export default function JiraTicketPanel({ ticket, engagementPath, onClose, onRefresh, onOpenExternal }: Props) {
    const [transitions, setTransitions] = useState<Transition[]>([]);
    const [comment, setComment] = useState('');
    const [addingComment, setAddingComment] = useState(false);
    const [transitioning, setTransitioning] = useState(false);

    // Fetch available transitions
    useEffect(() => {
        window.electronAPI?.integrationsWriteJira(engagementPath, 'get_transitions', { issue_key: ticket.key })
            .then((result: any) => {
                if (result?.transitions) setTransitions(result.transitions);
            })
            .catch(() => { });
    }, [ticket.key, engagementPath]);

    const handleTransition = async (transitionId: string) => {
        setTransitioning(true);
        try {
            await window.electronAPI?.integrationsWriteJira(engagementPath, 'transition', {
                issue_key: ticket.key,
                transition_id: transitionId,
            });
            onRefresh();
        } catch (err) {
            console.error('Transition failed:', err);
        }
        setTransitioning(false);
    };

    const handleAddComment = async () => {
        if (!comment.trim()) return;
        setAddingComment(true);
        try {
            await window.electronAPI?.integrationsWriteJira(engagementPath, 'comment', {
                issue_key: ticket.key,
                body: comment.trim(),
            });
            setComment('');
        } catch (err) {
            console.error('Comment failed:', err);
        }
        setAddingComment(false);
    };

    const pri = priorityConfig[ticket.priority] || priorityConfig.Medium;
    const statusColor = statusColors[ticket.status] || '#6b7280';

    return (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center" onClick={onClose}>
            {/* Backdrop */}
            <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" />

            {/* Panel */}
            <div
                className="relative rounded-xl shadow-2xl w-[520px] max-h-[80vh] overflow-hidden flex flex-col"
                style={{
                    background: 'rgba(24, 24, 32, 0.98)',
                    border: '1px solid rgba(255,255,255,0.08)',
                }}
                onClick={e => e.stopPropagation()}
            >
                {/* Header */}
                <div className="px-5 pt-4 pb-3 flex items-start justify-between gap-3" style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                    <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1.5">
                            <span className="text-[11px] font-mono text-accent/80">{ticket.key}</span>
                            <span
                                className="text-[9px] px-2 py-0.5 rounded-full font-medium"
                                style={{ background: `${statusColor}20`, color: statusColor }}
                            >
                                {ticket.status}
                            </span>
                        </div>
                        <h2 className="text-[14px] text-white font-medium leading-snug">{ticket.summary}</h2>
                    </div>
                    <button
                        onClick={onClose}
                        className="text-text-tertiary hover:text-white transition-colors text-[16px] shrink-0 mt-0.5"
                    >
                        ✕
                    </button>
                </div>

                {/* Details */}
                <div className="px-5 py-3 space-y-3 overflow-y-auto flex-1" style={{ scrollbarWidth: 'thin' }}>
                    {/* Meta row */}
                    <div className="grid grid-cols-3 gap-3">
                        <div>
                            <div className="text-[9px] text-text-tertiary uppercase tracking-wider mb-0.5">Priority</div>
                            <div className="flex items-center gap-1.5">
                                <span style={{ color: pri.color }}>{pri.icon}</span>
                                <span className="text-[11px] text-text-secondary">{ticket.priority}</span>
                            </div>
                        </div>
                        <div>
                            <div className="text-[9px] text-text-tertiary uppercase tracking-wider mb-0.5">Assignee</div>
                            <span className="text-[11px] text-text-secondary">{ticket.assignee || 'Unassigned'}</span>
                        </div>
                        <div>
                            <div className="text-[9px] text-text-tertiary uppercase tracking-wider mb-0.5">Updated</div>
                            <span className="text-[11px] text-text-secondary">{ticket.updated}</span>
                        </div>
                    </div>

                    {/* Transition buttons */}
                    {transitions.length > 0 && (
                        <div>
                            <div className="text-[9px] text-text-tertiary uppercase tracking-wider mb-1.5">Move to</div>
                            <div className="flex flex-wrap gap-1.5">
                                {transitions.map(t => (
                                    <button
                                        key={t.id}
                                        onClick={() => handleTransition(t.id)}
                                        disabled={transitioning || t.name === ticket.status}
                                        className={`px-3 py-1 rounded-md text-[10px] font-medium transition-colors ${t.name === ticket.status
                                            ? 'bg-white/[0.04] text-text-tertiary cursor-default'
                                            : 'bg-white/[0.06] text-text-primary hover:bg-accent/20 hover:text-accent cursor-pointer'
                                            }`}
                                    >
                                        {transitioning ? '...' : t.name}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Add comment */}
                    <div>
                        <div className="text-[9px] text-text-tertiary uppercase tracking-wider mb-1.5">Add Comment</div>
                        <textarea
                            value={comment}
                            onChange={e => setComment(e.target.value)}
                            placeholder="Write a comment..."
                            className="w-full bg-white/[0.04] text-[11px] text-text-secondary rounded-lg px-3 py-2 outline-none resize-none border border-transparent focus:border-accent/30 transition-colors"
                            style={{ fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif', minHeight: 60 }}
                        />
                        {comment.trim() && (
                            <button
                                onClick={handleAddComment}
                                disabled={addingComment}
                                className="mt-1.5 px-3 py-1 rounded-md text-[10px] font-medium bg-accent/20 text-accent hover:bg-accent/30 transition-colors"
                            >
                                {addingComment ? 'Posting...' : 'Post Comment'}
                            </button>
                        )}
                    </div>
                </div>

                {/* Footer */}
                <div className="px-5 py-3 flex items-center justify-between" style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                    <button
                        onClick={() => onOpenExternal(ticket.url)}
                        className="text-[10px] text-accent/70 hover:text-accent transition-colors flex items-center gap-1"
                    >
                        ↗ Open in Jira
                    </button>
                    <button
                        onClick={onClose}
                        className="px-3 py-1 rounded-md text-[10px] text-text-tertiary hover:text-text-primary bg-white/[0.04] hover:bg-white/[0.08] transition-colors"
                    >
                        Close
                    </button>
                </div>
            </div>
        </div>
    );
}
