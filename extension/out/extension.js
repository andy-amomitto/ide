"use strict";
/**
 * Amomitto GRC Workspace — VS Code Extension Entry Point
 *
 * Activates when .amomitto/workspace.yaml is found in workspace root.
 * Provides: workspace switching, skill invocation, context manifest, document defaults.
 */
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.activate = activate;
exports.deactivate = deactivate;
const vscode = __importStar(require("vscode"));
const workspace_1 = require("./workspace");
const api_client_1 = require("./api-client");
const manifest_panel_1 = require("./manifest-panel");
const skill_browser_1 = require("./skill-browser");
const chat_participant_1 = require("./chat-participant");
let statusBarItem;
function activate(context) {
    // 1. Detect workspace
    const config = (0, workspace_1.loadWorkspaceConfig)();
    if (!config) {
        // Not a GRC workspace — exit silently (no interference)
        return;
    }
    console.log(`[Amomitto GRC] Workspace detected: ${config.client_name} (${config.tenant_id})`);
    // 2. Initialize API client
    const apiEndpoint = vscode.workspace.getConfiguration('amomitto').get('apiEndpoint')
        || config.api_endpoint
        || 'http://localhost:3000';
    const apiClient = new api_client_1.ApiClient(apiEndpoint);
    // 3. Show status bar
    statusBarItem = (0, workspace_1.createStatusBarItem)(config);
    context.subscriptions.push(statusBarItem);
    // 4. Register manifest panel
    const manifestProvider = new manifest_panel_1.ManifestPanelProvider(context.extensionUri, apiClient);
    context.subscriptions.push(vscode.window.registerWebviewViewProvider(manifest_panel_1.ManifestPanelProvider.viewType, manifestProvider));
    // 5. Initialize skill browser
    const skillBrowser = new skill_browser_1.SkillBrowser(apiClient, manifestProvider);
    // 6. Register commands
    context.subscriptions.push(vscode.commands.registerCommand('amomitto.loadSkill', () => {
        skillBrowser.loadSkill();
    }));
    context.subscriptions.push(vscode.commands.registerCommand('amomitto.switchWorkspace', async () => {
        await switchWorkspace(apiClient, manifestProvider);
    }));
    context.subscriptions.push(vscode.commands.registerCommand('amomitto.refreshManifest', () => {
        manifestProvider.refresh();
    }));
    context.subscriptions.push(vscode.commands.registerCommand('amomitto.clearContext', async () => {
        try {
            await apiClient.clearContext();
            await manifestProvider.refresh();
            vscode.window.showInformationMessage('Context cleared');
        }
        catch (err) {
            vscode.window.showErrorMessage(`Failed to clear context: ${err instanceof Error ? err.message : 'Unknown'}`);
        }
    }));
    // 7. Apply document-first settings
    (0, workspace_1.applyGrcSettings)().then(() => {
        console.log('[Amomitto GRC] Document-first settings applied');
    });
    // 8. Register @grc chat participant
    (0, chat_participant_1.registerChatParticipant)(context, apiClient, manifestProvider);
    console.log('[Amomitto GRC] @grc chat participant registered');
    // 9. Health check on activation
    apiClient.getHealth().then(health => {
        if (health.status === 'healthy') {
            console.log('[Amomitto GRC] Backend API healthy');
        }
        else {
            vscode.window.showWarningMessage('GRC backend is degraded. Some features may not work.');
        }
    }).catch(() => {
        vscode.window.showWarningMessage('GRC backend unreachable. Start it with: npx tsx src/api/server.ts');
    });
    vscode.window.showInformationMessage(`GRC Workspace: ${config.client_name} (${config.framework})`);
}
function deactivate() {
    if (statusBarItem) {
        statusBarItem.dispose();
    }
}
/**
 * Switch workspace — let user select a different workspace folder
 * or enter a new tenant ID.
 */
async function switchWorkspace(apiClient, manifestProvider) {
    const options = [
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
    if (!selected) {
        return;
    }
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
    }
    else {
        // Reload current workspace
        const config = (0, workspace_1.loadWorkspaceConfig)();
        if (config && statusBarItem) {
            statusBarItem.text = `$(shield) ${config.client_name}`;
            statusBarItem.tooltip = `GRC Workspace: ${config.client_name}\nFramework: ${config.framework}\nPhase: ${config.phase}`;
            try {
                await apiClient.clearContext();
                await manifestProvider.refresh();
                vscode.window.showInformationMessage(`Workspace reloaded: ${config.client_name}`);
            }
            catch {
                vscode.window.showWarningMessage('Context cleared locally but API unreachable');
            }
        }
    }
}
//# sourceMappingURL=extension.js.map