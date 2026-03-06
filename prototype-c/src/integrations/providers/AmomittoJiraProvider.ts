/**
 * Amomitto Jira Provider — Read + Write
 *
 * Connects to the Amomitto Atlassian instance for delivery tracking.
 * Jira REST API v3 with Basic Auth (email + API token).
 */

import type {
  IntegrationSnapshot,
  ProviderCredentials,
  DeliverySection,
  DeliveryIssue,
  Milestone,
  JiraCreateIssue,
  JiraTransition,
  JiraComment,
  JiraWriteResult,
} from '../types'

// ─── Jira API Helpers ────────────────────────────────────────────────────────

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
    assignee?: { displayName: string; accountId: string } | null
    duedate?: string | null
    issuetype: { name: string }
    [key: string]: any
  }
}

/**
 * Search Jira with automatic cursor-based pagination (nextPageToken).
 * POST /rest/api/3/search/jql — per Atlassian CHANGE-2046.
 */
async function jiraSearch(
  baseUrl: string,
  headers: Record<string, string>,
  jql: string,
  fields: string[] = ['summary', 'status', 'priority', 'assignee', 'duedate', 'issuetype', 'parent'],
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
      throw new Error(`Jira search failed (${res.status}): ${text}`)
    }

    const data = await res.json()
    console.log(`[JIRA-DEBUG] response OK — issues: ${data.issues?.length}, nextPageToken: ${data.nextPageToken ?? '(none)'}`)

    allIssues.push(...(data.issues || []))

    // Cursor-based: if no nextPageToken, we've reached the last page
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

function isOverdue(issue: JiraIssueRaw): boolean {
  if (!issue.fields.duedate) return false
  const cat = issue.fields.status.statusCategory.key
  if (cat === 'done') return false
  return new Date(issue.fields.duedate) < new Date()
}

function mapIssue(raw: JiraIssueRaw): DeliveryIssue {
  return {
    key: raw.key,
    summary: raw.fields.summary,
    status: raw.fields.status.name,
    status_category: mapStatusCategory(raw.fields.status.statusCategory.key),
    priority: raw.fields.priority?.name || 'Medium',
    assignee: raw.fields.assignee?.displayName || null,
    due_date: raw.fields.duedate || null,
    is_overdue: isOverdue(raw),
    issue_type: raw.fields.issuetype.name,
    epic_key: raw.fields.parent?.key || null,
  }
}

// ─── Pull (Read) ─────────────────────────────────────────────────────────────

export async function pull(creds: ProviderCredentials): Promise<IntegrationSnapshot> {
  const { amomittoJiraBaseUrl: baseUrl, amomittoJiraApiToken: token, amomittoJiraUserEmail: email, amomittoJiraProjectKey: projectKey } = creds
  if (!baseUrl || !token || !email || !projectKey) {
    throw new Error('Missing Amomitto Jira credentials')
  }

  const headers = authHeaders(email, token)

  // Fetch all issues in the project
  const allIssues = await jiraSearch(baseUrl, headers, `project = "${projectKey}" ORDER BY updated DESC`)

  // Map to delivery issues
  const issues: DeliveryIssue[] = allIssues.map(mapIssue)

  // Compute summary
  const now = new Date()
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)

  const open = issues.filter(i => i.status_category !== 'done').length
  const in_review = issues.filter(i => i.status.toLowerCase().includes('review')).length
  const blocked = issues.filter(i => i.status.toLowerCase().includes('block')).length
  const completed_30d = allIssues.filter(raw => {
    const cat = raw.fields.status.statusCategory.key
    if (cat !== 'done') return false
    const resolved = raw.fields.resolutiondate || raw.fields.updated
    return resolved && new Date(resolved) >= thirtyDaysAgo
  }).length
  const overdue = issues.filter(i => i.is_overdue).length
  // assigned_to_me: match on email prefix (before @) in assignee name — best effort
  const assigned_to_me = issues.filter(i =>
    i.assignee && email && i.assignee.toLowerCase().includes(email.split('@')[0].toLowerCase())
  ).length

  // Build milestones from epics
  const epicMap = new Map<string, { name: string; total: number; done: number }>()
  for (const raw of allIssues) {
    if (raw.fields.issuetype.name === 'Epic') {
      epicMap.set(raw.key, { name: raw.fields.summary, total: 0, done: 0 })
    }
  }
  for (const raw of allIssues) {
    const parentKey = raw.fields.parent?.key
    if (parentKey && epicMap.has(parentKey)) {
      const epic = epicMap.get(parentKey)!
      epic.total++
      if (raw.fields.status.statusCategory.key === 'done') epic.done++
    }
  }
  const milestones: Milestone[] = Array.from(epicMap.entries()).map(([key, data]) => ({
    key,
    name: data.name,
    total_issues: data.total,
    completed_issues: data.done,
    completion_pct: data.total > 0 ? Math.round((data.done / data.total) * 100) : 0,
  }))

  const delivery: DeliverySection = {
    summary: { open, in_review, blocked, completed_30d, overdue, assigned_to_me },
    milestones,
    issues: issues.filter(i => i.status_category !== 'done').slice(0, 50), // open issues, capped
  }

  return {
    integration_id: 'amomitto_jira',
    pulled_at: new Date().toISOString(),
    engagement_key: projectKey,
    sections: { delivery },
  }
}

// ─── Write Operations ────────────────────────────────────────────────────────

export async function createIssue(creds: ProviderCredentials, issue: JiraCreateIssue): Promise<JiraWriteResult> {
  const { amomittoJiraBaseUrl: baseUrl, amomittoJiraApiToken: token, amomittoJiraUserEmail: email, amomittoJiraProjectKey: projectKey } = creds
  if (!baseUrl || !token || !email || !projectKey) {
    return { success: false, error: 'Missing credentials' }
  }

  const headers = authHeaders(email, token)

  try {
    const body: any = {
      fields: {
        project: { key: projectKey },
        summary: issue.summary,
        issuetype: { name: issue.issue_type || 'Task' },
      },
    }
    if (issue.description) body.fields.description = { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: issue.description }] }] }
    if (issue.priority) body.fields.priority = { name: issue.priority }
    if (issue.due_date) body.fields.duedate = issue.due_date
    if (issue.assignee_id) body.fields.assignee = { accountId: issue.assignee_id }

    const res = await fetch(`${baseUrl}/rest/api/3/issue`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    })

    if (!res.ok) {
      const text = await res.text()
      return { success: false, error: `Create failed (${res.status}): ${text}` }
    }

    const data = await res.json()
    return { success: true, key: data.key }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' }
  }
}

export async function transitionIssue(creds: ProviderCredentials, transition: JiraTransition): Promise<JiraWriteResult> {
  const { amomittoJiraBaseUrl: baseUrl, amomittoJiraApiToken: token, amomittoJiraUserEmail: email } = creds
  if (!baseUrl || !token || !email) return { success: false, error: 'Missing credentials' }

  const headers = authHeaders(email, token)

  try {
    const res = await fetch(`${baseUrl}/rest/api/3/issue/${transition.issue_key}/transitions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ transition: { id: transition.transition_id } }),
    })

    if (!res.ok) {
      const text = await res.text()
      return { success: false, error: `Transition failed (${res.status}): ${text}` }
    }

    return { success: true, key: transition.issue_key }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' }
  }
}

export async function addComment(creds: ProviderCredentials, comment: JiraComment): Promise<JiraWriteResult> {
  const { amomittoJiraBaseUrl: baseUrl, amomittoJiraApiToken: token, amomittoJiraUserEmail: email } = creds
  if (!baseUrl || !token || !email) return { success: false, error: 'Missing credentials' }

  const headers = authHeaders(email, token)

  try {
    const res = await fetch(`${baseUrl}/rest/api/3/issue/${comment.issue_key}/comment`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        body: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: comment.body }] }] },
      }),
    })

    if (!res.ok) {
      const text = await res.text()
      return { success: false, error: `Comment failed (${res.status}): ${text}` }
    }

    return { success: true, key: comment.issue_key }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' }
  }
}

/**
 * Fetch available transitions for an issue (for status dropdown).
 */
export async function getTransitions(creds: ProviderCredentials, issueKey: string): Promise<Array<{ id: string; name: string }>> {
  const { amomittoJiraBaseUrl: baseUrl, amomittoJiraApiToken: token, amomittoJiraUserEmail: email } = creds
  if (!baseUrl || !token || !email) return []

  const headers = authHeaders(email, token)

  try {
    const res = await fetch(`${baseUrl}/rest/api/3/issue/${issueKey}/transitions`, { headers })
    if (!res.ok) return []
    const data = await res.json()
    return (data.transitions || []).map((t: any) => ({ id: t.id, name: t.name }))
  } catch { return [] }
}
