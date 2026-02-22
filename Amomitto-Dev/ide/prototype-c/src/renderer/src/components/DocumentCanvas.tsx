import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface Props {
    selectedDoc: string | null;
    onSelectDoc: (doc: string | null) => void;
}

export default function DocumentCanvas({ selectedDoc }: Props) {
    // Placeholder markdown for demonstration
    const sampleDoc = `# Welcome to Amomitto GRC

Document canvas is ready. Open a Markdown file or paste content here.

## Quick Start

1. **Load skills** from the left panel
2. **Ask questions** in the chat panel
3. **Review documents** in this canvas

> Documents opened here will be rendered with native typography.
`;

    if (!selectedDoc) {
        return (
            <div className="glass-panel flex-1 flex flex-col items-center justify-center overflow-hidden">
                {/* Amomitto mark centered */}
                <div className="flex flex-col items-center gap-4 opacity-30">
                    <svg width="64" height="64" viewBox="0 0 100 100" fill="none">
                        <path d="M50 10 L85 30 L85 70 L50 90 L15 70 L15 30 Z" stroke="currentColor" strokeWidth="3" fill="none" opacity="0.6" />
                        <path d="M50 25 L72 38 L72 62 L50 75 L28 62 L28 38 Z" stroke="currentColor" strokeWidth="2" fill="none" opacity="0.4" />
                        <circle cx="50" cy="50" r="8" fill="currentColor" opacity="0.3" />
                    </svg>
                    <span className="text-[14px] text-text-tertiary font-medium tracking-wide">
                        AMOMITTO GRC
                    </span>
                </div>
            </div>
        );
    }

    return (
        <div className="glass-panel flex-1 flex flex-col overflow-hidden">
            {/* Document header */}
            <div className="flex items-center justify-between px-5 py-3 border-b border-white/[0.06]">
                <span className="text-[13px] font-medium text-white truncate">
                    {selectedDoc}
                </span>
                <button
                    onClick={() => { }}
                    className="text-[11px] text-text-tertiary hover:text-white transition-colors"
                >
                    Raw ↗
                </button>
            </div>

            {/* Document content with clean typography */}
            <div className="flex-1 overflow-y-auto px-8 py-6">
                <div className="prose-glass max-w-none">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {sampleDoc}
                    </ReactMarkdown>
                </div>
            </div>
        </div>
    );
}
