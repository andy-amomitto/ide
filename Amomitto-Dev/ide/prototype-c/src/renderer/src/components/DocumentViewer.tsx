import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import Prism from 'prismjs';
import 'prismjs/components/prism-yaml';
import 'prismjs/components/prism-json';
import 'prismjs/components/prism-python';
import 'prismjs/components/prism-typescript';
import 'prismjs/components/prism-javascript';
import 'prismjs/components/prism-bash';
import 'prismjs/components/prism-markdown';
import 'prismjs/components/prism-hcl';
import 'prismjs/components/prism-css';

interface OpenTab {
    path: string;
    filename: string;
    ext: string;
    content: string;
    loading: boolean;
    editContent?: string;
    dirty?: boolean;
    blobUrl?: string;  // for binary files (PDF, images)
}

export interface ChatReference {
    path: string;
    filename: string;
    startLine: number;
    endLine: number;
    selectedText: string;
}

interface Props {
    selectedDoc: string | null;
    onSelectDoc: (doc: string | null) => void;
    onChatReference?: (ref: ChatReference) => void;
}

// Map file extension to Prism language
const extToLang: Record<string, string> = {
    ts: 'typescript', tsx: 'typescript', js: 'javascript', jsx: 'javascript',
    py: 'python', yaml: 'yaml', yml: 'yaml', json: 'json',
    sh: 'bash', bash: 'bash', zsh: 'bash', tf: 'hcl', hcl: 'hcl',
    css: 'css', md: 'markdown', txt: 'text',
};

export default function DocumentViewer({ selectedDoc, onSelectDoc, onChatReference }: Props) {
    const [tabs, setTabs] = useState<OpenTab[]>([]);
    const [activeTab, setActiveTab] = useState<string | null>(null);
    const [editMode, setEditMode] = useState(false);
    const editorRef = useRef<HTMLTextAreaElement>(null);
    const codeRef = useRef<HTMLDivElement>(null);
    const [floatingBtn, setFloatingBtn] = useState<{ x: number; y: number; text: string; startLine: number; endLine: number } | null>(null);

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
            return [...prev, { path: selectedDoc, filename, ext, content: '', loading: true }];
        });
        setActiveTab(selectedDoc);

        if (!alreadyOpen) {
            loadFile(selectedDoc, ext).then(result => {
                setTabs(prev => prev.map(t =>
                    t.path === selectedDoc
                        ? { ...t, content: result.content, editContent: result.content, blobUrl: result.blobUrl, loading: false }
                        : t
                ));
            });
        }
    }, [selectedDoc]);

    const loadFile = useCallback(async (path: string, ext: string): Promise<{ content: string; blobUrl?: string }> => {
        try {
            if (window.electronAPI?.openFile) {
                const buffer = await window.electronAPI.openFile(path);
                const bytes = new Uint8Array(buffer);

                // Binary files: create blob URL for rendering
                if (ext === 'pdf') {
                    const blob = new Blob([bytes], { type: 'application/pdf' });
                    const blobUrl = URL.createObjectURL(blob);
                    return { content: `PDF: ${path} (${Math.round(bytes.length / 1024)}KB)`, blobUrl };
                }

                if (ext === 'docx') {
                    return { content: `[DOCX file: ${path}]\n\nDOCX preview coming soon. File loaded (${bytes.length} bytes).` };
                }

                const decoder = new TextDecoder('utf-8');
                return { content: decoder.decode(bytes) };
            }
            const res = await fetch(`http://localhost:3000/files?path=${encodeURIComponent(path)}`);
            if (res.ok) return { content: await res.text() };
            return { content: `Failed to load: ${path}` };
        } catch (err) {
            return { content: `Error loading file: ${err instanceof Error ? err.message : 'unknown'}` };
        }
    }, []);

    const closeTab = (path: string) => {
        // Revoke blob URL to prevent memory leaks
        const closing = tabs.find(t => t.path === path);
        if (closing?.blobUrl) URL.revokeObjectURL(closing.blobUrl);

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

    // Cmd+S to save, Cmd+L to chat about selection
    useEffect(() => {
        const handler = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 's') {
                e.preventDefault();
                saveCurrentTab();
            }
            // Cmd+L — send selection to chat
            if ((e.metaKey || e.ctrlKey) && e.key === 'l') {
                e.preventDefault();
                const tab = tabs.find(t => t.path === activeTab);
                if (!tab || !onChatReference) return;

                let text = '';
                let startLine = 1;
                let endLine = 1;

                if (editMode && editorRef.current) {
                    // Textarea: use selectionStart/selectionEnd
                    const ta = editorRef.current;
                    const start = ta.selectionStart;
                    const end = ta.selectionEnd;
                    if (start === end) return;
                    text = ta.value.substring(start, end).trim();
                    const before = ta.value.substring(0, start);
                    startLine = (before.match(/\n/g) || []).length + 1;
                    endLine = startLine + (text.match(/\n/g) || []).length;
                } else {
                    // Code view: use DOM selection
                    const selection = window.getSelection();
                    if (!selection || selection.isCollapsed) return;
                    text = selection.toString().trim();
                    if (codeRef.current) {
                        const range = selection.getRangeAt(0);
                        const pre = range.cloneRange();
                        pre.selectNodeContents(codeRef.current);
                        pre.setEnd(range.startContainer, range.startOffset);
                        const textBefore = pre.toString();
                        startLine = (textBefore.match(/\n/g) || []).length + 1;
                        endLine = startLine + (text.match(/\n/g) || []).length;
                    }
                    selection.removeAllRanges();
                }

                if (!text || text.length < 3) return;
                console.log('[CMD-L] Sending to chat:', { file: tab.filename, startLine, endLine, length: text.length });

                onChatReference({
                    path: tab.path,
                    filename: tab.filename,
                    startLine,
                    endLine,
                    selectedText: text,
                });
            }
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [saveCurrentTab, editMode, tabs, activeTab, onChatReference]);

    // Auto-focus editor when entering edit mode
    useEffect(() => {
        if (editMode && editorRef.current) editorRef.current.focus();
    }, [editMode, activeTab]);

    // Handle text selection for "Chat about this" floating button
    const handleMouseUp = useCallback(() => {
        const selection = window.getSelection();
        if (!selection || selection.isCollapsed || !codeRef.current) {
            setFloatingBtn(null);
            return;
        }
        const text = selection.toString().trim();
        if (!text || text.length < 3) { setFloatingBtn(null); return; }

        // Calculate line numbers from the selection
        const range = selection.getRangeAt(0);
        const preSelectionRange = range.cloneRange();
        preSelectionRange.selectNodeContents(codeRef.current);
        preSelectionRange.setEnd(range.startContainer, range.startOffset);
        const textBefore = preSelectionRange.toString();
        const startLine = (textBefore.match(/\n/g) || []).length + 1;
        const endLine = startLine + (text.match(/\n/g) || []).length;

        // Position button near the selection
        const rect = range.getBoundingClientRect();
        const containerRect = codeRef.current.getBoundingClientRect();
        setFloatingBtn({
            x: rect.right - containerRect.left,
            y: rect.top - containerRect.top - 32,
            text,
            startLine,
            endLine,
        });
    }, []);

    // Dismiss floating button on click elsewhere
    useEffect(() => {
        const dismiss = () => {
            const sel = window.getSelection();
            if (!sel || sel.isCollapsed) setFloatingBtn(null);
        };
        document.addEventListener('mousedown', dismiss);
        return () => document.removeEventListener('mousedown', dismiss);
    }, []);

    const currentTab = tabs.find(t => t.path === activeTab);
    const isPdf = currentTab?.ext === 'pdf' && !!currentTab?.blobUrl;
    const isTextEditable = currentTab && !['pdf', 'docx'].includes(currentTab.ext);
    const isMarkdown = currentTab?.ext === 'md';

    // Syntax-highlighted lines for code files
    const highlightedLines = useMemo(() => {
        if (!currentTab || isMarkdown || editMode || currentTab.loading) return [];
        const lang = extToLang[currentTab.ext] || 'text';
        const grammar = Prism.languages[lang];
        if (!grammar) return currentTab.content.split('\n').map(line => escapeHtml(line));
        try {
            const highlighted = Prism.highlight(currentTab.content, grammar, lang);
            return highlighted.split('\n');
        } catch {
            return currentTab.content.split('\n').map(line => escapeHtml(line));
        }
    }, [currentTab?.content, currentTab?.ext, isMarkdown, editMode, currentTab?.loading]);

    if (tabs.length === 0) return null;

    const dotColor = (ext: string, dirty?: boolean) =>
        dirty ? '#f59e0b' :
            ext === 'pdf' ? '#f87171' :
                ext === 'md' ? '#60a5fa' :
                    ext === 'docx' ? '#3b82f6' :
                        ['yaml', 'yml', 'json'].includes(ext) ? '#fbbf24' :
                            ['tf', 'ts', 'tsx', 'js', 'jsx', 'py'].includes(ext) ? '#a78bfa' :
                                '#6b7280';

    return (
        <div className="flex flex-col h-full overflow-hidden">
            {/* Tab bar */}
            <div className="flex items-center gap-0 border-b border-white/[0.06] shrink-0 overflow-x-auto"
                style={{ scrollbarWidth: 'none' }}>
                {tabs.map(tab => (
                    <div key={tab.path}
                        className={`flex items-center gap-1.5 px-3 h-8 text-[11px] cursor-pointer shrink-0 transition-colors border-r border-white/[0.04] ${activeTab === tab.path ? 'bg-white/[0.06] text-white' : 'text-text-tertiary hover:text-text-secondary hover:bg-white/[0.03]'}`}
                        onClick={() => setActiveTab(tab.path)} title={tab.path}>
                        <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: dotColor(tab.ext, tab.dirty) }} />
                        <span className="truncate max-w-[120px]" style={{ fontFamily: '-apple-system, monospace' }}>
                            {tab.filename}{tab.dirty ? ' •' : ''}
                        </span>
                        <button onClick={e => { e.stopPropagation(); closeTab(tab.path); }}
                            className="text-text-tertiary hover:text-white transition-colors ml-1 text-[10px]">✕</button>
                    </div>
                ))}
                {isTextEditable && (
                    <button onClick={() => setEditMode(!editMode)}
                        className={`ml-auto px-3 h-8 text-[10px] shrink-0 transition-colors ${editMode ? 'text-accent' : 'text-text-tertiary hover:text-text-secondary'}`}
                        title={editMode ? 'Switch to preview' : 'Switch to edit'}>
                        {editMode ? '👁 Preview' : '✏️ Edit'}
                    </button>
                )}
            </div>

            {/* Content area */}
            <div className="flex-1 overflow-y-auto relative" style={{ scrollbarWidth: 'thin' }}>
                {currentTab?.loading ? (
                    <div className="flex items-center justify-center h-full">
                        <span className="text-[12px] text-text-tertiary">Loading...</span>
                    </div>
                ) : currentTab && editMode && isTextEditable ? (
                    /* Edit mode — textarea with line numbers */
                    <div className="flex h-full">
                        {/* Line number gutter */}
                        <div
                            className="code-gutter-col shrink-0 select-none text-right pr-3 pt-5 pb-5 overflow-hidden"
                            style={{
                                fontFamily: "'SF Mono', Menlo, monospace",
                                fontSize: 13,
                                lineHeight: '1.65',
                                color: 'var(--text-tertiary)',
                                width: 48,
                                minWidth: 48,
                                borderRight: '1px solid var(--glass-border)',
                                userSelect: 'none',
                            }}
                            ref={(el) => {
                                // Sync gutter scroll with textarea
                                if (!el) return;
                                const ta = editorRef.current;
                                if (ta) {
                                    ta.onscroll = () => { el.scrollTop = ta.scrollTop; };
                                }
                            }}
                        >
                            {(currentTab.editContent ?? currentTab.content).split('\n').map((_, i) => (
                                <div key={i} style={{ height: '1.65em', paddingRight: 8 }}>{i + 1}</div>
                            ))}
                        </div>
                        {/* Editor textarea */}
                        <textarea
                            ref={editorRef}
                            value={currentTab.editContent ?? currentTab.content}
                            onChange={e => {
                                const val = e.target.value;
                                setTabs(prev => prev.map(t =>
                                    t.path === currentTab.path ? { ...t, editContent: val, dirty: val !== t.content } : t
                                ));
                            }}
                            className="flex-1 bg-transparent text-[13px] text-text-secondary resize-none outline-none border-none px-4 py-5"
                            style={{
                                fontFamily: "'SF Mono', Menlo, monospace",
                                lineHeight: '1.65',
                                minHeight: '100%',
                                tabSize: 4,
                            }}
                            spellCheck={false}
                        />
                    </div>
                ) : currentTab && isPdf ? (
                    /* PDF viewer — Chromium built-in */
                    <iframe
                        src={currentTab.blobUrl}
                        className="w-full h-full border-0"
                        title={currentTab.filename}
                        style={{ background: '#525659' }}
                    />
                ) : currentTab && isMarkdown ? (
                    /* Markdown preview */
                    <div className="prose-glass text-[13px] max-w-none px-6 py-5">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{currentTab.content}</ReactMarkdown>
                    </div>
                ) : currentTab ? (
                    /* Code view with syntax highlighting + line numbers */
                    <div ref={codeRef} className="code-viewer relative" onMouseUp={handleMouseUp}>
                        <table className="code-table">
                            <tbody>
                                {highlightedLines.map((lineHtml, i) => (
                                    <tr key={i} className="code-line">
                                        <td className="code-gutter">{i + 1}</td>
                                        <td className="code-content"
                                            dangerouslySetInnerHTML={{ __html: lineHtml || '&nbsp;' }} />
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        {/* Floating "Chat about this" button */}
                        {floatingBtn && onChatReference && currentTab && (
                            <button
                                className="floating-chat-btn"
                                style={{ top: floatingBtn.y, left: Math.min(floatingBtn.x, 300) }}
                                onMouseDown={e => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    onChatReference({
                                        path: currentTab.path,
                                        filename: currentTab.filename,
                                        startLine: floatingBtn.startLine,
                                        endLine: floatingBtn.endLine,
                                        selectedText: floatingBtn.text,
                                    });
                                    setFloatingBtn(null);
                                    window.getSelection()?.removeAllRanges();
                                }}>
                                💬 Chat
                            </button>
                        )}
                    </div>
                ) : null}
            </div>
        </div>
    );
}

function escapeHtml(str: string): string {
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
