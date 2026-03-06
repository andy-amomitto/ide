/**
 * @grc Chat Participant — VS Code Chat Panel integration
 * 
 * Routes messages from the VS Code chat panel through POST /chat.
 * Renders responses with sources and manifest snapshot.
 * 
 * Slash commands: /load, /manifest, /clear, /skills, /tenant
 */

import * as vscode from 'vscode';
import { ApiClient } from './api-client';
import { ManifestPanelProvider } from './manifest-panel';
import { loadWorkspaceConfig } from './workspace';

export function registerChatParticipant(
    context: vscode.ExtensionContext,
    apiClient: ApiClient,
    manifestPanel: ManifestPanelProvider
): void {
    const handler: vscode.ChatRequestHandler = async (
        request: vscode.ChatRequest,
        _chatContext: vscode.ChatContext,
        stream: vscode.ChatResponseStream,
        token: vscode.CancellationToken
    ): Promise<void> => {
        const config = loadWorkspaceConfig();
        const tenantId = config?.tenant_id || 'firmscribe';

        // ── Slash commands ──────────────────────────────────────────────

        if (request.command === 'load') {
            const skillId = request.prompt.trim();
            if (!skillId) {
                stream.markdown('Usage: `/load skill-name`\n\nExample: `/load soc2-evidence`');
                return;
            }

            try {
                const result = await apiClient.loadSkill(skillId);
                if (result.status === 'loaded') {
                    stream.markdown(`✅ **Loaded ${skillId}** (${result.skill?.tokenCount.toLocaleString()} tokens)\n\n`);
                    await renderManifestSnapshot(stream, apiClient);
                    await manifestPanel.refresh();
                } else if (result.status === 'already_loaded') {
                    stream.markdown(`**${skillId}** is already loaded.`);
                } else {
                    stream.markdown(`⚠️ ${result.message || 'Failed to load skill'}`);
                }
            } catch (err) {
                stream.markdown(`❌ Error: ${err instanceof Error ? err.message : 'API unreachable'}`);
            }
            return;
        }

        if (request.command === 'manifest') {
            await renderManifestSnapshot(stream, apiClient);
            return;
        }

        if (request.command === 'clear') {
            try {
                await apiClient.clearContext();
                await manifestPanel.refresh();
                stream.markdown('✅ Context cleared. Skills unloaded, history reset.');
            } catch (err) {
                stream.markdown(`❌ Error: ${err instanceof Error ? err.message : 'API unreachable'}`);
            }
            return;
        }

        if (request.command === 'skills') {
            try {
                const result = await apiClient.getSkills();
                stream.markdown(`**Available Skills** (${result.count})\n\n`);
                stream.markdown('| Skill | Tokens | Description |\n|-------|--------|-------------|\n');
                for (const s of result.skills) {
                    stream.markdown(`| \`${s.id}\` | ${s.token_count.toLocaleString()} | ${(s.description || '').slice(0, 80)} |\n`);
                }
                stream.markdown('\n\nUse `/load skill-name` to load a skill.');
            } catch (err) {
                stream.markdown(`❌ Error: ${err instanceof Error ? err.message : 'API unreachable'}`);
            }
            return;
        }

        // ── Chat message ────────────────────────────────────────────────

        if (!request.prompt.trim()) {
            stream.markdown('Type a question about GRC, compliance, or audit. Use `/skills` to see available skills.');
            return;
        }

        try {
            let thinkingText = '';
            let isThinking = false;

            await apiClient.chatStream(request.prompt, tenantId, (event) => {
                if (token.isCancellationRequested) { return; }

                switch (event.type) {
                    case 'status':
                        stream.progress(event.message);
                        break;
                    case 'thinking':
                        if (!isThinking) {
                            stream.markdown('\n\n> *Thinking...*\n');
                            isThinking = true;
                        }
                        thinkingText += event.content;
                        break;
                    case 'plan':
                        stream.markdown('\n\n**Plan:**\n');
                        for (const [i, step] of event.steps.entries()) {
                            stream.markdown(`${i + 1}. ${step.description}${step.tool ? ` (\`${step.tool}\`)` : ''}\n`);
                        }
                        stream.markdown('\n');
                        break;
                    case 'tool_call':
                        stream.markdown(`\n> 🔧 *${event.tool}*: \`${JSON.stringify(event.args).slice(0, 80)}\`\n`);
                        break;
                    case 'tool_result':
                        stream.markdown(`> ✓ ${event.tool} (${(event.duration_ms / 1000).toFixed(1)}s)\n\n`);
                        break;
                    case 'text_delta':
                        if (isThinking) {
                            isThinking = false;
                        }
                        stream.markdown(event.content);
                        break;
                    case 'artifact':
                        stream.markdown(`\n\n---\n📋 **${event.kind}**: \`${event.filename}\``);
                        if (event.framework) { stream.markdown(` · ${event.framework}`); }
                        stream.markdown('\n');
                        break;
                    case 'done':
                        stream.markdown(`\n\n*${event.model} · ${(event.latency_ms / 1000).toFixed(1)}s · ${(event.usage.input_tokens + event.usage.output_tokens).toLocaleString()} tokens*`);
                        break;
                    case 'error':
                        stream.markdown(`\n\n❌ **Error:** ${event.message}`);
                        break;
                }
            }, { thinking: true });

            await manifestPanel.refresh();
        } catch (err) {
            stream.markdown(`❌ **Error:** ${err instanceof Error ? err.message : 'Failed to connect to API'}\n\nMake sure the backend is running: \`npx tsx src/api/server.ts\``);
        }
    };

    // Register the participant
    const participant = vscode.chat.createChatParticipant('amomitto.grc', handler);
    participant.iconPath = new vscode.ThemeIcon('shield');

    // Slash commands declared in package.json contributes.chatParticipants[].commands

    context.subscriptions.push(participant);
}

async function renderManifestSnapshot(
    stream: vscode.ChatResponseStream,
    apiClient: ApiClient
): Promise<void> {
    try {
        const manifest = await apiClient.getManifest();
        const tokenPercent = Math.round((manifest.token_count / manifest.token_limit) * 100);
        const confidencePercent = Math.round(manifest.confidence * 100);

        stream.markdown('**Context Manifest**\n\n');
        stream.markdown(`| | |\n|---|---|\n`);
        stream.markdown(`| **Skills** | ${manifest.skills_loaded.length > 0 ? manifest.skills_loaded.map(s => '`' + s + '`').join(', ') : '*(none)*'} |\n`);
        stream.markdown(`| **Tokens** | ${manifest.token_count.toLocaleString()} / ${manifest.token_limit.toLocaleString()} (${tokenPercent}%) |\n`);
        stream.markdown(`| **Confidence** | ${confidencePercent}% |\n`);
        stream.markdown(`| **Docs in scope** | ${manifest.docs_in_scope.length > 0 ? manifest.docs_in_scope.join(', ') : '*(none)*'} |\n`);
    } catch (err) {
        stream.markdown(`⚠️ Could not load manifest: ${err instanceof Error ? err.message : 'API error'}`);
    }
}
