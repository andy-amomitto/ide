/**
 * Integration Engine — Main Process Only
 *
 * Handles credential loading (3-tier .env), integration detection, sync
 * orchestration, and cache management. All provider calls go through here.
 *
 * Tier 1: App-level .env (ide/.env) — Amomitto Jira base creds
 * Tier 2: Per-engagement .env (<client>-engagement/.env) — client-scoped creds
 * Tier 3: Dynamic detection — only show what's configured
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs'
import { join, resolve } from 'path'
import type {
  IntegrationId,
  IntegrationConfig,
  IntegrationSnapshot,
  ProviderCredentials,
  SyncManifest,
  SyncResult,
  SyncStatus,
  ISMSSlaConfig,
} from './types'

// ─── .env Parser ─────────────────────────────────────────────────────────────

/**
 * Parse a .env file into key-value pairs.
 * No external deps — simple line-by-line parser.
 */
function parseEnvFile(filePath: string): Record<string, string> {
  const vars: Record<string, string> = {}
  if (!existsSync(filePath)) return vars

  try {
    const content = readFileSync(filePath, 'utf-8')
    for (const line of content.split('\n')) {
      const trimmed = line.trim()
      // Skip comments and empty lines
      if (!trimmed || trimmed.startsWith('#')) continue
      const eqIdx = trimmed.indexOf('=')
      if (eqIdx === -1) continue
      const key = trimmed.slice(0, eqIdx).trim()
      let value = trimmed.slice(eqIdx + 1).trim()
      // Strip surrounding quotes
      if ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1)
      }
      // Skip empty values and placeholders
      if (value && !value.startsWith('sk-...') && !value.startsWith('sk-ant-...')) {
        vars[key] = value
      }
    }
  } catch { /* read error — return empty */ }
  return vars
}

// ─── Credential Loading ──────────────────────────────────────────────────────

/**
 * Resolve the app-level .env path.
 * Priority: AMOMITTO_APP_ENV_PATH env var > relative resolution from __dirname.
 * Relative: prototype-c lives at ide/prototype-c/ — app .env is at ide/.env
 */
function resolveAppEnvPath(): string {
  // 1. Explicit env var — always wins
  if (process.env.AMOMITTO_APP_ENV_PATH && existsSync(process.env.AMOMITTO_APP_ENV_PATH)) {
    return process.env.AMOMITTO_APP_ENV_PATH
  }

  // 2. Relative resolution: __dirname (out/main/ or src/main/) → prototype-c root → ide root
  const protoRoot = resolve(__dirname, '../..')
  const ideRoot = resolve(protoRoot, '..')
  return join(ideRoot, '.env')
}

/**
 * Load and merge credentials from Tier 1 (app .env) and Tier 2 (engagement .env).
 * Tier 2 values override Tier 1 for shared keys.
 */
export function loadCredentials(engagementPath?: string): ProviderCredentials {
  // Tier 1: App-level .env
  const appEnv = parseEnvFile(resolveAppEnvPath())

  // Tier 2: Per-engagement .env
  const engEnv = engagementPath ? parseEnvFile(join(engagementPath, '.env')) : {}

  // Merge: engagement overrides app
  const merged = { ...appEnv, ...engEnv }

  // ── VANTA-DEBUG ──
  const vantaKeys = Object.keys(merged).filter(k => k.toLowerCase().includes('vanta'))
  console.log('[VANTA-DEBUG] loadCredentials() engagementPath:', engagementPath)
  console.log('[VANTA-DEBUG] loadCredentials() appEnv path:', resolveAppEnvPath(), '| keys:', Object.keys(appEnv).length)
  console.log('[VANTA-DEBUG] loadCredentials() engEnv path:', engagementPath ? join(engagementPath, '.env') : '(none)', '| keys:', Object.keys(engEnv).length)
  console.log('[VANTA-DEBUG] loadCredentials() vanta-related keys in merged:', vantaKeys)
  console.log('[VANTA-DEBUG] loadCredentials() VANTA_CLIENT_ID / VANTA_ORG_ID:', (merged['VANTA_CLIENT_ID'] || merged['VANTA_ORG_ID']) ? 'SET' : 'UNSET')
  console.log('[VANTA-DEBUG] loadCredentials() VANTA_CLIENT_SECRET / VANTA_API_TOKEN / VANTA_API_KEY:', (merged['VANTA_CLIENT_SECRET'] || merged['VANTA_API_TOKEN'] || merged['VANTA_API_KEY']) ? 'SET' : 'UNSET')
  // ── END VANTA-DEBUG ──

  // Load optional per-engagement config
  let remediationLabel = 'remediation'
  let ismsOpsLabel = 'isms-ops'
  const engConfig = engagementPath ? join(engagementPath, '.amomitto', 'integration-config.json') : null
  if (engConfig && existsSync(engConfig)) {
    try {
      const cfg = JSON.parse(readFileSync(engConfig, 'utf-8'))
      if (cfg.remediation_label) remediationLabel = cfg.remediation_label
      if (cfg.isms_ops_label) ismsOpsLabel = cfg.isms_ops_label
    } catch { /* parse error */ }
  }

  return {
    amomittoJiraBaseUrl: merged['AMOMITTO_JIRA_BASE_URL'],
    amomittoJiraApiToken: merged['AMOMITTO_JIRA_API_TOKEN'],
    amomittoJiraUserEmail: merged['AMOMITTO_JIRA_USER_EMAIL'],
    amomittoJiraProjectKey: merged['AMOMITTO_JIRA_PROJECT_KEY'],
    clientJiraBaseUrl: merged['CLIENT_JIRA_BASE_URL'],
    clientJiraApiToken: merged['CLIENT_JIRA_API_TOKEN'],
    clientJiraUserEmail: merged['CLIENT_JIRA_USER_EMAIL'],
    clientJiraProjectKey: merged['CLIENT_JIRA_PROJECT_KEY'],
    clientLinearApiKey: merged['CLIENT_LINEAR_API_KEY'],
    clientLinearTeamId: merged['CLIENT_LINEAR_TEAM_ID'],
    vantaClientId: merged['VANTA_CLIENT_ID'] || merged['VANTA_ORG_ID'],
    vantaClientSecret: merged['VANTA_CLIENT_SECRET'] || merged['VANTA_API_TOKEN'] || merged['VANTA_API_KEY'],
    remediationLabel,
    ismsOpsLabel,
    engagementPath,
  }
}

// ─── Integration Detection ───────────────────────────────────────────────────

/**
 * Detect which integrations have valid credentials configured.
 * Returns configs for all 4 integrations — configured or not.
 */
export function detectConfiguredIntegrations(engagementPath?: string): IntegrationConfig[] {
  const creds = loadCredentials(engagementPath)

  const configs: IntegrationConfig[] = [
    {
      id: 'amomitto_jira',
      label: 'Amomitto Jira',
      configured: !!(creds.amomittoJiraBaseUrl && creds.amomittoJiraApiToken && creds.amomittoJiraProjectKey),
      detectedKeys: [
        creds.amomittoJiraBaseUrl ? 'AMOMITTO_JIRA_BASE_URL' : '',
        creds.amomittoJiraApiToken ? 'AMOMITTO_JIRA_API_TOKEN' : '',
        creds.amomittoJiraProjectKey ? 'AMOMITTO_JIRA_PROJECT_KEY' : '',
      ].filter(Boolean),
    },
    {
      id: 'client_jira',
      label: 'Client Jira',
      configured: !!(creds.clientJiraBaseUrl && creds.clientJiraApiToken && creds.clientJiraProjectKey),
      detectedKeys: [
        creds.clientJiraBaseUrl ? 'CLIENT_JIRA_BASE_URL' : '',
        creds.clientJiraApiToken ? 'CLIENT_JIRA_API_TOKEN' : '',
        creds.clientJiraProjectKey ? 'CLIENT_JIRA_PROJECT_KEY' : '',
      ].filter(Boolean),
    },
    {
      id: 'client_linear',
      label: 'Client Linear',
      configured: !!(creds.clientLinearApiKey && creds.clientLinearTeamId),
      detectedKeys: [
        creds.clientLinearApiKey ? 'CLIENT_LINEAR_API_KEY' : '',
        creds.clientLinearTeamId ? 'CLIENT_LINEAR_TEAM_ID' : '',
      ].filter(Boolean),
    },
    {
      id: 'vanta',
      label: 'Vanta',
      configured: !!(creds.vantaClientId && creds.vantaClientSecret),
      detectedKeys: [
        creds.vantaClientId ? 'VANTA_CLIENT_ID' : '',
        creds.vantaClientSecret ? 'VANTA_CLIENT_SECRET' : '',
      ].filter(Boolean),
    },
  ]

  // ── VANTA-DEBUG ──
  const vantaConfig = configs.find(c => c.id === 'vanta')
  console.log('[VANTA-DEBUG] detectConfiguredIntegrations() engagementPath:', engagementPath)
  console.log('[VANTA-DEBUG] detectConfiguredIntegrations() vanta configured:', vantaConfig?.configured, '| detectedKeys:', vantaConfig?.detectedKeys)
  console.log('[VANTA-DEBUG] detectConfiguredIntegrations() all configs:', configs.map(c => `${c.id}:${c.configured}`).join(', '))
  // ── END VANTA-DEBUG ──

  return configs
}

// ─── Cache Management ────────────────────────────────────────────────────────

function cacheDir(engagementPath: string): string {
  return join(engagementPath, '.cache', 'integrations')
}

function cacheFile(engagementPath: string, integrationId: IntegrationId): string {
  const idToFile: Record<IntegrationId, string> = {
    amomitto_jira: 'amomitto-jira.json',
    client_jira: 'client-jira.json',
    client_linear: 'client-linear.json',
    vanta: 'vanta.json',
  }
  return join(cacheDir(engagementPath), idToFile[integrationId])
}

function manifestFile(engagementPath: string): string {
  return join(cacheDir(engagementPath), 'sync-manifest.json')
}

function ensureCacheDir(engagementPath: string): void {
  const dir = cacheDir(engagementPath)
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
}

export function readCache(engagementPath: string, integrationId: IntegrationId): IntegrationSnapshot | null {
  const path = cacheFile(engagementPath, integrationId)
  try {
    if (existsSync(path)) {
      return JSON.parse(readFileSync(path, 'utf-8'))
    }
  } catch { /* corrupt cache */ }
  return null
}

function writeCache(engagementPath: string, snapshot: IntegrationSnapshot): void {
  ensureCacheDir(engagementPath)
  const path = cacheFile(engagementPath, snapshot.integration_id)
  writeFileSync(path, JSON.stringify(snapshot, null, 2), 'utf-8')
}

export function readSyncManifest(engagementPath: string): SyncManifest {
  const path = manifestFile(engagementPath)
  try {
    if (existsSync(path)) {
      return JSON.parse(readFileSync(path, 'utf-8'))
    }
  } catch { /* corrupt manifest */ }

  return {
    last_sync: { amomitto_jira: null, client_jira: null, client_linear: null, vanta: null },
    status: { amomitto_jira: 'not_configured', client_jira: 'not_configured', client_linear: 'not_configured', vanta: 'not_configured' },
    sync_interval_hours: 24,
  }
}

function writeSyncManifest(engagementPath: string, manifest: SyncManifest): void {
  ensureCacheDir(engagementPath)
  writeFileSync(manifestFile(engagementPath), JSON.stringify(manifest, null, 2), 'utf-8')
}

// ─── SLA Config ──────────────────────────────────────────────────────────────

export function loadSlaConfig(engagementPath: string): ISMSSlaConfig {
  const slaPath = join(engagementPath, 'isms-sla.json')
  const defaults = {
    access_review: 90,
    vulnerability_scan: 30,
    penetration_test: 365,
    risk_assessment: 365,
    incident_review: 14,
    default: 60,
  }

  try {
    if (existsSync(slaPath)) {
      const custom = JSON.parse(readFileSync(slaPath, 'utf-8'))
      return { ...defaults, ...custom }
    }
  } catch { /* parse error */ }
  return defaults
}

// ─── Sync Orchestration ──────────────────────────────────────────────────────

// Provider registry — populated by registerProvider()
const providers = new Map<IntegrationId, { pull: (creds: ProviderCredentials) => Promise<IntegrationSnapshot> }>()

export function registerProvider(
  id: IntegrationId,
  provider: { pull: (creds: ProviderCredentials) => Promise<IntegrationSnapshot> }
): void {
  providers.set(id, provider)
}

/**
 * Sync a single integration. Returns result.
 */
export async function syncOne(engagementPath: string, integrationId: IntegrationId): Promise<SyncResult> {
  const configs = detectConfiguredIntegrations(engagementPath)
  const config = configs.find(c => c.id === integrationId)

  if (!config || !config.configured) {
    return { integration_id: integrationId, success: false, error: 'Not configured' }
  }

  const provider = providers.get(integrationId)
  if (!provider) {
    return { integration_id: integrationId, success: false, error: 'Provider not registered' }
  }

  const manifest = readSyncManifest(engagementPath)
  manifest.status[integrationId] = 'syncing'
  writeSyncManifest(engagementPath, manifest)

  try {
    const creds = loadCredentials(engagementPath)
    console.log('[VANTA-DEBUG] syncOne() calling provider.pull() for:', integrationId)
    const snapshot = await provider.pull(creds)
    console.log('[VANTA-DEBUG] syncOne() pull returned for:', integrationId, '| sections:', Object.keys(snapshot.sections || {}))
    writeCache(engagementPath, snapshot)

    manifest.last_sync[integrationId] = snapshot.pulled_at
    manifest.status[integrationId] = 'ok'
    writeSyncManifest(engagementPath, manifest)

    return { integration_id: integrationId, success: true, pulled_at: snapshot.pulled_at }
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : 'Unknown error'
    manifest.status[integrationId] = 'error'
    writeSyncManifest(engagementPath, manifest)

    return { integration_id: integrationId, success: false, error: errorMsg }
  }
}

/**
 * Sync all configured integrations. Returns results for each.
 */
export async function syncAll(engagementPath: string): Promise<SyncResult[]> {
  const configs = detectConfiguredIntegrations(engagementPath)
  const results: SyncResult[] = []

  // Update manifest for non-configured integrations
  const manifest = readSyncManifest(engagementPath)
  for (const config of configs) {
    if (!config.configured) {
      manifest.status[config.id] = 'not_configured'
    }
  }
  writeSyncManifest(engagementPath, manifest)

  // Sync configured integrations in parallel
  const syncPromises = configs
    .filter(c => c.configured)
    .map(c => syncOne(engagementPath, c.id))

  const settled = await Promise.allSettled(syncPromises)
  for (const result of settled) {
    if (result.status === 'fulfilled') {
      results.push(result.value)
    } else {
      // Should not happen since syncOne catches internally, but safety net
      results.push({ integration_id: 'amomitto_jira', success: false, error: 'Unexpected sync failure' })
    }
  }

  return results
}
