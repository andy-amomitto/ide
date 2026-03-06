/**
 * Output Tracking — PostgreSQL storage for workspace files created by the platform
 *
 * Every file produced (policies, reports, evidence checklists) gets tracked
 * so users can browse, open, and export them.
 */

import { query } from './postgres.js';

export interface WorkspaceOutput {
    id: string;
    tenant_id: string;
    filename: string;
    file_path: string;
    file_type: string | null;
    size_bytes: number | null;
    source_prompt: string | null;
    created_at: string;
}

/**
 * Create table if it doesn't exist. Called at server boot.
 */
export async function ensureOutputsTable(): Promise<void> {
    await query(`
        CREATE TABLE IF NOT EXISTS workspace_output (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            tenant_id VARCHAR(100) NOT NULL,
            filename VARCHAR(255) NOT NULL,
            file_path TEXT NOT NULL,
            file_type VARCHAR(50),
            size_bytes INTEGER,
            source_prompt TEXT,
            created_at TIMESTAMP DEFAULT NOW()
        )
    `);
    await query(`
        CREATE INDEX IF NOT EXISTS idx_output_tenant
        ON workspace_output (tenant_id, created_at DESC)
    `);
}

/**
 * Track a new output file.
 */
export async function trackOutput(params: {
    tenantId: string;
    filename: string;
    filePath: string;
    fileType?: string;
    sizeBytes?: number;
    sourcePrompt?: string;
}): Promise<string> {
    const result = await query(
        `INSERT INTO workspace_output
            (tenant_id, filename, file_path, file_type, size_bytes, source_prompt)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id`,
        [
            params.tenantId,
            params.filename,
            params.filePath,
            params.fileType || null,
            params.sizeBytes || null,
            params.sourcePrompt || null,
        ]
    );
    return result.rows[0].id;
}

/**
 * List all outputs for a tenant, most recent first.
 */
export async function listOutputs(tenantId: string): Promise<WorkspaceOutput[]> {
    const result = await query<WorkspaceOutput>(
        `SELECT * FROM workspace_output
         WHERE tenant_id = $1
         ORDER BY created_at DESC`,
        [tenantId]
    );
    return result.rows;
}

/**
 * Delete an output record by ID.
 */
export async function deleteOutput(id: string): Promise<boolean> {
    const result = await query(
        'DELETE FROM workspace_output WHERE id = $1',
        [id]
    );
    return (result.rowCount || 0) > 0;
}
