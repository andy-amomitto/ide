"use strict";
/**
 * @grc Chat Participant — VS Code Chat Panel integration
 *
 * Routes messages from the VS Code chat panel through POST /chat.
 * Renders responses with sources and manifest snapshot.
 *
 * Slash commands: /load, /manifest, /clear, /skills, /tenant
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
exports.registerChatParticipant = registerChatParticipant;
const vscode = __importStar(require("vscode"));
const workspace_1 = require("./workspace");
function registerChatParticipant(context, apiClient, manifestPanel) {
    const handler = async (request, _chatContext, stream, token) => {
        const config = (0, workspace_1.loadWorkspaceConfig)();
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
                }
                else if (result.status === 'already_loaded') {
                    stream.markdown(`**${skillId}** is already loaded.`);
                }
                else {
                    stream.markdown(`⚠️ ${result.message || 'Failed to load skill'}`);
                }
            }
            catch (err) {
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
            }
            catch (err) {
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
            }
            catch (err) {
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
            // Call POST /chat
            const response = await apiClient.chat(request.prompt, tenantId);
            if (token.isCancellationRequested) {
                return;
            }
            // Render the response
            stream.markdown(response.reply);
            // Render sources
            if (response.sources && response.sources.length > 0) {
                stream.markdown('\n\n---\n**Sources used**\n');
                for (const src of response.sources) {
                    stream.markdown(`- ${src.document} · \`${src.framework}\` · ${src.score}\n`);
                    stream.markdown(`  > "${src.excerpt}"\n`);
                }
            }
            // Render manifest snapshot
            stream.markdown(`\n\n*Skills active: ${response.context.skills_used.length > 0 ? response.context.skills_used.join(', ') : 'none'} · ${response.context.total_context_tokens.toLocaleString()} tokens · ${response.context.chunks_retrieved} chunks retrieved*`);
            // Refresh manifest panel
            await manifestPanel.refresh();
        }
        catch (err) {
            stream.markdown(`❌ **Error:** ${err instanceof Error ? err.message : 'Failed to connect to API'}\n\nMake sure the backend is running: \`npx tsx src/api/server.ts\``);
        }
    };
    // Register the participant
    const participant = vscode.chat.createChatParticipant('amomitto.grc', handler);
    participant.iconPath = new vscode.ThemeIcon('shield');
    // Slash commands declared in package.json contributes.chatParticipants[].commands
    context.subscriptions.push(participant);
}
async function renderManifestSnapshot(stream, apiClient) {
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
    }
    catch (err) {
        stream.markdown(`⚠️ Could not load manifest: ${err instanceof Error ? err.message : 'API error'}`);
    }
}
//# sourceMappingURL=chat-participant.js.map