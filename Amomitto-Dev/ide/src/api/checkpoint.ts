/**
 * Checkpoint Manager — Find, parse, and complete checkpoint files
 * 
 * Checkpoint files live in {engagementPath}/working/ and are identified
 * by [INCOMPLETE — at line 1, not by filename pattern.
 * Multiple checkpoints: resolved by [Checkpoint: ISO timestamp] header.
 */

import { readdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'path';

export interface CheckpointData {
    filepath: string;
    filename: string;
    originalTask: string;
    completedContent: string;
    remainingContent: string;
    checkpointTimestamp: string;
    rawContent: string;
}

/**
 * Find the most recent incomplete checkpoint in working/.
 * Searches by [INCOMPLETE — at line 1, picks most recent by header timestamp.
 */
export async function findLatestCheckpoint(engagementPath: string): Promise<CheckpointData | null> {
    const workingDir = resolve(engagementPath, 'working');

    let entries: string[];
    try {
        entries = await readdir(workingDir);
    } catch {
        return null; // working/ doesn't exist
    }

    const candidates: CheckpointData[] = [];

    for (const entry of entries) {
        if (!entry.endsWith('.md')) continue;

        const filepath = resolve(workingDir, entry);
        try {
            const content = await readFile(filepath, 'utf-8');
            const firstLine = content.split('\n')[0];

            // Only match files with [INCOMPLETE — at line 1
            if (!firstLine.startsWith('[INCOMPLETE —')) continue;

            // Parse structured header fields
            const taskMatch = content.match(/^\[Task:\s*(.+)\]$/m);
            const timestampMatch = content.match(/^\[Checkpoint:\s*(.+)\]$/m);
            const completedMatch = content.match(/--- COMPLETED SO FAR ---\n([\s\S]*?)(?=\n--- REMAINING ---|$)/);
            const remainingMatch = content.match(/--- REMAINING ---\n([\s\S]*?)$/);

            candidates.push({
                filepath,
                filename: entry,
                originalTask: taskMatch?.[1]?.trim() || '(unknown task)',
                completedContent: completedMatch?.[1]?.trim() || '',
                remainingContent: remainingMatch?.[1]?.trim() || '',
                checkpointTimestamp: timestampMatch?.[1]?.trim() || '',
                rawContent: content,
            });
        } catch {
            continue; // Skip unreadable files
        }
    }

    if (candidates.length === 0) return null;

    // Sort by checkpoint timestamp (ISO format sorts lexicographically), most recent first
    candidates.sort((a, b) => b.checkpointTimestamp.localeCompare(a.checkpointTimestamp));

    console.log(`[CHECKPOINT] Found ${candidates.length} incomplete checkpoint(s). Using: ${candidates[0].filename} (${candidates[0].checkpointTimestamp})`);
    return candidates[0];
}

/**
 * Mark a checkpoint file as completed.
 * Replaces [INCOMPLETE —...] header with [COMPLETED — resumed from checkpoint]
 * and adds completion timestamp.
 */
export async function markCheckpointComplete(
    checkpoint: CheckpointData,
    additionalContent: string,
): Promise<void> {
    const completionTimestamp = new Date().toISOString();

    // Replace the [INCOMPLETE —...] line with [COMPLETED]
    let updatedContent = checkpoint.rawContent.replace(
        /^\[INCOMPLETE —[^\]]*\]/,
        `[COMPLETED — resumed from checkpoint]`,
    );

    // Add completion timestamp after the existing checkpoint timestamp
    updatedContent = updatedContent.replace(
        /(\[Checkpoint:[^\]]*\])/,
        `$1\n[Completed: ${completionTimestamp}]`,
    );

    // Remove [Resume with /continue] — no longer needed
    updatedContent = updatedContent.replace(/\[Resume with \/continue\]\n?/, '');

    // Append the new content after REMAINING section
    if (additionalContent.trim()) {
        updatedContent += `\n\n--- RESUMED OUTPUT ---\n${additionalContent.trim()}\n`;
    }

    await writeFile(checkpoint.filepath, updatedContent, 'utf-8');
    console.log(`[CHECKPOINT] Marked complete: ${checkpoint.filepath}`);
}
