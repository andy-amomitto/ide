/**
 * Workspace Config Loader — Dynamic tenant resolution from engagement workspace
 *
 * Reads {engagementPath}/.amomitto/workspace.yaml to resolve tenant configuration.
 * Replaces hardcoded Firmscribe defaults with workspace-driven resolution.
 */

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

export interface WorkspaceConfig {
    tenant_id: string;
    client_name: string;
    framework: string;
    auto_skill_routing: boolean;
    max_iterations: number;
    history_window: number;
    bookmarks: Array<{ name: string; url: string }>;
}

const DEFAULT_CONFIG: WorkspaceConfig = {
    tenant_id: 'unknown',
    client_name: 'Unknown Client',
    framework: 'general',
    auto_skill_routing: true,
    max_iterations: 20,
    history_window: 6,
    bookmarks: [],
};

/**
 * Load workspace configuration from an engagement directory.
 *
 * Reads {engagementPath}/.amomitto/workspace.yaml and parses it.
 * Returns defaults if the file is missing or malformed (never throws).
 */
export async function loadWorkspaceConfig(engagementPath: string): Promise<WorkspaceConfig> {
    if (!engagementPath) {
        console.warn('[WORKSPACE] No engagement_path provided, using defaults');
        return DEFAULT_CONFIG;
    }

    const configPath = resolve(engagementPath, '.amomitto', 'workspace.yaml');

    try {
        const raw = await readFile(configPath, 'utf-8');
        return parseWorkspaceYaml(raw);
    } catch (err) {
        console.warn(`[WORKSPACE] Could not read ${configPath}:`, (err as Error).message);
        return DEFAULT_CONFIG;
    }
}

/**
 * Simple YAML parser for workspace.yaml — handles the flat key-value structure
 * without requiring a full YAML library dependency.
 */
function parseWorkspaceYaml(raw: string): WorkspaceConfig {
    const config = { ...DEFAULT_CONFIG };
    const bookmarks: Array<{ name: string; url: string }> = [];
    let inBookmarks = false;
    let currentBookmark: { name: string; url: string } | null = null;

    for (const line of raw.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;

        // Detect bookmarks array
        if (trimmed === 'bookmarks: []') {
            config.bookmarks = [];
            inBookmarks = false;
            continue;
        }
        if (trimmed === 'bookmarks:') {
            inBookmarks = true;
            continue;
        }

        if (inBookmarks) {
            if (trimmed.startsWith('- name:')) {
                if (currentBookmark) bookmarks.push(currentBookmark);
                currentBookmark = { name: trimmed.replace('- name:', '').trim(), url: '' };
            } else if (trimmed.startsWith('url:') && currentBookmark) {
                currentBookmark.url = trimmed.replace('url:', '').trim();
            } else if (!trimmed.startsWith('-') && !trimmed.startsWith('url:')) {
                // End of bookmarks section
                if (currentBookmark) bookmarks.push(currentBookmark);
                currentBookmark = null;
                inBookmarks = false;
            }
            continue;
        }

        // Top-level key-value pairs
        const colonIdx = trimmed.indexOf(':');
        if (colonIdx === -1) continue;

        const key = trimmed.slice(0, colonIdx).trim();
        const value = trimmed.slice(colonIdx + 1).trim();

        switch (key) {
            case 'tenant_id':
                config.tenant_id = value;
                break;
            case 'client_name':
                config.client_name = value;
                break;
            case 'framework':
                config.framework = value;
                break;
            case 'auto_skill_routing':
                config.auto_skill_routing = value === 'true';
                break;
            case 'max_iterations':
                config.max_iterations = parseInt(value, 10) || 20;
                break;
            case 'history_window':
                config.history_window = parseInt(value, 10) || 6;
                break;
        }
    }

    if (currentBookmark) bookmarks.push(currentBookmark);
    if (bookmarks.length > 0) config.bookmarks = bookmarks;

    return config;
}
