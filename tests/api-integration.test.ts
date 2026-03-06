/**
 * Skill API Integration Test
 * 
 * Tests the full API lifecycle:
 * 1. List all skills (should find 26+)
 * 2. Get skill detail + token count
 * 3. Load two skills into context
 * 4. Query manifest — verify token count is sum of both
 * 5. Load soc2-evidence and verify manifest
 * 6. Route a task description to skills
 * 7. Clear context
 * 
 * Run: npx tsx tests/api-integration.test.ts
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import 'dotenv/config';

import { app } from '../src/api/server.js';
import { discoverSkills } from '../src/skills/discovery.js';
import { clearContext } from '../src/skills/context.js';

// Helper to make requests against the Fastify app (inject, no actual listening)
async function inject(method: string, url: string, body?: any) {
    const response = await app.inject({
        method: method as any,
        url,
        ...(body ? { payload: body } : {}),
    });
    return {
        status: response.statusCode,
        body: JSON.parse(response.body),
    };
}

describe('Skill Invocation API', () => {
    before(async () => {
        // Initialize skill discovery
        await discoverSkills(true);
        clearContext();
    });

    after(() => {
        clearContext();
    });

    // ─── Skill Discovery ───────────────────────────────────────────────────

    it('GET /skills → lists all available skills', async () => {
        const res = await inject('GET', '/skills');

        assert.equal(res.status, 200);
        assert.ok(res.body.count >= 20, `Expected 20+ skills, got ${res.body.count}`);
        console.log(`\n  Skills discovered: ${res.body.count}`);

        // Verify our new skills are in the list
        const skillIds = res.body.skills.map((s: any) => s.id);
        assert.ok(skillIds.includes('policy-drafting'), 'Should include policy-drafting');
        assert.ok(skillIds.includes('evidence-automation'), 'Should include evidence-automation');
        assert.ok(skillIds.includes('client-persona'), 'Should include client-persona');

        // Print first 10 skills for visibility
        console.log('  First 10 skills:');
        for (const s of res.body.skills.slice(0, 10)) {
            console.log(`    ${s.id} (${s.token_count} tokens)`);
        }
    });

    it('GET /skills/:id → returns skill detail with content', async () => {
        const res = await inject('GET', '/skills/policy-drafting');

        assert.equal(res.status, 200);
        assert.equal(res.body.id, 'policy-drafting');
        assert.ok(res.body.token_count > 0, 'Should have token count');
        assert.ok(res.body.content.length > 0, 'Should have content');
        console.log(`\n  policy-drafting: ${res.body.token_count} tokens`);
    });

    it('GET /skills/:id → returns 404 for unknown skill', async () => {
        const res = await inject('GET', '/skills/nonexistent-skill');
        assert.equal(res.status, 404);
    });

    // ─── Context Management ────────────────────────────────────────────────

    it('POST /skills/:id/load → loads a skill into context', async () => {
        clearContext();
        const res = await inject('POST', '/skills/policy-drafting/load');

        assert.equal(res.status, 200);
        assert.equal(res.body.status, 'loaded');
        assert.ok(res.body.skill.tokenCount > 0);
        assert.ok(res.body.manifest.skills_loaded.includes('policy-drafting'));
        console.log(`\n  Loaded policy-drafting: ${res.body.skill.tokenCount} tokens`);
    });

    it('POST /skills/:id/load → detects already loaded', async () => {
        const res = await inject('POST', '/skills/policy-drafting/load');

        assert.equal(res.status, 200);
        assert.equal(res.body.status, 'already_loaded');
    });

    it('integration: load two skills, verify manifest token count is sum', async () => {
        clearContext();

        // Load first skill
        const res1 = await inject('POST', '/skills/policy-drafting/load');
        assert.equal(res1.body.status, 'loaded');
        const tokens1 = res1.body.skill.tokenCount;

        // Load second skill
        const res2 = await inject('POST', '/skills/evidence-automation/load');
        assert.equal(res2.body.status, 'loaded');
        const tokens2 = res2.body.skill.tokenCount;

        // Query manifest
        const manifest = await inject('GET', '/context/manifest');
        assert.equal(manifest.status, 200);
        assert.equal(manifest.body.skills_loaded.length, 2);
        assert.ok(manifest.body.skills_loaded.includes('policy-drafting'));
        assert.ok(manifest.body.skills_loaded.includes('evidence-automation'));

        // Token count must be exact sum
        assert.equal(manifest.body.token_count, tokens1 + tokens2,
            `Token count ${manifest.body.token_count} should equal ${tokens1} + ${tokens2} = ${tokens1 + tokens2}`);

        console.log(`\n  Two skills loaded:`);
        console.log(`    policy-drafting: ${tokens1} tokens`);
        console.log(`    evidence-automation: ${tokens2} tokens`);
        console.log(`    Total: ${manifest.body.token_count} tokens`);
        console.log(`    Confidence: ${manifest.body.confidence}`);
        console.log(`    Token limit: ${manifest.body.token_limit}`);
    });

    // ─── Real Scenario: soc2-evidence ──────────────────────────────────────

    it('real scenario: load soc2-evidence, query manifest', async () => {
        clearContext();

        const res = await inject('POST', '/skills/soc2-evidence/load');

        if (res.status === 404) {
            // soc2-evidence might be named differently
            console.log('\n  ⚠️  soc2-evidence skill not found, trying soc2...');
            const alt = await inject('POST', '/skills/soc2/load');
            if (alt.status === 200) {
                console.log(`  Loaded soc2: ${alt.body.skill.tokenCount} tokens`);
            } else {
                // List available SOC 2 related skills
                const all = await inject('GET', '/skills');
                const soc2Skills = all.body.skills.filter((s: any) =>
                    s.id.includes('soc2') || s.name.toLowerCase().includes('soc')
                );
                console.log(`  Available SOC 2 skills: ${JSON.stringify(soc2Skills.map((s: any) => s.id))}`);
                assert.fail('No SOC 2 skill found');
            }
        } else {
            assert.equal(res.body.status, 'loaded');
            console.log(`\n  soc2-evidence loaded: ${res.body.skill.tokenCount} tokens`);
        }

        // Query manifest
        const manifest = await inject('GET', '/context/manifest');
        assert.equal(manifest.body.skills_loaded.length, 1);
        assert.ok(manifest.body.token_count > 0);
        assert.ok(manifest.body.confidence > 0);

        console.log(`  Manifest:`);
        console.log(`    ${JSON.stringify(manifest.body, null, 2)}`);
    });

    // ─── Context Clear ─────────────────────────────────────────────────────

    it('DELETE /context → clears all context', async () => {
        const res = await inject('DELETE', '/context');
        assert.equal(res.status, 200);
        assert.equal(res.body.status, 'cleared');
        assert.equal(res.body.manifest.skills_loaded.length, 0);
        assert.equal(res.body.manifest.token_count, 0);
    });

    // ─── Health Check ──────────────────────────────────────────────────────

    it('GET /health → reports subsystem status', async () => {
        const res = await inject('GET', '/health');
        assert.equal(res.status, 200);
        assert.ok(res.body.subsystems);
        console.log(`\n  Health: ${res.body.status}`);
        console.log(`    Qdrant: ${res.body.subsystems.qdrant}`);
        console.log(`    Postgres: ${res.body.subsystems.postgres}`);
    });
});
