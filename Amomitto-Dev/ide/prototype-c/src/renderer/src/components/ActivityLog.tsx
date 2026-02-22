import { useState, useEffect, useRef } from 'react';

interface ActivityEntry {
    type: 'info' | 'success' | 'error';
    step: string;
    message: string;
    timestamp: string;
}

const ICON_MAP: Record<string, string> = {
    info: '⟳',
    success: '✓',
    error: '✗',
};

export default function ActivityLog() {
    const [expanded, setExpanded] = useState(false);
    const [entries, setEntries] = useState<ActivityEntry[]>([]);
    const scrollRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const eventSource = new EventSource('http://localhost:3000/events');

        eventSource.onmessage = (event) => {
            try {
                const entry: ActivityEntry = JSON.parse(event.data);
                setEntries(prev => [...prev.slice(-100), entry]); // keep last 100
            } catch { }
        };

        return () => eventSource.close();
    }, []);

    useEffect(() => {
        if (scrollRef.current && expanded) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [entries, expanded]);

    const formatTime = (ts: string) => {
        const d = new Date(ts);
        return d.toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    };

    return (
        <div className="border-t border-white/[0.06]">
            <button
                onClick={() => setExpanded(!expanded)}
                className="w-full flex items-center justify-between px-4 py-2 text-[11px] text-text-secondary hover:text-text-primary transition-colors"
            >
                <span className="font-semibold uppercase tracking-wider">
                    Activity {entries.length > 0 && `(${entries.length})`}
                </span>
                <span className="text-[10px]">{expanded ? '▼' : '▲'}</span>
            </button>
            {expanded && (
                <div
                    ref={scrollRef}
                    className="max-h-40 overflow-y-auto px-4 pb-3 space-y-0.5 font-mono text-[11px]"
                >
                    {entries.length === 0 && (
                        <p className="text-text-tertiary italic text-center py-2">
                            No activity yet — send a chat message to see pipeline events
                        </p>
                    )}
                    {entries.map((entry, i) => (
                        <div
                            key={i}
                            className={`flex gap-2 ${entry.type === 'success' ? 'text-green-400' :
                                    entry.type === 'error' ? 'text-red-400' :
                                        'text-text-secondary'
                                }`}
                        >
                            <span className="text-text-tertiary shrink-0">
                                [{formatTime(entry.timestamp)}]
                            </span>
                            <span className="shrink-0">
                                {ICON_MAP[entry.type] || '·'}
                            </span>
                            <span className="truncate">{entry.message}</span>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
