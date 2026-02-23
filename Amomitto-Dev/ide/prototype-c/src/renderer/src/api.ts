/**
 * API Client — Desktop app wrapper for backend REST API
 */

const API_BASE = 'http://localhost:3000';

export interface Skill {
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

export interface ChatResponse {
    reply: string;
    thinking?: string;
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

export interface LoadResult {
    status: 'loaded' | 'already_loaded' | 'token_budget_exceeded';
    skill?: { id: string; name: string; tokenCount: number };
    manifest: Manifest;
    message?: string;
}

export const api = {
    async health(): Promise<{ status: string }> {
        const res = await fetch(`${API_BASE}/health`);
        return res.json();
    },

    async getSkills(): Promise<{ count: number; skills: Skill[] }> {
        const res = await fetch(`${API_BASE}/skills`);
        return res.json();
    },

    async loadSkill(id: string): Promise<LoadResult> {
        const res = await fetch(`${API_BASE}/skills/${id}/load`, { method: 'POST' });
        return res.json();
    },

    async unloadSkill(id: string): Promise<{ status: string; manifest: Manifest }> {
        const res = await fetch(`${API_BASE}/skills/${id}/unload`, { method: 'DELETE' });
        return res.json();
    },

    async getManifest(): Promise<Manifest> {
        const res = await fetch(`${API_BASE}/context/manifest`);
        return res.json();
    },

    async clearContext(): Promise<{ status: string; manifest: Manifest }> {
        const res = await fetch(`${API_BASE}/context`, { method: 'DELETE' });
        return res.json();
    },

    async addDoc(path: string): Promise<{ status: string; doc: string; manifest: Manifest }> {
        const res = await fetch(`${API_BASE}/context/docs`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path }),
        });
        return res.json();
    },

    async removeDoc(path: string): Promise<{ status: string; manifest: Manifest }> {
        const res = await fetch(`${API_BASE}/context/docs`, {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path }),
        });
        return res.json();
    },

    async chat(message: string, tenantId: string, thinking?: boolean, conversationId?: string, attachedFiles?: Array<{ path: string; content: string }>): Promise<ChatResponse & { conversation_id?: string }> {
        const res = await fetch(`${API_BASE}/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message, tenant_id: tenantId, conversation_id: conversationId, thinking, attached_files: attachedFiles }),
        });
        return res.json();
    },

    async getConversations(tenantId: string, conversationId?: string, limit = 50): Promise<{
        messages: Array<{
            id: string;
            conversation_id: string;
            role: 'user' | 'assistant';
            content: string;
            thinking: string | null;
            sources: any[] | null;
            skills_active: string[] | null;
            tokens_used: number | null;
            latency_ms: number | null;
            created_at: string;
        }>
    }> {
        const params = new URLSearchParams({ limit: String(limit) });
        if (conversationId) params.set('conversation_id', conversationId);
        const res = await fetch(`${API_BASE}/conversations/${tenantId}?${params}`);
        return res.json();
    },

    async listConversations(tenantId: string): Promise<{
        conversations: Array<{
            conversation_id: string;
            tenant_id: string;
            message_count: number;
            first_message: string;
            last_active: string;
            preview: string;
        }>
    }> {
        const res = await fetch(`${API_BASE}/conversations/${tenantId}/list`);
        return res.json();
    },

    async clearConversations(tenantId: string): Promise<{ status: string; deleted: number }> {
        const res = await fetch(`${API_BASE}/conversations/${tenantId}`, { method: 'DELETE' });
        return res.json();
    },

    async getOutputs(tenantId: string): Promise<{
        outputs: Array<{
            id: string;
            filename: string;
            file_path: string;
            file_type: string | null;
            size_bytes: number | null;
            created_at: string;
        }>
    }> {
        const res = await fetch(`${API_BASE}/outputs/${tenantId}`);
        return res.json();
    },

    async deleteOutput(id: string): Promise<{ status: string }> {
        const res = await fetch(`${API_BASE}/outputs/${id}`, { method: 'DELETE' });
        return res.json();
    },

    async exportPackage(tenantId: string): Promise<ArrayBuffer> {
        const res = await fetch(`${API_BASE}/outputs/${tenantId}/export`, { method: 'POST' });
        return res.arrayBuffer();
    },

    async saveDocument(tenantId: string, filename: string, content: string, engagementPath: string, subfolder?: string): Promise<{
        status: 'saved' | 'error';
        path: string;
        size_bytes: number;
        error?: string;
    }> {
        const res = await fetch(`${API_BASE}/files/save`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                tenant_id: tenantId,
                filename,
                content,
                engagement_path: engagementPath,
                subfolder,
            }),
        });
        return res.json();
    },

    async generateContext(tenantId: string, engagementPath: string): Promise<{
        status: 'generated' | 'exists' | 'error';
        path: string;
        files_scanned: number;
        stale: boolean;
        error?: string;
    }> {
        const res = await fetch(`${API_BASE}/workspace/generate-context`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                tenant_id: tenantId,
                engagement_path: engagementPath,
            }),
        });
        return res.json();
    },
};
