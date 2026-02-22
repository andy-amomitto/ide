import { useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { api, type Manifest, type ChatResponse } from '../api';

interface ChatMessage {
    id: string;
    role: 'user' | 'assistant';
    content: string;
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
}

export default function ChatPanel({ tenantId, onRefresh }: Props) {
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [input, setInput] = useState('');
    const [sending, setSending] = useState(false);
    const scrollRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    // Auto-scroll on new messages
    useEffect(() => {
        if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [messages]);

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
            const response = await api.chat(text, tenantId);

            const assistantMsg: ChatMessage = {
                id: crypto.randomUUID(),
                role: 'assistant',
                content: response.reply,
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
        <div className="glass-panel w-[380px] shrink-0 flex flex-col overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.06]">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary">
                    Chat
                </span>
                <span className="text-[10px] text-text-tertiary font-mono">
                    @grc
                </span>
            </div>

            {/* Messages */}
            <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 py-3 space-y-3">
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
                            {msg.role === 'assistant' ? (
                                <div className="prose-glass text-[13px]">
                                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                                        {msg.content}
                                    </ReactMarkdown>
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
                                <span className="text-[11px] text-text-tertiary">Thinking...</span>
                            </div>
                        </div>
                    </div>
                )}
            </div>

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
        </div>
    );
}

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
