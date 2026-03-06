import { useState, useRef, useEffect } from 'react';

interface Bookmark {
    name: string;
    url: string;
}

interface Props {
    tenantId: string;
    bookmarks: Bookmark[];
    initialUrl?: string;
}

// Extend JSX for webview tag
declare global {
    namespace JSX {
        interface IntrinsicElements {
            webview: React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & {
                src?: string;
                partition?: string;
                allowpopups?: string;
                nodeintegration?: string;
            };
        }
    }
}

export default function BrowserTab({ tenantId, bookmarks, initialUrl }: Props) {
    const [url, setUrl] = useState(initialUrl || 'https://www.google.com');
    const [inputUrl, setInputUrl] = useState('');
    const [isSecure, setIsSecure] = useState(true);
    const webviewRef = useRef<any>(null);

    // Navigate when initialUrl changes from outside (e.g. clicking a Jira ticket)
    useEffect(() => {
        if (initialUrl && webviewRef.current?.loadURL) {
            webviewRef.current.loadURL(initialUrl);
            setUrl(initialUrl);
        }
    }, [initialUrl]);

    // Listen for navigation events on the webview
    useEffect(() => {
        const wv = webviewRef.current;
        if (!wv) return;

        const handleNav = () => {
            const currentUrl = wv.getURL?.();
            if (currentUrl) {
                setUrl(currentUrl);
                setIsSecure(currentUrl.startsWith('https://'));
            }
        };

        // Intercept popups (OAuth, login flows) and load them inline
        const handleNewWindow = (e: any) => {
            e.preventDefault();
            if (e.url && wv.loadURL) {
                wv.loadURL(e.url);
            }
        };

        const handleReady = () => {
            wv.addEventListener('did-navigate', handleNav);
            wv.addEventListener('did-navigate-in-page', handleNav);
            wv.addEventListener('new-window', handleNewWindow);
        };

        wv.addEventListener('dom-ready', handleReady);

        return () => {
            wv.removeEventListener('dom-ready', handleReady);
            try {
                wv.removeEventListener('did-navigate', handleNav);
                wv.removeEventListener('did-navigate-in-page', handleNav);
                wv.removeEventListener('new-window', handleNewWindow);
            } catch { /* cleanup */ }
        };
    }, []);

    const navigate = (targetUrl: string) => {
        const fullUrl = targetUrl.match(/^https?:\/\//) ? targetUrl : `https://${targetUrl}`;
        const wv = webviewRef.current;
        if (wv?.loadURL) {
            wv.loadURL(fullUrl);
        }
        setUrl(fullUrl);
        setInputUrl('');
    };

    const goBack = () => webviewRef.current?.goBack?.();
    const goForward = () => webviewRef.current?.goForward?.();
    const reload = () => webviewRef.current?.reload?.();

    return (
        <div className="h-full flex flex-col overflow-hidden gap-[1px]">
            {/* Browser Chrome Bar */}
            <div className="glass-panel-flat flex items-center gap-2 px-3 py-2 shrink-0">
                {/* Navigation buttons */}
                <div className="flex items-center gap-1">
                    <button
                        onClick={goBack}
                        className="glass-button-secondary w-7 h-7 flex items-center justify-center text-[12px] rounded-md"
                    >
                        ←
                    </button>
                    <button
                        onClick={goForward}
                        className="glass-button-secondary w-7 h-7 flex items-center justify-center text-[12px] rounded-md"
                    >
                        →
                    </button>
                    <button
                        onClick={reload}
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

            {/* Browser content — inline webview, uses remaining height */}
            <webview
                ref={webviewRef}
                src="https://www.google.com"
                partition={`persist:${tenantId}`}
                allowpopups="true"
                className="flex-1"
                style={{ minHeight: 0, border: 'none' }}
            />
        </div>
    );
}
