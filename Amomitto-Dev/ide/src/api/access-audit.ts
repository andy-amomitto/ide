/**
 * Access Audit — File access logging for security observability
 * 
 * IMPORTANT: This is a DETECTION layer, not a prevention mechanism.
 * Out-of-bounds access is prevented by buildAllowedTools() in claude-interface.ts
 * which scopes Read/Grep/Glob/Write/Edit to the engagement directory.
 * 
 * This audit log provides:
 * - A record of every file the agent accessed during a session
 * - Out-of-bounds detection with warnings surfaced to the UI
 * - A persistent security-flags.log for review
 */

import { mkdirSync, appendFileSync, existsSync } from 'fs';
import { join, resolve } from 'path';

// Tools that access files — these are the ones we audit
const FILE_ACCESS_TOOLS = new Set([
    'Read', 'Grep', 'Glob', 'Write', 'Edit', 'MultiEdit',
    'NotebookRead', 'NotebookEdit',
]);

// Known arg keys that contain file paths per tool
const PATH_ARG_KEYS: Record<string, string[]> = {
    Read: ['file_path'],
    Write: ['file_path'],
    Edit: ['file_path'],
    MultiEdit: ['file_path'],
    Grep: ['path'],
    Glob: ['path', 'pattern'],
    NotebookRead: ['notebook_path'],
    NotebookEdit: ['notebook_path'],
};

export interface AccessEntry {
    timestamp: string;
    tool: string;
    path: string;
    status: 'OK' | 'OUT-OF-BOUNDS';
}

export interface AccessAuditor {
    /** Log a file access from a tool_use event. Returns true if out-of-bounds. */
    logAccess(tool: string, args: Record<string, unknown>): boolean;
    /** Get all out-of-bounds entries for the current session */
    getWarnings(): AccessEntry[];
    /** Flush and close (no-op for append-mode, but signals intent) */
    close(): void;
}

/**
 * Create an access auditor for a session.
 * Auto-creates the session-logs directory if needed.
 */
export function createAccessAuditor(engagementPath: string): AccessAuditor {
    const logsDir = join(engagementPath, 'working', 'session-logs');
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const auditLogPath = join(logsDir, `access-audit-${timestamp}.log`);
    const securityFlagsPath = join(logsDir, 'security-flags.log');

    // Ensure directory exists
    if (!existsSync(logsDir)) {
        mkdirSync(logsDir, { recursive: true });
    }

    const resolvedEngagementPath = resolve(engagementPath);
    const warnings: AccessEntry[] = [];

    function logAccess(tool: string, args: Record<string, unknown>): boolean {
        if (!FILE_ACCESS_TOOLS.has(tool)) return false;

        // Extract file path(s) from tool args
        const pathKeys = PATH_ARG_KEYS[tool] || ['file_path', 'path'];
        const paths: string[] = [];
        for (const key of pathKeys) {
            const val = args[key];
            if (typeof val === 'string' && val.length > 0) {
                paths.push(val);
            }
        }

        // If no paths extracted, log the tool call with 'unknown' path
        if (paths.length === 0) {
            const entry = formatEntry(tool, '<no-path-arg>', 'OK');
            appendFileSync(auditLogPath, entry + '\n');
            return false;
        }

        let anyOutOfBounds = false;

        for (const filePath of paths) {
            const resolvedPath = resolve(filePath);
            const inBounds = resolvedPath.startsWith(resolvedEngagementPath);
            const status = inBounds ? 'OK' : 'OUT-OF-BOUNDS';

            // Relativize path for display (strip engagement path prefix for OK entries)
            const displayPath = inBounds
                ? filePath
                : filePath;

            const entry: AccessEntry = {
                timestamp: new Date().toISOString(),
                tool,
                path: displayPath,
                status,
            };

            // Write to audit log
            appendFileSync(auditLogPath, formatEntry(tool, displayPath, status) + '\n');

            if (!inBounds) {
                anyOutOfBounds = true;
                warnings.push(entry);

                // Append to persistent security-flags.log
                const flagLine = `[${entry.timestamp}] ${tool.padEnd(8)} ${displayPath}  ⚠️ OUT-OF-BOUNDS\n`;
                appendFileSync(securityFlagsPath, flagLine);
            }
        }

        return anyOutOfBounds;
    }

    function getWarnings(): AccessEntry[] {
        return [...warnings];
    }

    function close(): void {
        // Append session summary to audit log
        if (warnings.length > 0) {
            appendFileSync(auditLogPath,
                `\n--- SESSION SUMMARY ---\n` +
                `Out-of-bounds accesses: ${warnings.length}\n` +
                warnings.map(w => `  ${w.tool} ${w.path}`).join('\n') + '\n'
            );
        }
    }

    return { logAccess, getWarnings, close };
}

function formatEntry(tool: string, path: string, status: string): string {
    const ts = new Date().toISOString();
    const flag = status === 'OK' ? 'OK' : '⚠️ OUT-OF-BOUNDS';
    return `[${ts}] ${tool.padEnd(8)} ${path}  ${flag}`;
}
