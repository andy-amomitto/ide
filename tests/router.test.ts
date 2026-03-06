/**
 * Model Router Test — Verify end-to-end routing
 * 
 * Tests:
 * 1. Anthropic provider functional with test completion
 * 2. Routing overhead < 50ms
 * 3. Provider status reporting
 * 4. Fallback behavior when provider unavailable
 * 5. Config-only provider swap
 * 
 * Run: npx tsx tests/router.test.ts
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import 'dotenv/config';

import {
    routeCompletion,
    getProviderStatus,
    getRoutingConfig,
} from '../src/router/model-router.js';

describe('Model Router', () => {
    it('reports provider availability', () => {
        const status = getProviderStatus();
        console.log('\n  Provider status:');
        for (const s of status) {
            console.log(`    ${s.name}: ${s.available ? '✅ available' : '❌ ' + s.reason}`);
        }

        // Anthropic should be available (key provided)
        const anthropic = status.find(s => s.name === 'anthropic');
        assert.ok(anthropic?.available, 'Anthropic should be available');
    });

    it('loads routing config', () => {
        const config = getRoutingConfig();
        assert.equal(config.routing.default, 'anthropic');
        assert.equal(config.routing.regulated_clients, 'bedrock');
        assert.ok(config.models.anthropic);
    });

    it('completes a test request via Anthropic', async () => {
        const response = await routeCompletion({
            messages: [
                { role: 'user', content: 'What is CC6.1 in SOC 2? Reply in one sentence.' },
            ],
            task: 'retrieval_synthesis',
            systemPrompt: 'You are a GRC compliance expert. Be concise.',
            maxTokens: 150,
            temperature: 0,
        });

        console.log('\n  Anthropic response:');
        console.log(`    Provider: ${response.provider}`);
        console.log(`    Model: ${response.model}`);
        console.log(`    Content: ${response.content.slice(0, 200)}`);
        console.log(`    Input tokens: ${response.usage.inputTokens}`);
        console.log(`    Output tokens: ${response.usage.outputTokens}`);
        console.log(`    Latency: ${response.latencyMs}ms`);
        console.log(`    Routing overhead: ${response.routingOverheadMs}ms`);

        assert.ok(response.content.length > 0, 'Should return content');
        assert.equal(response.provider, 'anthropic');
        assert.ok(response.latencyMs > 0, 'Should report latency');
    });

    it('routing overhead is < 50ms', async () => {
        // Run 5 routing decisions and average
        const overheads: number[] = [];

        for (let i = 0; i < 5; i++) {
            const response = await routeCompletion({
                messages: [{ role: 'user', content: 'test' }],
                task: 'general',
                maxTokens: 5,
                temperature: 0,
            });
            overheads.push(response.routingOverheadMs);
        }

        const avgOverhead = overheads.reduce((a, b) => a + b, 0) / overheads.length;
        console.log(`\n  Average routing overhead: ${avgOverhead.toFixed(2)}ms`);
        console.log(`  Individual: ${overheads.map(o => o.toFixed(2) + 'ms').join(', ')}`);

        assert.ok(avgOverhead < 50, `Routing overhead ${avgOverhead}ms should be < 50ms`);
    });

    it('falls back when regulated provider unavailable', async () => {
        // Route as regulated (Bedrock) — should fall back to Anthropic
        const response = await routeCompletion({
            messages: [{ role: 'user', content: 'test fallback' }],
            tenantClassification: 'regulated',
            maxTokens: 5,
            temperature: 0,
        });

        console.log(`\n  Regulated routing: requested bedrock, got ${response.provider}`);

        // If Bedrock keys aren't set, it should fall back to Anthropic
        const bedrockStatus = getProviderStatus().find(s => s.name === 'bedrock');
        if (!bedrockStatus?.available) {
            assert.equal(response.provider, 'anthropic',
                'Should fall back to Anthropic when Bedrock unavailable');
        }
    });

    it('task override routing works', async () => {
        const response = await routeCompletion({
            messages: [{ role: 'user', content: 'test task override' }],
            task: 'document_drafting',
            maxTokens: 5,
            temperature: 0,
        });

        // document_drafting is configured to route to anthropic
        assert.equal(response.provider, 'anthropic');
    });
});
