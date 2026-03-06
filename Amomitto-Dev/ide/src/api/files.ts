/**
 * File Save API — Write documents to engagement folders
 */

import { writeFileSync, mkdirSync, existsSync, statSync } from 'fs';
import { join, dirname } from 'path';
import { trackOutput } from '../db/outputs.js';

export interface SaveFileRequest {
    tenant_id: string;
    filename: string;
    content: string;
    subfolder?: string; // 'deliverables' | 'evidence' | 'working' — defaults to 'deliverables'
    engagement_path: string;
}

export interface SaveFileResponse {
    status: 'saved' | 'error';
    path: string;
    size_bytes: number;
    error?: string;
}

export async function saveFile(req: SaveFileRequest): Promise<SaveFileResponse> {
    const { tenant_id, filename, content, subfolder = 'deliverables', engagement_path } = req;

    if (!filename || !content) {
        return { status: 'error', path: '', size_bytes: 0, error: 'filename and content are required' };
    }

    if (!engagement_path || !existsSync(engagement_path)) {
        return { status: 'error', path: '', size_bytes: 0, error: `Engagement path not found: ${engagement_path}` };
    }

    // Sanitize filename — no path traversal
    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    const targetDir = join(engagement_path, subfolder);
    const targetPath = join(targetDir, safeName);

    try {
        // Ensure subfolder exists
        if (!existsSync(targetDir)) {
            mkdirSync(targetDir, { recursive: true });
        }

        writeFileSync(targetPath, content, 'utf-8');
        const stats = statSync(targetPath);

        // Track in outputs DB
        try {
            await trackOutput({
                tenantId: tenant_id,
                filename: safeName,
                filePath: targetPath,
                fileType: safeName.split('.').pop() || 'md',
                sizeBytes: stats.size,
            });
        } catch {
            // Output tracking failure shouldn't block file save
        }

        return {
            status: 'saved',
            path: targetPath,
            size_bytes: stats.size,
        };
    } catch (err) {
        return {
            status: 'error',
            path: targetPath,
            size_bytes: 0,
            error: err instanceof Error ? err.message : 'Unknown write error',
        };
    }
}
