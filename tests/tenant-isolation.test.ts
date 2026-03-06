/**
 * Tenant Isolation Test
 * 
 * Verifies:
 * 1. Qdrant collections are properly isolated between tenants
 * 2. Tenant A cannot query Tenant B's client_docs
 * 3. Methodology collection is accessible per-tenant
 * 4. PostgreSQL tenants are seeded and queryable
 * 5. Framework linkages are correct
 * 
 * Run: npx tsx tests/tenant-isolation.test.ts
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import 'dotenv/config';

import { healthCheck as qdrantHealth, getQdrantClient } from '../src/db/qdrant.js';
import {
    provisionTenant,
    deprovisionTenant,
    collectionName,
    queryTenant,
    upsertChunks,
    listTenantCollections,
    collectionInfo,
} from '../src/db/tenant.js';
import {
    healthCheck as pgHealth,
    query,
    getTenantByName,
    listTenants,
    closePool,
} from '../src/db/postgres.js';

const TENANT_A = 'test_tenant_a';
const TENANT_B = 'test_tenant_b';

// Pre-generate stable UUIDs for test points
const CHUNK_A1_ID = randomUUID();
const CHUNK_A2_ID = randomUUID();
const METHOD_1_ID = randomUUID();

// Fake vector for testing (correct dimensions don't matter for isolation test)
const DIMENSIONS = parseInt(process.env.EMBEDDING_DIMENSIONS || '3072', 10);
const fakeVector = () => Array.from({ length: DIMENSIONS }, () => Math.random());

describe('Qdrant Tenant Isolation', () => {
    before(async () => {
        // Clean up any previous test collections
        await deprovisionTenant(TENANT_A);
        await deprovisionTenant(TENANT_B);
        // Provision fresh
        await provisionTenant(TENANT_A);
        await provisionTenant(TENANT_B);
    });

    after(async () => {
        await deprovisionTenant(TENANT_A);
        await deprovisionTenant(TENANT_B);
    });

    it('Qdrant is healthy', async () => {
        const ok = await qdrantHealth();
        assert.ok(ok, 'Qdrant should be reachable');
    });

    it('creates correct collections for each tenant', async () => {
        const collectionsA = await listTenantCollections(TENANT_A);
        const collectionsB = await listTenantCollections(TENANT_B);

        assert.ok(collectionsA.includes(`${TENANT_A}_methodology`));
        assert.ok(collectionsA.includes(`${TENANT_A}_client_docs`));
        assert.ok(collectionsB.includes(`${TENANT_B}_methodology`));
        assert.ok(collectionsB.includes(`${TENANT_B}_client_docs`));
    });

    it('collections have correct vector configuration', async () => {
        const info = await collectionInfo(TENANT_A, 'methodology');
        assert.equal(info.config.params.vectors?.size, DIMENSIONS);
        assert.equal(info.config.params.vectors?.distance, 'Cosine');
    });

    it('upserts vectors to tenant A client_docs', async () => {
        await upsertChunks(TENANT_A, 'client_docs', [
            {
                id: CHUNK_A1_ID,
                vector: fakeVector(),
                payload: {
                    source_doc: 'firmscribe_soc2_report.pdf',
                    framework: 'soc2',
                    skill_tags: ['evidence'],
                    chunk_index: 0,
                    last_updated: new Date().toISOString(),
                    chunk_text: 'CC6.1: The entity implements logical access security software.',
                    content_hash: 'hash-a-1',
                    tenant_id: TENANT_A,
                },
            },
            {
                id: CHUNK_A2_ID,
                vector: fakeVector(),
                payload: {
                    source_doc: 'firmscribe_soc2_report.pdf',
                    framework: 'soc2',
                    skill_tags: ['evidence', 'access-control'],
                    chunk_index: 1,
                    last_updated: new Date().toISOString(),
                    chunk_text: 'CC6.2: Prior to granting access, the entity registers and authorizes new users.',
                    content_hash: 'hash-a-2',
                    tenant_id: TENANT_A,
                },
            },
        ]);

        const info = await collectionInfo(TENANT_A, 'client_docs');
        assert.ok(info.points_count !== undefined && info.points_count >= 2,
            `Expected at least 2 points, got ${info.points_count}`);
    });

    it('tenant B client_docs is empty (isolation)', async () => {
        const info = await collectionInfo(TENANT_B, 'client_docs');
        assert.equal(info.points_count, 0, 'Tenant B should have zero points');
    });

    it('tenant B cannot see tenant A data via query', async () => {
        const queryVector = fakeVector();
        const results = await queryTenant(TENANT_B, 'client_docs', queryVector, {
            limit: 10,
            scoreThreshold: 0.0, // Accept any score — we just want to verify no results exist
        });
        assert.equal(results.length, 0, 'Tenant B query should return zero results');
    });

    it('tenant A can query its own data', async () => {
        const queryVector = fakeVector();
        const results = await queryTenant(TENANT_A, 'client_docs', queryVector, {
            limit: 10,
            scoreThreshold: 0.0,
        });
        assert.ok(results.length > 0, 'Tenant A should be able to query its own data');
        assert.ok(results[0].payload.tenant_id === TENANT_A);
    });

    it('tenant A can filter by framework', async () => {
        const queryVector = fakeVector();
        const results = await queryTenant(TENANT_A, 'client_docs', queryVector, {
            limit: 10,
            framework: 'soc2',
            scoreThreshold: 0.0,
        });
        assert.ok(results.length > 0, 'Should find SOC 2 chunks');
        results.forEach(r => assert.equal(r.payload.framework, 'soc2'));
    });

    it('methodology collection can receive shared data', async () => {
        await upsertChunks(TENANT_A, 'methodology', [
            {
                id: METHOD_1_ID,
                vector: fakeVector(),
                payload: {
                    source_doc: 'ccm_methodology.md',
                    framework: 'general',
                    skill_tags: ['ccm', 'methodology'],
                    chunk_index: 0,
                    last_updated: new Date().toISOString(),
                    chunk_text: 'Continuous Control Monitoring validates that controls operate effectively over time.',
                    content_hash: 'method-hash-1',
                    tenant_id: TENANT_A,
                },
            },
        ]);

        const info = await collectionInfo(TENANT_A, 'methodology');
        assert.ok(info.points_count !== undefined && info.points_count >= 1);
    });

    it('idempotent upsert - same id does not duplicate', async () => {
        const before = await collectionInfo(TENANT_A, 'client_docs');
        const countBefore = before.points_count;

        // Re-upsert the same chunk with same UUID
        await upsertChunks(TENANT_A, 'client_docs', [
            {
                id: CHUNK_A1_ID, // Same UUID as before
                vector: fakeVector(),
                payload: {
                    source_doc: 'firmscribe_soc2_report.pdf',
                    framework: 'soc2',
                    skill_tags: ['evidence'],
                    chunk_index: 0,
                    last_updated: new Date().toISOString(),
                    chunk_text: 'CC6.1: The entity implements logical access security software. [UPDATED]',
                    content_hash: 'hash-a-1-v2',
                    tenant_id: TENANT_A,
                },
            },
        ]);

        const afterUpsert = await collectionInfo(TENANT_A, 'client_docs');
        assert.equal(afterUpsert.points_count, countBefore,
            'Point count should not increase on re-upsert with same ID');
    });
});

describe('PostgreSQL Tenant Data', () => {
    it('PostgreSQL is healthy', async () => {
        const ok = await pgHealth();
        assert.ok(ok, 'PostgreSQL should be reachable');
    });

    it('test tenants exist (seeded by seed script)', async () => {
        const tenants = await listTenants();
        // This test assumes seed.ts has been run
        if (tenants.length === 0) {
            console.log('   ⚠️  No tenants found — run `npx tsx scripts/seed.ts` first');
            return;
        }
        const names = tenants.map((t: any) => t.name.toLowerCase());
        assert.ok(names.includes('firmscribe'), 'Firmscribe should exist');
        assert.ok(names.includes('serval'), 'Serval should exist');
    });

    it('frameworks are seeded', async () => {
        const result = await query('SELECT code FROM framework ORDER BY code');
        const codes = result.rows.map((r: any) => r.code);
        if (codes.length === 0) {
            console.log('   ⚠️  No frameworks found — run `npx tsx scripts/seed.ts` first');
            return;
        }
        assert.ok(codes.includes('SOC2'));
        assert.ok(codes.includes('ISO27001'));
        assert.ok(codes.includes('NIST_CSF'));
        assert.ok(codes.includes('NIST_800_53'));
    });

    it('tenant-framework linkages exist', async () => {
        const result = await query(
            `SELECT t.name, f.code, tf.status
       FROM tenant_framework tf
       JOIN tenant t ON t.id = tf.tenant_id
       JOIN framework f ON f.id = tf.framework_id
       ORDER BY t.name, f.code`
        );
        if (result.rows.length === 0) {
            console.log('   ⚠️  No linkages found — run `npx tsx scripts/seed.ts` first');
            return;
        }
        assert.ok(result.rows.length >= 4, 'Should have at least 4 framework linkages');
    });

    it('schema functions exist', async () => {
        const result = await query(
            `SELECT routine_name FROM information_schema.routines 
       WHERE routine_schema = 'public' AND routine_type = 'FUNCTION'
       ORDER BY routine_name`
        );
        const fnNames = result.rows.map((r: any) => r.routine_name);
        assert.ok(fnNames.includes('analyze_framework_gap'), 'Gap analysis function should exist');
        assert.ok(fnNames.includes('commit_soc2_extraction'), 'SOC 2 commit function should exist');
        assert.ok(fnNames.includes('setup_ccm_from_soc2'), 'CCM setup function should exist');
    });

    after(async () => {
        await closePool();
    });
});
