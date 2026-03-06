/**
 * Integration Data Layer — Shared Types
 *
 * Common interfaces for all providers, the engine, and the renderer.
 * Providers write to IntegrationSnapshot; renderer reads from it.
 */

// ─── Provider Interface ──────────────────────────────────────────────────────

export type IntegrationId = 'amomitto_jira' | 'client_jira' | 'client_linear' | 'vanta'

export type SyncStatus = 'ok' | 'error' | 'not_configured' | 'syncing' | 'stale'

export interface IntegrationConfig {
  id: IntegrationId
  label: string
  configured: boolean
  /** Credential keys that were detected */
  detectedKeys: string[]
}

export interface Provider {
  id: IntegrationId
  pull(config: ProviderCredentials): Promise<IntegrationSnapshot>
}

export interface ProviderCredentials {
  // Amomitto Jira (Tier 1)
  amomittoJiraBaseUrl?: string
  amomittoJiraApiToken?: string
  amomittoJiraUserEmail?: string

  // Amomitto project scope (Tier 2)
  amomittoJiraProjectKey?: string

  // Client Jira (Tier 2)
  clientJiraBaseUrl?: string
  clientJiraApiToken?: string
  clientJiraUserEmail?: string
  clientJiraProjectKey?: string

  // Client Linear (Tier 2)
  clientLinearApiKey?: string
  clientLinearTeamId?: string

  // Vanta (Tier 2) — OAuth client credentials
  vantaClientId?: string
  vantaClientSecret?: string

  // Per-engagement config
  remediationLabel?: string
  ismsOpsLabel?: string
  engagementPath?: string
}

// ─── Snapshot Schema ─────────────────────────────────────────────────────────

export interface IntegrationSnapshot {
  integration_id: IntegrationId
  pulled_at: string
  engagement_key: string
  sections: {
    delivery?: DeliverySection
    remediation?: RemediationSection
    isms_ops?: ISMSOperationsSection
    controls?: ControlsSection
  }
}

// ─── Section Schemas ─────────────────────────────────────────────────────────

export interface DeliverySection {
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

export interface Milestone {
  key: string
  name: string
  total_issues: number
  completed_issues: number
  completion_pct: number
}

export interface DeliveryIssue {
  key: string
  summary: string
  status: string
  status_category: 'todo' | 'in_progress' | 'done'
  priority: string
  assignee: string | null
  due_date: string | null
  is_overdue: boolean
  issue_type: string
  epic_key: string | null
  /** Available workflow transitions */
  transitions?: Array<{ id: string; name: string }>
}

export interface RemediationSection {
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

export interface WeeklyVelocity {
  week_start: string
  closed_count: number
}

export interface RemediationIssue {
  key: string
  summary: string
  status: string
  status_category: 'todo' | 'in_progress' | 'done'
  priority: string
  due_date: string | null
  is_overdue: boolean
}

export interface ISMSOperationsSection {
  summary: {
    active: number
    sla_breaches: number
    overdue: number
    on_track: number
  }
  issues: ISMSOpsIssue[]
}

export interface ISMSOpsIssue {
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

export interface ControlsSection {
  summary: {
    passing: number
    failing: number
    needs_attention: number
  }
  failing_controls: ControlItem[]
  integration_health: Array<{ name: string; connected: boolean }>
}

export interface ControlItem {
  name: string
  status: 'passing' | 'failing' | 'needs_attention'
  category: string
  last_checked: string | null
}

// ─── Sync Manifest ───────────────────────────────────────────────────────────

export interface SyncManifest {
  last_sync: Record<IntegrationId, string | null>
  status: Record<IntegrationId, SyncStatus>
  sync_interval_hours: number
}

export interface SyncResult {
  integration_id: IntegrationId
  success: boolean
  error?: string
  pulled_at?: string
}

// ─── Jira Write Operations ───────────────────────────────────────────────────

export interface JiraCreateIssue {
  summary: string
  description?: string
  issue_type?: string
  priority?: string
  due_date?: string
  assignee_id?: string
}

export interface JiraTransition {
  issue_key: string
  transition_id: string
}

export interface JiraComment {
  issue_key: string
  body: string
}

export interface JiraWriteResult {
  success: boolean
  key?: string
  error?: string
}

// ─── SLA Thresholds ──────────────────────────────────────────────────────────

export interface ISMSSlaConfig {
  access_review: number
  vulnerability_scan: number
  penetration_test: number
  risk_assessment: number
  incident_review: number
  default: number
  [key: string]: number
}

export const DEFAULT_SLA_THRESHOLDS: ISMSSlaConfig = {
  access_review: 90,
  vulnerability_scan: 30,
  penetration_test: 365,
  risk_assessment: 365,
  incident_review: 14,
  default: 60,
}
