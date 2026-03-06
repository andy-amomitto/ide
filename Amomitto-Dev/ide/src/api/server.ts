/**
 * Skill Invocation API — Fastify REST Server
 * 
 * Endpoints:
 *   GET  /skills                → list all available skills
 *   GET  /skills/:id            → skill detail + content + token count
 *   POST /skills/:id/load       → load skill into active context
 *   POST /skills/route          → task → suggested skills with confidence
 *   GET  /context/manifest      → current context state
 *   DELETE /context             → clear context
 *   GET  /health                → health check (all subsystems)
 */

import Fastify from 'fastify';
import cors from '@fastify/cors';
import { join } from 'path';
import { existsSync } from 'fs';
import { execSync } from 'child_process';
import 'dotenv/config';

import { listSkills, getSkill, discoverSkills } from '../skills/discovery.js';
import { loadSkill, unloadSkill, clearContext, getManifest, addDocToScope, removeDocFromScope } from '../skills/context.js';
import { routeTask, clearRoutingCache } from '../skills/router.js';
import { healthCheck as qdrantHealth } from '../db/qdrant.js';
import { healthCheck as pgHealth } from '../db/postgres.js';
import { getProviderStatus } from '../router/model-router.js';
import { ensureConversationTable, saveMessage, saveTurn, getHistory, getFullHistory, reconstructMessageChain, clearHistory, listConversations } from '../db/conversations.js';
import { ensureOutputsTable, listOutputs, deleteOutput } from '../db/outputs.js';
import { saveFile } from './files.js';
import { generateContext } from './workspace.js';
import { fetchVantaTests, fetchJiraTickets } from './integrations.js';

const app = Fastify({ logger: true });

const pendingApprovals = new Map<string, { approved: boolean; timestamp: number }>();
export { pendingApprovals };

// CORS — allow any localhost origin regardless of port (permanent fix)
await app.register(cors, {
    origin: (origin, cb) => {
        if (!origin || origin.startsWith('http://localhost')) {
            cb(null, true);
            return;
        }
        cb(new Error('Not allowed by CORS'), false);
    },
    methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
});

// ─── Integrations ───────────────────────────────────────────────────────────

app.get('/integrations/vanta/tests', async (request) => {
    const { engagement_path } = request.query as { engagement_path?: string };
    if (!engagement_path) return { tests: [], configured: false, error: 'engagement_path required' };
    return fetchVantaTests(engagement_path);
});

app.get('/integrations/jira/tickets', async (request) => {
    const { engagement_path } = request.query as { engagement_path?: string };
    if (!engagement_path) return { tickets: [], configured: false, error: 'engagement_path required' };
    return fetchJiraTickets(engagement_path);
});

// ─── Health ─────────────────────────────────────────────────────────────────

app.get('/health', async () => {
    const [qdrant, pg] = await Promise.all([qdrantHealth(), pgHealth()]);
    const providers = getProviderStatus();

    return {
        status: qdrant && pg ? 'healthy' : 'degraded',
        subsystems: {
            qdrant: qdrant ? 'up' : 'down',
            postgres: pg ? 'up' : 'down',
            providers: providers.map(p => ({
                name: p.name,
                status: p.available ? 'up' : 'down',
            })),
        },
        timestamp: new Date().toISOString(),
    };
});

// ─── Skills ─────────────────────────────────────────────────────────────────

app.get('/skills', async () => {
    const skills = await listSkills();
    return {
        count: skills.length,
        skills: skills.map(s => ({
            id: s.id,
            name: s.name,
            description: s.description.slice(0, 200),
            token_count: s.tokenCount,
        })),
    };
});

app.get('/skills/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const skill = await getSkill(id);

    if (!skill) {
        reply.status(404);
        return { error: `Skill '${id}' not found` };
    }

    return {
        id: skill.id,
        name: skill.name,
        description: skill.description,
        token_count: skill.tokenCount,
        content: skill.content,
        path: skill.path,
    };
});

app.post('/skills/:id/load', async (request, reply) => {
    const { id } = request.params as { id: string };
    const result = await loadSkill(id);

    if (!result) {
        reply.status(404);
        return { error: `Skill '${id}' not found` };
    }

    if (result.alreadyLoaded) {
        return {
            status: 'already_loaded',
            skill: result.skill,
            manifest: result.manifest,
        };
    }

    if (!result.loaded) {
        reply.status(409);
        return {
            status: 'token_budget_exceeded',
            message: `Loading '${id}' (${result.skill?.tokenCount} tokens) would exceed the ${result.manifest.token_limit} token limit`,
            current_usage: result.manifest.token_count,
            manifest: result.manifest,
        };
    }

    return {
        status: 'loaded',
        skill: result.skill,
        manifest: result.manifest,
    };
});

app.delete('/skills/:id/unload', async (request) => {
    const { id } = request.params as { id: string };
    const removed = unloadSkill(id);
    return {
        status: removed ? 'unloaded' : 'not_loaded',
        manifest: getManifest(),
    };
});

app.post('/skills/route', async (request) => {
    const { task, limit, min_confidence } = request.body as {
        task: string;
        limit?: number;
        min_confidence?: number;
    };

    if (!task) {
        return { error: 'task field is required' };
    }

    const results = await routeTask(task, {
        limit: limit || 5,
        minConfidence: min_confidence || 0.3,
    });

    return {
        task,
        suggestions: results,
        count: results.length,
    };
});

// ─── Context ────────────────────────────────────────────────────────────────

app.get('/context/manifest', async () => {
    return getManifest();
});

app.delete('/context', async () => {
    clearContext();
    clearRoutingCache();
    return {
        status: 'cleared',
        manifest: getManifest(),
    };
});

app.post('/context/docs', async (request) => {
    const { path } = request.body as { path: string };
    if (!path) {
        return { error: 'path field is required' };
    }
    addDocToScope(path);
    return {
        status: 'added',
        doc: path,
        manifest: getManifest(),
    };
});

app.delete('/context/docs', async (request) => {
    const { path } = request.body as { path: string };
    if (!path) {
        return { error: 'path field is required' };
    }
    const removed = removeDocFromScope(path);
    return {
        status: removed ? 'removed' : 'not_found',
        manifest: getManifest(),
    };
});

// ─── Chat ───────────────────────────────────────────────────────────────────

import { pipelineEvents, type PipelineEvent } from './events.js';

app.post('/chat', async (request) => {
    const { message, tenant_id, conversation_id, framework, history, thinking, attached_files } = request.body as {
        message: string;
        tenant_id?: string;
        conversation_id?: string;
        framework?: string;
        history?: Array<{ role: 'user' | 'assistant'; content: string }>;
        thinking?: boolean;
        attached_files?: Array<{ path: string; content: string }>;
    };

    if (!message) {
        return { error: 'message field is required' };
    }

    pipelineEvents.emit_event({ type: 'info', step: 'chat', message: 'Chat request sent' });

    const { chat } = await import('./chat.js');

    const startTime = Date.now();
    pipelineEvents.emit_event({ type: 'info', step: 'embed', message: thinking ? 'Thinking... (budget: 10k tokens)' : 'Embedding message...' });

    const tenantId = tenant_id || 'firmscribe';
    const conversationId = conversation_id || crypto.randomUUID();

    // Build augmented message with attached file context
    let augmentedMessage = message;
    if (attached_files && attached_files.length > 0) {
        const fileContext = attached_files.map(f => `<file path="${f.path}">\n${f.content}\n</file>`).join('\n\n');
        augmentedMessage = `${fileContext}\n\n${message}`;
        pipelineEvents.emit_event({ type: 'info', step: 'context', message: `${attached_files.length} file(s) attached as context` });
    }

    // Save user message to DB
    await saveMessage({ tenantId, conversationId, role: 'user', content: message });

    const response = await chat({
        message: augmentedMessage,
        tenantId,
        framework,
        history,
        thinking,
    });

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
    pipelineEvents.emit_event({
        type: 'success',
        step: 'respond',
        message: `Response received (${elapsed}s)`,
    });

    // Save assistant response to DB
    await saveMessage({
        tenantId,
        conversationId,
        role: 'assistant',
        content: response.reply,
        thinking: response.thinking,
        sources: response.sources,
        skillsActive: response.context?.skills_used,
        tokensUsed: response.context?.total_context_tokens,
        latencyMs: response.latencyMs,
    });

    return { ...response, conversation_id: conversationId };
});

// ─── Streaming Agent Chat ───────────────────────────────────────────────────

// Legacy agent loop — kept for rollback but no longer in execution path
// import { runAgent, type AgentEvent } from './agent.js';
import { runClaudeAgent, type ClaudeEvent } from './claude-interface.js';
import { loadWorkspaceConfig } from './workspace-config.js';

app.post('/chat/stream', async (request, reply) => {
    const { message, tenant_id, conversation_id, thinking, attached_files, engagement_path, history, session_id } = request.body as {
        message: string;
        tenant_id?: string;
        conversation_id?: string;
        thinking?: boolean;
        attached_files?: Array<{ path: string; content: string }>;
        engagement_path?: string;
        history?: Array<{ role: 'user' | 'assistant'; content: string }>;
        session_id?: string;
    };

    if (!message) {
        reply.status(400);
        return { error: 'message field is required' };
    }

    // Resolve tenant from workspace.yaml if engagement_path is provided
    const wsConfig = engagement_path ? await loadWorkspaceConfig(engagement_path) : null;
    const tenantId = tenant_id || wsConfig?.tenant_id || 'unknown';
    const conversationId = conversation_id || crypto.randomUUID();

    // Save user message
    await saveTurn({
        tenantId,
        conversationId,
        role: 'user',
        content: message,
        contentBlocks: [{ type: 'text', text: message }],
    });

    // Set SSE headers
    reply.raw.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'Access-Control-Allow-Origin': '*',
    });

    // Send conversation_id first
    reply.raw.write(`data: ${JSON.stringify({ type: 'init', conversation_id: conversationId })}\n\n`);

    // Detect /continue command
    const isContinue = message.trim().toLowerCase() === '/continue';

    // Collect full text for DB save
    let fullReply = '';
    let latencyMs = 0;
    let model = '';

    // ── Pre-processing: .docx auto-conversion ────────────────────────────────
    // Scan message for .docx file paths. Convert each to .md via docx-to-md.py
    // so the agent can read the content instead of getting a binary blob.
    let processedMessage = isContinue ? 'Continue from the previous session.' : message;
    const docxConversions: string[] = [];

    if (!isContinue) {
        const docxPattern = /(?:\/[\w.\-\/ ]+\.docx)/gi;
        const docxMatches = processedMessage.match(docxPattern);

        if (docxMatches && engagement_path) {
            const scriptPath = join(engagement_path, 'scripts', 'docx-to-md.py');
            const hasScript = existsSync(scriptPath);

            for (const docxPath of docxMatches) {
                const trimmed = docxPath.trim();
                const mdPath = trimmed.replace(/\.docx$/i, '.md');

                // If .md already exists, just substitute
                if (existsSync(mdPath)) {
                    processedMessage = processedMessage.replace(trimmed, mdPath);
                    docxConversions.push(`${trimmed.split('/').pop()} → already converted`);
                    continue;
                }

                // If script exists and .docx file exists, convert
                if (hasScript && existsSync(trimmed)) {
                    try {
                        execSync(`python3 "${scriptPath}" "${trimmed}" "${mdPath}"`, {
                            timeout: 30_000,
                            stdio: 'pipe',
                        });
                        if (existsSync(mdPath)) {
                            processedMessage = processedMessage.replace(trimmed, mdPath);
                            docxConversions.push(`${trimmed.split('/').pop()} → converted to .md`);
                        }
                    } catch (convErr) {
                        console.warn(`[docx] conversion failed for ${trimmed}:`, convErr);
                        docxConversions.push(`${trimmed.split('/').pop()} → conversion failed`);
                    }
                }
            }
        }
    }

    // Stream conversion status events before the agent runs
    for (const note of docxConversions) {
        reply.raw.write(`data: ${JSON.stringify({ type: 'status', message: `Converted ${note}` })}\n\n`);
    }

    try {
        for await (const event of runClaudeAgent({
            message: processedMessage,
            engagementPath: engagement_path || process.cwd(),
            sessionId: session_id || undefined,
            continueSession: isContinue,
            maxTurns: wsConfig?.max_iterations || undefined,
            model: wsConfig ? undefined : undefined,  // Use SDK default
        })) {
            // Stream each event
            reply.raw.write(`data: ${JSON.stringify(event)}\n\n`);

            // Accumulate for DB
            if (event.type === 'text_delta') fullReply += event.content;
            if (event.type === 'done') {
                latencyMs = event.duration_ms;
                model = event.model;
            }
        }
    } catch (err) {
        reply.raw.write(`data: ${JSON.stringify({ type: 'error', message: (err as Error).message })}\n\n`);
    }

    // Save assistant response to DB
    if (fullReply) {
        await saveTurn({
            tenantId,
            conversationId,
            role: 'assistant',
            content: fullReply,
            latencyMs,
            model,
        });
    }

    reply.raw.end();
});
// ─── Conversation History ───────────────────────────────────────────────────

app.get('/conversations/:tenant_id', async (request) => {
    const { tenant_id } = request.params as { tenant_id: string };
    const { limit, conversation_id } = request.query as { limit?: string; conversation_id?: string };
    const messages = await getHistory(tenant_id, conversation_id, limit ? parseInt(limit) : 50);
    return { messages };
});

app.get('/conversations/:tenant_id/list', async (request) => {
    const { tenant_id } = request.params as { tenant_id: string };
    const conversations = await listConversations(tenant_id);
    return { conversations };
});

app.delete('/conversations/:tenant_id', async (request) => {
    const { tenant_id } = request.params as { tenant_id: string };
    const deleted = await clearHistory(tenant_id);
    return { status: 'cleared', deleted };
});

// ─── SSE Events ─────────────────────────────────────────────────────────────

app.get('/events', (request, reply) => {
    reply.raw.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'Access-Control-Allow-Origin': '*',
    });

    const handler = (event: PipelineEvent) => {
        reply.raw.write(`data: ${JSON.stringify(event)}\n\n`);
    };

    pipelineEvents.on('pipeline', handler);

    // Keep-alive ping every 15s
    const keepAlive = setInterval(() => {
        reply.raw.write(': ping\n\n');
    }, 15000);

    request.raw.on('close', () => {
        pipelineEvents.off('pipeline', handler);
        clearInterval(keepAlive);
    });
});

// ─── Outputs ─────────────────────────────────────────────────────────────────────

app.get('/outputs/:tenant_id', async (request) => {
    const { tenant_id } = request.params as { tenant_id: string };
    const outputs = await listOutputs(tenant_id);
    return { outputs };
});

app.delete('/outputs/:id', async (request) => {
    const { id } = request.params as { id: string };
    const deleted = await deleteOutput(id);
    return { status: deleted ? 'deleted' : 'not_found' };
});

app.post('/outputs/:tenant_id/export', async (request, reply) => {
    const { tenant_id } = request.params as { tenant_id: string };
    const { buildExportPackage } = await import('./export.js');
    const zipBuffer = await buildExportPackage(tenant_id);

    reply.header('Content-Type', 'application/zip');
    reply.header('Content-Disposition', `attachment; filename="${tenant_id}-export-${new Date().toISOString().split('T')[0]}.zip"`);
    return reply.send(zipBuffer);
});

// ─── File Save ─────────────────────────────────────────────────────────────────────

app.post('/files/save', async (request) => {
    const { tenant_id, filename, content, subfolder, engagement_path } = request.body as {
        tenant_id: string;
        filename: string;
        content: string;
        subfolder?: string;
        engagement_path: string;
    };

    if (!tenant_id || !filename || !content || !engagement_path) {
        return { status: 'error', path: '', size_bytes: 0, error: 'tenant_id, filename, content, and engagement_path are required' };
    }

    return saveFile({ tenant_id, filename, content, subfolder, engagement_path });
});

// ─── Workspace ─────────────────────────────────────────────────────────────────

app.post('/workspace/generate-context', async (request) => {
    const { tenant_id, engagement_path } = request.body as {
        tenant_id: string;
        engagement_path: string;
    };

    if (!tenant_id || !engagement_path) {
        return { status: 'error', path: '', files_scanned: 0, stale: false, error: 'tenant_id and engagement_path are required' };
    }

    return generateContext({ tenant_id, engagement_path });
});

// ─── Approval ────────────────────────────────────────────────────────────────

app.post('/chat/approve', async (request) => {
    const { conversation_id, approval_id, approved } = request.body as {
        conversation_id: string;
        approval_id: string;
        approved: boolean;
    };
    pendingApprovals.set(approval_id, { approved, timestamp: Date.now() });
    return { status: 'received', approval_id, approved };
});

// ─── Full Conversation History ──────────────────────────────────────────────

app.get('/conversations/:tenant_id/:conversation_id/full', async (request) => {
    const { tenant_id, conversation_id } = request.params as { tenant_id: string; conversation_id: string };
    const turns = await getFullHistory(tenant_id, conversation_id);
    const messageChain = reconstructMessageChain(turns);
    return { turns, messageChain };
});

// ─── Usage / Cost Tracking ──────────────────────────────────────────────────

import { readFile as fsReadFile, writeFile as fsWriteFile2, mkdir as fsMkdir2 } from 'fs/promises';
import { homedir } from 'os';

const USAGE_FILE = join(homedir(), '.amomitto', 'usage.json');

interface UsageEntry {
    month: string;
    totalInputTokens: number;
    totalOutputTokens: number;
    totalCost: number;
    callCount: number;
    byModel: Record<string, { inputTokens: number; outputTokens: number; cost: number; calls: number }>;
}

async function loadUsage(): Promise<Record<string, UsageEntry>> {
    try {
        const raw = await fsReadFile(USAGE_FILE, 'utf-8');
        return JSON.parse(raw);
    } catch {
        return {};
    }
}

async function saveUsage(data: Record<string, UsageEntry>): Promise<void> {
    await fsMkdir2(join(homedir(), '.amomitto'), { recursive: true });
    await fsWriteFile2(USAGE_FILE, JSON.stringify(data, null, 2), 'utf-8');
}

app.get('/usage', async () => {
    const data = await loadUsage();
    const month = new Date().toISOString().slice(0, 7);
    return data[month] ?? { month, totalInputTokens: 0, totalOutputTokens: 0, totalCost: 0, callCount: 0, byModel: {} };
});

app.get('/usage/all', async () => {
    return await loadUsage();
});

app.post('/usage', async (request) => {
    const { model, inputTokens, outputTokens, cost } = request.body as {
        model: string;
        inputTokens: number;
        outputTokens: number;
        cost: number;
    };

    const month = new Date().toISOString().slice(0, 7);
    const data = await loadUsage();
    const entry = data[month] ?? { month, totalInputTokens: 0, totalOutputTokens: 0, totalCost: 0, callCount: 0, byModel: {} };

    entry.totalInputTokens += inputTokens;
    entry.totalOutputTokens += outputTokens;
    entry.totalCost += cost;
    entry.callCount += 1;

    const m = entry.byModel[model] ?? { inputTokens: 0, outputTokens: 0, cost: 0, calls: 0 };
    m.inputTokens += inputTokens;
    m.outputTokens += outputTokens;
    m.cost += cost;
    m.calls += 1;
    entry.byModel[model] = m;

    data[month] = entry;
    await saveUsage(data);

    return entry;
});

// ─── Start ──────────────────────────────────────────────────────────────────

const PORT = parseInt(process.env.API_PORT || '3000', 10);

export async function startServer() {
    try {
        await ensureConversationTable();
        await ensureOutputsTable();
        console.log('Database tables ready');
    } catch (err) {
        console.warn('Could not ensure database tables:', err);
    }

    // Pre-discover skills on startup
    console.log('Discovering skills...');
    const skills = await discoverSkills();
    console.log(`Found ${skills.size} skills`);

    await app.listen({ port: PORT, host: '0.0.0.0' });
    console.log(`API server running on http://localhost:${PORT}`);
    return app;
}

// Run if executed directly
if (process.argv[1]?.includes('server')) {
    startServer().catch(err => {
        console.error('Failed to start server:', err);
        process.exit(1);
    });
}

export { app };
