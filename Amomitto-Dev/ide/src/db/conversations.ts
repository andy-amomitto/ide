/**
 * Conversation Persistence — PostgreSQL storage for chat history
 *
 * Stores messages per tenant so conversations survive server restarts.
 * Table is auto-created at boot via ensureTable().
 */

import { query } from './postgres.js';

export interface StoredMessage {
    id: string;
    tenant_id: string;
    role: 'user' | 'assistant';
    content: string;
    thinking: string | null;
    sources: any[] | null;
    skills_active: string[] | null;
    tokens_used: number | null;
    latency_ms: number | null;
    created_at: string;
}

/**
 * Create table if it doesn't exist. Called at server boot.
 */
export async function ensureConversationTable(): Promise<void> {
    await query(`
        CREATE TABLE IF NOT EXISTS conversation_message (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            tenant_id VARCHAR(100) NOT NULL,
            role VARCHAR(20) NOT NULL,
            content TEXT NOT NULL,
            thinking TEXT,
            sources JSONB,
            skills_active JSONB,
            tokens_used INTEGER,
            latency_ms INTEGER,
            created_at TIMESTAMP DEFAULT NOW()
        )
    `);
    // Index for fast tenant lookups
    await query(`
        CREATE INDEX IF NOT EXISTS idx_conversation_tenant
        ON conversation_message (tenant_id, created_at)
    `);
}

/**
 * Save a message (user or assistant).
 */
export async function saveMessage(params: {
    tenantId: string;
    role: 'user' | 'assistant';
    content: string;
    thinking?: string;
    sources?: any[];
    skillsActive?: string[];
    tokensUsed?: number;
    latencyMs?: number;
}): Promise<string> {
    const result = await query(
        `INSERT INTO conversation_message
            (tenant_id, role, content, thinking, sources, skills_active, tokens_used, latency_ms)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id`,
        [
            params.tenantId,
            params.role,
            params.content,
            params.thinking || null,
            params.sources ? JSON.stringify(params.sources) : null,
            params.skillsActive ? JSON.stringify(params.skillsActive) : null,
            params.tokensUsed || null,
            params.latencyMs || null,
        ]
    );
    return result.rows[0].id;
}

/**
 * Get conversation history for a tenant, ordered chronologically.
 */
export async function getHistory(
    tenantId: string,
    limit: number = 50
): Promise<StoredMessage[]> {
    const result = await query<StoredMessage>(
        `SELECT * FROM conversation_message
         WHERE tenant_id = $1
         ORDER BY created_at ASC
         LIMIT $2`,
        [tenantId, limit]
    );
    return result.rows;
}

/**
 * Clear all conversation history for a tenant.
 */
export async function clearHistory(tenantId: string): Promise<number> {
    const result = await query(
        'DELETE FROM conversation_message WHERE tenant_id = $1',
        [tenantId]
    );
    return result.rowCount || 0;
}
