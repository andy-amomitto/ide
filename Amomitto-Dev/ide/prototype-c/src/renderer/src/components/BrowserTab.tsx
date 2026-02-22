import { useState, useRef, KeyboardEvent } from 'react';

interface Props {
    tenantId: string;
}

const BOOKMARKS = [
    { label: 'Vanta', url: 'https://app.vanta.com' },
    { label: 'AWS Console', url: 'https://console.aws.amazon.com' },
    { label: 'Google Admin', url: 'https://admin.google.com' },
];

export default function BrowserTab({ tenantId }: Props) {
    const [url, setUrl] = useState('');
    const inputRef = useRef<HTMLInputElement>(null);

    const navigate = (targetUrl: string) => {
        let finalUrl = targetUrl;
        if (!finalUrl.startsWith('http://') && !finalUrl.startsWith('https://')) {
            finalUrl = 'https://' + finalUrl;
        }
        setUrl(finalUrl);
        window.electronAPI?.navigateBrowser(tenantId, finalUrl);
    };

    const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter' && url.trim()) {
            navigate(url.trim());
        }
    };

    return (
        <div className="glass-panel flex-1 flex flex-col overflow-hidden h-full">
            {/* URL bar */}
            <div className="flex items-center gap-2 px-3 py-2 border-b border-white/[0.06] shrink-0">
                {/* Navigation controls */}
                <div className="flex items-center gap-1">
                    <button
                        onClick={() => window.electronAPI?.browserGoBack(tenantId)}
                        className="text-[13px] text-text-tertiary hover:text-white transition-colors px-1"
                        title="Back"
                    >
                        ‹
                    </button>
                    <button
                        onClick={() => window.electronAPI?.browserGoForward(tenantId)}
                        className="text-[13px] text-text-tertiary hover:text-white transition-colors px-1"
                        title="Forward"
                    >
                        ›
                    </button>
                    <button
                        onClick={() => window.electronAPI?.browserReload(tenantId)}
                        className="text-[11px] text-text-tertiary hover:text-white transition-colors px-1"
                        title="Reload"
                    >
                        ↻
                    </button>
                </div>

                {/* URL input */}
                <input
                    ref={inputRef}
                    type="text"
                    value={url}
                    onChange={e => setUrl(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Enter URL..."
                    className="glass-input flex-1 px-3 py-1.5 text-[12px] font-mono"
                />
            </div>

            {/* Bookmark pills */}
            <div className="flex items-center gap-2 px-3 py-1.5 border-b border-white/[0.04] shrink-0">
                {BOOKMARKS.map(bm => (
                    <button
                        key={bm.label}
                        onClick={() => navigate(bm.url)}
                        className="pill-badge pill-badge-blue text-[10px] cursor-pointer hover:bg-accent/30 transition-colors"
                    >
                        {bm.label}
                    </button>
                ))}
            </div>

            {/* Content area — WebContentsView is overlaid by Electron, this is just a spacer */}
            <div className="flex-1 flex items-center justify-center">
                <span className="text-[12px] text-text-tertiary opacity-30">
                    Browser content renders via WebContentsView
                </span>
            </div>
        </div>
    );
}
