/**
 * Amomitto GRC Workspace — VS Code Extension Entry Point
 * 
 * Activates when .amomitto/workspace.yaml is found in workspace root.
 * Provides: workspace switching, skill invocation, context manifest, document defaults.
 */

import * as vscode from 'vscode';
import { loadWorkspaceConfig, applyGrcSettings, createStatusBarItem, type WorkspaceConfig } from './workspace';
import { ApiClient } from './api-client';
import { ManifestPanelProvider } from './manifest-panel';
import { SkillBrowser } from './skill-browser';
import { registerChatParticipant } from './chat-participant';

let statusBarItem: vscode.StatusBarItem | undefined;

export function activate(context: vscode.ExtensionContext) {
    // 1. Detect workspace
    const config = loadWorkspaceConfig();
    if (!config) {
        // Not a GRC workspace — exit silently (no interference)
        return;
    }

    console.log(`[Amomitto GRC] Workspace detected: ${config.client_name} (${config.tenant_id})`);

    // 2. Initialize API client
    const apiEndpoint = vscode.workspace.getConfiguration('amomitto').get<string>('apiEndpoint')
        || config.api_endpoint
        || 'http://localhost:3000';
    const apiClient = new ApiClient(apiEndpoint);

    // 3. Show status bar
    statusBarItem = createStatusBarItem(config);
    context.subscriptions.push(statusBarItem);

    // 4. Register manifest panel
    const manifestProvider = new ManifestPanelProvider(context.extensionUri, apiClient);
    context.subscriptions.push(
        vscode.window.registerWebviewViewProvider(
            ManifestPanelProvider.viewType,
            manifestProvider
        )
    );

    // 5. Initialize skill browser
    const skillBrowser = new SkillBrowser(apiClient, manifestProvider);

    // 6. Register commands
    context.subscriptions.push(
        vscode.commands.registerCommand('amomitto.loadSkill', () => {
            skillBrowser.loadSkill();
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('amomitto.switchWorkspace', async () => {
            await switchWorkspace(apiClient, manifestProvider);
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('amomitto.refreshManifest', () => {
            manifestProvider.refresh();
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('amomitto.clearContext', async () => {
            try {
                await apiClient.clearContext();
                await manifestProvider.refresh();
                vscode.window.showInformationMessage('Context cleared');
            } catch (err) {
                vscode.window.showErrorMessage(
                    `Failed to clear context: ${err instanceof Error ? err.message : 'Unknown'}`
                );
            }
        })
    );

    // 7. Apply document-first settings
    applyGrcSettings().then(() => {
        console.log('[Amomitto GRC] Document-first settings applied');
    });

    // 8. Register @grc chat participant
    registerChatParticipant(context, apiClient, manifestProvider);
    console.log('[Amomitto GRC] @grc chat participant registered');

    // 9. Health check on activation
    apiClient.getHealth().then(health => {
        if (health.status === 'healthy') {
            console.log('[Amomitto GRC] Backend API healthy');
        } else {
            vscode.window.showWarningMessage(
                'GRC backend is degraded. Some features may not work.'
            );
        }
    }).catch(() => {
        vscode.window.showWarningMessage(
            'GRC backend unreachable. Start it with: npx tsx src/api/server.ts'
        );
    });

    vscode.window.showInformationMessage(
        `GRC Workspace: ${config.client_name} (${config.framework})`
    );
}

export function deactivate() {
    if (statusBarItem) {
        statusBarItem.dispose();
    }
}

/**
 * Switch workspace — let user select a different workspace folder
 * or enter a new tenant ID.
 */
async function switchWorkspace(
    apiClient: ApiClient,
    manifestProvider: ManifestPanelProvider
): Promise<void> {
    const options: vscode.QuickPickItem[] = [
        {
            label: '$(folder) Open workspace folder...',
            description: 'Open a folder containing .amomitto/workspace.yaml',
        },
        {
            label: '$(refresh) Reload current workspace',
            description: 'Re-read workspace.yaml and refresh context',
        },
    ];

    const selected = await vscode.window.showQuickPick(options, {
        placeHolder: 'Switch or reload GRC workspace',
    });

    if (!selected) { return; }

    if (selected.label.includes('Open workspace')) {
        const folders = await vscode.window.showOpenDialog({
            canSelectFolders: true,
            canSelectFiles: false,
            canSelectMany: false,
            openLabel: 'Open GRC Workspace',
        });

        if (folders && folders.length > 0) {
            await vscode.commands.executeCommand('vscode.openFolder', folders[0]);
        }
    } else {
        // Reload current workspace
        const config = loadWorkspaceConfig();
        if (config && statusBarItem) {
            statusBarItem.text = `$(shield) ${config.client_name}`;
            statusBarItem.tooltip = `GRC Workspace: ${config.client_name}\nFramework: ${config.framework}\nPhase: ${config.phase}`;

            try {
                await apiClient.clearContext();
                await manifestProvider.refresh();
                vscode.window.showInformationMessage(
                    `Workspace reloaded: ${config.client_name}`
                );
            } catch {
                vscode.window.showWarningMessage('Context cleared locally but API unreachable');
            }
        }
    }
}
