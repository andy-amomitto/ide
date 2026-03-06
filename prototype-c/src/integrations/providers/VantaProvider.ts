/**
 * Vanta Provider — Read-Only
 *
 * Connects to a client's Vanta instance for control status monitoring.
 * Vanta API uses OAuth 2.0 client credentials flow:
 *   1. Exchange client_id + client_secret at /oauth/token
 *   2. Use returned access_token as Bearer for API calls
 */

import type {
  IntegrationSnapshot,
  ProviderCredentials,
  ControlsSection,
  ControlItem,
} from '../types'

// ─── Vanta API Client ────────────────────────────────────────────────────────

const VANTA_BASE = 'https://api.vanta.com/v1'

/**
 * Exchange OAuth client credentials for an access token.
 * POST https://api.vanta.com/oauth/token
 */
async function getAccessToken(clientId: string, clientSecret: string): Promise<string> {
  const res = await fetch('https://api.vanta.com/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret,
      scope: 'vanta-api.all:read',
    }),
  })

  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Vanta OAuth token exchange failed (${res.status}): ${text}`)
  }

  const data = await res.json()
  return data.access_token
}

async function vantaGet(accessToken: string, path: string): Promise<any> {
  const res = await fetch(`${VANTA_BASE}${path}`, {
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Accept': 'application/json',
    },
  })

  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Vanta API failed (${res.status}): ${text}`)
  }

  return res.json()
}

/**
 * Paginate through a Vanta list endpoint.
 * Vanta uses cursor-based pagination with pageSize and endingBefore/startingAfter.
 */
async function vantaPaginate(accessToken: string, path: string, maxPages = 5): Promise<any[]> {
  const allResults: any[] = []
  let cursor: string | undefined

  for (let page = 0; page < maxPages; page++) {
    const sep = path.includes('?') ? '&' : '?'
    const url = cursor
      ? `${path}${sep}pageSize=100&pageCursor=${cursor}`
      : `${path}${sep}pageSize=100`

    const data = await vantaGet(accessToken, url)

    // Vanta nests data: { results: { data: [...], pageInfo: {...} } }
    const resultsObj = data.results || data
    const items = Array.isArray(resultsObj) ? resultsObj : (resultsObj.data || [])
    if (!Array.isArray(items)) {
      console.log('[VANTA-DEBUG] Unexpected response shape:', JSON.stringify(data).slice(0, 300))
      break
    }
    allResults.push(...items)

    const pageInfo = resultsObj.pageInfo || data.pageInfo
    if (!pageInfo?.endCursor || !pageInfo?.hasNextPage) break
    cursor = pageInfo.endCursor
  }

  return allResults
}

// ─── Pull ────────────────────────────────────────────────────────────────────

export async function pull(creds: ProviderCredentials): Promise<IntegrationSnapshot> {
  const { vantaClientId: clientId, vantaClientSecret: clientSecret } = creds
  if (!clientId || !clientSecret) throw new Error('Missing Vanta OAuth credentials (client_id + client_secret)')

  // Step 1: Exchange client credentials for access token
  console.log('[VANTA-DEBUG] Exchanging OAuth client credentials for access token...')
  const accessToken = await getAccessToken(clientId, clientSecret)
  console.log('[VANTA-DEBUG] Got access token:', accessToken.slice(0, 12) + '...')

  // Step 2: Fetch controls/tests
  let controls: any[] = []
  let integrations: any[] = []

  try {
    controls = await vantaPaginate(accessToken, '/controls')
    console.log('[VANTA-DEBUG] Fetched controls:', controls.length)
  } catch (err) {
    // Some Vanta plans may not expose /controls — try /tests
    console.log('[VANTA-DEBUG] /controls failed, trying /tests...')
    try {
      controls = await vantaPaginate(accessToken, '/tests')
      console.log('[VANTA-DEBUG] Fetched tests:', controls.length)
    } catch {
      throw new Error(`Vanta: could not fetch controls or tests: ${err instanceof Error ? err.message : 'Unknown'}`)
    }
  }

  // Fetch integration status
  try {
    integrations = await vantaPaginate(accessToken, '/integrations')
    console.log('[VANTA-DEBUG] Fetched integrations:', integrations.length)
  } catch { /* non-critical — integrations is optional */ }

  // Map control statuses
  const mapped: ControlItem[] = controls.map((c: any) => {
    let status: 'passing' | 'failing' | 'needs_attention' = 'passing'
    const rawStatus = (c.status || c.outcome || c.testStatus || '').toLowerCase()
    if (rawStatus.includes('fail') || rawStatus === 'failing' || rawStatus === 'at_risk') {
      status = 'failing'
    } else if (rawStatus.includes('attention') || rawStatus === 'needs_review' || rawStatus === 'disabled') {
      status = 'needs_attention'
    }

    return {
      name: c.name || c.title || c.displayName || 'Unnamed Control',
      status,
      category: c.category || c.framework || c.controlCategory || 'General',
      last_checked: c.lastCheckedAt || c.updatedAt || c.lastTestDate || null,
    }
  })

  const passing = mapped.filter(c => c.status === 'passing').length
  const failing = mapped.filter(c => c.status === 'failing').length
  const needs_attention = mapped.filter(c => c.status === 'needs_attention').length

  const integration_health = integrations.map((ig: any) => ({
    name: ig.name || ig.displayName || ig.type || 'Unknown',
    connected: ig.status === 'connected' || ig.isConnected === true || ig.status === 'active',
  }))

  const controlsSection: ControlsSection = {
    summary: { passing, failing, needs_attention },
    failing_controls: mapped.filter(c => c.status !== 'passing'),
    integration_health,
  }

  return {
    integration_id: 'vanta',
    pulled_at: new Date().toISOString(),
    engagement_key: 'vanta',
    sections: { controls: controlsSection },
  }
}
