import type { Manifest } from '../api';

interface Props {
    manifest: Manifest | null;
    onClear: () => void;
}

export default function ManifestBar({ manifest, onClear }: Props) {
    const tokenCount = manifest?.token_count || 0;
    const tokenLimit = manifest?.token_limit || 200000;
    const confidence = manifest?.confidence || 0;
    const skillCount = manifest?.skills_loaded?.length || 0;
    const tokenPercent = Math.round((tokenCount / tokenLimit) * 100);
    const confidencePercent = Math.round(confidence * 100);

    // Token bar color
    let barColor = '#4a9eff'; // accent blue
    if (tokenPercent > 75) barColor = '#f44747';
    else if (tokenPercent > 40) barColor = '#e5a832';

    // Confidence dot
    let dotColor = '#f44747'; // red
    if (confidencePercent >= 80) dotColor = '#4ec9b0';
    else if (confidencePercent >= 60) dotColor = '#e5a832';

    return (
        <div className="glass-panel-flat flex items-center justify-between h-10 px-5 shrink-0">
            {/* Left: skill count + token bar */}
            <div className="flex items-center gap-4">
                <span className="text-[11px] text-text-secondary">
                    {skillCount} skill{skillCount !== 1 ? 's' : ''}
                </span>

                {/* Token progress bar */}
                <div className="flex items-center gap-2">
                    <div className="w-32 h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                        <div
                            className="h-full rounded-full transition-all duration-500 ease-out"
                            style={{
                                width: `${Math.min(tokenPercent, 100)}%`,
                                backgroundColor: barColor,
                            }}
                        />
                    </div>
                    <span className="text-[10px] text-text-tertiary font-mono">
                        {(tokenCount / 1000).toFixed(1)}k / {(tokenLimit / 1000).toFixed(0)}k
                    </span>
                </div>
            </div>

            {/* Right: confidence + clear */}
            <div className="flex items-center gap-4">
                {/* Confidence */}
                <div className="flex items-center gap-1.5">
                    <div
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: dotColor }}
                    />
                    <span className="text-[10px] text-text-tertiary font-mono">
                        {confidencePercent}%
                    </span>
                </div>

                {/* Clear button */}
                <button
                    onClick={onClear}
                    className="glass-button-secondary px-3 py-1 text-[10px] font-medium"
                >
                    Clear
                </button>
            </div>
        </div>
    );
}
