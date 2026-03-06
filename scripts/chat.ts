/**
 * GRC Chat — Interactive terminal interface
 * 
 * Connects to the API server and gives you a conversational interface
 * to the knowledge base, loaded skills, and model router.
 * 
 * Usage:
 *   npx tsx scripts/chat.ts
 *   npx tsx scripts/chat.ts --tenant firmscribe --framework soc2
 * 
 * Commands:
 *   /load <skill>    Load a skill into context
 *   /skills          List available skills
 *   /manifest        Show current manifest
 *   /clear           Clear context
 *   /quit            Exit
 */

import * as readline from 'node:readline';
import 'dotenv/config';

const API_BASE = process.env.API_ENDPOINT || 'http://localhost:3000';

// Parse CLI args
const args = process.argv.slice(2);
let tenant = 'firmscribe';
let framework: string | undefined;

for (let i = 0; i < args.length; i++) {
    if (args[i] === '--tenant' && args[i + 1]) { tenant = args[++i]; }
    if (args[i] === '--framework' && args[i + 1]) { framework = args[++i]; }
}

// Conversation history
const history: Array<{ role: 'user' | 'assistant'; content: string }> = [];

async function apiCall(method: string, path: string, body?: any): Promise<any> {
    const res = await fetch(`${API_BASE}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
    });
    return res.json();
}

async function handleCommand(input: string): Promise<boolean> {
    const parts = input.trim().split(/\s+/);
    const cmd = parts[0];

    switch (cmd) {
        case '/load': {
            const skillId = parts[1];
            if (!skillId) {
                console.log('  Usage: /load <skill-id>');
                return true;
            }
            const result = await apiCall('POST', `/skills/${skillId}/load`);
            if (result.status === 'loaded') {
                console.log(`  ✅ Loaded ${skillId} (${result.skill?.tokenCount} tokens)`);
            } else if (result.status === 'already_loaded') {
                console.log(`  Already loaded: ${skillId}`);
            } else if (result.error) {
                console.log(`  ❌ ${result.error}`);
            }
            return true;
        }

        case '/skills': {
            const result = await apiCall('GET', '/skills');
            console.log(`\n  Available skills (${result.count}):\n`);
            for (const s of result.skills) {
                console.log(`    ${s.id.padEnd(30)} ${s.token_count.toString().padStart(5)} tokens  ${s.description?.slice(0, 60) || ''}`);
            }
            console.log();
            return true;
        }

        case '/manifest': {
            const manifest = await apiCall('GET', '/context/manifest');
            console.log('\n  Context Manifest:');
            console.log(`    Skills loaded: ${manifest.skills_loaded.length > 0 ? manifest.skills_loaded.join(', ') : '(none)'}`);
            console.log(`    Token count:   ${manifest.token_count.toLocaleString()} / ${manifest.token_limit.toLocaleString()}`);
            console.log(`    Confidence:    ${Math.round(manifest.confidence * 100)}%`);
            console.log();
            return true;
        }

        case '/clear': {
            await apiCall('DELETE', '/context');
            history.length = 0;
            console.log('  Context and history cleared.\n');
            return true;
        }

        case '/quit':
        case '/exit':
            process.exit(0);

        case '/help':
            console.log(`
  Commands:
    /load <skill>    Load a skill into context
    /skills          List available skills
    /manifest        Show current manifest
    /clear           Clear context and history
    /quit            Exit
`);
            return true;

        default:
            return false;
    }
}

async function main() {
    // Header
    console.log(`
╔══════════════════════════════════════════════╗
║          Amomitto GRC — Chat                 ║
║                                              ║
║  Tenant:    ${tenant.padEnd(33)}║
║  Framework: ${(framework || 'all').padEnd(33)}║
║  API:       ${API_BASE.padEnd(33)}║
║                                              ║
║  Type /help for commands                     ║
╚══════════════════════════════════════════════╝
`);

    // Health check
    try {
        const health = await apiCall('GET', '/health');
        console.log(`  Backend: ${health.status === 'healthy' ? '✅ healthy' : '⚠️  degraded'}`);
    } catch {
        console.log('  ❌ Backend unreachable. Start it with: npx tsx src/api/server.ts');
        process.exit(1);
    }

    // Show current manifest
    const manifest = await apiCall('GET', '/context/manifest');
    console.log(`  Skills loaded: ${manifest.skills_loaded.length > 0 ? manifest.skills_loaded.join(', ') : '(none)'}`);
    console.log(`  Tokens: ${manifest.token_count.toLocaleString()} / ${manifest.token_limit.toLocaleString()}\n`);

    // REPL
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
        prompt: '  you → ',
    });

    rl.prompt();

    rl.on('line', async (line) => {
        const input = line.trim();
        if (!input) {
            rl.prompt();
            return;
        }

        // Handle commands
        if (input.startsWith('/')) {
            const handled = await handleCommand(input);
            if (handled) {
                rl.prompt();
                return;
            }
        }

        // Chat
        console.log();
        process.stdout.write('  grc → ');

        try {
            const response = await apiCall('POST', '/chat', {
                message: input,
                tenant_id: tenant,
                framework,
                history: history.slice(-10),  // Keep last 10 turns
            });

            console.log(response.reply);

            // Show sources if any
            if (response.sources && response.sources.length > 0) {
                console.log('\n  📚 Sources:');
                for (const src of response.sources) {
                    console.log(`     [${src.framework}] ${src.document} (${src.score})`);
                }
            }

            // Show context info
            console.log(`\n  ⚙ ${response.model} | ${response.latencyMs}ms | ${response.context.chunks_retrieved} chunks retrieved`);

            // Update history
            history.push({ role: 'user', content: input });
            history.push({ role: 'assistant', content: response.reply });

        } catch (err) {
            console.log(`\n  ❌ Error: ${err instanceof Error ? err.message : 'Unknown error'}`);
        }

        console.log();
        rl.prompt();
    });

    rl.on('close', () => {
        console.log('\n  Goodbye.\n');
        process.exit(0);
    });
}

main().catch(err => {
    console.error('Fatal:', err);
    process.exit(1);
});
