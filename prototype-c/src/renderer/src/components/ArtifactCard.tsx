import { useState } from 'react';

interface Props {
    id: string;
    kind: string;
    filename: string;
    content: string;
    framework?: string;
    controls?: string[];
    onSave?: (filename: string, content: string) => void;
    onEdit?: (id: string) => void;
}

const KIND_ICONS: Record<string, string> = {
    policy: '📋',
    assessment: '📊',
    matrix: '📐',
    report: '📝',
};

export default function ArtifactCard({ id, kind, filename, content, framework, controls, onSave, onEdit }: Props) {
    const [expanded, setExpanded] = useState(false);
    const icon = KIND_ICONS[kind] || '📄';
    const preview = content.slice(0, 300);
    const truncated = content.length > 300;

    return (
        <div
            className="my-1.5 rounded"
            style={{
                background: 'rgba(100, 200, 100, 0.04)',
                borderLeft: '2px solid rgba(100, 200, 100, 0.15)',
            }}
        >
            {/* Header */}
            <div className="flex items-center gap-1.5 px-2 py-1 text-[10px]">
                <span className="shrink-0">{icon}</span>
                <span className="text-text-secondary font-medium truncate">{filename}</span>
                <span
                    className="text-[9px] px-1 py-px rounded shrink-0"
                    style={{
                        background: 'rgba(100, 200, 100, 0.1)',
                        color: 'rgba(100, 200, 100, 0.8)',
                    }}
                >
                    {kind}
                </span>
                {framework && (
                    <span
                        className="text-[9px] px-1 py-px rounded shrink-0"
                        style={{
                            background: 'rgba(74, 158, 255, 0.1)',
                            color: 'rgba(74, 158, 255, 0.8)',
                        }}
                    >
                        {framework}
                    </span>
                )}
            </div>

            {/* Control pills */}
            {controls && controls.length > 0 && (
                <div className="flex flex-wrap gap-1 px-2 pb-1">
                    {controls.map((ctrl) => (
                        <span
                            key={ctrl}
                            className="text-[9px] px-1 py-px rounded text-text-tertiary/70"
                            style={{ background: 'rgba(255, 255, 255, 0.04)' }}
                        >
                            {ctrl}
                        </span>
                    ))}
                </div>
            )}

            {/* Content preview / full */}
            <div className="px-2 pb-1.5">
                <button
                    onClick={() => setExpanded(!expanded)}
                    className="w-full text-left"
                >
                    <div
                        className="text-[9px] text-text-tertiary/70 leading-relaxed whitespace-pre-wrap break-words px-1.5 py-1 rounded overflow-hidden"
                        style={{
                            background: 'rgba(255, 255, 255, 0.015)',
                            maxHeight: expanded ? 'none' : '5rem',
                            fontFamily: "'SF Mono', Menlo, monospace",
                        }}
                    >
                        {expanded ? content : preview}{!expanded && truncated && '…'}
                    </div>
                </button>
                {truncated && (
                    <button
                        onClick={() => setExpanded(!expanded)}
                        className="text-[9px] text-accent/70 hover:text-accent transition-colors mt-0.5"
                    >
                        {expanded ? 'Show less' : 'Show more'}
                    </button>
                )}
            </div>

            {/* Actions */}
            {(onSave || onEdit) && (
                <div className="flex items-center gap-1.5 px-2 pb-1.5">
                    {onSave && (
                        <button
                            onClick={() => onSave(filename, content)}
                            className="text-[9px] font-medium px-2 py-0.5 rounded transition-colors text-accent hover:text-white"
                            style={{ background: 'rgba(74, 158, 255, 0.15)' }}
                        >
                            Save
                        </button>
                    )}
                    {onEdit && (
                        <button
                            onClick={() => onEdit(id)}
                            className="text-[9px] font-medium px-2 py-0.5 rounded transition-colors text-text-tertiary hover:text-text-secondary"
                            style={{ background: 'rgba(255, 255, 255, 0.05)' }}
                        >
                            Edit
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}
