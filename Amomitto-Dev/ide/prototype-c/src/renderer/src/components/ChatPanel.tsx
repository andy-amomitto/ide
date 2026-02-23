import { useState, useRef, useEffect, useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { api, type Manifest, type ChatResponse, type AgentEvent } from '../api';
import ActivityLog from './ActivityLog';
import PromptTemplates from './PromptTemplates';
import SaveCard from './SaveCard';
import AgentStepBlock, { type ToolStep } from './AgentStepBlock';
import type { ChatReference } from './DocumentViewer';

interface ChatMessage {
    id: string;
    role: 'user' | 'assistant';
    content: string;
    thinking?: string;
    sources?: ChatResponse['sources'];
    context?: ChatResponse['context'];
    model?: string;
    latencyMs?: number;
    timestamp: Date;
    streaming?: boolean;
    toolSteps?: ToolStep[];
}

interface Props {
    tenantId: string;
    manifest: Manifest | null;
    onRefresh: () => void;
    framework?: string;
    clientName?: string;
    engagementPath?: string;
    pendingMessage?: string | null;
    onPendingConsumed?: () => void;
    chatReference?: ChatReference | null;
    onChatReferenceConsumed?: () => void;
    folderTree?: any[];
}

// Parse <!-- FILE: name.md --> ... <!-- /FILE --> markers
function parseFileBlocks(content: string): Array<{ type: 'text'; text: string } | { type: 'file'; filename: string; content: string }> {
    if (!content) return [{ type: 'text', text: content || '' }];
    const parts: Array<{ type: 'text'; text: string } | { type: 'file'; filename: string; content: string }> = [];
    const regex = /<!-- FILE: (.+?) -->\n?(.*?)\n?<!-- \/FILE -->/gs;
    let lastIndex = 0;
    let match;

    while ((match = regex.exec(content)) !== null) {
        // Text before the file block
        if (match.index > lastIndex) {
            const text = content.slice(lastIndex, match.index).trim();
            if (text) parts.push({ type: 'text', text });
        }
        parts.push({ type: 'file', filename: match[1].trim(), content: match[2] });
        lastIndex = match.index + match[0].length;
    }

    // Remaining text after last file block
    const remaining = content.slice(lastIndex).trim();
    if (remaining) parts.push({ type: 'text', text: remaining });

    // No file blocks found — return original as text
    if (parts.length === 0) parts.push({ type: 'text', text: content });

    return parts;
}

export default function ChatPanel({ tenantId, onRefresh, framework = 'soc2', clientName = 'Firmscribe Inc', engagementPath, pendingMessage, onPendingConsumed, chatReference, onChatReferenceConsumed, folderTree = [] }: Props) {
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [input, setInput] = useState('');
    const [sending, setSending] = useState(false);
    const [templatesOpen, setTemplatesOpen] = useState(false);
    const [thinkingEnabled, setThinkingEnabled] = useState(() => {
        const stored = localStorage.getItem('amomitto-thinking');
        return stored !== null ? stored === 'true' : true; // default ON for GRC
    });
    const scrollRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const [historyLoaded, setHistoryLoaded] = useState(false);
    const [conversationId, setConversationId] = useState<string>(crypto.randomUUID());
    const [conversationList, setConversationList] = useState<Array<{ conversation_id: string; preview: string; message_count: number; last_active: string }>>([]);
    const [showConvDropdown, setShowConvDropdown] = useState(false);
    const [activeRef, setActiveRef] = useState<ChatReference | null>(null);
    const [mentionSearch, setMentionSearch] = useState<string | null>(null);
    const [mentionedFiles, setMentionedFiles] = useState<Array<{ path: string; filename: string }>>([]);
    const [statusStep, setStatusStep] = useState<string | null>(null);

    // Flatten folder tree to file list for @ autocomplete
    const flatFiles = useMemo(() => {
        const files: Array<{ path: string; filename: string }> = [];
        const walk = (nodes: any[]) => {
            for (const node of nodes) {
                if (node.type === 'file') files.push({ path: node.path, filename: node.name });
                if (node.children) walk(node.children);
            }
        };
        walk(folderTree);
        return files;
    }, [folderTree]);

    // Accept chatReference from DocumentViewer selection
    useEffect(() => {
        if (chatReference) {
            setActiveRef(chatReference);
            onChatReferenceConsumed?.();
            inputRef.current?.focus();
        }
    }, [chatReference]);

    // Refresh conversation list from server
    const refreshConvList = () => {
        api.listConversations(tenantId).then(({ conversations }) => {
            setConversationList(conversations || []);
        }).catch(() => { });
    };

    // Load conversation list on mount + load most recent conversation
    useEffect(() => {
        api.listConversations(tenantId).then(({ conversations }) => {
            setConversationList(conversations || []);
            if (conversations?.length > 0 && !historyLoaded) {
                setConversationId(conversations[0].conversation_id);
            }
        }).catch(() => { });
    }, [tenantId]);

    // Load conversation history when conversationId changes
    useEffect(() => {
        api.getConversations(tenantId, conversationId).then(({ messages: stored }) => {
            const restored: ChatMessage[] = stored.map(m => ({
                id: m.id,
                role: m.role,
                content: m.content,
                thinking: m.thinking || undefined,
                sources: m.sources || undefined,
                context: m.skills_active ? {
                    skills_used: m.skills_active,
                    chunks_retrieved: 0,
                    total_context_tokens: m.tokens_used || 0,
                } : undefined,
                latencyMs: m.latency_ms || undefined,
                timestamp: new Date(m.created_at),
            }));
            setMessages(restored);
            setHistoryLoaded(true);
        }).catch(() => setHistoryLoaded(true));
    }, [tenantId, conversationId]);

    // Auto-scroll on new messages
    useEffect(() => {
        if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [messages]);

    // Persist thinking toggle
    useEffect(() => {
        localStorage.setItem('amomitto-thinking', String(thinkingEnabled));
    }, [thinkingEnabled]);

    // Auto-send pending messages from Quick Actions
    useEffect(() => {
        if (pendingMessage && !sending) {
            setInput(pendingMessage);
            onPendingConsumed?.();
            setTimeout(() => {
                const fakeInput = pendingMessage;
                setInput('');
                const userMsg: ChatMessage = {
                    id: crypto.randomUUID(),
                    role: 'user',
                    content: fakeInput,
                    timestamp: new Date(),
                };
                setMessages(prev => [...prev, userMsg]);
                setSending(true);
                api.chat(fakeInput, tenantId, thinkingEnabled, conversationId).then(response => {
                    if (response.conversation_id) setConversationId(response.conversation_id);
                    setMessages(prev => [...prev, {
                        id: crypto.randomUUID(),
                        role: 'assistant',
                        content: response.reply,
                        thinking: response.thinking,
                        sources: response.sources,
                        context: response.context,
                        model: response.model,
                        latencyMs: response.latencyMs,
                        timestamp: new Date(),
                    }]);
                    onRefresh();
                    refreshConvList();
                }).catch(err => {
                    setMessages(prev => [...prev, {
                        id: crypto.randomUUID(),
                        role: 'assistant',
                        content: `❌ Error: ${err instanceof Error ? err.message : 'Failed to connect'}`,
                        timestamp: new Date(),
                    }]);
                }).finally(() => setSending(false));
            }, 100);
        }
    }, [pendingMessage]);

    const sendMessage = async () => {
        const text = input.trim();
        if (!text || sending) return;

        // Build context from active reference and mentioned files
        let fullMessage = text;
        const attachedFiles: Array<{ path: string; content: string }> = [];
        const attachedPaths = new Set<string>();

        // Attach reference from line selection
        if (activeRef) {
            attachedFiles.push({ path: activeRef.path, content: activeRef.selectedText });
            attachedPaths.add(activeRef.path);
            fullMessage = `Re: ${activeRef.filename}:L${activeRef.startLine}-${activeRef.endLine}\n\n${text}`;
        }

        // Read and attach files from dropdown-selected mentions
        for (const mf of mentionedFiles) {
            if (attachedPaths.has(mf.path)) continue;
            try {
                const content = await window.electronAPI?.readTextFile(mf.path);
                if (content) { attachedFiles.push({ path: mf.path, content }); attachedPaths.add(mf.path); }
            } catch { /* skip unreadable files */ }
        }

        // Also parse @filename from typed text (for users who type manually without dropdown)
        const atMentions = text.match(/@([\w._-]+(?:\.[\w]+)?)/g);
        if (atMentions) {
            for (const mention of atMentions) {
                const filename = mention.slice(1); // remove @
                const match = flatFiles.find(f => f.filename.toLowerCase() === filename.toLowerCase());
                if (match && !attachedPaths.has(match.path)) {
                    try {
                        const content = await window.electronAPI?.readTextFile(match.path);
                        if (content) { attachedFiles.push({ path: match.path, content }); attachedPaths.add(match.path); }
                    } catch { /* skip */ }
                }
            }
        }

        // Smart context: when any file is @mentioned, also auto-attach key engagement files
        // so the LLM has source data to work with (ENGAGEMENT.md, CSVs, yamls, etc.)
        if (attachedFiles.length > 0 && engagementPath) {
            const contextExtensions = ['md', 'yaml', 'yml', 'csv'];
            const maxExtraFiles = 8;
            let extraCount = 0;
            for (const f of flatFiles) {
                if (extraCount >= maxExtraFiles) break;
                if (attachedPaths.has(f.path)) continue;
                const ext = f.filename.split('.').pop()?.toLowerCase() || '';
                if (!contextExtensions.includes(ext)) continue;
                // Skip very large files (CSVs can be huge)
                try {
                    const content = await window.electronAPI?.readTextFile(f.path);
                    if (content && content.length < 8000) {
                        attachedFiles.push({ path: f.path, content });
                        attachedPaths.add(f.path);
                        extraCount++;
                    }
                } catch { /* skip */ }
            }
        }

        const userMsg: ChatMessage = {
            id: crypto.randomUUID(),
            role: 'user',
            content: fullMessage,
            timestamp: new Date(),
        };

        setMessages(prev => [...prev, userMsg]);
        setInput('');
        setActiveRef(null);
        setMentionedFiles([]);
        setSending(true);
        setStatusStep('Preparing context...');

        // Create a placeholder assistant message that we'll update
        const assistantId = crypto.randomUUID();
        const assistantMsg: ChatMessage = {
            id: assistantId,
            role: 'assistant',
            content: '',
            thinking: '',
            toolSteps: [],
            streaming: true,
            timestamp: new Date(),
        };
        setMessages(prev => [...prev, assistantMsg]);

        try {
            if (attachedFiles.length > 0) {
                setStatusStep(`Attaching ${attachedFiles.length} file(s)...`);
            }

            await api.chatStream(fullMessage, tenantId, (event: AgentEvent) => {
                setMessages(prev => prev.map(m => {
                    if (m.id !== assistantId) return m;
                    const updated = { ...m };

                    switch (event.type) {
                        case 'init':
                            setConversationId(event.conversation_id);
                            break;
                        case 'status':
                            setStatusStep(event.message);
                            break;
                        case 'thinking':
                            updated.thinking = (updated.thinking || '') + event.content;
                            break;
                        case 'tool_call':
                            setStatusStep(`Running ${event.tool}...`);
                            updated.toolSteps = [...(updated.toolSteps || []), {
                                id: event.id,
                                tool: event.tool,
                                args: event.args,
                                status: 'running' as const,
                            }];
                            break;
                        case 'tool_result':
                            updated.toolSteps = (updated.toolSteps || []).map(s =>
                                s.id === event.id
                                    ? { ...s, output: event.output, duration_ms: event.duration_ms, status: 'done' as const }
                                    : s
                            );
                            break;
                        case 'text_delta':
                            setStatusStep(null);
                            updated.content += event.content;
                            break;
                        case 'done':
                            updated.latencyMs = event.latency_ms;
                            updated.model = event.model;
                            updated.streaming = false;
                            updated.context = {
                                skills_used: [],
                                chunks_retrieved: 0,
                                total_context_tokens: event.usage.input_tokens,
                            };
                            break;
                        case 'error':
                            updated.content += `\n\n❌ Error: ${event.message}`;
                            updated.streaming = false;
                            break;
                    }
                    return updated;
                }));
            }, {
                thinking: thinkingEnabled,
                conversationId,
                attachedFiles: attachedFiles.length > 0 ? attachedFiles : undefined,
                engagementPath,
                history: messages.filter(m => m.content && !m.streaming).map(m => ({
                    role: m.role as 'user' | 'assistant',
                    content: m.content,
                })),
            });

            onRefresh();
            refreshConvList();
        } catch (err) {
            setMessages(prev => prev.map(m =>
                m.id === assistantId
                    ? { ...m, content: `❌ Error: ${err instanceof Error ? err.message : 'Failed to connect to API'}`, streaming: false }
                    : m
            ));
        } finally {
            setSending(false);
            setStatusStep(null);
            inputRef.current?.focus();
        }
    };

    return (
        <div className="glass-panel h-full flex flex-col overflow-hidden min-h-0">
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.06]">
                <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary">Chat</span>
                    <span className="text-[10px] text-text-tertiary font-mono">@{framework || 'analyst'}</span>
                </div>
                <div className="flex items-center gap-2 relative">
                    <button onClick={() => { setConversationId(crypto.randomUUID()); setMessages([]); }}
                        className="text-[10px] text-text-tertiary hover:text-white transition-colors" title="Start new conversation">+ New</button>
                    <button onClick={() => setShowConvDropdown(!showConvDropdown)}
                        className="text-[10px] text-text-tertiary hover:text-white transition-colors" title="Previous conversations">▾</button>
                    {showConvDropdown && conversationList.length > 0 && (
                        <div className="absolute top-full right-0 mt-1 w-[220px] py-1 rounded-lg shadow-xl z-50"
                            style={{ background: 'rgba(30,30,30,0.98)', border: '1px solid rgba(255,255,255,0.12)', backdropFilter: 'blur(20px)' }}>
                            {conversationList.map(conv => (
                                <button key={conv.conversation_id}
                                    onClick={() => { setConversationId(conv.conversation_id); setShowConvDropdown(false); }}
                                    className={`w-full text-left px-3 py-1.5 text-[11px] hover:bg-white/[0.08] transition-colors ${conv.conversation_id === conversationId ? 'text-accent' : 'text-text-secondary'}`}>
                                    <div className="truncate">{conv.preview || 'Empty conversation'}</div>
                                    <div className="text-[9px] text-text-tertiary">{conv.message_count} msgs · {new Date(conv.last_active).toLocaleDateString()}</div>
                                </button>
                            ))}
                        </div>
                    )}
                    <button onClick={() => setTemplatesOpen(true)} className="text-[10px] text-text-tertiary hover:text-accent transition-colors" title="Prompt templates">⚡</button>
                    <button onClick={() => setThinkingEnabled(!thinkingEnabled)}
                        className={`flex items-center gap-1.5 px-2 py-1 rounded-md text-[10px] font-medium transition-all ${thinkingEnabled ? 'bg-accent/20 text-accent border border-accent/30' : 'bg-white/[0.04] text-text-tertiary border border-white/[0.06]'}`}
                        title={thinkingEnabled ? 'Extended thinking ON' : 'Extended thinking OFF'}>🧠 {thinkingEnabled ? 'ON' : 'OFF'}</button>
                </div>
            </div>

            {/* Messages */}
            <div ref={scrollRef} className="flex-1 overflow-y-auto overflow-x-hidden min-h-0 px-3 py-2 space-y-2">
                {messages.length === 0 && (
                    <div className="flex flex-col items-center justify-center h-full gap-2 opacity-40">
                        <span className="text-[11px] text-text-tertiary text-center leading-relaxed">
                            Ask about GRC, compliance, or audit.<br />
                            <span className="text-[10px]">Use @ to mention files for grounded responses.</span>
                        </span>
                    </div>
                )}
                {messages.map(msg => (
                    <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                        <div className={`max-w-[92%] ${msg.role === 'user' ? 'bg-accent/15 border border-accent/20 px-3 py-2' : 'px-3 py-2'}`}>
                            {msg.thinking && <ThinkingBlock thinking={msg.thinking} latencyMs={msg.latencyMs} isStreaming={msg.streaming} />}
                            {msg.toolSteps && msg.toolSteps.length > 0 && (
                                <div className="mb-1.5">
                                    {msg.toolSteps.map(step => (
                                        <AgentStepBlock key={step.id} step={step} />
                                    ))}
                                </div>
                            )}
                            {msg.role === 'assistant' ? (
                                <StreamingMessage msg={msg} tenantId={tenantId} engagementPath={engagementPath || ''}
                                    onStreamDone={() => setMessages(prev => prev.map(m => m.id === msg.id ? { ...m, streaming: false } : m))} />
                            ) : (
                                <p className="text-[11px] text-white">{msg.content}</p>
                            )}
                            {msg.sources && msg.sources.length > 0 && <SourcesAccordion sources={msg.sources} />}
                            {msg.context && (
                                <div className="mt-1.5 pt-1.5 border-t border-white/[0.06]">
                                    <p className="text-[9px] text-text-tertiary font-mono">
                                        {msg.context.skills_used.length > 0 ? msg.context.skills_used.join(', ') : 'no skills'}
                                        {' · '}{msg.context.total_context_tokens.toLocaleString()} tokens
                                        {' · '}{msg.context.chunks_retrieved} chunks
                                        {msg.latencyMs ? ` · ${(msg.latencyMs / 1000).toFixed(1)}s` : ''}
                                    </p>
                                </div>
                            )}
                        </div>
                    </div>
                ))}
                {sending && (
                    <div className="flex justify-start">
                        <div className="px-3 py-2">
                            <div className="flex items-center gap-2">
                                <span className="w-1 h-1 rounded-full bg-accent/60 animate-pulse" />
                                <span className="text-[10px] text-text-tertiary">{statusStep || 'Processing...'}</span>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* Activity Log */}
            <ActivityLog />

            {/* Input Bar */}
            <div className="px-3 pb-3">
                {/* Active reference block */}
                {activeRef && (
                    <div className="flex items-center gap-2 mb-2 px-3 py-2 rounded-lg text-[11px]" style={{ background: 'rgba(74, 158, 255, 0.1)', border: '1px solid rgba(74, 158, 255, 0.2)' }}>
                        <span>📎</span>
                        <span className="text-accent font-mono">{activeRef.filename}:L{activeRef.startLine}-{activeRef.endLine}</span>
                        <span className="text-text-tertiary truncate flex-1" style={{ maxWidth: 200 }}>{activeRef.selectedText.slice(0, 60)}...</span>
                        <button onClick={() => setActiveRef(null)} className="text-text-tertiary hover:text-white text-[10px]">✕</button>
                    </div>
                )}
                {/* @mentioned files pills */}
                {mentionedFiles.length > 0 && (
                    <div className="flex items-center gap-1.5 mb-2 flex-wrap">
                        {mentionedFiles.map((mf, i) => (
                            <span key={i} className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono" style={{ background: 'rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.7)' }}>
                                @{mf.filename}
                                <button onClick={() => setMentionedFiles(prev => prev.filter((_, j) => j !== i))} className="text-text-tertiary hover:text-white">✕</button>
                            </span>
                        ))}
                    </div>
                )}
                <div className="flex items-center gap-2 relative">
                    <input ref={inputRef} type="text" value={input}
                        onChange={e => {
                            const val = e.target.value;
                            setInput(val);
                            // Detect @ mention
                            const lastAt = val.lastIndexOf('@');
                            if (lastAt >= 0 && (lastAt === 0 || val[lastAt - 1] === ' ')) {
                                const query = val.slice(lastAt + 1);
                                if (!query.includes(' ')) { setMentionSearch(query); return; }
                            }
                            setMentionSearch(null);
                        }}
                        onKeyDown={e => {
                            if (e.key === 'Enter' && mentionSearch === null) sendMessage();
                            if (e.key === 'Escape') setMentionSearch(null);
                        }}
                        placeholder="Ask about GRC, compliance, audit... (@ to mention)"
                        className="glass-input flex-1 px-3 py-2 text-[11px]" disabled={sending} />
                    <button onClick={sendMessage} disabled={sending || !input.trim()}
                        className="glass-button px-3 py-2 text-[11px] disabled:opacity-30 shrink-0">↑</button>

                    {/* @ Mention autocomplete dropdown */}
                    {mentionSearch !== null && (
                        <div className="absolute bottom-full left-0 mb-1 w-full max-h-48 overflow-y-auto rounded-lg border" style={{ background: 'rgba(20,20,30,0.95)', borderColor: 'rgba(255,255,255,0.1)', backdropFilter: 'blur(20px)', zIndex: 100 }}>
                            {flatFiles.filter(f => f.filename.toLowerCase().includes(mentionSearch.toLowerCase())).slice(0, 12).map(f => (
                                <button key={f.path} className="w-full text-left px-3 py-2 text-[12px] text-text-secondary hover:bg-white/[0.06] hover:text-white transition-colors flex items-center gap-2"
                                    onClick={() => {
                                        // Replace @query with @filename
                                        const lastAt = input.lastIndexOf('@');
                                        setInput(input.slice(0, lastAt) + '@' + f.filename + ' ');
                                        setMentionedFiles(prev => [...prev.filter(m => m.path !== f.path), { path: f.path, filename: f.filename }]);
                                        setMentionSearch(null);
                                        inputRef.current?.focus();
                                    }}>
                                    <span className="w-1.5 h-1.5 rounded-full bg-accent/50 shrink-0" />
                                    <span className="font-mono truncate">{f.filename}</span>
                                    <span className="text-[10px] text-text-tertiary truncate ml-auto" style={{ maxWidth: 150 }}>{f.path.split('/').slice(-2, -1)[0]}/</span>
                                </button>
                            ))}
                            {flatFiles.filter(f => f.filename.toLowerCase().includes(mentionSearch.toLowerCase())).length === 0 && (
                                <div className="px-3 py-2 text-[11px] text-text-tertiary">No matching files</div>
                            )}
                        </div>
                    )}
                </div>
            </div>

            {/* Prompt Templates Modal */}
            <PromptTemplates open={templatesOpen} onClose={() => setTemplatesOpen(false)}
                onSelectTemplate={(prompt) => { setInput(prompt); onRefresh(); }}
                framework={framework} clientName={clientName} />
        </div>
    );
}

// ─── Thinking Block ──────────────────────────────────────────────────────────

function ThinkingBlock({ thinking, latencyMs, isStreaming }: { thinking: string; latencyMs?: number; isStreaming?: boolean }) {
    const [open, setOpen] = useState(!!isStreaming);
    const duration = latencyMs ? `${(latencyMs / 1000).toFixed(1)}s` : '';
    const scrollRef = useRef<HTMLDivElement>(null);

    // Auto-scroll thinking content as it streams in
    useEffect(() => {
        if (scrollRef.current && isStreaming) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [thinking, isStreaming]);

    // Auto-expand when streaming starts
    useEffect(() => {
        if (isStreaming && thinking.length > 0) setOpen(true);
    }, [isStreaming, thinking.length > 0]);

    // Auto-collapse when streaming is done
    useEffect(() => {
        if (!isStreaming && open && thinking.length > 0) {
            const timer = setTimeout(() => setOpen(false), 2000);
            return () => clearTimeout(timer);
        }
        return undefined;
    }, [isStreaming, open, thinking.length]);

    return (
        <div className="mb-2 pb-2 border-b border-white/[0.04]">
            <button
                onClick={() => setOpen(!open)}
                className="flex items-center gap-1.5 text-[10px] text-text-tertiary hover:text-text-secondary transition-colors w-full py-0.5"
            >
                <span className={`transition-transform duration-200 text-[9px] ${open ? 'rotate-90' : ''}`}>▸</span>
                <span>{isStreaming ? 'Thinking...' : `Thought for ${duration || '...'}`}</span>
            </button>
            {open && (
                <div
                    ref={scrollRef}
                    className="mt-1.5 px-3 py-2 text-[10px] text-text-tertiary leading-relaxed overflow-y-auto max-h-52 whitespace-pre-wrap break-words"
                    style={{
                        background: 'rgba(255, 255, 255, 0.02)',
                        borderLeft: '2px solid rgba(255, 255, 255, 0.06)',
                        fontFamily: "'SF Mono', Menlo, monospace",
                    }}
                >
                    {thinking}
                    {isStreaming && <span className="inline-block w-1 h-2.5 bg-text-tertiary/40 animate-pulse ml-0.5 align-middle" />}
                </div>
            )}
        </div>
    );
}

// ─── Sources Accordion ───────────────────────────────────────────────────────

// ─── Streaming Message with Typewriter + File Refs ──────────────────────────

function StreamingMessage({ msg, tenantId, engagementPath }: {
    msg: ChatMessage; tenantId: string; engagementPath: string; onStreamDone?: () => void;
}) {
    // Custom renderer for clickable file references
    const markdownComponents = useMemo(() => ({
        code: ({ children, className }: any) => {
            const text = String(children).trim();
            const isFile = /\.(md|yaml|yml|py|tsx?|jsx?|json|csv|sh|txt|xlsx?|docx?|pdf)$/i.test(text);
            if (isFile && !className) {
                return (
                    <span
                        className="px-1 py-0.5 text-accent cursor-pointer hover:underline"
                        style={{ background: 'rgba(74, 158, 255, 0.12)', fontFamily: "'SF Mono', Menlo, monospace" }}
                        onClick={() => {
                            window.dispatchEvent(new CustomEvent('open-document', { detail: { filename: text } }));
                        }}
                        title={`Open ${text}`}
                    >
                        {text}
                    </span>
                );
            }
            return <code className={className}>{children}</code>;
        },
    }), []);

    if (!msg.content) {
        return msg.streaming ? (
            <div className="prose-glass text-[11px]">
                <span className="inline-block w-1.5 h-3 bg-accent/60 animate-pulse align-middle" />
            </div>
        ) : null;
    }

    return (
        <div className="prose-glass text-[11px]">
            {parseFileBlocks(msg.content).map((block, i) =>
                block.type === 'text' ? (
                    <ReactMarkdown key={i} remarkPlugins={[remarkGfm]} components={markdownComponents}>
                        {block.text}
                    </ReactMarkdown>
                ) : (
                    <SaveCard key={i} filename={block.filename} content={block.content} tenantId={tenantId} engagementPath={engagementPath} />
                )
            )}
            {msg.streaming && <span className="inline-block w-1.5 h-3 bg-accent/60 animate-pulse ml-0.5 align-middle" />}
        </div>
    );
}

// ─── Sources Accordion ───────────────────────────────────────────────────────

function SourcesAccordion({ sources }: { sources: ChatResponse['sources'] }) {
    const [open, setOpen] = useState(false);

    return (
        <div className="mt-1.5 pt-1.5 border-t border-white/[0.06]">
            <button
                onClick={() => setOpen(!open)}
                className="flex items-center gap-1.5 text-[9px] text-text-tertiary hover:text-text-secondary transition-colors"
            >
                <span className={`transition-transform text-[8px] ${open ? 'rotate-90' : ''}`}>▸</span>
                Sources ({sources.length})
            </button>
            {open && (
                <div className="mt-1.5 space-y-1">
                    {sources.map((src, i) => (
                        <div key={i} className="bg-white/[0.03] px-2 py-1.5">
                            <div className="flex items-center gap-1.5">
                                <span className="text-[10px] text-white font-medium truncate">
                                    {src.document}
                                </span>
                                <span className="text-[8px] text-text-tertiary font-mono ml-auto">
                                    {src.score}
                                </span>
                            </div>
                            <p className="text-[9px] text-text-tertiary mt-0.5 line-clamp-2 italic">
                                "{src.excerpt}"
                            </p>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
