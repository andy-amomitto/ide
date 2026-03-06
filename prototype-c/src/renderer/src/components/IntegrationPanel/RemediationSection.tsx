/**
 * Remediation Section — Client Jira or Linear (Read-Only)
 *
 * Gap remediation progress: status breakdown, overdue count, velocity indicator.
 */

interface RemediationIssue {
    key: string
    summary: string
    status: string
    status_category: 'todo' | 'in_progress' | 'done'
    priority: string
    due_date: string | null
    is_overdue: boolean
}

interface WeeklyVelocity {
    week_start: string
    closed_count: number
}

interface RemediationSectionData {
    summary: {
        open: number
        in_progress: number
        blocked: number
        closed: number
        overdue: number
    }
    velocity: WeeklyVelocity[]
    issues: RemediationIssue[]
}

interface Props {
    data: RemediationSectionData
    source: string // "Client Jira" or "Client Linear"
}

export default function RemediationSection({ data, source }: Props) {
    const thisWeek = data.velocity.length > 0 ? data.velocity[data.velocity.length - 1].closed_count : 0
    const lastWeek = data.velocity.length > 1 ? data.velocity[data.velocity.length - 2].closed_count : 0
    const velocityDelta = thisWeek - lastWeek
    const maxVelocity = Math.max(1, ...data.velocity.map(v => v.closed_count))

    return (
        <div className="integration-section">
            <div className="integration-section-header">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">Remediation</span>
                <span className="text-[10px] text-text-tertiary">{source}</span>
            </div>

            {/* Summary */}
            <div className="flex items-center gap-3 mb-3 flex-wrap">
                <div className="flex items-center gap-1">
                    <span className="text-[12px] font-semibold text-text-secondary">{data.summary.open + data.summary.in_progress}</span>
                    <span className="text-[9px] text-text-tertiary uppercase">Open</span>
                </div>
                {data.summary.overdue > 0 && (
                    <div className="flex items-center gap-1">
                        <span className="text-[12px] font-semibold text-amber-400">⚠ {data.summary.overdue}</span>
                        <span className="text-[9px] text-text-tertiary uppercase">Overdue</span>
                    </div>
                )}
                <div className="flex items-center gap-1">
                    <span className={`text-[12px] font-semibold ${velocityDelta >= 0 ? 'text-emerald-400' : 'text-amber-400'}`}>
                        {velocityDelta >= 0 ? '↗' : '↘'} {velocityDelta >= 0 ? '+' : ''}{velocityDelta}
                    </span>
                    <span className="text-[9px] text-text-tertiary uppercase">This wk</span>
                </div>
            </div>

            {/* Velocity Sparkline */}
            <div className="flex items-end gap-0.5 h-[20px] mb-3">
                {data.velocity.map((v, i) => (
                    <div
                        key={i}
                        className="flex-1 bg-emerald-500/30 rounded-t transition-all"
                        style={{ height: `${(v.closed_count / maxVelocity) * 100}%`, minHeight: v.closed_count > 0 ? '2px' : '0' }}
                        title={`${v.week_start}: ${v.closed_count} closed`}
                    />
                ))}
            </div>

            {/* Issue List */}
            <div className="space-y-0.5">
                {data.issues.slice(0, 15).map(issue => (
                    <div key={issue.key} className={`flex items-center gap-2 py-1 px-2 rounded text-[11px] ${issue.is_overdue ? 'integration-overdue' : ''}`}>
                        {issue.is_overdue && <span className="text-amber-400 text-[9px]">⚠</span>}
                        <span className="text-text-primary truncate flex-1">{issue.summary}</span>
                        <span className={`text-[9px] px-1.5 py-0.5 rounded ${
                            issue.status_category === 'in_progress'
                                ? 'bg-accent/10 text-accent'
                                : 'bg-white/[0.03] text-text-tertiary'
                        }`}>{issue.status}</span>
                    </div>
                ))}
            </div>
        </div>
    )
}
