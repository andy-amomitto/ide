/**
 * PostgreSQL Client — Connection pool and query helpers
 */

import pg from 'pg';
import 'dotenv/config';

const { Pool } = pg;

const DATABASE_URL = process.env.DATABASE_URL ||
    'postgresql://amomitto:amomitto_dev@localhost:5432/amomitto_grc';

let pool: pg.Pool | null = null;

export function getPool(): pg.Pool {
    if (!pool) {
        pool = new Pool({ connectionString: DATABASE_URL });
    }
    return pool;
}

export async function query<T extends pg.QueryResultRow = any>(
    text: string,
    params?: any[]
): Promise<pg.QueryResult<T>> {
    const p = getPool();
    return p.query<T>(text, params);
}

export async function healthCheck(): Promise<boolean> {
    try {
        const result = await query('SELECT 1 as ok');
        return result.rows[0]?.ok === 1;
    } catch {
        return false;
    }
}

/**
 * Seed test tenants in PostgreSQL.
 * Idempotent — uses ON CONFLICT DO NOTHING.
 */
export async function seedTenants(): Promise<string[]> {
    const tenants = [
        {
            name: 'Firmscribe',
            legal_name: 'Firmscribe Inc.',
            industry: 'Legal Technology',
            company_size: 'mid-market',
            status: 'active',
        },
        {
            name: 'Serval',
            legal_name: 'Serval Security LLC',
            industry: 'Cybersecurity',
            company_size: 'startup',
            status: 'active',
        },
    ];

    const seeded: string[] = [];

    for (const t of tenants) {
        const result = await query(
            `INSERT INTO tenant (name, legal_name, industry, company_size, status, onboarded_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT DO NOTHING
       RETURNING name`,
            [t.name, t.legal_name, t.industry, t.company_size, t.status]
        );
        if (result.rows.length > 0) {
            seeded.push(result.rows[0].name);
        }
    }

    return seeded;
}

/**
 * Get tenant by name (slug match — case-insensitive).
 */
export async function getTenantByName(name: string) {
    const result = await query(
        'SELECT * FROM tenant WHERE LOWER(name) = LOWER($1)',
        [name]
    );
    return result.rows[0] || null;
}

/**
 * List all tenants.
 */
export async function listTenants() {
    const result = await query('SELECT id, name, industry, status FROM tenant ORDER BY name');
    return result.rows;
}

/**
 * Seed framework reference data for test frameworks.
 * Seeds SOC 2, ISO 27001, NIST CSF, NIST 800-53.
 */
export async function seedFrameworks(): Promise<string[]> {
    const frameworks = [
        {
            code: 'SOC2',
            name: 'SOC 2 (SSAE 18)',
            version: '2017',
            governing_body: 'AICPA',
            framework_type: 'attestation',
            description: 'Trust Services Criteria for Security, Availability, Processing Integrity, Confidentiality, and Privacy',
        },
        {
            code: 'ISO27001',
            name: 'ISO/IEC 27001:2022',
            version: '2022',
            governing_body: 'ISO/IEC',
            framework_type: 'certification',
            description: 'Information security management systems — Requirements',
        },
        {
            code: 'NIST_CSF',
            name: 'NIST Cybersecurity Framework 2.0',
            version: '2.0',
            governing_body: 'NIST',
            framework_type: 'guideline',
            description: 'Framework for improving critical infrastructure cybersecurity',
        },
        {
            code: 'NIST_800_53',
            name: 'NIST SP 800-53 Rev 5',
            version: 'Rev 5',
            governing_body: 'NIST',
            framework_type: 'guideline',
            description: 'Security and Privacy Controls for Information Systems and Organizations',
        },
    ];

    const seeded: string[] = [];

    for (const f of frameworks) {
        const result = await query(
            `INSERT INTO framework (code, name, version, governing_body, framework_type, description)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (code) DO NOTHING
       RETURNING code`,
            [f.code, f.name, f.version, f.governing_body, f.framework_type, f.description]
        );
        if (result.rows.length > 0) {
            seeded.push(result.rows[0].code);
        }
    }

    return seeded;
}

/**
 * Link a tenant to a framework (e.g., Firmscribe pursuing SOC 2).
 */
export async function linkTenantFramework(
    tenantName: string,
    frameworkCode: string,
    status: string = 'pursuing'
): Promise<boolean> {
    const tenant = await getTenantByName(tenantName);
    if (!tenant) return false;

    const framework = await query('SELECT id FROM framework WHERE code = $1', [frameworkCode]);
    if (framework.rows.length === 0) return false;

    await query(
        `INSERT INTO tenant_framework (tenant_id, framework_id, status)
     VALUES ($1, $2, $3)
     ON CONFLICT (tenant_id, framework_id) DO UPDATE SET status = $3`,
        [tenant.id, framework.rows[0].id, status]
    );

    return true;
}

export async function closePool(): Promise<void> {
    if (pool) {
        await pool.end();
        pool = null;
    }
}
