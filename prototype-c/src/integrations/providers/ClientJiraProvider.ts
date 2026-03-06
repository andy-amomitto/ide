/**
 * Client Jira Provider — Read-Only
 *
 * Connects to a client's Atlassian instance for remediation and ISMS ops tracking.
 * Same Jira REST v3 API as AmomittoJiraProvider, different creds, NO write operations.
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

// ─── Jira API Helpers (duplicated intentionally — no shared state with Amomitto provider) ──

function authHeaders(email: string, token: string): Record<string, string> {
  const encoded = Buffer.from(`${email}:${token}`).toString('base64')
  return {
    'Authorization': `Basic ${encoded}`,
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  }
}

interface JiraIssueRaw {
  key: string
  fields: {
    summary: string
    status: { name: string; statusCategory: { key: string } }
    priority?: { name: string }
    duedate?: string | null
    issuetype: { name: string }
    created: string
    resolutiondate?: string | null
    updated: string
    labels?: string[]
    [key: string]: any
  }
}

async function jiraSearch(
  baseUrl: string,
  headers: Record<string, string>,
  jql: string,
  fields: string[] = ['summary', 'status', 'priority', 'duedate', 'issuetype', 'created', 'resolutiondate', 'updated', 'labels'],
  maxPages = 5
): Promise<JiraIssueRaw[]> {
  const allIssues: JiraIssueRaw[] = []
  let nextPageToken: string | undefined = undefined
  const maxResults = 50

  for (let page = 0; page < maxPages; page++) {
    const url = `${baseUrl}/rest/api/3/search/jql`
    const body: Record<string, any> = { jql, fields, maxResults }
    if (nextPageToken) body.nextPageToken = nextPageToken

    // ── DEBUG: log exact request body ──
    console.log(`[JIRA-DEBUG] POST ${url}`)
    console.log(`[JIRA-DEBUG] body:`, JSON.stringify(body))

    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    })

    if (!res.ok) {
      const text = await res.text()
      console.error(`[JIRA-DEBUG] response ${res.status}:`, text)
      throw new Error(`Client Jira search failed (${res.status}): ${text}`)
    }

    const data = await res.json()
    console.log(`[JIRA-DEBUG] response OK — issues: ${data.issues?.length}, nextPageToken: ${data.nextPageToken ?? '(none)'}`)

    allIssues.push(...(data.issues || []))

    if (!data.nextPageToken) break
    nextPageToken = data.nextPageToken
  }

  return allIssues
}

function mapStatusCategory(key: string): 'todo' | 'in_progress' | 'done' {
  switch (key) {
    case 'new': return 'todo'
    case 'indeterminate': return 'in_progress'
    case 'done': return 'done'
    default: return 'todo'
  }
}

function isOverdue(raw: JiraIssueRaw): boolean {
  if (!raw.fields.duedate) return false
  if (raw.fields.status.statusCategory.key === 'done') return false
  return new Date(raw.fields.duedate) < new Date()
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
      const custom = JSON.parse(readFileSync(slaPath, 'utf-8'))
      return { ...defaults, ...custom }
    }
  } catch { /* parse error */ }
  return defaults
}

function computeSla(raw: JiraIssueRaw, slaConfig: ISMSSlaConfig): { days_remaining: number | null; breached: boolean } {
  const issueType = raw.fields.issuetype.name.toLowerCase().replace(/\s+/g, '_')
  const threshold = slaConfig[issueType] ?? slaConfig.default

  const created = new Date(raw.fields.created)
  const now = new Date()
  const ageMs = now.getTime() - created.getTime()
  const ageDays = Math.floor(ageMs / (1000 * 60 * 60 * 24))
  const daysRemaining = threshold - ageDays

  return {
    days_remaining: daysRemaining,
    breached: daysRemaining < 0 && raw.fields.status.statusCategory.key !== 'done',
  }
}

// ─── Velocity ────────────────────────────────────────────────────────────────

function computeVelocity(issues: JiraIssueRaw[]): WeeklyVelocity[] {
  const now = new Date()
  const weeks: WeeklyVelocity[] = []

  for (let w = 3; w >= 0; w--) {
    const weekStart = new Date(now.getTime() - (w + 1) * 7 * 24 * 60 * 60 * 1000)
    const weekEnd = new Date(now.getTime() - w * 7 * 24 * 60 * 60 * 1000)

    const closed = issues.filter(raw => {
      if (raw.fields.status.statusCategory.key !== 'done') return false
      const resolved = raw.fields.resolutiondate || raw.fields.updated
      if (!resolved) return false
      const d = new Date(resolved)
      return d >= weekStart && d < weekEnd
    }).length

    weeks.push({ week_start: weekStart.toISOString().split('T')[0], closed_count: closed })
  }

  return weeks
}

// ─── Pull ────────────────────────────────────────────────────────────────────

export async function pull(creds: ProviderCredentials): Promise<IntegrationSnapshot> {
  const { clientJiraBaseUrl: baseUrl, clientJiraApiToken: token, clientJiraUserEmail: email, clientJiraProjectKey: projectKey } = creds
  if (!baseUrl || !token || !email || !projectKey) {
    throw new Error('Missing Client Jira credentials')
  }

  const headers = authHeaders(email, token)
  const remLabel = creds.remediationLabel || 'remediation'
  const ismsLabel = creds.ismsOpsLabel || 'isms-ops'
  const slaConfig = loadSlaConfig(creds.engagementPath)

  // Fetch remediation issues
  const remIssues = await jiraSearch(baseUrl, headers,
    `project = "${projectKey}" AND labels = "${remLabel}" ORDER BY updated DESC`)

  // Fetch ISMS ops issues
  const ismsIssues = await jiraSearch(baseUrl, headers,
    `project = "${projectKey}" AND labels = "${ismsLabel}" ORDER BY updated DESC`)

  // ─── Remediation Section ───────────────────────────────────────────
  const remMapped: RemediationIssue[] = remIssues.map(raw => ({
    key: raw.key,
    summary: raw.fields.summary,
    status: raw.fields.status.name,
    status_category: mapStatusCategory(raw.fields.status.statusCategory.key),
    priority: raw.fields.priority?.name || 'Medium',
    due_date: raw.fields.duedate || null,
    is_overdue: isOverdue(raw),
  }))

  const remediation: RemediationSection = {
    summary: {
      open: remMapped.filter(i => i.status_category === 'todo').length,
      in_progress: remMapped.filter(i => i.status_category === 'in_progress').length,
      blocked: remIssues.filter(r => r.fields.status.name.toLowerCase().includes('block')).length,
      closed: remMapped.filter(i => i.status_category === 'done').length,
      overdue: remMapped.filter(i => i.is_overdue).length,
    },
    velocity: computeVelocity(remIssues),
    issues: remMapped.filter(i => i.status_category !== 'done').slice(0, 30),
  }

  // ─── ISMS Operations Section ───────────────────────────────────────
  const ismsMapped: ISMSOpsIssue[] = ismsIssues.map(raw => {
    const sla = computeSla(raw, slaConfig)
    return {
      key: raw.key,
      summary: raw.fields.summary,
      status: raw.fields.status.name,
      status_category: mapStatusCategory(raw.fields.status.statusCategory.key),
      created_date: raw.fields.created,
      due_date: raw.fields.duedate || null,
      is_overdue: isOverdue(raw),
      sla_days_remaining: sla.days_remaining,
      sla_breached: sla.breached,
      issue_type: raw.fields.issuetype.name,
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
    integration_id: 'client_jira',
    pulled_at: new Date().toISOString(),
    engagement_key: projectKey,
    sections: { remediation, isms_ops },
  }
}
