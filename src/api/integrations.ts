/**
 * Integrations — Vanta + Jira API proxies
 * 
 * Reads credentials from CLIENT_SOURCES.yaml in the engagement folder.
 * Proxies requests to avoid CORS and keep API keys server-side.
 * 
 * CLIENT_SOURCES.yaml expected fields:
 * 
 *   internal_jira:
 *     project_key: "SER"
 *     url: "https://company.atlassian.net"
 *     email: "user@company.com"
 *     api_token: "ATATT3x..."
 * 
 *   grc_platform:
 *     tool: "vanta"
 *     org: "company"
 *     client_id: "vci_..."      # Vanta OAuth client ID
 *     client_secret: "vcs_..."  # Vanta OAuth client secret
 */

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parse as parseYaml } from 'yaml';

// ─── Types ──────────────────────────────────────────────────────────────────

interface ClientSources {
    internal_jira?: {
        project_key?: string;
        url?: string;
        email?: string;
        api_token?: string;
    };
    grc_platform?: {
        tool?: string;
        org?: string;
        client_id?: string;
        client_secret?: string;
        api_token?: string;  // legacy fallback for client_secret
    };
}

interface VantaTest {
    id: string;
    title: string;
    status: 'failing' | 'disabled' | 'error';
    domain: string;
    description?: string;
    remediation?: string;
    severity: 'critical' | 'high' | 'medium' | 'low';
    lastChecked?: string;
}

interface JiraTicket {
    key: string;
    summary: string;
    status: string;
    priority: 'Highest' | 'High' | 'Medium' | 'Low' | 'Lowest';
    assignee?: string;
    updated: string;
    url: string;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function readClientSources(engagementPath: string): Promise<ClientSources | null> {
    try {
        const content = await readFile(
            resolve(engagementPath, 'CLIENT_SOURCES.yaml'),
            'utf-8'
        );
        return parseYaml(content) as ClientSources;
    } catch {
        return null;
    }
}

// ─── Vanta OAuth ─────────────────────────────────────────────────────────────

// Cache OAuth tokens per client_id to avoid re-auth on every request
const vantaTokenCache = new Map<string, { token: string; expiresAt: number }>();

async function getVantaAccessToken(clientId: string, clientSecret: string): Promise<string> {
    const cached = vantaTokenCache.get(clientId);
    if (cached && cached.expiresAt > Date.now() + 60_000) {
        return cached.token; // Return cached if >1min remaining
    }

    const res = await fetch('https://api.vanta.com/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            grant_type: 'client_credentials',
            client_id: clientId,
            client_secret: clientSecret,
            scope: 'vanta-api.all:read',
        }),
    });

    if (!res.ok) {
        const body = await res.text();
        // Clear cache on failure so retry with different creds works
        vantaTokenCache.delete(clientId);
        throw new Error(`Vanta OAuth ${res.status}: ${body.slice(0, 200)}`);
    }

    const data = await res.json() as any;
    const token = data.access_token;
    const expiresIn = data.expires_in || 3600;

    vantaTokenCache.set(clientId, {
        token,
        expiresAt: Date.now() + (expiresIn * 1000),
    });

    return token;
}

// ─── Vanta ───────────────────────────────────────────────────────────────────

export async function fetchVantaTests(engagementPath: string): Promise<{
    tests: VantaTest[];
    configured: boolean;
    error?: string;
}> {
    // Try CLIENT_SOURCES.yaml first, then fall back to .env
    let clientId: string | undefined;
    let clientSecret: string | undefined;

    const sources = await readClientSources(engagementPath);
    const grc = sources?.grc_platform;

    if (grc?.tool === 'vanta') {
        clientId = grc.client_id || grc.org;
        clientSecret = grc.client_secret;
        // Only use api_token if it looks like a Vanta secret (starts with vcs_)
        if (!clientSecret && grc.api_token?.startsWith('vcs_')) {
            clientSecret = grc.api_token;
        }
    }

    // Fallback: read from .env if YAML didn't provide valid Vanta creds
    if (!clientId || !clientSecret) {
        try {
            const envContent = await readFile(resolve(engagementPath, '.env'), 'utf-8');
            const envVars: Record<string, string> = {};
            for (const line of envContent.split('\n')) {
                const trimmed = line.trim();
                if (!trimmed || trimmed.startsWith('#')) continue;
                const eqIdx = trimmed.indexOf('=');
                if (eqIdx === -1) continue;
                const key = trimmed.slice(0, eqIdx).trim();
                let value = trimmed.slice(eqIdx + 1).trim();
                if ((value.startsWith('"') && value.endsWith('"')) ||
                    (value.startsWith("'") && value.endsWith("'"))) {
                    value = value.slice(1, -1);
                }
                envVars[key] = value;
            }
            clientId = clientId || envVars['VANTA_CLIENT_ID'] || envVars['VANTA_ORG_ID'];
            clientSecret = clientSecret || envVars['VANTA_CLIENT_SECRET'] || envVars['VANTA_API_TOKEN'] || envVars['VANTA_API_KEY'];
        } catch { /* no .env */ }
    }

    if (!clientId || !clientSecret) {
        return { tests: [], configured: false };
    }


    try {
        const accessToken = await getVantaAccessToken(clientId!, clientSecret!);

        // Vanta API: GET /v1/tests with statusFilter=NEEDS_ATTENTION
        const res = await fetch('https://api.vanta.com/v1/tests?statusFilter=NEEDS_ATTENTION&pageSize=50', {
            headers: {
                'Authorization': `Bearer ${accessToken}`,
                'Accept': 'application/json',
            },
        });

        if (!res.ok) {
            const body = await res.text();
            return { tests: [], configured: true, error: `Vanta API ${res.status}: ${body.slice(0, 200)}` };
        }

        const data = await res.json() as any;
        const tests: VantaTest[] = (data.results?.data || data.data || []).map((t: any) => ({
            id: t.id || t.testId,
            title: t.displayName || t.title || t.name,
            status: 'failing' as const,
            domain: t.category || t.framework || 'General',
            description: t.description || t.failureMessage || '',
            remediation: t.remediationGuidance || t.recommendation || '',
            severity: mapVantaSeverity(t.severity || t.riskLevel),
            lastChecked: t.latestFlipDate || t.lastEvaluated,
        }));

        return { tests, configured: true };
    } catch (err: any) {
        return { tests: [], configured: true, error: err.message };
    }
}

function mapVantaSeverity(s: string | undefined): VantaTest['severity'] {
    if (!s) return 'medium';
    const lower = s.toLowerCase();
    if (lower.includes('critical')) return 'critical';
    if (lower.includes('high')) return 'high';
    if (lower.includes('low')) return 'low';
    return 'medium';
}

// ─── Jira ────────────────────────────────────────────────────────────────────

export async function fetchJiraTickets(engagementPath: string): Promise<{
    tickets: JiraTicket[];
    configured: boolean;
    error?: string;
}> {
    const sources = await readClientSources(engagementPath);
    const jira = sources?.internal_jira;

    if (!jira?.url || !jira?.api_token || !jira?.email) {
        return { tickets: [], configured: false };
    }

    const projectKey = jira.project_key;
    const baseUrl = jira.url.replace(/\/$/, '');

    try {
        // Jira Cloud REST API v3: POST /rest/api/3/search/jql (CHANGE-20 migration)
        const jql = projectKey
            ? `project = "${projectKey}" AND statusCategory != Done ORDER BY priority DESC, updated DESC`
            : `statusCategory != Done ORDER BY priority DESC, updated DESC`;

        const res = await fetch(`${baseUrl}/rest/api/3/search/jql`, {
            method: 'POST',
            headers: {
                'Authorization': `Basic ${Buffer.from(`${jira.email}:${jira.api_token}`).toString('base64')}`,
                'Accept': 'application/json',
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                jql,
                maxResults: 20,
                fields: ['summary', 'status', 'priority', 'assignee', 'updated'],
            }),
        });

        if (!res.ok) {
            const body = await res.text();
            return { tickets: [], configured: true, error: `Jira API ${res.status}: ${body.slice(0, 200)}` };
        }

        const data = await res.json() as any;
        const tickets: JiraTicket[] = (data.issues || []).map((issue: any) => ({
            key: issue.key,
            summary: issue.fields?.summary || '',
            status: issue.fields?.status?.name || 'Unknown',
            priority: mapJiraPriority(issue.fields?.priority?.name),
            assignee: issue.fields?.assignee?.displayName || undefined,
            updated: formatRelativeTime(issue.fields?.updated),
            url: `${baseUrl}/browse/${issue.key}`,
        }));

        return { tickets, configured: true };
    } catch (err: any) {
        return { tickets: [], configured: true, error: err.message };
    }
}

function mapJiraPriority(name: string | undefined): JiraTicket['priority'] {
    if (!name) return 'Medium';
    if (name === 'Highest' || name === 'Blocker') return 'Highest';
    if (name === 'High' || name === 'Critical') return 'High';
    if (name === 'Low' || name === 'Minor') return 'Low';
    if (name === 'Lowest' || name === 'Trivial') return 'Lowest';
    return 'Medium';
}

function formatRelativeTime(dateStr: string | undefined): string {
    if (!dateStr) return '';
    const diff = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
}
