/**
 * Linear Provider — Read-Only
 *
 * Connects to a client's Linear workspace for remediation and ISMS ops tracking.
 * Linear GraphQL API with Bearer token auth.
 * Same output schema as ClientJiraProvider — UI is integration-agnostic.
 */

import { readFileSync, existsSync } from 'fs'
import { join } from 'path'
import type {
  IntegrationSnapshot,
  ProviderCredentials,
  RemediationSection,
  RemediationIssue,
  ISMSOperationsSection,
  ISMSOpsIssue,
  WeeklyVelocity,
  ISMSSlaConfig,
} from '../types'

// ─── GraphQL Client ──────────────────────────────────────────────────────────

const LINEAR_API = 'https://api.linear.app/graphql'

async function linearQuery(apiKey: string, query: string, variables: Record<string, any> = {}): Promise<any> {
  const res = await fetch(LINEAR_API, {
    method: 'POST',
    headers: {
      'Authorization': apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query, variables }),
  })

  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Linear API failed (${res.status}): ${text}`)
  }

  const data = await res.json()
  if (data.errors?.length) {
    throw new Error(`Linear GraphQL error: ${data.errors[0].message}`)
  }
  return data.data
}

// ─── Queries ─────────────────────────────────────────────────────────────────

const ISSUES_BY_LABEL_QUERY = `
  query IssuesByLabel($teamId: String!, $labelName: String!, $first: Int) {
    issues(
      filter: {
        team: { id: { eq: $teamId } }
        labels: { name: { eq: $labelName } }
      }
      first: $first
      orderBy: updatedAt
    ) {
      nodes {
        id
        identifier
        title
        state { name type }
        priority
        dueDate
        createdAt
        completedAt
        updatedAt
        labels { nodes { name } }
      }
    }
  }
`

interface LinearIssue {
  id: string
  identifier: string
  title: string
  state: { name: string; type: string }
  priority: number
  dueDate: string | null
  createdAt: string
  completedAt: string | null
  updatedAt: string
}

function mapLinearState(stateType: string): 'todo' | 'in_progress' | 'done' {
  switch (stateType) {
    case 'backlog':
    case 'unstarted':
    case 'triage':
      return 'todo'
    case 'started':
      return 'in_progress'
    case 'completed':
    case 'canceled':
    case 'cancelled':
      return 'done'
    default:
      return 'todo'
  }
}

function linearPriorityName(priority: number): string {
  const names = ['No priority', 'Urgent', 'High', 'Medium', 'Low']
  return names[priority] || 'Medium'
}

function isOverdue(issue: LinearIssue): boolean {
  if (!issue.dueDate) return false
  if (['completed', 'canceled', 'cancelled'].includes(issue.state.type)) return false
  return new Date(issue.dueDate) < new Date()
}

// ─── SLA Logic ───────────────────────────────────────────────────────────────

function loadSlaConfig(engagementPath?: string): ISMSSlaConfig {
  const defaults: ISMSSlaConfig = {
    access_review: 90,
    vulnerability_scan: 30,
    penetration_test: 365,
    risk_assessment: 365,
    incident_review: 14,
    default: 60,
  }
  if (!engagementPath) return defaults
  const slaPath = join(engagementPath, 'isms-sla.json')
  try {
    if (existsSync(slaPath)) {
      return { ...defaults, ...JSON.parse(readFileSync(slaPath, 'utf-8')) }
    }
  } catch { /* parse error */ }
  return defaults
}

function computeSla(issue: LinearIssue, slaConfig: ISMSSlaConfig): { days_remaining: number | null; breached: boolean } {
  // Use label-based type matching (simplified — Linear doesn't have issue types like Jira)
  const threshold = slaConfig.default
  const created = new Date(issue.createdAt)
  const ageDays = Math.floor((Date.now() - created.getTime()) / (1000 * 60 * 60 * 24))
  const daysRemaining = threshold - ageDays
  const breached = daysRemaining < 0 && !['completed', 'canceled', 'cancelled'].includes(issue.state.type)
  return { days_remaining: daysRemaining, breached }
}

// ─── Velocity ────────────────────────────────────────────────────────────────

function computeVelocity(issues: LinearIssue[]): WeeklyVelocity[] {
  const now = new Date()
  const weeks: WeeklyVelocity[] = []

  for (let w = 3; w >= 0; w--) {
    const weekStart = new Date(now.getTime() - (w + 1) * 7 * 24 * 60 * 60 * 1000)
    const weekEnd = new Date(now.getTime() - w * 7 * 24 * 60 * 60 * 1000)

    const closed = issues.filter(i => {
      if (!i.completedAt) return false
      const d = new Date(i.completedAt)
      return d >= weekStart && d < weekEnd
    }).length

    weeks.push({ week_start: weekStart.toISOString().split('T')[0], closed_count: closed })
  }

  return weeks
}

// ─── Pull ────────────────────────────────────────────────────────────────────

export async function pull(creds: ProviderCredentials): Promise<IntegrationSnapshot> {
  const { clientLinearApiKey: apiKey, clientLinearTeamId: teamId } = creds
  if (!apiKey || !teamId) throw new Error('Missing Linear credentials')

  const remLabel = creds.remediationLabel || 'remediation'
  const ismsLabel = creds.ismsOpsLabel || 'isms-ops'
  const slaConfig = loadSlaConfig(creds.engagementPath)

  // Fetch remediation issues
  const remData = await linearQuery(apiKey, ISSUES_BY_LABEL_QUERY, { teamId, labelName: remLabel, first: 100 })
  const remIssues: LinearIssue[] = remData.issues.nodes

  // Fetch ISMS ops issues
  const ismsData = await linearQuery(apiKey, ISSUES_BY_LABEL_QUERY, { teamId, labelName: ismsLabel, first: 100 })
  const ismsIssues: LinearIssue[] = ismsData.issues.nodes

  // ─── Remediation Section ───────────────────────────────────────────
  const remMapped: RemediationIssue[] = remIssues.map(i => ({
    key: i.identifier,
    summary: i.title,
    status: i.state.name,
    status_category: mapLinearState(i.state.type),
    priority: linearPriorityName(i.priority),
    due_date: i.dueDate,
    is_overdue: isOverdue(i),
  }))

  const remediation: RemediationSection = {
    summary: {
      open: remMapped.filter(i => i.status_category === 'todo').length,
      in_progress: remMapped.filter(i => i.status_category === 'in_progress').length,
      blocked: remIssues.filter(i => i.state.name.toLowerCase().includes('block')).length,
      closed: remMapped.filter(i => i.status_category === 'done').length,
      overdue: remMapped.filter(i => i.is_overdue).length,
    },
    velocity: computeVelocity(remIssues),
    issues: remMapped.filter(i => i.status_category !== 'done').slice(0, 30),
  }

  // ─── ISMS Operations Section ───────────────────────────────────────
  const ismsMapped: ISMSOpsIssue[] = ismsIssues.map(i => {
    const sla = computeSla(i, slaConfig)
    return {
      key: i.identifier,
      summary: i.title,
      status: i.state.name,
      status_category: mapLinearState(i.state.type),
      created_date: i.createdAt,
      due_date: i.dueDate,
      is_overdue: isOverdue(i),
      sla_days_remaining: sla.days_remaining,
      sla_breached: sla.breached,
      issue_type: 'Linear Issue',
    }
  })

  const isms_ops: ISMSOperationsSection = {
    summary: {
      active: ismsMapped.filter(i => i.status_category !== 'done').length,
      sla_breaches: ismsMapped.filter(i => i.sla_breached).length,
      overdue: ismsMapped.filter(i => i.is_overdue).length,
      on_track: ismsMapped.filter(i => !i.is_overdue && !i.sla_breached && i.status_category !== 'done').length,
    },
    issues: ismsMapped.filter(i => i.status_category !== 'done').slice(0, 30),
  }

  return {
    integration_id: 'client_linear',
    pulled_at: new Date().toISOString(),
    engagement_key: teamId,
    sections: { remediation, isms_ops },
  }
}
