/**
 * Ingest Knowledge CLI — Ingest documents into Qdrant
 * 
 * Usage:
 *   npx tsx scripts/ingest-knowledge.ts --file <path> --tenant <tenant_id> [--framework <framework>]
 *   npx tsx scripts/ingest-knowledge.ts --dir <path> --tenant <tenant_id> [--type methodology|client_docs]
 *   npx tsx scripts/ingest-knowledge.ts --dry-run --file <path> --tenant <tenant_id>
 */

import 'dotenv/config';
import { resolve, extname } from 'node:path';
import { readdir, stat } from 'node:fs/promises';
import { ingestDocument, ingestBatch, type IngestOptions } from '../src/ingestion/pipeline.js';
import type { CollectionType } from '../src/db/tenant.js';

async function main() {
    const args = parseArgs(process.argv.slice(2));

    if (args.help) {
        printHelp();
        process.exit(0);
    }

    if (!args.tenant) {
        console.error('❌ --tenant is required');
        printHelp();
        process.exit(1);
    }

    const options: IngestOptions = {
        tenantId: args.tenant,
        collectionType: (args.type as CollectionType) || 'methodology',
        frameworkOverride: args.framework,
        dryRun: args.dryRun,
    };

    console.log('=== Amomitto GRC — Knowledge Ingestion ===\n');
    console.log(`Tenant:     ${options.tenantId}`);
    console.log(`Collection: ${options.tenantId}_${options.collectionType}`);
    if (options.frameworkOverride) console.log(`Framework:  ${options.frameworkOverride} (override)`);
    if (options.dryRun) console.log(`Mode:       DRY RUN (no embedding/storage)`);
    console.log();

    if (args.file) {
        // Single file ingest
        const filePath = resolve(args.file);
        console.log(`📄 Ingesting: ${filePath}\n`);
        const result = await ingestDocument(filePath, options);
        printResult(result);
    } else if (args.dir) {
        // Directory ingest
        const dirPath = resolve(args.dir);
        console.log(`📁 Ingesting directory: ${dirPath}\n`);
        const files = await collectFiles(dirPath);
        console.log(`Found ${files.length} documents\n`);

        const results = await ingestBatch(files, options);
        console.log('\n=== Summary ===');
        printSummary(results);
    } else {
        console.error('❌ --file or --dir is required');
        printHelp();
        process.exit(1);
    }
}

async function collectFiles(dirPath: string): Promise<string[]> {
    const files: string[] = [];
    const SUPPORTED_EXTS = ['.pdf', '.md', '.markdown', '.docx'];

    const entries = await readdir(dirPath, { withFileTypes: true });
    for (const entry of entries) {
        const fullPath = resolve(dirPath, entry.name);
        if (entry.isDirectory()) {
            // Recurse into subdirectories
            const subFiles = await collectFiles(fullPath);
            files.push(...subFiles);
        } else if (SUPPORTED_EXTS.includes(extname(entry.name).toLowerCase())) {
            files.push(fullPath);
        }
    }

    return files.sort();
}

function printResult(result: any) {
    console.log('\n--- Result ---');
    console.log(`Title:       ${result.title}`);
    console.log(`Format:      ${result.format}`);
    console.log(`Framework:   ${result.framework}`);
    console.log(`Chunks:      ${result.totalChunks} (${result.totalTokens} tokens)`);
    console.log(`New:         ${result.newChunks}`);
    console.log(`Updated:     ${result.updatedChunks}`);
    console.log(`Unchanged:   ${result.skippedChunks}`);
    console.log(`Collection:  ${result.collection}`);
    console.log(`Duration:    ${result.durationMs}ms`);
}

function printSummary(results: any[]) {
    const total = results.reduce((acc, r) => ({
        chunks: acc.chunks + r.totalChunks,
        tokens: acc.tokens + r.totalTokens,
        new: acc.new + r.newChunks,
        updated: acc.updated + r.updatedChunks,
        skipped: acc.skipped + r.skippedChunks,
        duration: acc.duration + r.durationMs,
    }), { chunks: 0, tokens: 0, new: 0, updated: 0, skipped: 0, duration: 0 });

    console.log(`Documents:   ${results.length}`);
    console.log(`Chunks:      ${total.chunks} (${total.tokens} tokens)`);
    console.log(`New:         ${total.new}`);
    console.log(`Updated:     ${total.updated}`);
    console.log(`Unchanged:   ${total.skipped}`);
    console.log(`Duration:    ${total.duration}ms`);
}

function parseArgs(args: string[]): Record<string, string | boolean> {
    const parsed: Record<string, string | boolean> = {};
    for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        if (arg === '--help' || arg === '-h') {
            parsed.help = true;
        } else if (arg === '--dry-run') {
            parsed.dryRun = true;
        } else if (arg.startsWith('--')) {
            const key = arg.replace('--', '');
            parsed[key] = args[++i] || '';
        }
    }
    return parsed;
}

function printHelp() {
    console.log(`
Usage:
  npx tsx scripts/ingest-knowledge.ts [options]

Options:
  --file <path>         Ingest a single file
  --dir <path>          Ingest all files in a directory (recursive)
  --tenant <id>         Tenant ID (required)
  --type <type>         Collection type: methodology (default) or client_docs
  --framework <code>    Override framework tag (soc2, iso27001, nist_csf, etc.)
  --dry-run             Parse and chunk without embedding/storing
  --help                Show this help

Examples:
  npx tsx scripts/ingest-knowledge.ts --file ../standards/Trust-services-criteria.pdf --tenant firmscribe --framework soc2
  npx tsx scripts/ingest-knowledge.ts --dir ../knowledge/methodology --tenant firmscribe
  npx tsx scripts/ingest-knowledge.ts --dry-run --file test.md --tenant test
`);
}

main().catch(err => {
    console.error('Ingestion failed:', err);
    process.exit(1);
});
