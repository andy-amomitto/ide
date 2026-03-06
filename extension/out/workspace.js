"use strict";
/**
 * Workspace — Read .amomitto/workspace.yaml and manage tenant context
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
exports.loadWorkspaceConfig = loadWorkspaceConfig;
exports.applyGrcSettings = applyGrcSettings;
exports.createStatusBarItem = createStatusBarItem;
const vscode = __importStar(require("vscode"));
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
/**
 * Find and parse .amomitto/workspace.yaml in the workspace root.
 * Returns null if not found.
 */
function loadWorkspaceConfig() {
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
function parseYaml(content) {
    const config = {};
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
async function applyGrcSettings() {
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
function createStatusBarItem(config) {
    const item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
    item.text = `$(shield) ${config.client_name}`;
    item.tooltip = `GRC Workspace: ${config.client_name}\nFramework: ${config.framework}\nPhase: ${config.phase}\nTenant: ${config.tenant_id}`;
    item.command = 'amomitto.switchWorkspace';
    item.show();
    return item;
}
//# sourceMappingURL=workspace.js.map