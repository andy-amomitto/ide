/**
 * Controls Section — Vanta (Read-Only)
 *
 * Compliance control posture: pass/fail summary, failing controls list.
 */

interface ControlItem {
    name: string
    status: 'passing' | 'failing' | 'needs_attention'
    category: string
    last_checked: string | null
}

interface ControlsSectionData {
    summary: {
        passing: number
        failing: number
        needs_attention: number
    }
    failing_controls: ControlItem[]
    integration_health: Array<{ name: string; connected: boolean }>
}

interface Props {
    data: ControlsSectionData
}

export default function ControlsSection({ data }: Props) {
    const total = data.summary.passing + data.summary.failing + data.summary.needs_attention
    const passPct = total > 0 ? Math.round((data.summary.passing / total) * 100) : 0

    return (
        <div className="integration-section">
            <div className="integration-section-header">
                <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-400">Controls</span>
                <span className="text-[10px] text-text-tertiary">Vanta</span>
            </div>

            {/* Summary Ring */}
            <div className="flex items-center gap-4 mb-3">
                <div className="relative w-[40px] h-[40px]">
                    <svg viewBox="0 0 36 36" className="w-full h-full -rotate-90">
                        <circle cx="18" cy="18" r="15.5" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="3" />
                        <circle
                            cx="18" cy="18" r="15.5" fill="none"
                            stroke={passPct > 90 ? '#34d399' : passPct > 70 ? '#fbbf24' : '#f87171'}
                            strokeWidth="3"
                            strokeDasharray={`${passPct} ${100 - passPct}`}
                            strokeLinecap="round"
                        />
                    </svg>
                    <span className="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-text-primary">{passPct}%</span>
                </div>
                <div className="flex flex-col gap-0.5">
                    <div className="flex items-center gap-1">
                        <span className="text-[12px] font-semibold text-emerald-400">✓ {data.summary.passing}</span>
                        <span className="text-[9px] text-text-tertiary">passing</span>
                    </div>
                    {data.summary.failing > 0 && (
                        <div className="flex items-center gap-1">
                            <span className="text-[12px] font-semibold text-red-400">✗ {data.summary.failing}</span>
                            <span className="text-[9px] text-text-tertiary">failing</span>
                        </div>
                    )}
                    {data.summary.needs_attention > 0 && (
                        <div className="flex items-center gap-1">
                            <span className="text-[12px] font-semibold text-amber-400">⚠ {data.summary.needs_attention}</span>
                            <span className="text-[9px] text-text-tertiary">review</span>
                        </div>
                    )}
                </div>
            </div>

            {/* Failing Controls */}
            {data.failing_controls.length > 0 && (
                <div className="space-y-0.5">
                    {data.failing_controls.slice(0, 10).map((ctrl, i) => (
                        <div key={i} className={`flex items-center gap-2 py-1 px-2 rounded text-[11px] ${
                            ctrl.status === 'failing' ? 'integration-sla-breach' : 'integration-overdue'
                        }`}>
                            <span className={ctrl.status === 'failing' ? 'text-red-400' : 'text-amber-400'}>
                                {ctrl.status === 'failing' ? '✗' : '⚠'}
                            </span>
                            <span className="text-text-primary truncate flex-1">{ctrl.name}</span>
                            <span className="text-[9px] text-text-tertiary shrink-0">{ctrl.category}</span>
                        </div>
                    ))}
                </div>
            )}

            {/* Integration Health */}
            {data.integration_health.length > 0 && (
                <div className="mt-3 pt-2 border-t border-white/[0.06]">
                    <div className="text-[9px] text-text-tertiary uppercase mb-1">Integrations</div>
                    <div className="flex flex-wrap gap-1.5">
                        {data.integration_health.map((ig, i) => (
                            <span key={i} className={`text-[9px] px-1.5 py-0.5 rounded ${
                                ig.connected
                                    ? 'bg-emerald-500/10 text-emerald-400'
                                    : 'bg-red-500/10 text-red-400'
                            }`}>
                                {ig.connected ? '●' : '○'} {ig.name}
                            </span>
                        ))}
                    </div>
                </div>
            )}
        </div>
    )
}
