import { useState, useEffect, useCallback } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface OpenTab {
    path: string;
    filename: string;
    ext: string;
    content: string;
    loading: boolean;
}

interface Props {
    selectedDoc: string | null;
    onSelectDoc: (doc: string | null) => void;
}

export default function DocumentViewer({ selectedDoc, onSelectDoc }: Props) {
    const [tabs, setTabs] = useState<OpenTab[]>([]);
    const [activeTab, setActiveTab] = useState<string | null>(null);

    // Open a new tab when selectedDoc changes
    useEffect(() => {
        if (!selectedDoc) return;

        const filename = selectedDoc.split('/').pop() || selectedDoc;
        const ext = filename.split('.').pop()?.toLowerCase() || '';

        // Use functional updater to read latest tabs state (avoids stale closure in StrictMode)
        let alreadyOpen = false;
        setTabs(prev => {
            if (prev.some(t => t.path === selectedDoc)) {
                alreadyOpen = true;
                return prev; // no change
            }
            const newTab: OpenTab = { path: selectedDoc, filename, ext, content: '', loading: true };
            return [...prev, newTab];
        });
        setActiveTab(selectedDoc);

        if (!alreadyOpen) {
            // Load file content
            loadFile(selectedDoc, ext).then(content => {
                setTabs(prev => prev.map(t =>
                    t.path === selectedDoc ? { ...t, content, loading: false } : t
                ));
            });
        }
    }, [selectedDoc]);

    const loadFile = useCallback(async (path: string, ext: string): Promise<string> => {
        try {
            // Try Electron IPC first
            if (window.electronAPI?.openFile) {
                const buffer = await window.electronAPI.openFile(path);
                const bytes = new Uint8Array(buffer);
                const decoder = new TextDecoder('utf-8');

                if (ext === 'pdf') {
                    return `[PDF file: ${path}]\n\nPDF preview requires pdfjs-dist. File loaded (${bytes.length} bytes).`;
                }

                if (ext === 'docx') {
                    // Basic DOCX: extract text from word/document.xml inside the ZIP
                    // For full rendering, install mammoth
                    return `[DOCX file: ${path}]\n\nDOCX preview requires mammoth. File loaded (${bytes.length} bytes).`;
                }

                // Text-based files (md, txt, yaml, json, tf, etc.)
                return decoder.decode(bytes);
            }

            // Fallback: fetch via API
            const res = await fetch(`http://localhost:3000/files?path=${encodeURIComponent(path)}`);
            if (res.ok) return await res.text();
            return `Failed to load: ${path}`;
        } catch (err) {
            return `Error loading file: ${err instanceof Error ? err.message : 'unknown'}`;
        }
    }, []);

    const closeTab = (path: string) => {
        setTabs(prev => prev.filter(t => t.path !== path));
        if (activeTab === path) {
            const remaining = tabs.filter(t => t.path !== path);
            setActiveTab(remaining.length > 0 ? remaining[remaining.length - 1].path : null);
            if (remaining.length === 0) onSelectDoc(null);
        }
    };

    const currentTab = tabs.find(t => t.path === activeTab);

    if (tabs.length === 0) return null;

    // Color-coded tab dot
    const dotColor = (ext: string) =>
        ext === 'pdf' ? '#f87171' :
            ext === 'md' ? '#60a5fa' :
                ext === 'docx' ? '#3b82f6' :
                    ext === 'yaml' || ext === 'yml' || ext === 'json' ? '#fbbf24' :
                        ext === 'tf' || ext === 'ts' || ext === 'js' || ext === 'py' ? '#a78bfa' :
                            '#6b7280';

    return (
        <div className="flex flex-col h-full overflow-hidden">
            {/* Tab bar */}
            <div className="flex items-center gap-0 border-b border-white/[0.06] shrink-0 overflow-x-auto"
                style={{ scrollbarWidth: 'none' }}>
                {tabs.map(tab => (
                    <div
                        key={tab.path}
                        className={`flex items-center gap-1.5 px-3 h-8 text-[11px] cursor-pointer shrink-0 transition-colors border-r border-white/[0.04] ${activeTab === tab.path
                            ? 'bg-white/[0.06] text-white'
                            : 'text-text-tertiary hover:text-text-secondary hover:bg-white/[0.03]'
                            }`}
                        onClick={() => setActiveTab(tab.path)}
                        title={tab.path}
                    >
                        <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: dotColor(tab.ext) }} />
                        <span className="truncate max-w-[120px]" style={{ fontFamily: '-apple-system, monospace' }}>
                            {tab.filename}
                        </span>
                        <button
                            onClick={e => { e.stopPropagation(); closeTab(tab.path); }}
                            className="text-text-tertiary hover:text-white transition-colors ml-1 text-[10px]"
                        >
                            ✕
                        </button>
                    </div>
                ))}
            </div>

            {/* Content area */}
            <div className="flex-1 overflow-y-auto px-6 py-5">
                {currentTab?.loading ? (
                    <div className="flex items-center justify-center h-full">
                        <span className="text-[12px] text-text-tertiary">Loading...</span>
                    </div>
                ) : currentTab ? (
                    <div className="prose-glass text-[13px] max-w-none">
                        {currentTab.ext === 'md' ? (
                            <ReactMarkdown remarkPlugins={[remarkGfm]}>
                                {currentTab.content}
                            </ReactMarkdown>
                        ) : (
                            <pre className="whitespace-pre-wrap break-words text-[12px] text-text-secondary leading-relaxed"
                                style={{ fontFamily: "'SF Mono', Menlo, monospace" }}>
                                {currentTab.content}
                            </pre>
                        )}
                    </div>
                ) : null}
            </div>
        </div>
    );
}
