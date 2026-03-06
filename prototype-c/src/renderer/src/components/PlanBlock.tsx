import { useState } from 'react';

export interface PlanStep {
    description: string;
    tool?: string;
}

interface Props {
    steps: PlanStep[];
    onApprove?: () => void;
    onEdit?: (steps: PlanStep[]) => void;
}

const TOOL_ICONS: Record<string, string> = {
    read_file: '📄',
    list_directory: '📁',
    search_knowledge: '🔍',
    write_file: '✏️',
    run_analysis: '📊',
};

export default function PlanBlock({ steps, onApprove, onEdit }: Props) {
    const [collapsed, setCollapsed] = useState(false);

    return (
        <div
            className="my-1.5 rounded"
            style={{
                background: 'rgba(74, 158, 255, 0.04)',
                borderLeft: '2px solid rgba(74, 158, 255, 0.3)',
            }}
        >
            <button
                onClick={() => setCollapsed(!collapsed)}
                className="flex items-center gap-1.5 w-full text-left px-2 py-1 text-[10px] hover:bg-white/[0.03] transition-colors"
            >
                <span className="text-[8px] text-text-tertiary/50 shrink-0 transition-transform"
                    style={{ transform: collapsed ? 'rotate(0deg)' : 'rotate(90deg)' }}
                >
                    ▸
                </span>
                <span className="text-text-secondary font-medium">Plan</span>
                <span className="text-text-tertiary/60">·</span>
                <span className="text-text-tertiary/60">{steps.length} steps</span>
                {onApprove && (
                    <button
                        onClick={(e) => { e.stopPropagation(); onApprove(); }}
                        className="ml-auto text-[9px] text-accent hover:text-accent/80 transition-colors px-1.5 py-0.5 rounded"
                        style={{ background: 'rgba(74, 158, 255, 0.1)' }}
                    >
                        Approve
                    </button>
                )}
            </button>

            {!collapsed && (
                <div className="px-2 pb-1.5">
                    {steps.map((step, i) => (
                        <div key={i} className="flex items-start gap-1.5 py-0.5 text-[10px]">
                            <span className="text-text-tertiary/40 font-mono shrink-0 w-3 text-right">
                                {i + 1}
                            </span>
                            {step.tool && (
                                <span className="shrink-0">
                                    {TOOL_ICONS[step.tool] || '⚙️'}
                                </span>
                            )}
                            <span className="text-text-secondary leading-snug">
                                {step.description}
                            </span>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
