import { useState, useRef, useEffect, useCallback } from 'react';

interface Bookmark {
    name: string;
    url: string;
}

interface Props {
    tenantId: string;
    bookmarks: Bookmark[];
}

export default function BrowserTab({ tenantId, bookmarks }: Props) {
    const [url, setUrl] = useState('https://www.google.com');
    const [inputUrl, setInputUrl] = useState('');
    const [isSecure, setIsSecure] = useState(true);
    const containerRef = useRef<HTMLDivElement>(null);
    const api = window.electronAPI;

    // Position the WebContentsView over this component
    const updateViewBounds = useCallback(() => {
        if (!containerRef.current || !api) return;
        const rect = containerRef.current.getBoundingClientRect();
        api.browserShow(tenantId, {
            x: Math.round(rect.x),
            y: Math.round(rect.y),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
        });
    }, [tenantId, api]);

    useEffect(() => {
        updateViewBounds();
        window.addEventListener('resize', updateViewBounds);
        return () => {
            window.removeEventListener('resize', updateViewBounds);
            api?.browserHide(tenantId);
        };
    }, [tenantId, updateViewBounds, api]);

    // Poll URL changes
    useEffect(() => {
        if (!api) return;
        const interval = setInterval(async () => {
            const currentUrl = await api.browserGetUrl(tenantId);
            if (currentUrl && currentUrl !== url) {
                setUrl(currentUrl);
                setIsSecure(currentUrl.startsWith('https://'));
            }
        }, 1000);
        return () => clearInterval(interval);
    }, [tenantId, url, api]);

    const navigate = (targetUrl: string) => {
        const fullUrl = targetUrl.match(/^https?:\/\//) ? targetUrl : `https://${targetUrl}`;
        api?.browserNavigate(tenantId, fullUrl);
        setUrl(fullUrl);
        setInputUrl('');
    };

    // Fallback for non-Electron (dev in regular browser)
    if (!api) {
        return (
            <div className="flex-1 flex flex-col overflow-hidden">
                <div className="glass-panel flex-1 flex items-center justify-center">
                    <div className="text-center opacity-40">
                        <p className="text-[14px] text-text-secondary">Embedded Browser</p>
                        <p className="text-[12px] text-text-tertiary mt-1">
                            Available in Electron desktop app
                        </p>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="flex-1 flex flex-col overflow-hidden gap-[1px]">
            {/* Browser Chrome Bar */}
            <div className="glass-panel-flat flex items-center gap-2 px-3 py-2 shrink-0">
                {/* Navigation buttons */}
                <div className="flex items-center gap-1">
                    <button
                        onClick={() => api.browserBack(tenantId)}
                        className="glass-button-secondary w-7 h-7 flex items-center justify-center text-[12px] rounded-md"
                    >
                        ←
                    </button>
                    <button
                        onClick={() => api.browserForward(tenantId)}
                        className="glass-button-secondary w-7 h-7 flex items-center justify-center text-[12px] rounded-md"
                    >
                        →
                    </button>
                    <button
                        onClick={() => api.browserRefresh(tenantId)}
                        className="glass-button-secondary w-7 h-7 flex items-center justify-center text-[12px] rounded-md"
                    >
                        ↻
                    </button>
                </div>

                {/* URL bar */}
                <div className="flex-1 flex items-center">
                    <div className="glass-input flex items-center w-full px-3 py-1.5">
                        <span className="text-[11px] mr-1.5 shrink-0">
                            {isSecure ? '🔒' : '⚠️'}
                        </span>
                        <input
                            type="text"
                            value={inputUrl || url}
                            onChange={e => setInputUrl(e.target.value)}
                            onFocus={() => setInputUrl(url)}
                            onBlur={() => !inputUrl && setInputUrl('')}
                            onKeyDown={e => {
                                if (e.key === 'Enter' && inputUrl) {
                                    navigate(inputUrl);
                                }
                            }}
                            className="bg-transparent border-none outline-none flex-1 text-[12px] text-text-primary font-mono"
                            placeholder="Enter URL..."
                        />
                    </div>
                </div>
            </div>

            {/* Bookmarks bar */}
            {bookmarks.length > 0 && (
                <div className="glass-panel-flat flex items-center gap-1.5 px-3 py-1.5 shrink-0 overflow-x-auto">
                    {bookmarks.map(bm => (
                        <button
                            key={bm.url}
                            onClick={() => navigate(bm.url)}
                            className="pill-badge pill-badge-blue text-[10px] cursor-pointer hover:bg-accent/20 transition-colors shrink-0"
                        >
                            {bm.name}
                        </button>
                    ))}
                </div>
            )}

            {/* Browser content area — WebContentsView overlays this */}
            <div
                ref={containerRef}
                className="flex-1 relative"
                style={{ minHeight: 0 }}
            >
                {/* WebContentsView renders on top of this div */}
                <div className="absolute inset-0 flex items-center justify-center bg-black/20 rounded-b-xl">
                    <span className="text-[12px] text-text-tertiary">Loading browser...</span>
                </div>
            </div>
        </div>
    );
}
