/**
 * Skill Browser — Command palette skill loader
 * 
 * GRC: Load Skill → shows list from GET /skills → load selected → refresh manifest
 */

import * as vscode from 'vscode';
import { ApiClient, type SkillSummary } from './api-client';
import { ManifestPanelProvider } from './manifest-panel';

export class SkillBrowser {
    private _apiClient: ApiClient;
    private _manifestPanel: ManifestPanelProvider;

    constructor(apiClient: ApiClient, manifestPanel: ManifestPanelProvider) {
        this._apiClient = apiClient;
        this._manifestPanel = manifestPanel;
    }

    /**
     * Show skill picker and load selected skill.
     */
    async loadSkill(): Promise<void> {
        // Show loading indicator
        const skills = await vscode.window.withProgress(
            {
                location: vscode.ProgressLocation.Notification,
                title: 'Loading skills...',
            },
            async () => {
                try {
                    const result = await this._apiClient.getSkills();
                    return result.skills;
                } catch (err) {
                    vscode.window.showErrorMessage(
                        `Failed to load skills: ${err instanceof Error ? err.message : 'API unreachable'}`
                    );
                    return null;
                }
            }
        );

        if (!skills) { return; }

        // Show quick pick with skill descriptions
        const items: vscode.QuickPickItem[] = skills.map(s => ({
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

        if (!selected) { return; }

        // Load the selected skill
        const skillId = (selected as any).skillId || selected.label;
        console.log('[GRC Debug] Loading skill:', skillId);

        try {
            const result = await this._apiClient.loadSkill(skillId);
            console.log('[GRC Debug] Load result:', JSON.stringify(result));

            if (result.status === 'loaded') {
                vscode.window.showInformationMessage(
                    `✅ Loaded ${selected.label} (${result.skill?.tokenCount.toLocaleString()} tokens)`
                );
            } else if (result.status === 'already_loaded') {
                vscode.window.showInformationMessage(
                    `${selected.label} is already loaded`
                );
            } else if (result.status === 'token_budget_exceeded') {
                vscode.window.showWarningMessage(
                    `Token budget exceeded: ${result.message}`
                );
            }

            // Refresh manifest panel
            console.log('[GRC Debug] Refreshing manifest panel...');
            await this._manifestPanel.refresh();
            console.log('[GRC Debug] Manifest panel refreshed');
        } catch (err) {
            console.error('[GRC Debug] Load skill error:', err);
            vscode.window.showErrorMessage(
                `Failed to load skill: ${err instanceof Error ? err.message : 'Unknown error'}`
            );
        }
    }

    /**
     * Load a skill by ID directly (for @skill-name inline invocation).
     */
    async loadSkillById(skillId: string): Promise<boolean> {
        try {
            const result = await this._apiClient.loadSkill(skillId);

            if (result.status === 'loaded') {
                vscode.window.showInformationMessage(
                    `✅ Loaded ${skillId} (${result.skill?.tokenCount.toLocaleString()} tokens)`
                );
                await this._manifestPanel.refresh();
                return true;
            } else if (result.status === 'already_loaded') {
                return true; // Already loaded is fine
            }

            return false;
        } catch {
            return false;
        }
    }
}
