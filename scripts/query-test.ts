/**
 * Semantic Search Query Tool — Query Qdrant for relevant chunks
 * 
 * Usage:
 *   npx tsx scripts/query-test.ts --query "CC6.1 logical access controls" --tenant firmscribe
 *   npx tsx scripts/query-test.ts --query "Clause 9.1 monitoring" --tenant firmscribe --framework iso27001
 */

import 'dotenv/config';
import { getEmbeddingProvider } from '../src/ingestion/embedder.js';
import { queryTenant, type CollectionType } from '../src/db/tenant.js';

async function main() {
    const args = parseArgs(process.argv.slice(2));

    if (!args.query || !args.tenant) {
        console.error('Usage: npx tsx scripts/query-test.ts --query "<text>" --tenant <id> [--framework <code>] [--type methodology|client_docs] [--limit <n>]');
        process.exit(1);
    }

    const tenant = args.tenant as string;
    const queryText = args.query as string;
    const framework = args.framework as string | undefined;
    const collectionType = (args.type as CollectionType) || 'methodology';
    const limit = parseInt(args.limit as string || '5', 10);

    console.log(`\n🔎 Query: "${queryText}"`);
    console.log(`   Tenant: ${tenant}`);
    console.log(`   Collection: ${tenant}_${collectionType}`);
    if (framework) console.log(`   Framework filter: ${framework}`);
    console.log();

    // 1. Embed the query
    console.log('   Embedding query...');
    const embedder = getEmbeddingProvider();
    const [queryVector] = await embedder.embed([queryText]);

    // 2. Search
    console.log('   Searching...\n');
    const results = await queryTenant(tenant, collectionType, queryVector, {
        limit,
        framework,
        scoreThreshold: 0.3,
    });

    if (results.length === 0) {
        console.log('   No results found.\n');
        return;
    }

    console.log(`   Found ${results.length} results:\n`);
    console.log('─'.repeat(80));

    for (const result of results) {
        const p = result.payload;
        console.log(`\n📄 [${p.framework}] ${p.source_doc} (chunk ${p.chunk_index})`);
        console.log(`   Score: ${result.score.toFixed(4)} | Tags: ${p.skill_tags.join(', ')}`);
        console.log(`   ─────`);
        // Show first 300 chars of chunk text
        const preview = p.chunk_text.length > 300
            ? p.chunk_text.slice(0, 300) + '...'
            : p.chunk_text;
        console.log(`   ${preview.replace(/\n/g, '\n   ')}`);
        console.log();
    }
    console.log('─'.repeat(80));
}

function parseArgs(args: string[]): Record<string, string | boolean> {
    const parsed: Record<string, string | boolean> = {};
    for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        if (arg.startsWith('--')) {
            const key = arg.replace('--', '');
            parsed[key] = args[++i] || '';
        }
    }
    return parsed;
}

main().catch(err => {
    console.error('Query failed:', err);
    process.exit(1);
});
