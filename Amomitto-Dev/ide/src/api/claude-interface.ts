/**
 * Claude Code Interface for IDE
 * 
 * Thin wrapper around @anthropic-ai/claude-agent-sdk that yields
 * SSE-compatible events for the IDE's /chat/stream endpoint.
 * 
 * Replaces agent.ts custom loop. The SDK handles:
 * - CLAUDE.md auto-loading from cwd
 * - Skill loading via .claude/skills/ (symlinked from toolkit)
 * - Multi-turn agent loop with tool use
 * - Context management and compaction
 * - Session persistence and resumption
 * 
 * Tool permission model: locked by Command Center 2026-03-02
 */

import { query } from '@anthropic-ai/claude-agent-sdk';
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { createAccessAuditor, type AccessAuditor } from './access-audit.js';
import { createSessionLogger, type SessionLogger } from './session-logger.js';

// Bundled context for mapSdkMessage — avoids growing parameter list
interface SessionContext {
    auditor: AccessAuditor;
    logger: SessionLogger;
}

// ── Approved Tool Permission List ────────────────────────────────────────────
// NOTE: allowedTools = auto-approve (skip permission prompts)
//       disallowedTools = hard deny (tool is unavailable)
//
// SECURITY: Read, Grep, Glob are scoped to the engagement directory.
// This is a client data isolation requirement — the agent must never
// access files outside the active engagement.

function buildAllowedTools(engagementPath: string): string[] {
    return [
        // Read-only (scoped to engagement directory)
        `Read(${engagementPath}/*)`,
        `Grep(${engagementPath}/*)`,
        `Glob(${engagementPath}/*)`,
        'LS',
        // Write (scoped to approved output directories)
        `Write(${engagementPath}/working/*)`,
        `Write(${engagementPath}/staging/*)`,
        `Write(${engagementPath}/deliverables/*)`,
        `Write(${engagementPath}/evidence/*)`,
        // Edit (scoped to draft directories only)
        `Edit(${engagementPath}/working/*)`,
        `Edit(${engagementPath}/staging/*)`,
        `MultiEdit(${engagementPath}/working/*)`,
        `MultiEdit(${engagementPath}/staging/*)`,
    ];
}

const DISALLOWED_TOOLS = [
    'Bash', 'WebFetch', 'WebSearch', 'TodoWrite',
];

// ── SSE Event Types ──────────────────────────────────────────────────────────
// These match the existing AgentEvent types consumed by the IDE frontend.

export type ClaudeEvent =
    | { type: 'status'; message: string }
    | { type: 'text_delta'; content: string }
    | { type: 'tool_call'; tool: string; args?: Record<string, unknown> }
    | { type: 'warning'; message: string }
    | { type: 'done'; session_id: string; cost_usd: number; duration_ms: number; num_turns: number; model: string; usage: { input_tokens: number; output_tokens: number }; incomplete: boolean }
    | { type: 'error'; message: string };

// ── Interface Options ────────────────────────────────────────────────────────

export interface ClaudeInterfaceOptions {
    message: string;
    engagementPath: string;
    sessionId?: string;         // Resume from previous session
    continueSession?: boolean;  // Maps to --continue flag
    maxTurns?: number;
    model?: string;
}

// ── Main Entry Point ─────────────────────────────────────────────────────────

/**
 * Execute a task using the Claude Agent SDK.
 * 
 * Yields ClaudeEvent objects that map directly to the IDE's SSE format.
 * The SDK handles all agentic capabilities natively — no custom loop needed.
 */
export async function* runClaudeAgent(opts: ClaudeInterfaceOptions): AsyncGenerator<ClaudeEvent> {
    const {
        message,
        engagementPath,
        sessionId,
        continueSession,
        maxTurns,
        model,
    } = opts;

    let turnCount = 0;
    const auditor = createAccessAuditor(engagementPath);
    const logger = createSessionLogger(engagementPath, message, maxTurns || 20);
    const ctx: SessionContext = { auditor, logger };

    try {
        const sdkQuery = query({
            prompt: message,
            options: {
                cwd: engagementPath,
                allowedTools: buildAllowedTools(engagementPath),
                disallowedTools: DISALLOWED_TOOLS,
                permissionMode: 'acceptEdits',
                settingSources: ['project'],  // Load CLAUDE.md + .claude/skills
                model: model || undefined,
                maxTurns: maxTurns || undefined,
                // Session resumption:
                // - resume: specific session by ID (when client provides session_id)
                // - continue: most recent session in cwd (when /continue without session_id)
                ...(sessionId ? { resume: sessionId } : {}),
                ...(continueSession && !sessionId ? { continue: true } : {}),
            },
        });

        for await (const msg of sdkQuery) {
            // Map SDK message types to IDE SSE events
            const events = mapSdkMessage(msg, turnCount, ctx);
            for (const event of events) {
                yield event;
                // Track turn count from assistant messages
                if (event.type === 'status' && event.message.startsWith('Processing')) {
                    turnCount++;
                }
            }
        }
    } catch (err) {
        yield { type: 'error', message: (err as Error).message };
    } finally {
        auditor.close();
    }
}

// ── SDK Message → SSE Event Mapper ───────────────────────────────────────────

function mapSdkMessage(msg: SDKMessage, turnCount: number, ctx: SessionContext): ClaudeEvent[] {
    const { auditor, logger } = ctx;
    const events: ClaudeEvent[] = [];

    switch (msg.type) {
        case 'system': {
            const sys = msg as any;
            if (sys.subtype === 'init') {
                // Session initialization — report workspace, model, skills
                events.push({ type: 'status', message: `Workspace: ${sys.cwd}` });
                if (sys.model) {
                    events.push({ type: 'status', message: `Model: ${sys.model}` });
                    logger.recordModel(sys.model);
                }
                // Report loaded skills
                if (sys.skills && sys.skills.length > 0) {
                    for (const skill of sys.skills) {
                        events.push({ type: 'status', message: `Loaded skill: ${skill}` });
                        logger.recordSkill(skill);
                    }
                }
            } else if (sys.subtype === 'status') {
                if (sys.status === 'compacting') {
                    events.push({ type: 'status', message: 'Compacting context...' });
                }
            }
            break;
        }

        case 'assistant': {
            const assistant = msg as any;
            const betaMsg = assistant.message;
            if (betaMsg && betaMsg.content) {
                for (const block of betaMsg.content) {
                    if (block.type === 'text') {
                        events.push({ type: 'text_delta', content: block.text });
                    } else if (block.type === 'tool_use') {
                        const args = (block.input as Record<string, unknown>) || {};

                        // Audit file access (detection only — prevention is in buildAllowedTools)
                        const outOfBounds = auditor.logAccess(block.name, args);
                        if (outOfBounds) {
                            events.push({
                                type: 'warning',
                                message: 'Agent accessed file outside engagement directory',
                            });
                        }

                        // Session logging
                        logger.recordToolCall(block.name, args);

                        events.push({
                            type: 'tool_call',
                            tool: block.name,
                            args,
                        });
                        events.push({
                            type: 'status',
                            message: `Processing (step ${turnCount + 1})...`,
                        });
                    }
                }
            }
            break;
        }

        case 'result': {
            const result = msg as any;
            const doneEvent = {
                type: 'done' as const,
                session_id: result.session_id || '',
                cost_usd: result.total_cost_usd || 0,
                duration_ms: result.duration_ms || 0,
                num_turns: result.num_turns || 0,
                model: '', // model is reported in init, not result
                usage: {
                    input_tokens: result.usage?.input_tokens || 0,
                    output_tokens: result.usage?.output_tokens || 0,
                },
                incomplete: result.subtype !== 'success',
            };

            // Finalize session log + cost ledger
            logger.finalize({
                session_id: doneEvent.session_id,
                cost_usd: doneEvent.cost_usd,
                duration_ms: doneEvent.duration_ms,
                num_turns: doneEvent.num_turns,
                input_tokens: doneEvent.usage.input_tokens,
                output_tokens: doneEvent.usage.output_tokens,
                completed: !doneEvent.incomplete,
            });

            events.push(doneEvent);
            break;
        }

        case 'tool_progress': {
            const progress = msg as any;
            events.push({
                type: 'status',
                message: `${progress.tool_name} (${Math.round(progress.elapsed_time_seconds)}s)...`,
            });
            break;
        }

        case 'tool_use_summary': {
            // Optional: could map to status but keeping interface thin
            break;
        }

        default:
            // Ignore: user, user_replay, stream_event, hook_*, compact_boundary, etc.
            break;
    }

    return events;
}
