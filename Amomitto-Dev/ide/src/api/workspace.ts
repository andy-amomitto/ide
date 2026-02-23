/**
 * Workspace — CLIENT_CONTEXT.md auto-generation from engagement folder scan
 *
 * Scans the engagement folder for evidence files, then calls Claude
 * to synthesize a CLIENT_CONTEXT.md covering compliance posture.
 */

import { readdirSync, readFileSync, writeFileSync, existsSync, statSync } from 'fs';
import { join, basename } from 'path';
import { routeCompletion } from '../router/model-router.js';

interface GenerateContextRequest {
    tenant_id: string;
    engagement_path: string;
}

interface GenerateContextResponse {
    status: 'generated' | 'exists' | 'error';
    path: string;
    files_scanned: number;
    stale: boolean;
    error?: string;
}

// Max content per file to avoid token blowout
const MAX_FILE_CHARS = 3000;
const MAX_TOTAL_CHARS = 40000;

/**
 * Scan engagement folder and collect summaries of key files.
 */
function scanEngagementFiles(engagementPath: string): Array<{ path: string; name: string; content: string }> {
    const files: Array<{ path: string; name: string; content: string }> = [];

    // Priority scan paths
    const scanPaths = [
        { dir: engagementPath, pattern: /\.md$/i, label: 'root' },
        { dir: join(engagementPath, 'current-state', 'policies'), pattern: /\.(md|docx|pdf)$/i, label: 'policies' },
        { dir: join(engagementPath, 'current-state', 'prior-audits'), pattern: /\.(md|pdf|docx)$/i, label: 'prior-audits' },
        { dir: join(engagementPath, 'deliverables'), pattern: /\.(md)$/i, label: 'deliverables' },
        { dir: join(engagementPath, 'current-state'), pattern: /\.(md|yaml|yml)$/i, label: 'current-state' },
    ];

    let totalChars = 0;

    for (const { dir, pattern, label } of scanPaths) {
        if (!existsSync(dir)) continue;

        try {
            const entries = readdirSync(dir).filter(e => !e.startsWith('.') && pattern.test(e));
            for (const entry of entries) {
                if (totalChars >= MAX_TOTAL_CHARS) break;
                const filePath = join(dir, entry);
                try {
                    const stat = statSync(filePath);
                    if (!stat.isFile()) continue;

                    // Only read text files we can parse
                    const ext = entry.split('.').pop()?.toLowerCase();
                    if (!ext || !['md', 'txt', 'yaml', 'yml'].includes(ext)) {
                        // Non-text: just record existence
                        files.push({
                            path: filePath,
                            name: `[${label}] ${entry}`,
                            content: `(${ext?.toUpperCase()} file, ${(stat.size / 1024).toFixed(0)} KB — content not parsed)`,
                        });
                        continue;
                    }

                    let content = readFileSync(filePath, 'utf-8');
                    if (content.length > MAX_FILE_CHARS) {
                        content = content.slice(0, MAX_FILE_CHARS) + `\n... (truncated, ${content.length} total chars)`;
                    }
                    totalChars += content.length;
                    files.push({
                        path: filePath,
                        name: `[${label}] ${entry}`,
                        content,
                    });
                } catch { /* skip unreadable */ }
            }
        } catch { /* skip inaccessible dir */ }
    }

    return files;
}

/**
 * Generate CLIENT_CONTEXT.md for an engagement folder.
 */
export async function generateContext(req: GenerateContextRequest): Promise<GenerateContextResponse> {
    const { engagement_path } = req;

    if (!existsSync(engagement_path)) {
        return { status: 'error', path: '', files_scanned: 0, stale: false, error: 'Engagement path does not exist' };
    }

    const contextPath = join(engagement_path, 'CLIENT_CONTEXT.md');

    // Check if exists and is recent (< 30 days)
    if (existsSync(contextPath)) {
        const stat = statSync(contextPath);
        const ageMs = Date.now() - stat.mtimeMs;
        const ageDays = ageMs / (1000 * 60 * 60 * 24);
        if (ageDays < 30) {
            return {
                status: 'exists',
                path: contextPath,
                files_scanned: 0,
                stale: false,
            };
        }
        // Exists but stale — regenerate
    }

    // Scan files
    const scannedFiles = scanEngagementFiles(engagement_path);

    if (scannedFiles.length === 0) {
        return { status: 'error', path: '', files_scanned: 0, stale: false, error: 'No files found in engagement folder' };
    }

    // Build prompt
    const fileList = scannedFiles.map(f => `### ${f.name}\n\`\`\`\n${f.content}\n\`\`\``).join('\n\n');

    const systemPrompt = `You are building a CLIENT_CONTEXT.md for a GRC engagement.
Based on the following files found in the engagement folder, generate a comprehensive CLIENT_CONTEXT.md.

Cover the following sections (only include what's evidenced in the files):
- Client name and industry
- Active framework(s) and phase
- Current compliance posture
- Key systems and infrastructure in scope
- Existing policies and their status
- Prior audit findings if available
- Current engagement objectives
- Key contacts and stakeholders if mentioned

Be factual and concise. Only include what's evidenced in the files.
Format as clean markdown with headers. Do not add speculative content.`;

    const userPrompt = `Generate CLIENT_CONTEXT.md from these ${scannedFiles.length} files:\n\n${fileList}`;

    try {
        const response = await routeCompletion({
            messages: [
                { role: 'user', content: userPrompt },
            ],
            systemPrompt,
            maxTokens: 4096,
            temperature: 0.3,
        });

        // Write to file
        writeFileSync(contextPath, response.content, 'utf-8');

        return {
            status: 'generated',
            path: contextPath,
            files_scanned: scannedFiles.length,
            stale: false,
        };
    } catch (err) {
        return {
            status: 'error',
            path: '',
            files_scanned: scannedFiles.length,
            stale: false,
            error: err instanceof Error ? err.message : 'Generation failed',
        };
    }
}
