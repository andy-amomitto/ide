/**
 * Delivery Section — Amomitto Jira (Read + Write)
 *
 * Full task management: list, create, transition status, overdue highlighting.
 */

import { useState } from 'react'

interface DeliveryIssue {
    key: string
    summary: string
    status: string
    status_category: 'todo' | 'in_progress' | 'done'
    priority: string
    assignee: string | null
    due_date: string | null
    is_overdue: boolean
    issue_type: string
    transitions?: Array<{ id: string; name: string }>
}

interface Milestone {
    key: string
    name: string
    total_issues: number
    completed_issues: number
    completion_pct: number
}

interface DeliverySectionData {
    summary: {
        open: number
        in_review: number
        blocked: number
        completed_30d: number
        overdue: number
        assigned_to_me: number
    }
    milestones: Milestone[]
    issues: DeliveryIssue[]
}

interface Props {
    data: DeliverySectionData
    engagementPath: string
    onSync: () => void
}

export default function DeliverySection({ data, engagementPath, onSync }: Props) {
    const [showCreateForm, setShowCreateForm] = useState(false)
    const [newSummary, setNewSummary] = useState('')
    const [newPriority, setNewPriority] = useState('Medium')
    const [newDueDate, setNewDueDate] = useState('')
    const [creating, setCreating] = useState(false)
    const [transitioning, setTransitioning] = useState<string | null>(null)

    const handleCreate = async () => {
        if (!newSummary.trim()) return
        setCreating(true)
        try {
            const result = await window.electronAPI?.integrationsWriteJira(engagementPath, 'create', {
                summary: newSummary.trim(),
                priority: newPriority,
                due_date: newDueDate || undefined,
            })
            if (result?.success) {
                setNewSummary('')
                setNewDueDate('')
                setShowCreateForm(false)
                onSync()
            }
        } catch { /* handled */ }
        setCreating(false)
    }

    const handleTransition = async (issueKey: string, transitionId: string) => {
        setTransitioning(issueKey)
        try {
            await window.electronAPI?.integrationsWriteJira(engagementPath, 'transition', {
                issue_key: issueKey,
                transition_id: transitionId,
            })
            onSync()
        } catch { /* handled */ }
        setTransitioning(null)
    }

    const loadTransitions = async (issueKey: string): Promise<Array<{ id: string; name: string }>> => {
        try {
            const result = await window.electronAPI?.integrationsWriteJira(engagementPath, 'get_transitions', { issue_key: issueKey })
            return Array.isArray(result) ? result : []
        } catch { return [] }
    }

    return (
        <div className="integration-section">
            <div className="integration-section-header">
                <span className="text-[11px] font-bold uppercase tracking-wider text-accent">Delivery</span>
                <span className="text-[10px] text-text-tertiary">Amomitto Jira</span>
            </div>

            {/* Summary Stats */}
            <div className="flex gap-3 mb-3 flex-wrap">
                <StatBadge label="Open" value={data.summary.open} />
                {data.summary.overdue > 0 && <StatBadge label="Overdue" value={data.summary.overdue} warn />}
                {data.summary.in_review > 0 && <StatBadge label="Review" value={data.summary.in_review} />}
                {data.summary.blocked > 0 && <StatBadge label="Blocked" value={data.summary.blocked} warn />}
                <StatBadge label="Done 30d" value={data.summary.completed_30d} success />
            </div>

            {/* Milestones */}
            {data.milestones.length > 0 && (
                <div className="mb-3">
                    {data.milestones.map(m => (
                        <div key={m.key} className="mb-1.5">
                            <div className="flex justify-between text-[10px] mb-0.5">
                                <span className="text-text-secondary truncate">{m.name}</span>
                                <span className="text-text-tertiary">{m.completion_pct}%</span>
                            </div>
                            <div className="h-1 bg-white/[0.06] rounded overflow-hidden">
                                <div
                                    className="h-full bg-accent/60 rounded transition-all"
                                    style={{ width: `${m.completion_pct}%` }}
                                />
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {/* Issue List */}
            <div className="space-y-1">
                {data.issues.map(issue => (
                    <IssueRow
                        key={issue.key}
                        issue={issue}
                        onTransition={handleTransition}
                        onLoadTransitions={loadTransitions}
                        transitioning={transitioning === issue.key}
                    />
                ))}
            </div>

            {/* Create Form */}
            {showCreateForm ? (
                <div className="mt-3 p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                    <input
                        className="w-full bg-transparent text-[12px] text-text-primary border-b border-white/[0.08] pb-1.5 mb-2 outline-none placeholder:text-text-tertiary"
                        placeholder="Task summary..."
                        value={newSummary}
                        onChange={e => setNewSummary(e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && handleCreate()}
                        autoFocus
                    />
                    <div className="flex items-center gap-2">
                        <select
                            className="bg-white/[0.04] text-[10px] text-text-secondary rounded px-1.5 py-0.5 border border-white/[0.06]"
                            value={newPriority}
                            onChange={e => setNewPriority(e.target.value)}
                        >
                            <option value="Highest">Highest</option>
                            <option value="High">High</option>
                            <option value="Medium">Medium</option>
                            <option value="Low">Low</option>
                            <option value="Lowest">Lowest</option>
                        </select>
                        <input
                            type="date"
                            className="bg-white/[0.04] text-[10px] text-text-secondary rounded px-1.5 py-0.5 border border-white/[0.06]"
                            value={newDueDate}
                            onChange={e => setNewDueDate(e.target.value)}
                        />
                        <div className="flex-1" />
                        <button
                            className="text-[10px] text-text-tertiary hover:text-text-secondary"
                            onClick={() => setShowCreateForm(false)}
                        >Cancel</button>
                        <button
                            className="text-[10px] bg-accent/20 text-accent px-2 py-0.5 rounded hover:bg-accent/30"
                            onClick={handleCreate}
                            disabled={creating}
                        >{creating ? 'Creating...' : 'Create'}</button>
                    </div>
                </div>
            ) : (
                <button
                    className="mt-2 w-full text-left text-[11px] text-text-tertiary hover:text-text-secondary py-1.5 px-2 rounded hover:bg-white/[0.03] transition-colors"
                    onClick={() => setShowCreateForm(true)}
                >+ New Task</button>
            )}
        </div>
    )
}

// ─── Sub-Components ──────────────────────────────────────────────────────────

function StatBadge({ label, value, warn, success }: { label: string; value: number; warn?: boolean; success?: boolean }) {
    const color = warn ? 'text-amber-400' : success ? 'text-emerald-400' : 'text-text-secondary'
    return (
        <div className="flex items-center gap-1">
            <span className={`text-[12px] font-semibold ${color}`}>{value}</span>
            <span className="text-[9px] text-text-tertiary uppercase">{label}</span>
        </div>
    )
}

function IssueRow({ issue, onTransition, onLoadTransitions, transitioning }: {
    issue: DeliveryIssue
    onTransition: (key: string, transitionId: string) => void
    onLoadTransitions: (key: string) => Promise<Array<{ id: string; name: string }>>
    transitioning: boolean
}) {
    const [showTransitions, setShowTransitions] = useState(false)
    const [transitions, setTransitions] = useState<Array<{ id: string; name: string }>>([])

    const handleStatusClick = async () => {
        if (showTransitions) {
            setShowTransitions(false)
            return
        }
        const t = await onLoadTransitions(issue.key)
        setTransitions(t)
        setShowTransitions(true)
    }

    return (
        <div className={`flex items-center gap-2 py-1.5 px-2 rounded text-[11px] hover:bg-white/[0.03] transition-colors ${issue.is_overdue ? 'integration-overdue' : ''}`}>
            <span className="text-text-tertiary text-[9px] w-[50px] shrink-0">{issue.key}</span>
            <span className="text-text-primary truncate flex-1">{issue.summary}</span>
            {issue.is_overdue && <span className="text-amber-400 text-[9px]">⚠</span>}
            {issue.due_date && (
                <span className={`text-[9px] shrink-0 ${issue.is_overdue ? 'text-amber-400' : 'text-text-tertiary'}`}>
                    {new Date(issue.due_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                </span>
            )}
            <div className="relative">
                <button
                    className={`text-[9px] px-1.5 py-0.5 rounded border ${
                        issue.status_category === 'in_progress'
                            ? 'border-accent/30 text-accent bg-accent/10'
                            : 'border-white/[0.08] text-text-tertiary bg-white/[0.03]'
                    } ${transitioning ? 'opacity-50' : 'cursor-pointer hover:bg-white/[0.06]'}`}
                    onClick={handleStatusClick}
                    disabled={transitioning}
                >
                    {transitioning ? '...' : issue.status}
                </button>
                {showTransitions && transitions.length > 0 && (
                    <div className="absolute right-0 top-full mt-1 z-50 bg-[#1a1a2e]/95 backdrop-blur-lg border border-white/[0.1] rounded-lg py-1 shadow-xl min-w-[120px]">
                        {transitions.map(t => (
                            <button
                                key={t.id}
                                className="w-full text-left px-3 py-1 text-[10px] text-text-secondary hover:text-text-primary hover:bg-white/[0.06]"
                                onClick={() => {
                                    onTransition(issue.key, t.id)
                                    setShowTransitions(false)
                                }}
                            >{t.name}</button>
                        ))}
                    </div>
                )}
            </div>
        </div>
    )
}
