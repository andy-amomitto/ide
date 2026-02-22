import { useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { api, type Manifest, type ChatResponse } from '../api';
import ActivityLog from './ActivityLog';
import PromptTemplates from './PromptTemplates';
import SaveCard from './SaveCard';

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
}

// Parse <!-- FILE: name.md --> ... <!-- /FILE --> markers
function parseFileBlocks(content: string): Array<{ type: 'text'; text: string } | { type: 'file'; filename: string; content: string }> {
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

export default function ChatPanel({ tenantId, onRefresh, framework = 'soc2', clientName = 'Firmscribe Inc', engagementPath, pendingMessage, onPendingConsumed }: Props) {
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

    // Load conversation history on mount
    useEffect(() => {
        if (historyLoaded) return;
        api.getConversations(tenantId).then(({ messages: stored }) => {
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
    }, [tenantId, historyLoaded]);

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
            // Tiny delay to let input state settle then auto-send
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
                api.chat(fakeInput, tenantId, thinkingEnabled).then(response => {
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

        const userMsg: ChatMessage = {
            id: crypto.randomUUID(),
            role: 'user',
            content: text,
            timestamp: new Date(),
        };

        setMessages(prev => [...prev, userMsg]);
        setInput('');
        setSending(true);

        try {
            const response = await api.chat(text, tenantId, thinkingEnabled);

            const assistantMsg: ChatMessage = {
                id: crypto.randomUUID(),
                role: 'assistant',
                content: response.reply,
                thinking: response.thinking,
                sources: response.sources,
                context: response.context,
                model: response.model,
                latencyMs: response.latencyMs,
                timestamp: new Date(),
            };

            setMessages(prev => [...prev, assistantMsg]);
            onRefresh();
        } catch (err) {
            const errorMsg: ChatMessage = {
                id: crypto.randomUUID(),
                role: 'assistant',
                content: `❌ Error: ${err instanceof Error ? err.message : 'Failed to connect to API'}`,
                timestamp: new Date(),
            };
            setMessages(prev => [...prev, errorMsg]);
        } finally {
            setSending(false);
            inputRef.current?.focus();
        }
    };

    return (
        <div className="glass-panel h-full flex flex-col overflow-hidden min-h-0">
            {/* Header with thinking toggle */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.06]">
                <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary">
                        Chat
                    </span>
                    <span className="text-[10px] text-text-tertiary font-mono">
                        @grc
                    </span>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        onClick={async () => {
                            await api.clearConversations(tenantId);
                            setMessages([]);
                        }}
                        className="text-[10px] text-text-tertiary hover:text-white transition-colors"
                        title="New conversation — clears history"
                    >
                        + New
                    </button>
                    <button
                        onClick={() => setTemplatesOpen(true)}
                        className="text-[10px] text-text-tertiary hover:text-accent transition-colors"
                        title="Prompt templates"
                    >
                        ⚡
                    </button>
                    <button
                        onClick={() => setThinkingEnabled(!thinkingEnabled)}
                        className={`flex items-center gap-1.5 px-2 py-1 rounded-md text-[10px] font-medium transition-all ${thinkingEnabled
                            ? 'bg-accent/20 text-accent border border-accent/30'
                            : 'bg-white/[0.04] text-text-tertiary border border-white/[0.06]'
                            }`}
                        title={thinkingEnabled ? 'Extended thinking ON — shows reasoning process' : 'Extended thinking OFF — faster responses'}
                    >
                        🧠 {thinkingEnabled ? 'ON' : 'OFF'}
                    </button>
                </div>
            </div>

            {/* Messages */}
            <div ref={scrollRef} className="flex-1 overflow-y-auto overflow-x-hidden min-h-0 px-3 py-3 space-y-3">
                {messages.length === 0 && (
                    <div className="flex flex-col items-center justify-center h-full gap-3 opacity-40">
                        <span className="text-[13px] text-text-tertiary text-center leading-relaxed">
                            Ask about GRC, compliance, or audit.
                            <br />
                            <span className="text-[11px]">Load skills first for grounded responses.</span>
                        </span>
                    </div>
                )}

                {messages.map(msg => (
                    <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                        <div className={`max-w-[90%] ${msg.role === 'user'
                            ? 'bg-accent/20 border border-accent/30 rounded-2xl rounded-br-md px-4 py-2.5'
                            : 'glass-card px-4 py-3'
                            }`}>
                            {/* Thinking block — collapsible, above response */}
                            {msg.thinking && (
                                <ThinkingBlock
                                    thinking={msg.thinking}
                                    latencyMs={msg.latencyMs}
                                />
                            )}

                            {msg.role === 'assistant' ? (
                                <div className="prose-glass text-[13px]">
                                    {parseFileBlocks(msg.content).map((block, i) =>
                                        block.type === 'text' ? (
                                            <ReactMarkdown key={i} remarkPlugins={[remarkGfm]}>
                                                {block.text}
                                            </ReactMarkdown>
                                        ) : (
                                            <SaveCard
                                                key={i}
                                                filename={block.filename}
                                                content={block.content}
                                                tenantId={tenantId}
                                                engagementPath={engagementPath || ''}
                                            />
                                        )
                                    )}
                                </div>
                            ) : (
                                <p className="text-[13px] text-white">{msg.content}</p>
                            )}

                            {/* Sources accordion */}
                            {msg.sources && msg.sources.length > 0 && (
                                <SourcesAccordion sources={msg.sources} />
                            )}

                            {/* Context metadata */}
                            {msg.context && (
                                <div className="mt-2 pt-2 border-t border-white/[0.06]">
                                    <p className="text-[10px] text-text-tertiary">
                                        {msg.context.skills_used.length > 0
                                            ? msg.context.skills_used.join(', ')
                                            : 'no skills'
                                        }
                                        {' · '}
                                        {msg.context.total_context_tokens.toLocaleString()} tokens
                                        {' · '}
                                        {msg.context.chunks_retrieved} chunks
                                        {msg.latencyMs ? ` · ${(msg.latencyMs / 1000).toFixed(1)}s` : ''}
                                    </p>
                                </div>
                            )}
                        </div>
                    </div>
                ))}

                {sending && (
                    <div className="flex justify-start">
                        <div className="glass-card px-4 py-3">
                            <div className="flex items-center gap-2">
                                <div className="flex gap-1">
                                    <span className="w-1.5 h-1.5 rounded-full bg-accent/60 animate-bounce" style={{ animationDelay: '0ms' }} />
                                    <span className="w-1.5 h-1.5 rounded-full bg-accent/60 animate-bounce" style={{ animationDelay: '150ms' }} />
                                    <span className="w-1.5 h-1.5 rounded-full bg-accent/60 animate-bounce" style={{ animationDelay: '300ms' }} />
                                </div>
                                <span className="text-[11px] text-text-tertiary">
                                    {thinkingEnabled ? 'Thinking...' : 'Generating...'}
                                </span>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* Activity Log — collapsible pipeline events */}
            <ActivityLog />

            {/* Input Bar */}
            <div className="px-3 pb-3">
                <div className="flex items-center gap-2">
                    <input
                        ref={inputRef}
                        type="text"
                        value={input}
                        onChange={e => setInput(e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && sendMessage()}
                        placeholder="Ask about GRC, compliance, audit..."
                        className="glass-input flex-1 px-4 py-2.5 text-[13px]"
                        disabled={sending}
                    />
                    <button
                        onClick={sendMessage}
                        disabled={sending || !input.trim()}
                        className="glass-button px-4 py-2.5 text-[13px] disabled:opacity-30 shrink-0"
                    >
                        ↑
                    </button>
                </div>
            </div>

            {/* Prompt Templates Modal */}
            <PromptTemplates
                open={templatesOpen}
                onClose={() => setTemplatesOpen(false)}
                onSelectTemplate={(prompt) => {
                    setInput(prompt);
                    onRefresh(); // refresh manifest after skills are loaded
                }}
                framework={framework}
                clientName={clientName}
            />
        </div>
    );
}

// ─── Thinking Block ──────────────────────────────────────────────────────────

function ThinkingBlock({ thinking, latencyMs }: { thinking: string; latencyMs?: number }) {
    const [open, setOpen] = useState(false);
    const duration = latencyMs ? `${(latencyMs / 1000).toFixed(1)}s` : '';

    return (
        <div className="mb-3 border-b border-white/[0.06] pb-3">
            <button
                onClick={() => setOpen(!open)}
                className="flex items-center gap-2 text-[10px] text-text-secondary hover:text-text-primary transition-colors w-full"
            >
                <span className={`transition-transform duration-200 ${open ? 'rotate-90' : ''}`}>▸</span>
                <span className="font-medium">🧠 Thinking</span>
                {duration && (
                    <span className="text-text-tertiary font-mono ml-auto">
                        {duration}
                    </span>
                )}
            </button>
            {open && (
                <div
                    className="mt-2 px-3 py-2.5 rounded-lg text-[11px] text-text-secondary leading-relaxed overflow-y-auto max-h-48"
                    style={{
                        background: 'rgba(255, 255, 255, 0.02)',
                        fontFamily: "'SF Mono', Menlo, monospace",
                        fontStyle: 'italic',
                    }}
                >
                    {thinking}
                </div>
            )}
        </div>
    );
}

// ─── Sources Accordion ───────────────────────────────────────────────────────

function SourcesAccordion({ sources }: { sources: ChatResponse['sources'] }) {
    const [open, setOpen] = useState(false);

    return (
        <div className="mt-2 pt-2 border-t border-white/[0.06]">
            <button
                onClick={() => setOpen(!open)}
                className="flex items-center gap-1.5 text-[10px] text-text-secondary hover:text-white transition-colors"
            >
                <span className={`transition-transform ${open ? 'rotate-90' : ''}`}>▸</span>
                Sources ({sources.length})
            </button>
            {open && (
                <div className="mt-2 space-y-1.5">
                    {sources.map((src, i) => (
                        <div key={i} className="bg-white/[0.03] rounded-lg px-3 py-2">
                            <div className="flex items-center gap-2">
                                <span className="text-[11px] text-white font-medium truncate">
                                    {src.document}
                                </span>
                                <span className="pill-badge pill-badge-blue text-[9px]">
                                    {src.framework}
                                </span>
                                <span className="text-[10px] text-text-tertiary ml-auto font-mono">
                                    {src.score}
                                </span>
                            </div>
                            <p className="text-[10px] text-text-tertiary mt-1 line-clamp-2 italic">
                                "{src.excerpt}"
                            </p>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
