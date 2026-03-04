/**
 * Agent Core — Multi-turn tool-use loop with streaming events
 *
 * Uses:
 *   1. Model router for provider-agnostic LLM calls
 *   2. Tool registry for pluggable tool discovery & execution
 *   3. Parallel execution for read tools, sequential approval gates for write tools
 *   4. Plan detection and artifact extraction
 */

import { basename, resolve } from 'path';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { defaultRegistry, type ToolContext } from './tool-registry.js';
import { getLoadedSkills, loadSkill, clearContext } from '../skills/context.js';
import { getSkill } from '../skills/discovery.js';
import { findLatestCheckpoint, markCheckpointComplete, type CheckpointData } from './checkpoint.js';
import { routeTask } from '../skills/router.js';
import { pipelineEvents } from './events.js';
import { routeCompletionStream, type StreamEvent } from '../router/model-router.js';
import { loadWorkspaceConfig, type WorkspaceConfig } from './workspace-config.js';
import 'dotenv/config';

// ─── Types ──────────────────────────────────────────────────────────────────

export type AgentEvent =
    | { type: 'thinking'; content: string }
    | { type: 'tool_call'; id: string; tool: string; args: Record<string, unknown> }
    | { type: 'tool_result'; id: string; tool: string; output: string; duration_ms: number }
    | { type: 'text_delta'; content: string }
    | { type: 'status'; message: string }
    | { type: 'plan'; steps: Array<{ description: string; tool?: string }> }
    | { type: 'approval_required'; id: string; tool: string; args: Record<string, unknown>; description: string }
    | { type: 'artifact'; id: string; kind: string; filename: string; content: string; framework?: string; controls?: string[] }
    | { type: 'done'; latency_ms: number; model: string; usage: { input_tokens: number; output_tokens: number }; content_blocks: Array<Record<string, unknown>>; context_breakdown?: Record<string, number>; incomplete?: boolean; checkpointFile?: string }
    | { type: 'error'; message: string };

export interface AgentRequest {
    message: string;
    tenantId: string;
    systemPrompt?: string;
    history?: Array<{ role: string; content: string | Array<Record<string, unknown>> }>;
    thinking?: boolean;
    engagementPath?: string;
    attachedFiles?: Array<{ path: string; content: string }>;
    approvalCallback?: (toolName: string, args: Record<string, unknown>) => Promise<boolean>;
}

// ─── System Prompt Builder ──────────────────────────────────────────────────

const FALLBACK_PERSONA = `You are a GRC compliance analyst agent for the Amomitto platform. You have tools to read files, search the knowledge base, list directories, and write deliverables.

RULES:
- Use tools proactively — read relevant files before answering questions about them.
- When asked about the engagement, start by listing the directory structure.
- Cite specific framework clauses (e.g., CC6.1, A.5.15) when referencing controls.
- If you're unsure, search the knowledge base before guessing.
- Be direct and practical. No corporate filler.
- When creating documents, use the write_file tool directly.
- ALWAYS save files to the CORRECT engagement subfolder:
  • deliverables/ — final policies, reports, assessments, SOC reports
  • working/ — drafts, scratch files, analysis CSVs, interim work products
  • evidence/ — audit evidence, screenshots, test results, control artifacts
  • contracts/ — contracts, agreements, DPAs, MSAs
  • current-state/ — current policies, architecture docs, product info
  • staging/ — vendor assessments, access reviews, third-party docs
  • investigations/ — incident investigation notes, root cause analysis`;

// ── Skill content truncation ────────────────────────────────────────────────
// Load methodology only — stop at supporting content headings.
// Skills retain full content in cache for routing/search.

const SKILL_STOP_HEADINGS = [
    /^## .*examples/i,
    /^## .*anti-patterns?/i,
    /^## .*samples?/i,
    /^## .*appendix/i,
    /^## .*common questions/i,
    /^## .*common pitfalls?/i,
    /^## .*grounding sources?/i,
    /^## .*quick reference/i,
    /^## .*analyst quick reference/i,
];

function truncateSkillContent(content: string): string {
    const lines = content.split('\n');
    for (let i = 0; i < lines.length; i++) {
        if (SKILL_STOP_HEADINGS.some(re => re.test(lines[i]))) {
            const truncated = lines.slice(0, i).join('\n').trimEnd();
            console.log(`[SKILL] Truncated at line ${i} (heading: ${lines[i].trim()}). ${lines.length - i} lines dropped.`);
            return truncated;
        }
    }
    // No stop heading found — return full content
    return content;
}

async function buildSystemPrompt(tenantId: string, engagementPath: string, customPrompt?: string): Promise<string> {
    // Priority: customPrompt > CLAUDE.md > fallback hardcoded persona
    let prompt: string;

    if (customPrompt) {
        prompt = customPrompt;
    } else if (engagementPath) {
        // Read CLAUDE.md from engagement workspace — this IS the system prompt
        try {
            const claudeMd = await readFile(resolve(engagementPath, 'CLAUDE.md'), 'utf-8');
            prompt = claudeMd;
            console.log(`[AGENT] CLAUDE.md loaded from ${engagementPath} (${claudeMd.length} chars)`);
        } catch {
            console.warn(`[AGENT] CLAUDE.md not found in ${engagementPath} — using fallback persona`);
            prompt = FALLBACK_PERSONA;
        }
    } else {
        prompt = FALLBACK_PERSONA;
    }

    // Append loaded skill content — methodology only (truncated at supporting headings)
    const loadedSkills = getLoadedSkills();
    for (const loaded of loadedSkills) {
        const skill = await getSkill(loaded.id);
        if (skill) {
            const methodologyContent = truncateSkillContent(skill.content);
            prompt += `\n\n--- SKILL: ${skill.name} ---\n${methodologyContent}`;
            console.log(`[SKILL] ${skill.name}: ${skill.content.length} chars full → ${methodologyContent.length} chars methodology`);
        }
    }

    prompt += `\n\nWhen handling a complex request that requires multiple steps, first output a brief plan in this exact JSON format on its own line:
<plan>[{"description": "step description", "tool": "tool_name_or_null"}, ...]</plan>
Then proceed to execute.`;


    return prompt;
}

// ─── Session Context Loader ─────────────────────────────────────────────────

/**
 * Load engagement context files for session start protocol.
 * Compressed format: extracts key fields only (~1.5K chars vs 26K full injection).
 * Full files available on demand via read_file.
 */
async function loadSessionContext(engagementPath: string): Promise<string> {
    if (!engagementPath) return '';

    const fields: Record<string, string> = {};

    // Parse CLIENT_CONTEXT.md for structured fields
    try {
        const cc = await readFile(resolve(engagementPath, 'CLIENT_CONTEXT.md'), 'utf-8');
        const clientMatch = cc.match(/^#\s+(.+)/m);
        if (clientMatch) fields.CLIENT = clientMatch[1].trim();

        const frameworkMatch = cc.match(/(?:framework|certification|standard)[:\s]+([^\n]+)/im);
        if (frameworkMatch) fields.FRAMEWORK = frameworkMatch[1].trim();

        const contactMatch = cc.match(/(?:primary contact|point of contact|main contact)[:\s]+([^\n]+)/im);
        if (contactMatch) fields.CONTACTS = contactMatch[1].trim();

        console.log(`[SESSION] CLIENT_CONTEXT.md parsed (${cc.length} → compressed)`);
    } catch {
        console.warn(`[SESSION] CLIENT_CONTEXT.md not found — continuing without it`);
    }

    // Parse ENGAGEMENT.md for status, priorities, blockers
    try {
        const eng = await readFile(resolve(engagementPath, 'ENGAGEMENT.md'), 'utf-8');

        const phaseMatch = eng.match(/(?:status|phase|stage)[:\s]+([^\n]+)/im);
        if (phaseMatch) fields.PHASE = phaseMatch[1].trim();

        // Extract priorities — look for a priorities section and grab first 3 bullet items
        const prioritiesMatch = eng.match(/(?:priorities|current priorities|top priorities)[:\s]*\n((?:\s*[-*]\s+[^\n]+\n?){1,3})/im);
        if (prioritiesMatch) {
            const items = prioritiesMatch[1].trim().split('\n').slice(0, 3).map(l => l.replace(/^\s*[-*]\s+/, '').trim()).filter(Boolean);
            fields.PRIORITIES = items.join(' | ');
        }

        // Extract blockers
        const blockerMatch = eng.match(/(?:blockers?|blocked on|blocking)[:\s]*\n((?:\s*[-*]\s+[^\n]+\n?){1,5})/im);
        if (blockerMatch) {
            const items = blockerMatch[1].trim().split('\n').map(l => l.replace(/^\s*[-*]\s+/, '').trim()).filter(Boolean);
            fields.BLOCKERS = items.join(' | ');
        }

        console.log(`[SESSION] ENGAGEMENT.md parsed (${eng.length} → compressed)`);
    } catch {
        console.warn(`[SESSION] ENGAGEMENT.md not found — continuing without it`);
    }

    if (Object.keys(fields).length === 0) return '';

    // Build compressed summary
    let summary = 'SESSION CONTEXT (compressed — use read_file for full details):\n';
    for (const [key, value] of Object.entries(fields)) {
        summary += `${key}: ${value}\n`;
    }

    console.log(`[SESSION] Compressed context: ${summary.length} chars`);
    return summary;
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

const DEFAULT_MAX_ITERATIONS = 20;
const TOOL_RESULT_MAX_CHARS = 4096; // 4KB max per tool result in conversation history

export async function* runAgent(request: AgentRequest): AsyncGenerator<AgentEvent> {
    const startTime = performance.now();

    // ── Resolve workspace configuration ──────────────────────────────────
    const engagementPath = request.engagementPath || '';
    const wsConfig = await loadWorkspaceConfig(engagementPath);
    const resolvedTenantId = request.tenantId || wsConfig.tenant_id;

    yield { type: 'status', message: `Workspace: ${wsConfig.client_name} (${resolvedTenantId})` };
    console.log(`[AGENT-DEBUG] Workspace resolved: tenant=${resolvedTenantId}, client=${wsConfig.client_name}`);

    yield { type: 'status', message: 'Building context...' };
    console.log('[AGENT-DEBUG] Building system prompt...');
    let systemPrompt = await buildSystemPrompt(resolvedTenantId, engagementPath, request.systemPrompt);
    console.log(`[AGENT-DEBUG] System prompt built (${systemPrompt.length} chars)`);

    // ── /continue detection ──────────────────────────────────────────────
    // If the user sends "/continue", find the latest checkpoint and resume
    let resumedCheckpoint: CheckpointData | null = null;
    if (request.message.trim().toLowerCase() === '/continue' && engagementPath) {
        yield { type: 'status', message: 'Looking for checkpoint to resume...' };
        resumedCheckpoint = await findLatestCheckpoint(engagementPath);

        if (resumedCheckpoint) {
            yield { type: 'status', message: `Resuming from checkpoint: ${resumedCheckpoint.filename}` };
            console.log(`[AGENT] /continue: found checkpoint ${resumedCheckpoint.filename} (${resumedCheckpoint.checkpointTimestamp})`);

            // Transform the message into a resumption context
            request = {
                ...request,
                message: `Resume the following task from where it was interrupted.

Original task: ${resumedCheckpoint.originalTask}

--- COMPLETED SO FAR ---
${resumedCheckpoint.completedContent}

--- REMAINING WORK ---
${resumedCheckpoint.remainingContent}

Continue from the remaining work section. Do NOT repeat work already completed. Build on the completed content and finish the task.`,
            };
        } else {
            yield { type: 'status', message: 'No incomplete checkpoint found in working/' };
            yield { type: 'text_delta', content: 'No incomplete checkpoint found. There is no task to resume. Start a new task instead.' };
            yield { type: 'done', latency_ms: Math.round(performance.now() - startTime), model: '', usage: { input_tokens: 0, output_tokens: 0 }, content_blocks: [] };
            return;
        }
    }

    // ── Automatic skill routing ───────────────────────────────────────────
    // Route task to relevant skill before analysis.
    // Fires on EVERY message (not just session open).
    // Session open: clearContext() to prevent bleed from previous sessions.
    // Follow-ups: dedup against already-loaded skills.
    if (wsConfig.auto_skill_routing) {
        const isSessionOpen = !request.history?.length;

        if (isSessionOpen) {
            // Clear previous session's skills to prevent bleed
            clearContext();
        }

        yield { type: 'status', message: 'Routing to skills...' };
        try {
            const routeResults = await routeTask(request.message, { limit: 3, minConfidence: 0.5 });
            const topMatches = routeResults.filter(r => r.confidence >= 0.7);

            if (topMatches.length > 0) {
                const currentlyLoaded = new Set(getLoadedSkills().map(s => s.id));
                let newSkillsLoaded = false;

                // Cap at 3 total skills
                const toConsider = topMatches.slice(0, 3);
                for (const match of toConsider) {
                    if (currentlyLoaded.has(match.skill_id)) {
                        // Already loaded — observable status, no reload
                        yield { type: 'status', message: `Skill already loaded: ${match.skill_name}` };
                        console.log(`[AGENT] Skill already loaded, skipping: ${match.skill_id}`);
                    } else if (currentlyLoaded.size + (newSkillsLoaded ? 1 : 0) < 3) {
                        // New skill — load it if under cap
                        const loadResult = await loadSkill(match.skill_id);
                        if (loadResult?.loaded) {
                            yield { type: 'status', message: `Loaded skill: ${match.skill_name} (${(match.confidence * 100).toFixed(0)}% confidence)` };
                            console.log(`[AGENT] Auto-loaded skill: ${match.skill_id} (confidence: ${match.confidence})`);
                            currentlyLoaded.add(match.skill_id);
                            newSkillsLoaded = true;
                        }
                    }
                }

                // Rebuild system prompt only if new skills were actually loaded
                if (newSkillsLoaded) {
                    systemPrompt = await buildSystemPrompt(resolvedTenantId, engagementPath, request.systemPrompt);
                }
            } else if (routeResults.length > 0) {
                yield { type: 'status', message: `No high-confidence skill match (best: ${routeResults[0].skill_name} at ${(routeResults[0].confidence * 100).toFixed(0)}%)` };
                console.log(`[AGENT] No skill matched with ≥0.7 confidence. Best: ${routeResults[0].skill_id} at ${routeResults[0].confidence}`);
            } else {
                yield { type: 'status', message: 'No skill matched for this task' };
                console.log('[AGENT] No skill matched for this task');
            }
        } catch (err) {
            console.warn('[AGENT] Skill routing failed, continuing without:', (err as Error).message);
            yield { type: 'status', message: 'Skill routing unavailable — continuing without' };
        }
    }

    const messages: Array<Record<string, unknown>> = [];

    // ── Session start protocol — inject engagement context ────────────────
    // Per Command Center directive: context goes AFTER system prompt (CLAUDE.md)
    // but BEFORE the first user message. Injected as conversation context,
    // not baked into the system prompt.
    if (!request.history?.length && engagementPath) {
        const sessionContext = await loadSessionContext(engagementPath);
        if (sessionContext) {
            messages.push({ role: 'user', content: `Here is the current engagement context:\n\n${sessionContext}\n\nAcknowledge you have this context and wait for my task.` });
            messages.push({ role: 'assistant', content: 'Understood. I have the engagement context loaded — client details, current phase, priorities, and blockers. Ready for your task.' });
            yield { type: 'status', message: 'Session context loaded (ENGAGEMENT.md + CLIENT_CONTEXT.md)' };
        }
    }

    if (request.history) {
        for (const h of request.history) {
            messages.push({ role: h.role, content: h.content });
        }
    }

    let userContent = request.message;
    if (request.attachedFiles?.length) {
        const fileContext = request.attachedFiles.map(f =>
            `--- Attached: ${basename(f.path)} ---\n${f.content}`
        ).join('\n\n');
        userContent = `${fileContext}\n\n${request.message}`;
        yield { type: 'status', message: `Attached ${request.attachedFiles.length} file(s)` };
    }

    messages.push({ role: 'user', content: userContent });

    pipelineEvents.emit_event({ type: 'info', step: 'agent', message: 'Agent loop started' });

    const totalUsage = { input_tokens: 0, output_tokens: 0 };
    let finalModel = '';
    const contentBlocks: Array<Record<string, unknown>> = [];
    let toolResultCharsTotal = 0;  // Instrumentation: track total tool result chars
    let allAccumulatedText = '';   // Track all text output across iterations for checkpoint
    let checkpointWarningFired = false;

    // ── Agent loop ────────────────────────────────────────────────────────
    const maxIterations = wsConfig.max_iterations || DEFAULT_MAX_ITERATIONS;
    for (let iteration = 0; iteration < maxIterations; iteration++) {
        console.log(`[AGENT-DEBUG] ── iteration ${iteration} ──`);

        // ── Pre-limit checkpoint warning ──────────────────────────────────
        // Fire at maxIterations - 2 to give agent 2 iterations of buffer
        // to write a meaningful remaining-work assessment
        if (iteration === maxIterations - 2 && !checkpointWarningFired) {
            checkpointWarningFired = true;
            yield { type: 'status', message: 'Approaching iteration limit — checkpointing progress' } as AgentEvent;
            console.log(`[AGENT] Checkpoint warning at iteration ${iteration} (max: ${maxIterations})`);

            // Inject a system message telling the agent to wrap up
            messages.push({
                role: 'user',
                content: '[SYSTEM] You are approaching the iteration limit. You have 2 iterations remaining. Please summarize what you have completed so far and what work remains. Write your partial results and a clear description of remaining work in your response.',
            });
        }

        yield { type: 'status', message: iteration === 0 ? 'Thinking...' : `Processing (step ${iteration + 1})...` };

        const useThinking = request.thinking && needsThinking(request.message);
        console.log(`[AGENT-DEBUG] useThinking=${useThinking}, messages=${messages.length}`);

        // ── History windowing ────────────────────────────────────────────
        // Cap messages sent to model at last N turns (configurable).
        // Full messages array preserved for checkpoint content.
        // CRITICAL: Anthropic API requires tool_use/tool_result pairing.
        // Messages are dropped in assistant+user pairs to avoid orphaned tool_results.
        // Preserve any turn containing checkpoint references regardless of age.
        const historyWindow = wsConfig.history_window || 6;
        let windowedMessages = messages;
        if (messages.length > historyWindow) {
            // Group messages into logical pairs for safe dropping
            // Pattern: [user, assistant, user(tool_results), assistant, user(tool_results), ...]
            // We keep the LAST historyWindow messages, but ensure we never split
            // an assistant(tool_use) from its following user(tool_result)

            // Find a safe cutoff point — must not split a tool_use/tool_result pair
            let cutoff = messages.length - historyWindow;

            // Walk forward from cutoff to find a safe split point
            // Safe = the message at cutoff is NOT a user message containing tool_results
            // (because that would mean we dropped its preceding assistant with tool_use)
            while (cutoff > 0 && cutoff < messages.length) {
                const msg = messages[cutoff];
                const content = msg.content;
                // If this is a user message with tool_result content, it needs its preceding assistant
                const hasToolResult = Array.isArray(content) &&
                    (content as any[]).some((block: any) => block.type === 'tool_result');
                if (hasToolResult) {
                    cutoff--; // Include the preceding assistant message too
                } else {
                    break;
                }
            }

            // Separate preserved checkpoint turns from droppable turns
            const preserved: Array<Record<string, unknown>> = [];
            let droppedCount = 0;

            for (let i = 0; i < cutoff; i++) {
                const content = typeof messages[i].content === 'string'
                    ? messages[i].content as string
                    : JSON.stringify(messages[i].content);
                const isCheckpointRef = content.includes('[INCOMPLETE') || content.includes('/continue');

                if (isCheckpointRef) {
                    preserved.push(messages[i]);
                } else {
                    droppedCount++;
                }
            }

            const recentTurns = messages.slice(cutoff);
            windowedMessages = [...preserved, ...recentTurns];

            if (droppedCount > 0 && iteration === 1) {
                yield { type: 'status', message: `History windowed: retaining last ${historyWindow} turns (dropped ${droppedCount})` };
            }
            if (droppedCount > 0) {
                console.log(`[AGENT-DEBUG] History windowed: ${messages.length} → ${windowedMessages.length} messages (dropped ${droppedCount}, kept ${preserved.length} checkpoint refs)`);
            }
        }

        const tools = defaultRegistry.listForLLM();
        console.log(`[AGENT-DEBUG] tools: ${tools.length} available: [${tools.map((t: any) => t.name).join(', ')}]`);

        const streamRequest = {
            messages: windowedMessages as any,
            task: 'retrieval_synthesis' as const,
            tenantId: request.tenantId,
            systemPrompt,
            maxTokens: useThinking ? 16000 : 4096,
            temperature: useThinking ? 1 : 0.3,
            thinking: useThinking ? { type: 'enabled' as const, budget_tokens: 10000 } : undefined,
            tools,
        };

        const toolUseBlocks: Array<{ id: string; name: string; input: Record<string, unknown> }> = [];
        const activeBlocks = new Map<number, { type: string; id?: string; name?: string }>();
        const inputJsonBuf = new Map<number, string>();
        let accumulatedText = '';
        let accumulatedThinking = '';
        let stopReason = '';

        // ── Stream from model router ──────────────────────────────────────
        let eventCount = 0;
        try {
            console.log(`[AGENT-DEBUG] Calling routeCompletionStream (model will be selected by router)...`);
            for await (const event of routeCompletionStream(streamRequest as any)) {
                eventCount++;
                if (eventCount <= 5) console.log(`[AGENT-DEBUG] stream event #${eventCount}: ${event.type}`);
                switch (event.type) {
                    case 'message_start':
                        console.log(`[AGENT-DEBUG] model: ${event.model}`);
                        finalModel = event.model;
                        break;

                    case 'message_start_usage':
                        totalUsage.input_tokens += event.input_tokens;
                        break;

                    case 'content_block_start':
                        activeBlocks.set(event.index, event.content_block);
                        if (event.content_block.type === 'tool_use') {
                            inputJsonBuf.set(event.index, '');
                        }
                        break;

                    case 'content_block_delta':
                        if (event.delta.type === 'text_delta' && event.delta.text) {
                            accumulatedText += event.delta.text;
                            yield { type: 'text_delta', content: event.delta.text };
                        }
                        if (event.delta.type === 'thinking_delta' && event.delta.thinking) {
                            accumulatedThinking += event.delta.thinking;
                            yield { type: 'thinking', content: event.delta.thinking };
                        }
                        if (event.delta.type === 'input_json_delta' && event.delta.partial_json) {
                            const prev = inputJsonBuf.get(event.index) || '';
                            inputJsonBuf.set(event.index, prev + event.delta.partial_json);
                        }
                        break;

                    case 'content_block_stop': {
                        const block = activeBlocks.get(event.index);
                        if (block?.type === 'tool_use' && block.id && block.name) {
                            let parsedInput: Record<string, unknown> = {};
                            try {
                                parsedInput = JSON.parse(inputJsonBuf.get(event.index) || '{}');
                            } catch { /* use empty */ }
                            toolUseBlocks.push({ id: block.id, name: block.name, input: parsedInput });
                        }
                        activeBlocks.delete(event.index);
                        inputJsonBuf.delete(event.index);
                        break;
                    }

                    case 'message_delta':
                        if (event.delta.stop_reason) stopReason = event.delta.stop_reason;
                        if (event.usage) {
                            totalUsage.output_tokens += event.usage.output_tokens;
                        }
                        break;
                }
            }
        } catch (err) {
            console.error(`[AGENT-DEBUG] STREAM ERROR:`, (err as Error).message, (err as Error).stack);
            yield { type: 'error', message: `Stream error: ${(err as Error).message}` };
            return;
        }
        console.log(`[AGENT-DEBUG] stream finished, total events: ${eventCount}, stopReason: ${stopReason}`);

        // ── Plan detection ────────────────────────────────────────────────
        const planMatch = accumulatedText.match(/<plan>([\s\S]*?)<\/plan>/);
        if (planMatch) {
            try {
                const steps = JSON.parse(planMatch[1]) as Array<{ description: string; tool?: string }>;
                yield { type: 'plan', steps };
            } catch { /* malformed plan JSON — skip */ }
            accumulatedText = accumulatedText.replace(/<plan>[\s\S]*?<\/plan>\n?/, '');
        }

        // ── Track content blocks for persistence ──────────────────────────
        if (accumulatedThinking) {
            contentBlocks.push({ type: 'thinking', thinking: accumulatedThinking });
        }
        if (accumulatedText) {
            contentBlocks.push({ type: 'text', text: accumulatedText });
            allAccumulatedText += accumulatedText + '\n\n';
        }

        // ── No tool calls → final response ────────────────────────────────
        if (stopReason === 'end_turn' || toolUseBlocks.length === 0) {
            // Artifact detection — extract <!-- FILE: name.ext -->...<!-- /FILE --> blocks
            const artifactPattern = /<!-- FILE: (.+?) -->([\s\S]*?)<!-- \/FILE -->/g;
            let artifactMatch;
            let artifactIdx = 0;
            while ((artifactMatch = artifactPattern.exec(accumulatedText)) !== null) {
                const filename = artifactMatch[1].trim();
                const fileContent = artifactMatch[2].trim();
                const ext = filename.split('.').pop() || '';
                yield {
                    type: 'artifact',
                    id: `artifact-${artifactIdx++}`,
                    kind: ext,
                    filename,
                    content: fileContent,
                };
            }
            break;
        }

        // ── Build assistant message for conversation history ──────────────
        // Omit thinking blocks from history (no signature available for multi-turn)
        const assistantContent: Array<Record<string, unknown>> = [];
        if (accumulatedText) {
            assistantContent.push({ type: 'text', text: accumulatedText });
        }
        for (const tb of toolUseBlocks) {
            assistantContent.push({ type: 'tool_use', id: tb.id, name: tb.name, input: tb.input });
            contentBlocks.push({ type: 'tool_use', id: tb.id, name: tb.name, input: tb.input });
        }
        messages.push({ role: 'assistant', content: assistantContent });

        // ── Execute tools with parallel read / sequential approval ────────
        const ctx: ToolContext = { tenantId: request.tenantId, engagementPath, conversationId: '' };
        const toolResults: Array<{ type: 'tool_result'; tool_use_id: string; content: string }> = [];

        const writeToolCalls = toolUseBlocks.filter(tc => defaultRegistry.get(tc.name)?.requiresApproval);
        const readToolCalls = toolUseBlocks.filter(tc => !defaultRegistry.get(tc.name)?.requiresApproval);

        // Approval gates — must be sequential so we can yield events
        const approvedWriteTools: typeof writeToolCalls = [];
        for (const tc of writeToolCalls) {
            yield {
                type: 'approval_required',
                id: tc.id,
                tool: tc.name,
                args: tc.input,
                description: `Write to ${String(tc.input.path ?? 'file')}`,
            };

            if (request.approvalCallback) {
                const approved = await request.approvalCallback(tc.name, tc.input);
                if (!approved) {
                    yield { type: 'tool_call', id: tc.id, tool: tc.name, args: tc.input };
                    yield { type: 'tool_result', id: tc.id, tool: tc.name, output: 'User declined this action.', duration_ms: 0 };
                    toolResults.push({ type: 'tool_result', tool_use_id: tc.id, content: 'User declined this action.' });
                    contentBlocks.push({ type: 'tool_result', tool_use_id: tc.id, content: 'User declined this action.' });
                    continue;
                }
            }
            approvedWriteTools.push(tc);
        }

        // Read tools execute in parallel
        const readResultsP = Promise.all(
            readToolCalls.map(async (tc) => {
                pipelineEvents.emit_event({
                    type: 'info', step: 'tool',
                    message: `Calling ${tc.name}: ${JSON.stringify(tc.input).slice(0, 100)}`,
                });
                const start = performance.now();
                const output = await defaultRegistry.execute(tc.name, tc.input, ctx);
                return { tc, output, duration: Math.round(performance.now() - start) };
            })
        );

        // Approved write tools also execute in parallel (gate already passed)
        const writeResultsP = Promise.all(
            approvedWriteTools.map(async (tc) => {
                pipelineEvents.emit_event({
                    type: 'info', step: 'tool',
                    message: `Calling ${tc.name}: ${JSON.stringify(tc.input).slice(0, 100)}`,
                });
                const start = performance.now();
                const output = await defaultRegistry.execute(tc.name, tc.input, ctx);
                return { tc, output, duration: Math.round(performance.now() - start) };
            })
        );

        const [readResults, writeResults] = await Promise.all([readResultsP, writeResultsP]);

        // Yield events and collect results for conversation history
        for (const { tc, output, duration } of [...readResults, ...writeResults]) {
            yield { type: 'tool_call', id: tc.id, tool: tc.name, args: tc.input };
            yield {
                type: 'tool_result',
                id: tc.id,
                tool: tc.name,
                output: output.content.slice(0, 2000),
                duration_ms: duration,
            };

            pipelineEvents.emit_event({
                type: 'success', step: 'tool',
                message: `${tc.name} completed (${duration}ms)`,
            });

            // Truncate tool results in conversation history to cap token growth
            const fullContent = output.content;
            const truncatedContent = fullContent.length > TOOL_RESULT_MAX_CHARS
                ? fullContent.slice(0, TOOL_RESULT_MAX_CHARS) + `\n\n[TRUNCATED — ${fullContent.length - TOOL_RESULT_MAX_CHARS} chars omitted]`
                : fullContent;

            toolResults.push({ type: 'tool_result', tool_use_id: tc.id, content: truncatedContent });
            contentBlocks.push({ type: 'tool_result', tool_use_id: tc.id, content: output.content });
            toolResultCharsTotal += fullContent.length;
        }

        messages.push({ role: 'user', content: toolResults });
    }

    // ── Checkpoint file write (if loop exited by hitting iteration limit) ──
    let checkpointFile: string | undefined;
    const hitIterationLimit = checkpointWarningFired;

    if (hitIterationLimit && engagementPath) {
        try {
            const workingDir = resolve(engagementPath, 'working');
            await mkdir(workingDir, { recursive: true });

            const timestamp = new Date().toISOString();
            const slug = request.message.slice(0, 40).replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase();
            const filename = `checkpoint-${slug}-${Date.now()}.md`;
            const filepath = resolve(workingDir, filename);

            const checkpointContent = `[INCOMPLETE — iteration limit reached at step ${maxIterations} of estimated ${maxIterations}]
[Task: ${request.message}]
[Resume with /continue]
[Checkpoint: ${timestamp}]

--- COMPLETED SO FAR ---
${allAccumulatedText.trim() || '(no text output produced)'}

--- REMAINING ---
${allAccumulatedText.includes('remain') || allAccumulatedText.includes('still need')
                    ? '(see agent assessment above)'
                    : 'Agent did not produce a remaining-work assessment. Review completed content above and determine what additional analysis is needed.'}
`;

            await writeFile(filepath, checkpointContent, 'utf-8');
            checkpointFile = `working/${filename}`;
            console.log(`[AGENT] Checkpoint written: ${filepath}`);
            yield { type: 'status', message: `Checkpoint saved: ${checkpointFile}` } as AgentEvent;
        } catch (err) {
            console.warn(`[AGENT] Failed to write checkpoint:`, (err as Error).message);
        }
    }

    // ── Mark checkpoint complete if /continue succeeded ─────────────────
    if (resumedCheckpoint && !hitIterationLimit) {
        try {
            await markCheckpointComplete(resumedCheckpoint, allAccumulatedText);
            yield { type: 'status', message: `Checkpoint completed: ${resumedCheckpoint.filename}` } as AgentEvent;
            console.log(`[AGENT] Checkpoint marked complete: ${resumedCheckpoint.filepath}`);
        } catch (err) {
            console.warn(`[AGENT] Failed to mark checkpoint complete:`, (err as Error).message);
        }
    }

    const latencyMs = Math.round(performance.now() - startTime);

    pipelineEvents.emit_event({
        type: 'success',
        step: 'agent',
        message: `Agent completed (${latencyMs}ms, ${totalUsage.input_tokens + totalUsage.output_tokens} tokens)`,
    });

    // ── Token instrumentation ─────────────────────────────────────────────
    const contextBreakdown = {
        systemPromptChars: systemPrompt.length,
        toolResultCharsTotal,
        messagesCount: messages.length,
        estimatedContextChars: systemPrompt.length + JSON.stringify(messages).length,
    };
    console.log(`[TOKENS] Context breakdown: systemPrompt=${contextBreakdown.systemPromptChars} chars, toolResults=${toolResultCharsTotal} chars (raw), messages=${messages.length} turns, estimatedTotal=${contextBreakdown.estimatedContextChars} chars`);
    console.log(`[TOKENS] API usage: input=${totalUsage.input_tokens}, output=${totalUsage.output_tokens}, total=${totalUsage.input_tokens + totalUsage.output_tokens}`);

    yield {
        type: 'done',
        latency_ms: latencyMs,
        model: finalModel,
        usage: totalUsage,
        content_blocks: contentBlocks,
        context_breakdown: contextBreakdown,
        ...(hitIterationLimit ? { incomplete: true, checkpointFile } : {}),
    };
}
