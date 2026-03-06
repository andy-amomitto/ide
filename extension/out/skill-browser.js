"use strict";
/**
 * Skill Browser — Command palette skill loader
 *
 * GRC: Load Skill → shows list from GET /skills → load selected → refresh manifest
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
exports.SkillBrowser = void 0;
const vscode = __importStar(require("vscode"));
class SkillBrowser {
    _apiClient;
    _manifestPanel;
    constructor(apiClient, manifestPanel) {
        this._apiClient = apiClient;
        this._manifestPanel = manifestPanel;
    }
    /**
     * Show skill picker and load selected skill.
     */
    async loadSkill() {
        // Show loading indicator
        const skills = await vscode.window.withProgress({
            location: vscode.ProgressLocation.Notification,
            title: 'Loading skills...',
        }, async () => {
            try {
                const result = await this._apiClient.getSkills();
                return result.skills;
            }
            catch (err) {
                vscode.window.showErrorMessage(`Failed to load skills: ${err instanceof Error ? err.message : 'API unreachable'}`);
                return null;
            }
        });
        if (!skills) {
            return;
        }
        // Show quick pick with skill descriptions
        const items = skills.map(s => ({
            label: s.name,
            description: `${s.token_count.toLocaleString()} tokens`,
            detail: s.description.slice(0, 120),
            skillId: s.id,
        }));
        const selected = await vscode.window.showQuickPick(items, {
            placeHolder: 'Select a skill to load into context',
            matchOnDescription: true,
            matchOnDetail: true,
        });
        if (!selected) {
            return;
        }
        // Load the selected skill
        const skillId = selected.skillId || selected.label;
        console.log('[GRC Debug] Loading skill:', skillId);
        try {
            const result = await this._apiClient.loadSkill(skillId);
            console.log('[GRC Debug] Load result:', JSON.stringify(result));
            if (result.status === 'loaded') {
                vscode.window.showInformationMessage(`✅ Loaded ${selected.label} (${result.skill?.tokenCount.toLocaleString()} tokens)`);
            }
            else if (result.status === 'already_loaded') {
                vscode.window.showInformationMessage(`${selected.label} is already loaded`);
            }
            else if (result.status === 'token_budget_exceeded') {
                vscode.window.showWarningMessage(`Token budget exceeded: ${result.message}`);
            }
            // Refresh manifest panel
            console.log('[GRC Debug] Refreshing manifest panel...');
            await this._manifestPanel.refresh();
            console.log('[GRC Debug] Manifest panel refreshed');
        }
        catch (err) {
            console.error('[GRC Debug] Load skill error:', err);
            vscode.window.showErrorMessage(`Failed to load skill: ${err instanceof Error ? err.message : 'Unknown error'}`);
        }
    }
    /**
     * Load a skill by ID directly (for @skill-name inline invocation).
     */
    async loadSkillById(skillId) {
        try {
            const result = await this._apiClient.loadSkill(skillId);
            if (result.status === 'loaded') {
                vscode.window.showInformationMessage(`✅ Loaded ${skillId} (${result.skill?.tokenCount.toLocaleString()} tokens)`);
                await this._manifestPanel.refresh();
                return true;
            }
            else if (result.status === 'already_loaded') {
                return true; // Already loaded is fine
            }
            return false;
        }
        catch {
            return false;
        }
    }
}
exports.SkillBrowser = SkillBrowser;
//# sourceMappingURL=skill-browser.js.map