/**
 * Conversation Persistence — PostgreSQL storage for chat history
 *
 * Stores messages per tenant + conversation_id so multiple conversations
 * can exist per tenant. Each conversation gets a UUID.
 * Table is auto-created at boot via ensureTable().
 */

import { query } from './postgres.js';

export interface StoredMessage {
    id: string;
    tenant_id: string;
    conversation_id: string;
    role: 'user' | 'assistant';
    content: string;
    thinking: string | null;
    sources: any[] | null;
    skills_active: string[] | null;
    tokens_used: number | null;
    latency_ms: number | null;
    created_at: string;
}

export interface ConversationSummary {
    conversation_id: string;
    tenant_id: string;
    message_count: number;
    first_message: string;
    last_active: string;
    preview: string;
}

/**
 * Create table if it doesn't exist. Called at server boot.
 * Adds conversation_id column if upgrading from old schema.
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

    // Migration: add conversation_id column if it doesn't exist
    try {
        await query(`ALTER TABLE conversation_message ADD COLUMN conversation_id UUID DEFAULT gen_random_uuid()`);
        console.log('✅ Added conversation_id column to conversation_message');
    } catch {
        // Column already exists — expected
    }

    // Backfill: assign conversation_id to any rows that have NULL
    try {
        await query(`UPDATE conversation_message SET conversation_id = gen_random_uuid() WHERE conversation_id IS NULL`);
    } catch { /* ignore */ }

    // Index for conversation lookups
    try {
        await query(`CREATE INDEX IF NOT EXISTS idx_conversation_id ON conversation_message (conversation_id, created_at)`);
    } catch { /* ignore if already exists */ }
}

/**
 * Save a message (user or assistant) to a specific conversation.
 */
export async function saveMessage(params: {
    tenantId: string;
    conversationId: string;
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
            (tenant_id, conversation_id, role, content, thinking, sources, skills_active, tokens_used, latency_ms)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id`,
        [
            params.tenantId,
            params.conversationId,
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
 * Get messages for a specific conversation, ordered chronologically.
 */
export async function getHistory(
    tenantId: string,
    conversationId?: string,
    limit: number = 50
): Promise<StoredMessage[]> {
    if (conversationId) {
        const result = await query<StoredMessage>(
            `SELECT * FROM conversation_message
             WHERE tenant_id = $1 AND conversation_id = $2
             ORDER BY created_at ASC
             LIMIT $3`,
            [tenantId, conversationId, limit]
        );
        return result.rows;
    }
    // Fallback: get most recent conversation's messages
    const result = await query<StoredMessage>(
        `SELECT * FROM conversation_message
         WHERE tenant_id = $1
         ORDER BY created_at DESC
         LIMIT $2`,
        [tenantId, limit]
    );
    return result.rows.reverse();
}

/**
 * List all conversations for a tenant (most recent first).
 */
export async function listConversations(tenantId: string): Promise<ConversationSummary[]> {
    const result = await query<ConversationSummary>(`
        SELECT
            conversation_id,
            tenant_id,
            COUNT(*)::int as message_count,
            MIN(created_at) as first_message,
            MAX(created_at) as last_active,
            (SELECT content FROM conversation_message m2
             WHERE m2.conversation_id = m.conversation_id AND m2.role = 'user'
             ORDER BY m2.created_at ASC LIMIT 1) as preview
        FROM conversation_message m
        WHERE tenant_id = $1
        GROUP BY conversation_id, tenant_id
        ORDER BY MAX(created_at) DESC
        LIMIT 20
    `, [tenantId]);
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
