/**
 * Workspace — Read .amomitto/workspace.yaml and manage tenant context
 */

import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';

export interface WorkspaceConfig {
    tenant_id: string;
    client_name: string;
    framework: string;
    phase: string;
    api_endpoint: string;
}

/**
 * Find and parse .amomitto/workspace.yaml in the workspace root.
 * Returns null if not found.
 */
export function loadWorkspaceConfig(): WorkspaceConfig | null {
    const workspaceFolders = vscode.workspace.workspaceFolders;
    if (!workspaceFolders || workspaceFolders.length === 0) {
        return null;
    }

    for (const folder of workspaceFolders) {
        const configPath = path.join(folder.uri.fsPath, '.amomitto', 'workspace.yaml');
        if (fs.existsSync(configPath)) {
            return parseYaml(fs.readFileSync(configPath, 'utf-8'));
        }
    }

    return null;
}

/**
 * Simple YAML parser for flat key-value workspace config.
 * Avoids adding a YAML dependency to the extension.
 */
function parseYaml(content: string): WorkspaceConfig {
    const config: Record<string, string> = {};

    for (const line of content.split('\n')) {
        const match = line.match(/^(\w+):\s*(.+)$/);
        if (match) {
            config[match[1]] = match[2].trim().replace(/^["']|["']$/g, '');
        }
    }

    return {
        tenant_id: config.tenant_id || '',
        client_name: config.client_name || '',
        framework: config.framework || '',
        phase: config.phase || '',
        api_endpoint: config.api_endpoint || 'http://localhost:3000',
    };
}

/**
 * Apply GRC workspace settings overrides.
 */
export async function applyGrcSettings(): Promise<void> {
    const config = vscode.workspace.getConfiguration();

    // Document-first defaults
    await config.update('workbench.editorAssociations', {
        '*.md': 'vscode.markdown.preview.editor',
    }, vscode.ConfigurationTarget.Workspace);

    await config.update('editor.wordWrap', 'on', vscode.ConfigurationTarget.Workspace);
    await config.update('editor.lineNumbers', 'off', vscode.ConfigurationTarget.Workspace);
    await config.update('workbench.startupEditor', 'none', vscode.ConfigurationTarget.Workspace);
    await config.update('workbench.editor.openSideBySideDirection', 'down', vscode.ConfigurationTarget.Workspace);
}

/**
 * Create a status bar item showing the active tenant.
 */
export function createStatusBarItem(config: WorkspaceConfig): vscode.StatusBarItem {
    const item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
    item.text = `$(shield) ${config.client_name}`;
    item.tooltip = `GRC Workspace: ${config.client_name}\nFramework: ${config.framework}\nPhase: ${config.phase}\nTenant: ${config.tenant_id}`;
    item.command = 'amomitto.switchWorkspace';
    item.show();
    return item;
}
