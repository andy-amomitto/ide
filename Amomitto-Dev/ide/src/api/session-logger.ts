/**
 * Session Logger — Structured session logging and cost ledger
 * 
 * Writes:
 * 1. A session JSON to {engagementPath}/working/session-logs/session-{timestamp}.json
 * 2. A one-line summary appended to {engagementPath}/COST_LEDGER.md
 * 
 * Lifecycle:
 * - Created at start of runClaudeAgent()
 * - recordToolCall() called for each tool_use event
 * - recordSkill() called when skills are detected in init
 * - finalize() called when result/done event arrives
 */

import { mkdirSync, appendFileSync, writeFileSync, existsSync, readFileSync } from 'fs';
import { join } from 'path';

export interface SessionLogEntry {
    session_id: string;
    timestamp_start: string;
    timestamp_end: string;
    task_summary: string;
    engagement_id: string;
    skills_auto_loaded: Array<{ skill_id: string; confidence: number }>;
    skills_manually_loaded: string[];
    iterations: number;
    max_iterations: number;
    completed: boolean;
    interrupted: boolean;
    checkpoint_written: boolean;
    tokens: {
        input: number;
        output: number;
        total: number;
    };
    cost_usd: number;
    duration_ms: number;
    num_turns: number;
}

export interface SessionLogger {
    /** Record a tool call (increments iteration count) */
    recordToolCall(tool: string, args: Record<string, unknown>): void;
    /** Record a skill loaded during init */
    recordSkill(skillId: string, confidence?: number): void;
    /** Record model info from init */
    recordModel(model: string): void;
    /** Finalize the session — write JSON + cost ledger. Call once on done/result. */
    finalize(params: {
        session_id: string;
        cost_usd: number;
        duration_ms: number;
        num_turns: number;
        input_tokens: number;
        output_tokens: number;
        completed: boolean;
        interrupted?: boolean;
    }): void;
}

/**
 * Create a session logger for an agent session.
 * 
 * @param engagementPath - Root of the engagement directory
 * @param userMessage - The original user message (first 100 chars used as task_summary)
 * @param maxIterations - Max iterations configured for this session
 */
export function createSessionLogger(
    engagementPath: string,
    userMessage: string,
    maxIterations: number = 20,
): SessionLogger {
    const logsDir = join(engagementPath, 'working', 'session-logs');
    const costLedgerPath = join(engagementPath, 'COST_LEDGER.md');
    const timestampStart = new Date().toISOString();
    const isoForFile = timestampStart.replace(/[:.]/g, '-');

    // Ensure directory exists
    if (!existsSync(logsDir)) {
        mkdirSync(logsDir, { recursive: true });
    }

    // Extract engagement_id from path (last directory name)
    const engagementId = engagementPath.split('/').filter(Boolean).pop() || 'unknown';

    let iterationCount = 0;
    let model = '';
    const skills: Array<{ skill_id: string; confidence: number }> = [];

    function recordToolCall(_tool: string, _args: Record<string, unknown>): void {
        iterationCount++;
    }

    function recordSkill(skillId: string, confidence: number = 0): void {
        skills.push({ skill_id: skillId, confidence });
    }

    function recordModel(modelName: string): void {
        model = modelName;
    }

    function finalize(params: {
        session_id: string;
        cost_usd: number;
        duration_ms: number;
        num_turns: number;
        input_tokens: number;
        output_tokens: number;
        completed: boolean;
        interrupted?: boolean;
    }): void {
        const timestampEnd = new Date().toISOString();

        // ── 1. Write session JSON ────────────────────────────────────────
        const sessionLog: SessionLogEntry = {
            session_id: params.session_id,
            timestamp_start: timestampStart,
            timestamp_end: timestampEnd,
            task_summary: userMessage.slice(0, 100),
            engagement_id: engagementId,
            skills_auto_loaded: skills,
            skills_manually_loaded: [],
            iterations: iterationCount,
            max_iterations: maxIterations,
            completed: params.completed,
            interrupted: params.interrupted || false,
            checkpoint_written: false,
            tokens: {
                input: params.input_tokens,
                output: params.output_tokens,
                total: params.input_tokens + params.output_tokens,
            },
            cost_usd: params.cost_usd,
            duration_ms: params.duration_ms,
            num_turns: params.num_turns,
        };

        const sessionLogPath = join(logsDir, `session-${isoForFile}.json`);
        writeFileSync(sessionLogPath, JSON.stringify(sessionLog, null, 2) + '\n');

        // ── 2. Append to cost ledger ─────────────────────────────────────
        ensureCostLedger(costLedgerPath);

        const dateStr = new Date().toISOString().slice(0, 16).replace('T', ' ');
        const taskLabel = userMessage.slice(0, 40).replace(/\|/g, '—').replace(/\n/g, ' ');
        const tokenStr = formatNumber(params.input_tokens + params.output_tokens);
        const costStr = `$${params.cost_usd.toFixed(2)}`;
        const ledgerLine = `| ${dateStr} | ${taskLabel} | ${iterationCount} iter | ${tokenStr} tok | ${costStr} |\n`;

        appendFileSync(costLedgerPath, ledgerLine);
    }

    return { recordToolCall, recordSkill, recordModel, finalize };
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function ensureCostLedger(path: string): void {
    if (!existsSync(path)) {
        const header = `# Cost Ledger\n\nAgent session costs for this engagement.\n\n| Timestamp | Task | Iterations | Tokens | Cost |\n|-----------|------|------------|--------|------|\n`;
        writeFileSync(path, header);
    }
}

function formatNumber(n: number): string {
    if (n < 1000) return `${n}`;
    return `${(n / 1000).toFixed(1)}k`.replace('.0k', 'k');
}
