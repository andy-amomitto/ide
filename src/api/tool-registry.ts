/**
 * Tool Registry — Pluggable tool system for the agent loop
 *
 * Register tools at startup; the agent discovers them at runtime
 * via listForLLM() (definitions) and execute() (dispatch).
 */

import { readFile, readdir, stat, writeFile as fsWriteFile, mkdir } from 'fs/promises';
import { join } from 'path';
import { getEmbeddingProvider } from '../ingestion/embedder.js';
import { queryTenant } from '../db/tenant.js';

// ─── Interfaces ─────────────────────────────────────────────────────────────

export interface ToolContext {
    tenantId: string;
    engagementPath: string;
    conversationId: string;
}

export interface ToolOutput {
    content: string;
    metadata?: Record<string, unknown>;
}

export interface AgentTool {
    name: string;
    description: string;
    input_schema: Record<string, unknown>;
    capability: 'read' | 'write' | 'search' | 'analyze' | 'integrate';
    requiresApproval: boolean;
    execute(args: Record<string, unknown>, ctx: ToolContext): Promise<ToolOutput>;
}

// ─── Registry ───────────────────────────────────────────────────────────────

export class ToolRegistry {
    private tools = new Map<string, AgentTool>();

    register(tool: AgentTool): void {
        this.tools.set(tool.name, tool);
    }

    unregister(name: string): boolean {
        return this.tools.delete(name);
    }

    get(name: string): AgentTool | undefined {
        return this.tools.get(name);
    }

    list(): AgentTool[] {
        return [...this.tools.values()];
    }

    /** Tool definitions shaped for the Anthropic tools array. */
    listForLLM(): Array<{ name: string; description: string; input_schema: Record<string, unknown> }> {
        return this.list().map(t => ({
            name: t.name,
            description: t.description,
            input_schema: t.input_schema,
        }));
    }

    /** Tools that mutate state and need user approval before running. */
    getWriteTools(): AgentTool[] {
        return this.list().filter(t => t.requiresApproval);
    }

    getByCapability(cap: AgentTool['capability']): AgentTool[] {
        return this.list().filter(t => t.capability === cap);
    }

    async execute(name: string, args: Record<string, unknown>, ctx: ToolContext): Promise<ToolOutput> {
        const tool = this.tools.get(name);
        if (!tool) throw new Error(`Unknown tool: ${name}`);
        return tool.execute(args, ctx);
    }
}

// ─── Default Tool Implementations ───────────────────────────────────────────

const readFileTool: AgentTool = {
    name: 'read_file',
    description:
        'Read the contents of a file from the client engagement workspace. Use this when you need to examine a specific document, policy, config, or data file.',
    input_schema: {
        type: 'object' as const,
        properties: {
            path: {
                type: 'string',
                description: 'Relative path within the engagement directory (e.g., "current-state/policies/access-control.md")',
            },
        },
        required: ['path'],
    },
    capability: 'read',
    requiresApproval: false,

    async execute(args, ctx) {
        const fullPath = join(ctx.engagementPath, (args as { path: string }).path);
        try {
            const content = await readFile(fullPath, 'utf-8');
            const truncated =
                content.length > 12_000
                    ? content.slice(0, 12_000) + '\n\n... [truncated, file is ' + content.length + ' chars]'
                    : content;
            return { content: truncated, metadata: { path: fullPath, chars: content.length } };
        } catch (err) {
            return { content: `Error reading file: ${(err as Error).message}` };
        }
    },
};

const listDirectoryTool: AgentTool = {
    name: 'list_directory',
    description:
        'List files and subdirectories in a directory within the engagement workspace. Use this to explore the file structure and find relevant documents.',
    input_schema: {
        type: 'object' as const,
        properties: {
            path: {
                type: 'string',
                description: 'Relative directory path (e.g., "current-state/policies"). Use "" or "." for the root.',
            },
        },
        required: ['path'],
    },
    capability: 'read',
    requiresApproval: false,

    async execute(args, ctx) {
        const dirPath = join(ctx.engagementPath, (args as { path: string }).path || '.');
        try {
            const entries = await readdir(dirPath, { withFileTypes: true });
            const lines: string[] = [];
            for (const entry of entries.slice(0, 50)) {
                // Skip VCS and OS noise, but keep dotfiles like .env, .amomitto, etc.
                if (entry.name === '.git' || entry.name === '.DS_Store') continue;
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
            const content = lines.length > 0 ? lines.join('\n') : '(empty directory)';
            return { content, metadata: { path: dirPath, entryCount: lines.length } };
        } catch (err) {
            return { content: `Error listing directory: ${(err as Error).message}` };
        }
    },
};

const searchKnowledgeTool: AgentTool = {
    name: 'search_knowledge',
    description:
        'Search the knowledge base using semantic similarity. Use this when you need to find relevant compliance frameworks, standards, methodology, or previously ingested documents.',
    input_schema: {
        type: 'object' as const,
        properties: {
            query: { type: 'string', description: 'Natural language search query' },
            max_results: { type: 'number', description: 'Maximum results to return (default 5)' },
        },
        required: ['query'],
    },
    capability: 'search',
    requiresApproval: false,

    async execute(args, ctx) {
        const { query, max_results } = args as { query: string; max_results?: number };
        try {
            const embedder = getEmbeddingProvider();
            const [queryVector] = await embedder.embed([query]);
            const results = await queryTenant(ctx.tenantId, 'methodology', queryVector, {
                limit: max_results || 5,
                scoreThreshold: 0.3,
            });

            if (results.length === 0) {
                return { content: 'No relevant results found in the knowledge base.' };
            }

            const content = results
                .map((r, i) => {
                    const payload = r.payload as Record<string, unknown>;
                    return `[${i + 1}] ${payload.source_doc || 'unknown'} (score: ${(r.score as number).toFixed(2)})\n${((payload.chunk_text as string) || '').slice(0, 500)}`;
                })
                .join('\n\n---\n\n');

            return { content, metadata: { resultCount: results.length } };
        } catch (err) {
            return { content: `Search error: ${(err as Error).message}` };
        }
    },
};

const writeFileTool: AgentTool = {
    name: 'write_file',
    description:
        `Write content to a file in the engagement workspace. Use this to create policies, reports, assessments, or any other document.

Save files to the CORRECT subfolder based on document type:
- deliverables/  — Final policies, audit reports, formal assessments
- working/       — Drafts, scratch files, analysis CSVs, interim work
- evidence/      — Audit evidence, test results, control artifacts
- contracts/     — Contracts, DPAs, MSAs, agreements
- current-state/ — Current policies, architecture docs
- staging/       — Vendor assessments, access reviews
- investigations/ — Incident notes, root cause analysis`,
    input_schema: {
        type: 'object' as const,
        properties: {
            path: {
                type: 'string',
                description: 'Relative path within the engagement directory. Must start with the correct subfolder (e.g., "deliverables/access-control-policy.md", "working/gap-analysis.csv", "evidence/penetration-test-2026.pdf")',
            },
            content: { type: 'string', description: 'Full content to write to the file' },
        },
        required: ['path', 'content'],
    },
    capability: 'write',
    requiresApproval: true,

    async execute(args, ctx) {
        const { path: filePath, content } = args as { path: string; content: string };
        const fullPath = join(ctx.engagementPath, filePath);
        try {
            await mkdir(join(fullPath, '..'), { recursive: true });
            await fsWriteFile(fullPath, content, 'utf-8');
            return {
                content: `✓ File written: ${filePath} (${content.length} chars)`,
                metadata: { path: fullPath, chars: content.length },
            };
        } catch (err) {
            return { content: `Error writing file: ${(err as Error).message}` };
        }
    },
};

const runAnalysisTool: AgentTool = {
    name: 'run_analysis',
    description:
        '[Stub] Run a data analysis script. This tool is not yet implemented — inform the user that analysis capabilities are coming soon.',
    input_schema: {
        type: 'object' as const,
        properties: {
            description: { type: 'string', description: 'What analysis to run' },
        },
        required: ['description'],
    },
    capability: 'analyze',
    requiresApproval: false,

    async execute() {
        return {
            content:
                'Analysis tool is not yet implemented. This capability is coming in a future update. Please describe what analysis you need and I can help manually.',
        };
    },
};

// ─── Singleton ──────────────────────────────────────────────────────────────

export const defaultRegistry = new ToolRegistry();
defaultRegistry.register(readFileTool);
defaultRegistry.register(listDirectoryTool);
defaultRegistry.register(searchKnowledgeTool);
defaultRegistry.register(writeFileTool);
defaultRegistry.register(runAnalysisTool);
