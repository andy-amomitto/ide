/**
 * Agent Core — Multi-turn tool-use loop with streaming events
 * 
 * Replaces the single chat() call with an agentic loop:
 *   1. LLM decides → tool call or final answer
 *   2. Execute tool → return result  
 *   3. Repeat until final answer or max iterations
 *   4. Yield AgentEvent for every step
 */

import { readFile, readdir, stat } from 'fs/promises';
import { join, basename, extname } from 'path';
import { getEmbeddingProvider } from '../ingestion/embedder.js';
import { queryTenant } from '../db/tenant.js';
import { getLoadedSkills, getManifest } from '../skills/context.js';
import { getSkill } from '../skills/discovery.js';
import { pipelineEvents } from './events.js';
import 'dotenv/config';

// ─── Types ──────────────────────────────────────────────────────────────────

export type AgentEvent =
    | { type: 'thinking'; content: string }
    | { type: 'tool_call'; id: string; tool: string; args: Record<string, unknown> }
    | { type: 'tool_result'; id: string; tool: string; output: string; duration_ms: number }
    | { type: 'text_delta'; content: string }
    | { type: 'status'; message: string }
    | { type: 'done'; latency_ms: number; model: string; usage: { input_tokens: number; output_tokens: number } }
    | { type: 'error'; message: string };

export interface AgentRequest {
    message: string;
    tenantId: string;
    systemPrompt?: string;
    history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    thinking?: boolean;
    engagementPath?: string;
    attachedFiles?: Array<{ path: string; content: string }>;
}

// ─── Tool Definitions (Anthropic format) ────────────────────────────────────

const TOOLS = [
    {
        name: 'read_file',
        description: 'Read the contents of a file from the client engagement workspace. Use this when you need to examine a specific document, policy, config, or data file.',
        input_schema: {
            type: 'object' as const,
            properties: {
                path: { type: 'string', description: 'Relative path within the engagement directory (e.g., "current-state/policies/access-control.md")' },
            },
            required: ['path'],
        },
    },
    {
        name: 'list_directory',
        description: 'List files and subdirectories in a directory within the engagement workspace. Use this to explore the file structure and find relevant documents.',
        input_schema: {
            type: 'object' as const,
            properties: {
                path: { type: 'string', description: 'Relative directory path (e.g., "current-state/policies"). Use "" or "." for the root.' },
            },
            required: ['path'],
        },
    },
    {
        name: 'search_knowledge',
        description: 'Search the knowledge base using semantic similarity. Use this when you need to find relevant compliance frameworks, standards, methodology, or previously ingested documents.',
        input_schema: {
            type: 'object' as const,
            properties: {
                query: { type: 'string', description: 'Natural language search query' },
                max_results: { type: 'number', description: 'Maximum results to return (default 5)' },
            },
            required: ['query'],
        },
    },
    {
        name: 'write_file',
        description: 'Write content to a file in the engagement workspace. Use this to create policies, reports, assessments, or any other deliverable document.',
        input_schema: {
            type: 'object' as const,
            properties: {
                path: { type: 'string', description: 'Relative path for the file (e.g., "deliverables/access-control-policy.md")' },
                content: { type: 'string', description: 'Full content to write to the file' },
            },
            required: ['path', 'content'],
        },
    },
    {
        name: 'run_analysis',
        description: '[Stub] Run a data analysis script. This tool is not yet implemented — inform the user that analysis capabilities are coming soon.',
        input_schema: {
            type: 'object' as const,
            properties: {
                description: { type: 'string', description: 'What analysis to run' },
            },
            required: ['description'],
        },
    },
];

// ─── Tool Executors ─────────────────────────────────────────────────────────

async function executeReadFile(args: { path: string }, engagementPath: string): Promise<string> {
    const fullPath = join(engagementPath, args.path);
    try {
        const content = await readFile(fullPath, 'utf-8');
        const truncated = content.length > 12000 ? content.slice(0, 12000) + '\n\n... [truncated, file is ' + content.length + ' chars]' : content;
        return truncated;
    } catch (err) {
        return `Error reading file: ${(err as Error).message}`;
    }
}

async function executeListDirectory(args: { path: string }, engagementPath: string): Promise<string> {
    const dirPath = join(engagementPath, args.path || '.');
    try {
        const entries = await readdir(dirPath, { withFileTypes: true });
        const lines: string[] = [];
        for (const entry of entries.slice(0, 50)) {
            if (entry.name.startsWith('.')) continue;
            const entryPath = join(dirPath, entry.name);
            if (entry.isDirectory()) {
                lines.push(`📁 ${entry.name}/`);
            } else {
                try {
                    const stats = await stat(entryPath);
                    const size = stats.size < 1024 ? `${stats.size}B` : `${Math.round(stats.size / 1024)}KB`;
                    lines.push(`📄 ${entry.name} (${size})`);
                } catch {
                    lines.push(`📄 ${entry.name}`);
                }
            }
        }
        return lines.length > 0 ? lines.join('\n') : '(empty directory)';
    } catch (err) {
        return `Error listing directory: ${(err as Error).message}`;
    }
}

async function executeSearchKnowledge(args: { query: string; max_results?: number }, tenantId: string): Promise<string> {
    try {
        const embedder = getEmbeddingProvider();
        const [queryVector] = await embedder.embed([args.query]);
        const results = await queryTenant(tenantId, 'methodology', queryVector, {
            limit: args.max_results || 5,
            scoreThreshold: 0.3,
        });

        if (results.length === 0) return 'No relevant results found in the knowledge base.';

        return results.map((r, i) => {
            const payload = r.payload as any;
            return `[${i + 1}] ${payload.source_doc || 'unknown'} (score: ${r.score.toFixed(2)})\n${(payload.chunk_text || '').slice(0, 500)}`;
        }).join('\n\n---\n\n');
    } catch (err) {
        return `Search error: ${(err as Error).message}`;
    }
}

async function executeWriteFile(args: { path: string; content: string }, engagementPath: string): Promise<string> {
    const { writeFile: fsWriteFile, mkdir } = await import('fs/promises');
    const fullPath = join(engagementPath, args.path);
    try {
        await mkdir(join(fullPath, '..'), { recursive: true });
        await fsWriteFile(fullPath, args.content, 'utf-8');
        return `✓ File written: ${args.path} (${args.content.length} chars)`;
    } catch (err) {
        return `Error writing file: ${(err as Error).message}`;
    }
}

async function executeTool(name: string, args: Record<string, unknown>, engagementPath: string, tenantId: string): Promise<string> {
    switch (name) {
        case 'read_file':
            return executeReadFile(args as { path: string }, engagementPath);
        case 'list_directory':
            return executeListDirectory(args as { path: string }, engagementPath);
        case 'search_knowledge':
            return executeSearchKnowledge(args as { query: string; max_results?: number }, tenantId);
        case 'write_file':
            return executeWriteFile(args as { path: string; content: string }, engagementPath);
        case 'run_analysis':
            return 'Analysis tool is not yet implemented. This capability is coming in a future update. Please describe what analysis you need and I can help manually.';
        default:
            return `Unknown tool: ${name}`;
    }
}

// ─── System Prompt Builder ──────────────────────────────────────────────────

async function buildSystemPrompt(tenantId: string, customPrompt?: string): Promise<string> {
    let prompt = customPrompt || `You are a GRC compliance analyst agent for the Amomitto platform. You have tools to read files, search the knowledge base, list directories, and write deliverables.

RULES:
- Use tools proactively — read relevant files before answering questions about them.
- When asked about the engagement, start by listing the directory structure.
- Cite specific framework clauses (e.g., CC6.1, A.5.15) when referencing controls.
- If you're unsure, search the knowledge base before guessing.
- Be direct and practical. No corporate filler.
- When creating documents, use the write_file tool directly.`;

    // Add skill context
    const loadedSkills = getLoadedSkills();
    for (const loaded of loadedSkills) {
        const skill = await getSkill(loaded.id);
        if (skill) {
            prompt += `\n\n--- SKILL: ${skill.name} ---\n${skill.content}`;
        }
    }

    return prompt;
}

// ─── Complexity Detection ───────────────────────────────────────────────────

function needsThinking(message: string): boolean {
    const simplePatterns = [
        /^(hi|hello|hey|thanks|thank you|ok|okay|yes|no|sure|got it|sounds good)/i,
        /^(what is|who are you|help)/i,
    ];
    const isShort = message.split(/\s+/).length < 8;
    return !simplePatterns.some(p => p.test(message.trim())) && !isShort;
}

// ─── Agent Loop ─────────────────────────────────────────────────────────────

const MAX_ITERATIONS = 10;
const ANTHROPIC_API = 'https://api.anthropic.com/v1/messages';

export async function* runAgent(request: AgentRequest): AsyncGenerator<AgentEvent> {
    const startTime = performance.now();
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
        yield { type: 'error', message: 'ANTHROPIC_API_KEY not configured' };
        return;
    }

    // Build system prompt with skills
    yield { type: 'status', message: 'Building context...' };
    const systemPrompt = await buildSystemPrompt(request.tenantId, request.systemPrompt);
    const engagementPath = request.engagementPath || '';

    // Build initial messages
    const messages: Array<Record<string, unknown>> = [];

    // Add history
    if (request.history) {
        for (const h of request.history) {
            messages.push({ role: h.role, content: h.content });
        }
    }

    // Build user message content
    let userContent = request.message;
    if (request.attachedFiles && request.attachedFiles.length > 0) {
        const fileContext = request.attachedFiles.map(f =>
            `--- Attached: ${basename(f.path)} ---\n${f.content}`
        ).join('\n\n');
        userContent = `${fileContext}\n\n${request.message}`;
        yield { type: 'status', message: `Attached ${request.attachedFiles.length} file(s)` };
    }

    messages.push({ role: 'user', content: userContent });

    pipelineEvents.emit_event({ type: 'info', step: 'agent', message: 'Agent loop started' });

    let totalUsage = { input_tokens: 0, output_tokens: 0 };
    let finalModel = '';

    // ── Agent loop ────────────────────────────────────────────────────────
    for (let iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
        yield { type: 'status', message: iteration === 0 ? 'Thinking...' : `Processing (step ${iteration + 1})...` };

        // Decide if we should use thinking for this message
        const useThinking = request.thinking && needsThinking(request.message);

        // Call Anthropic with tools
        const body: Record<string, unknown> = {
            model: 'claude-sonnet-4-20250514',
            max_tokens: useThinking ? 16000 : 4096,
            temperature: useThinking ? 1 : 0.3,
            system: systemPrompt,
            messages,
            tools: TOOLS,
        };

        if (useThinking) {
            body.thinking = { type: 'enabled', budget_tokens: 10000 };
        }

        // Call Anthropic with retry for overload errors
        let response: Response | null = null;
        for (let attempt = 0; attempt < 3; attempt++) {
            response = await fetch(ANTHROPIC_API, {
                method: 'POST',
                headers: {
                    'x-api-key': apiKey,
                    'anthropic-version': '2023-06-01',
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(body),
            });

            if (response.ok) break;

            // Retry on 429 (rate limit) or 529 (overloaded)
            if ((response.status === 429 || response.status === 529) && attempt < 2) {
                const delay = Math.pow(2, attempt + 1) * 1000; // 2s, 4s
                yield { type: 'status', message: `API overloaded, retrying in ${delay / 1000}s...` };
                await new Promise(r => setTimeout(r, delay));
                continue;
            }

            const errorText = await response.text();
            yield { type: 'error', message: `API error (${response.status}): ${errorText}` };
            return;
        }

        if (!response) {
            yield { type: 'error', message: 'No response from API after retries' };
            return;
        }

        const data = await response.json() as {
            content: Array<{
                type: string;
                text?: string;
                thinking?: string;
                id?: string;
                name?: string;
                input?: Record<string, unknown>;
            }>;
            model: string;
            stop_reason: string;
            usage: { input_tokens: number; output_tokens: number };
        };

        finalModel = data.model;
        totalUsage.input_tokens += data.usage.input_tokens;
        totalUsage.output_tokens += data.usage.output_tokens;

        // Process content blocks
        const toolUseBlocks: Array<{ id: string; name: string; input: Record<string, unknown> }> = [];

        for (const block of data.content) {
            if (block.type === 'thinking' && block.thinking) {
                yield { type: 'thinking', content: block.thinking };
            }
            if (block.type === 'text' && block.text) {
                yield { type: 'text_delta', content: block.text };
            }
            if (block.type === 'tool_use' && block.id && block.name) {
                toolUseBlocks.push({
                    id: block.id,
                    name: block.name,
                    input: block.input || {},
                });
            }
        }

        // If stop_reason is 'end_turn' or no tool calls → we're done
        if (data.stop_reason === 'end_turn' || toolUseBlocks.length === 0) {
            break;
        }

        // Execute tools and continue the loop
        // Add assistant response to messages (with tool_use blocks)
        messages.push({ role: 'assistant', content: data.content });

        // Execute each tool and build tool results
        const toolResults: Array<{ type: 'tool_result'; tool_use_id: string; content: string }> = [];

        for (const toolCall of toolUseBlocks) {
            yield {
                type: 'tool_call',
                id: toolCall.id,
                tool: toolCall.name,
                args: toolCall.input,
            };

            pipelineEvents.emit_event({
                type: 'info',
                step: 'tool',
                message: `Calling ${toolCall.name}: ${JSON.stringify(toolCall.input).slice(0, 100)}`,
            });

            const toolStart = performance.now();
            const output = await executeTool(toolCall.name, toolCall.input, engagementPath, request.tenantId);
            const toolDuration = Math.round(performance.now() - toolStart);

            yield {
                type: 'tool_result',
                id: toolCall.id,
                tool: toolCall.name,
                output: output.slice(0, 2000), // Truncate for frontend display
                duration_ms: toolDuration,
            };

            pipelineEvents.emit_event({
                type: 'success',
                step: 'tool',
                message: `${toolCall.name} completed (${toolDuration}ms)`,
            });

            toolResults.push({
                type: 'tool_result',
                tool_use_id: toolCall.id,
                content: output,
            });
        }

        // Add tool results to messages
        messages.push({ role: 'user', content: toolResults });
    }

    const latencyMs = Math.round(performance.now() - startTime);

    pipelineEvents.emit_event({
        type: 'success',
        step: 'agent',
        message: `Agent completed (${latencyMs}ms, ${totalUsage.input_tokens + totalUsage.output_tokens} tokens)`,
    });

    yield {
        type: 'done',
        latency_ms: latencyMs,
        model: finalModel,
        usage: totalUsage,
    };
}
