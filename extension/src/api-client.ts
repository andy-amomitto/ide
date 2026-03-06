/**
 * API Client — Thin wrapper around the Amomitto GRC backend REST API
 * 
 * All communication with the backend goes through this module.
 */

import * as https from 'https';
import * as http from 'http';

export interface SkillSummary {
    id: string;
    name: string;
    description: string;
    token_count: number;
}

export interface Manifest {
    skills_loaded: string[];
    docs_in_scope: string[];
    token_count: number;
    token_limit: number;
    confidence: number;
    timestamp: string;
}

export interface LoadResult {
    status: 'loaded' | 'already_loaded' | 'token_budget_exceeded';
    skill?: { id: string; name: string; tokenCount: number };
    manifest: Manifest;
    message?: string;
}

export interface HealthStatus {
    status: 'healthy' | 'degraded';
    subsystems: {
        qdrant: string;
        postgres: string;
    };
}

export interface ChatResponse {
    reply: string;
    sources: Array<{
        document: string;
        framework: string;
        score: number;
        excerpt: string;
    }>;
    context: {
        skills_used: string[];
        chunks_retrieved: number;
        total_context_tokens: number;
    };
    model: string;
    latencyMs: number;
}

export type AgentEvent =
    | { type: 'init'; conversation_id: string }
    | { type: 'thinking'; content: string }
    | { type: 'tool_call'; id: string; tool: string; args: Record<string, unknown> }
    | { type: 'tool_result'; id: string; tool: string; output: string; duration_ms: number }
    | { type: 'text_delta'; content: string }
    | { type: 'status'; message: string }
    | { type: 'plan'; steps: Array<{ description: string; tool?: string }> }
    | { type: 'approval_required'; id: string; tool: string; args: Record<string, unknown>; description: string }
    | { type: 'artifact'; id: string; kind: string; filename: string; content: string; framework?: string; controls?: string[] }
    | { type: 'done'; latency_ms: number; model: string; usage: { input_tokens: number; output_tokens: number } }
    | { type: 'error'; message: string };

export class ApiClient {
    private baseUrl: string;

    constructor(baseUrl: string) {
        this.baseUrl = baseUrl.replace(/\/$/, '');
    }

    async getSkills(): Promise<{ count: number; skills: SkillSummary[] }> {
        return this.get('/skills');
    }

    async getSkillDetail(id: string): Promise<SkillSummary & { content: string }> {
        return this.get(`/skills/${id}`);
    }

    async loadSkill(id: string): Promise<LoadResult> {
        return this.post(`/skills/${id}/load`);
    }

    async routeTask(task: string): Promise<{
        task: string;
        suggestions: Array<{
            skill_id: string;
            skill_name: string;
            confidence: number;
            token_count: number;
        }>;
    }> {
        return this.post('/skills/route', { task });
    }

    async getManifest(): Promise<Manifest> {
        return this.get('/context/manifest');
    }

    async clearContext(): Promise<{ status: string; manifest: Manifest }> {
        return this.delete('/context');
    }

    async getHealth(): Promise<HealthStatus> {
        return this.get('/health');
    }

    async chat(message: string, tenantId: string, framework?: string): Promise<ChatResponse> {
        return this.request('POST', '/chat', {
            message,
            tenant_id: tenantId,
            framework,
        }, 60000);  // 60s timeout for LLM calls
    }

    async chatStream(
        message: string,
        tenantId: string,
        onEvent: (event: AgentEvent) => void,
        options?: {
            thinking?: boolean;
            conversationId?: string;
            history?: Array<{ role: string; content: string }>;
        }
    ): Promise<void> {
        const res = await fetch(`${this.baseUrl}/chat/stream`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                message,
                tenant_id: tenantId,
                thinking: options?.thinking,
                conversation_id: options?.conversationId,
                history: options?.history,
            }),
        });

        if (!res.ok || !res.body) {
            throw new Error(`Stream failed: ${res.status}`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
            const { done, value } = await reader.read();
            if (done) { break; }
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';
            for (const line of lines) {
                if (line.startsWith('data: ')) {
                    try {
                        const event = JSON.parse(line.slice(6));
                        onEvent(event);
                    } catch { /* skip malformed */ }
                }
            }
        }
    }

    // ── HTTP helpers ──────────────────────────────────────────────────────

    private get<T>(path: string): Promise<T> {
        return this.request('GET', path);
    }

    private post<T>(path: string, body?: any): Promise<T> {
        return this.request('POST', path, body);
    }

    private delete<T>(path: string): Promise<T> {
        return this.request('DELETE', path);
    }

    private request<T>(method: string, path: string, body?: any, timeoutMs?: number): Promise<T> {
        return new Promise((resolve, reject) => {
            const url = new URL(this.baseUrl + path);
            const isHttps = url.protocol === 'https:';
            const lib = isHttps ? https : http;

            const headers: Record<string, string> = {
                'Accept': 'application/json',
            };
            if (body !== undefined) {
                headers['Content-Type'] = 'application/json';
            }

            const options = {
                hostname: url.hostname,
                port: url.port || (isHttps ? 443 : 80),
                path: url.pathname,
                method,
                headers,
            };

            const req = lib.request(options, (res) => {
                let data = '';
                res.on('data', (chunk) => { data += chunk; });
                res.on('end', () => {
                    try {
                        resolve(JSON.parse(data) as T);
                    } catch {
                        reject(new Error(`Invalid JSON response: ${data.slice(0, 200)}`));
                    }
                });
            });

            req.on('error', reject);
            req.setTimeout(timeoutMs || 10000, () => {
                req.destroy();
                reject(new Error('Request timeout (10s)'));
            });

            if (body) {
                req.write(JSON.stringify(body));
            }
            req.end();
        });
    }
}
