/**
 * ISMS Operations Section — Client Jira or Linear (Read-Only)
 *
 * Ongoing ISMS operational activity: SLA breach indicators, overdue ops tasks.
 * Overdue items here are potential audit findings.
 */

interface ISMSOpsIssue {
    key: string
    summary: string
    status: string
    status_category: 'todo' | 'in_progress' | 'done'
    created_date: string
    due_date: string | null
    is_overdue: boolean
    sla_days_remaining: number | null
    sla_breached: boolean
    issue_type: string
}

interface ISMSOperationsSectionData {
    summary: {
        active: number
        sla_breaches: number
        overdue: number
        on_track: number
    }
    issues: ISMSOpsIssue[]
}

interface Props {
    data: ISMSOperationsSectionData
    source: string
}

export default function ISMSOperationsSection({ data, source }: Props) {
    return (
        <div className="integration-section">
            <div className="integration-section-header">
                <span className="text-[11px] font-bold uppercase tracking-wider text-violet-400">ISMS Operations</span>
                <span className="text-[10px] text-text-tertiary">{source}</span>
            </div>

            {/* Summary */}
            <div className="flex items-center gap-3 mb-3 flex-wrap">
                {data.summary.sla_breaches > 0 && (
                    <div className="flex items-center gap-1">
                        <span className="text-[12px] font-semibold text-red-400">⚠ {data.summary.sla_breaches}</span>
                        <span className="text-[9px] text-text-tertiary uppercase">SLA Breaches</span>
                    </div>
                )}
                <div className="flex items-center gap-1">
                    <span className="text-[12px] font-semibold text-text-secondary">{data.summary.active}</span>
                    <span className="text-[9px] text-text-tertiary uppercase">Active</span>
                </div>
                <div className="flex items-center gap-1">
                    <span className="text-[12px] font-semibold text-emerald-400">{data.summary.on_track}</span>
                    <span className="text-[9px] text-text-tertiary uppercase">On Track</span>
                </div>
            </div>

            {/* Issue List — SLA breaches first */}
            <div className="space-y-0.5">
                {data.issues
                    .sort((a, b) => {
                        // SLA breaches first, then overdue, then by SLA remaining
                        if (a.sla_breached !== b.sla_breached) return a.sla_breached ? -1 : 1
                        if (a.is_overdue !== b.is_overdue) return a.is_overdue ? -1 : 1
                        return (a.sla_days_remaining ?? 999) - (b.sla_days_remaining ?? 999)
                    })
                    .slice(0, 15)
                    .map(issue => (
                    <div key={issue.key} className={`flex items-center gap-2 py-1.5 px-2 rounded text-[11px] ${
                        issue.sla_breached ? 'integration-sla-breach' : issue.is_overdue ? 'integration-overdue' : ''
                    }`}>
                        {issue.sla_breached && <span className="text-red-400 text-[9px]">⚠</span>}
                        {!issue.sla_breached && issue.is_overdue && <span className="text-amber-400 text-[9px]">⚠</span>}
                        <span className="text-text-primary truncate flex-1">{issue.summary}</span>
                        {issue.sla_days_remaining !== null && (
                            <span className={`text-[9px] shrink-0 ${
                                issue.sla_breached ? 'text-red-400 font-semibold' : 'text-text-tertiary'
                            }`}>
                                {issue.sla_breached
                                    ? `+${Math.abs(issue.sla_days_remaining)}d SLA`
                                    : `${issue.sla_days_remaining}d left`
                                }
                            </span>
                        )}
                        <span className={`text-[9px] px-1.5 py-0.5 rounded shrink-0 ${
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
