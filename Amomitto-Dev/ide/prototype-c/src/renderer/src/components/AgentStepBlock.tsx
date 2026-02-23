/**
 * AgentStepBlock — Renders inline agent tool calls and results in chat
 * 
 * Shows Cursor-style steps:
 *   📄 Read file: README.md          0.2s
 *   🔍 Searched: "SOC 2 controls"    0.5s
 *   📁 Listed: current-state/        0.1s
 *   ✏️  Wrote: access-control-policy  0.3s
 */

import { useState } from 'react';

const TOOL_ICONS: Record<string, string> = {
    read_file: '📄',
    list_directory: '📁',
    search_knowledge: '🔍',
    write_file: '✏️',
    run_analysis: '📊',
};

const TOOL_LABELS: Record<string, string> = {
    read_file: 'Read',
    list_directory: 'Listed',
    search_knowledge: 'Searched',
    write_file: 'Wrote',
    run_analysis: 'Analyzed',
};

interface ToolStep {
    id: string;
    tool: string;
    args: Record<string, unknown>;
    output?: string;
    duration_ms?: number;
    status: 'running' | 'done';
}

export default function AgentStepBlock({ step }: { step: ToolStep }) {
    const [expanded, setExpanded] = useState(false);
    const icon = TOOL_ICONS[step.tool] || '⚙️';
    const label = TOOL_LABELS[step.tool] || step.tool;

    // Build short description from args
    const shortDesc = (() => {
        if (step.tool === 'read_file' || step.tool === 'list_directory') {
            return String(step.args.path || '.');
        }
        if (step.tool === 'search_knowledge') {
            return `"${String(step.args.query || '').slice(0, 50)}"`;
        }
        if (step.tool === 'write_file') {
            return String(step.args.path || 'file');
        }
        return JSON.stringify(step.args).slice(0, 50);
    })();

    return (
        <div className="my-1">
            <button
                onClick={() => step.output && setExpanded(!expanded)}
                className={`flex items-center gap-1.5 w-full text-left py-1 px-2 text-[10px] transition-colors ${step.output ? 'hover:bg-white/[0.03] cursor-pointer' : 'cursor-default'
                    }`}
                style={{ borderLeft: '2px solid rgba(255,255,255,0.08)' }}
            >
                <span className="shrink-0">{step.status === 'running'
                    ? <span className="inline-block w-2 h-2 rounded-full bg-accent/60 animate-pulse" />
                    : icon
                }</span>
                <span className="text-text-secondary font-medium">{label}</span>
                <span className="text-text-tertiary truncate">{shortDesc}</span>
                {step.duration_ms != null && (
                    <span className="text-text-tertiary/60 font-mono ml-auto shrink-0">
                        {(step.duration_ms / 1000).toFixed(1)}s
                    </span>
                )}
                {step.output && (
                    <span className={`text-[8px] text-text-tertiary/40 shrink-0 transition-transform ${expanded ? 'rotate-90' : ''}`}>
                        ▸
                    </span>
                )}
            </button>
            {expanded && step.output && (
                <div
                    className="ml-4 mt-0.5 mb-1 px-2 py-1.5 text-[9px] text-text-tertiary leading-relaxed overflow-y-auto max-h-40 whitespace-pre-wrap break-words"
                    style={{
                        background: 'rgba(255, 255, 255, 0.015)',
                        borderLeft: '2px solid rgba(255,255,255,0.04)',
                        fontFamily: "'SF Mono', Menlo, monospace",
                    }}
                >
                    {step.output}
                </div>
            )}
        </div>
    );
}

export type { ToolStep };
