import { useState } from 'react';

const TOOL_ICONS: Record<string, string> = {
    read_file: '📄',
    list_directory: '📁',
    search_knowledge: '🔍',
    write_file: '✏️',
    run_analysis: '📊',
};

interface Props {
    id: string;
    tool: string;
    args: Record<string, unknown>;
    description: string;
    onApprove: (id: string) => void;
    onDeny: (id: string) => void;
    status: 'pending' | 'approved' | 'denied';
}

const STATUS_STYLES = {
    pending: {
        bg: 'rgba(255, 180, 50, 0.06)',
        border: 'rgba(255, 180, 50, 0.2)',
    },
    approved: {
        bg: 'rgba(100, 200, 100, 0.06)',
        border: 'rgba(100, 200, 100, 0.2)',
    },
    denied: {
        bg: 'rgba(255, 100, 100, 0.06)',
        border: 'rgba(255, 100, 100, 0.2)',
    },
};

export default function ApprovalCard({ id, tool, args, description, onApprove, onDeny, status }: Props) {
    const icon = TOOL_ICONS[tool] || '⚙️';
    const style = STATUS_STYLES[status];
    const filePath = args.path ? String(args.path) : null;
    const contentPreview = args.content ? String(args.content).slice(0, 200) : null;
    const resolved = status !== 'pending';

    return (
        <div
            className="my-1.5 rounded"
            style={{
                background: style.bg,
                borderLeft: `2px solid ${style.border}`,
            }}
        >
            <div className="flex items-center gap-1.5 px-2 py-1 text-[10px]">
                <span className="shrink-0">{icon}</span>
                <span className="text-text-secondary font-medium">Approval Required</span>
                {resolved && (
                    <span
                        className="ml-auto text-[9px] font-medium px-1.5 py-0.5 rounded"
                        style={{
                            color: status === 'approved' ? 'rgba(100, 200, 100, 0.9)' : 'rgba(255, 100, 100, 0.9)',
                            background: status === 'approved' ? 'rgba(100, 200, 100, 0.1)' : 'rgba(255, 100, 100, 0.1)',
                        }}
                    >
                        {status === 'approved' ? 'Approved' : 'Denied'}
                    </span>
                )}
            </div>

            <div className="px-2 pb-1.5 space-y-1">
                <div className="text-[10px] text-text-tertiary">{description}</div>

                <div className="flex items-center gap-1.5 text-[9px]">
                    <span className="text-text-tertiary/50">Tool:</span>
                    <span className="text-text-secondary font-mono">{tool}</span>
                </div>

                {filePath && (
                    <div className="flex items-center gap-1.5 text-[9px]">
                        <span className="text-text-tertiary/50">Path:</span>
                        <span className="text-text-secondary font-mono truncate">{filePath}</span>
                    </div>
                )}

                {contentPreview && (
                    <div
                        className="text-[9px] text-text-tertiary/70 leading-relaxed overflow-hidden whitespace-pre-wrap break-words px-1.5 py-1 rounded"
                        style={{
                            background: 'rgba(255, 255, 255, 0.015)',
                            maxHeight: '4rem',
                            fontFamily: "'SF Mono', Menlo, monospace",
                        }}
                    >
                        {contentPreview}{String(args.content).length > 200 && '…'}
                    </div>
                )}

                {!resolved && (
                    <div className="flex items-center gap-1.5 pt-0.5">
                        <button
                            onClick={() => onApprove(id)}
                            className="text-[9px] font-medium px-2 py-0.5 rounded transition-colors text-accent hover:text-white"
                            style={{ background: 'rgba(74, 158, 255, 0.15)' }}
                        >
                            Approve
                        </button>
                        <button
                            onClick={() => onDeny(id)}
                            className="text-[9px] font-medium px-2 py-0.5 rounded transition-colors text-text-tertiary hover:text-red-400"
                            style={{ background: 'rgba(255, 100, 100, 0.08)' }}
                        >
                            Deny
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}
