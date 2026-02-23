import { useState, useEffect, useCallback, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface OpenTab {
    path: string;
    filename: string;
    ext: string;
    content: string;
    loading: boolean;
    editContent?: string;
    dirty?: boolean;
}

interface Props {
    selectedDoc: string | null;
    onSelectDoc: (doc: string | null) => void;
}

export default function DocumentViewer({ selectedDoc, onSelectDoc }: Props) {
    const [tabs, setTabs] = useState<OpenTab[]>([]);
    const [activeTab, setActiveTab] = useState<string | null>(null);
    const [editMode, setEditMode] = useState(false);
    const editorRef = useRef<HTMLTextAreaElement>(null);

    // Open a new tab when selectedDoc changes
    useEffect(() => {
        if (!selectedDoc) return;

        const filename = selectedDoc.split('/').pop() || selectedDoc;
        const ext = filename.split('.').pop()?.toLowerCase() || '';

        let alreadyOpen = false;
        setTabs(prev => {
            if (prev.some(t => t.path === selectedDoc)) {
                alreadyOpen = true;
                return prev;
            }
            const newTab: OpenTab = { path: selectedDoc, filename, ext, content: '', loading: true };
            return [...prev, newTab];
        });
        setActiveTab(selectedDoc);

        if (!alreadyOpen) {
            loadFile(selectedDoc, ext).then(content => {
                setTabs(prev => prev.map(t =>
                    t.path === selectedDoc ? { ...t, content, editContent: content, loading: false } : t
                ));
            });
        }
    }, [selectedDoc]);

    const loadFile = useCallback(async (path: string, ext: string): Promise<string> => {
        try {
            if (window.electronAPI?.openFile) {
                const buffer = await window.electronAPI.openFile(path);
                const bytes = new Uint8Array(buffer);
                const decoder = new TextDecoder('utf-8');

                if (ext === 'pdf') {
                    return `[PDF file: ${path}]\n\nPDF preview requires pdfjs-dist. File loaded (${bytes.length} bytes).`;
                }
                if (ext === 'docx') {
                    return `[DOCX file: ${path}]\n\nDOCX preview requires mammoth. File loaded (${bytes.length} bytes).`;
                }
                return decoder.decode(bytes);
            }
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

    const saveCurrentTab = useCallback(async () => {
        const tab = tabs.find(t => t.path === activeTab);
        if (!tab || !tab.dirty || !tab.editContent) return;

        const ok = await window.electronAPI?.writeTextFile(tab.path, tab.editContent);
        if (ok) {
            setTabs(prev => prev.map(t =>
                t.path === tab.path ? { ...t, content: t.editContent!, dirty: false } : t
            ));
        }
    }, [tabs, activeTab]);

    // Cmd+S to save
    useEffect(() => {
        const handler = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 's') {
                e.preventDefault();
                saveCurrentTab();
            }
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [saveCurrentTab]);

    // Auto-focus editor when entering edit mode
    useEffect(() => {
        if (editMode && editorRef.current) {
            editorRef.current.focus();
        }
    }, [editMode, activeTab]);

    const currentTab = tabs.find(t => t.path === activeTab);
    const isTextEditable = currentTab && !['pdf', 'docx'].includes(currentTab.ext);

    if (tabs.length === 0) return null;

    const dotColor = (ext: string, dirty?: boolean) =>
        dirty ? '#f59e0b' :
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
                        <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: dotColor(tab.ext, tab.dirty) }} />
                        <span className="truncate max-w-[120px]" style={{ fontFamily: '-apple-system, monospace' }}>
                            {tab.filename}{tab.dirty ? ' •' : ''}
                        </span>
                        <button
                            onClick={e => { e.stopPropagation(); closeTab(tab.path); }}
                            className="text-text-tertiary hover:text-white transition-colors ml-1 text-[10px]"
                        >
                            ✕
                        </button>
                    </div>
                ))}
                {/* Edit/Preview toggle */}
                {isTextEditable && (
                    <button
                        onClick={() => setEditMode(!editMode)}
                        className={`ml-auto px-3 h-8 text-[10px] shrink-0 transition-colors ${editMode ? 'text-accent' : 'text-text-tertiary hover:text-text-secondary'}`}
                        title={editMode ? 'Switch to preview' : 'Switch to edit'}
                    >
                        {editMode ? '👁 Preview' : '✏️ Edit'}
                    </button>
                )}
            </div>

            {/* Content area */}
            <div className="flex-1 overflow-y-auto px-6 py-5">
                {currentTab?.loading ? (
                    <div className="flex items-center justify-center h-full">
                        <span className="text-[12px] text-text-tertiary">Loading...</span>
                    </div>
                ) : currentTab && editMode && isTextEditable ? (
                    <textarea
                        ref={editorRef}
                        value={currentTab.editContent ?? currentTab.content}
                        onChange={e => {
                            const val = e.target.value;
                            setTabs(prev => prev.map(t =>
                                t.path === currentTab.path ? { ...t, editContent: val, dirty: val !== t.content } : t
                            ));
                        }}
                        className="w-full h-full bg-transparent text-[13px] text-text-secondary leading-relaxed resize-none outline-none border-none"
                        style={{ fontFamily: "'SF Mono', Menlo, monospace", minHeight: '100%' }}
                        spellCheck={false}
                    />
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
