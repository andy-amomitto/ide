/**
 * Export Package — Produces a ZIP of all session outputs organized by category
 *
 * Categories:
 *   /policies/    ← .md files with "policy" in name
 *   /evidence/    ← checklists, trackers
 *   /reports/     ← gap analysis, audit prep
 *   /other/       ← everything else
 *   /session-log.md ← conversation history summary
 */

import archiver from 'archiver';
import { readFileSync, existsSync } from 'fs';
import { listOutputs, type WorkspaceOutput } from '../db/outputs.js';
import { getHistory } from '../db/conversations.js';

/**
 * Categorize a file into the appropriate export directory.
 */
function categorize(filename: string): string {
    const lower = filename.toLowerCase();
    if (lower.includes('policy') || lower.includes('procedure'))
        return 'policies';
    if (lower.includes('checklist') || lower.includes('tracker') || lower.includes('evidence'))
        return 'evidence';
    if (lower.includes('report') || lower.includes('analysis') || lower.includes('assessment') || lower.includes('summary'))
        return 'reports';
    return 'other';
}

/**
 * Generate a session log from conversation history.
 */
async function generateSessionLog(tenantId: string): Promise<string> {
    const messages = await getHistory(tenantId, 200);

    const lines: string[] = [
        '# Session Log',
        '',
        `**Tenant:** ${tenantId}`,
        `**Generated:** ${new Date().toISOString()}`,
        `**Messages:** ${messages.length}`,
        '',
        '---',
        '',
    ];

    // Collect skills used across all messages
    const allSkills = new Set<string>();
    for (const msg of messages) {
        if (msg.skills_active) {
            const skills = typeof msg.skills_active === 'string'
                ? JSON.parse(msg.skills_active)
                : msg.skills_active;
            if (Array.isArray(skills)) skills.forEach((s: string) => allSkills.add(s));
        }
    }

    if (allSkills.size > 0) {
        lines.push(`**Skills Used:** ${Array.from(allSkills).join(', ')}`, '');
    }

    lines.push('## Conversation', '');

    for (const msg of messages) {
        const time = new Date(msg.created_at).toLocaleTimeString('en-US', { hour12: false });
        const role = msg.role === 'user' ? '👤 User' : '🤖 Assistant';
        const content = msg.content.slice(0, 500) + (msg.content.length > 500 ? '...' : '');

        lines.push(`### [${time}] ${role}`, '');
        lines.push(content, '');
    }

    return lines.join('\n');
}

/**
 * Build an export ZIP as a Buffer.
 */
export async function buildExportPackage(tenantId: string): Promise<Buffer> {
    const outputs = await listOutputs(tenantId);

    return new Promise<Buffer>((resolve, reject) => {
        const archive = archiver('zip', { zlib: { level: 9 } });
        const chunks: Buffer[] = [];

        archive.on('data', (chunk: Buffer) => chunks.push(chunk));
        archive.on('end', () => resolve(Buffer.concat(chunks)));
        archive.on('error', reject);

        // Add output files, categorized
        for (const output of outputs) {
            const category = categorize(output.filename);
            try {
                if (existsSync(output.file_path)) {
                    const content = readFileSync(output.file_path);
                    archive.append(content, { name: `${category}/${output.filename}` });
                }
            } catch {
                // File might not exist on disk — skip silently
            }
        }

        // Generate and add session log
        generateSessionLog(tenantId).then(sessionLog => {
            archive.append(sessionLog, { name: 'session-log.md' });
            archive.finalize();
        }).catch(() => {
            archive.finalize();
        });
    });
}
