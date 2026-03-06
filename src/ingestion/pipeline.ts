/**
 * Ingestion Pipeline — Orchestrator
 * 
 * parse → chunk → tag → embed → upsert to Qdrant
 * 
 * Idempotent via content hashing — re-ingesting the same document
 * updates vectors instead of duplicating them.
 */

import { createHash, randomUUID } from 'node:crypto';
import { basename } from 'node:path';
import { parseDocument } from './parser.js';
import { chunkText, countTokens } from './chunker.js';
import { getEmbeddingProvider, type EmbeddingProvider } from './embedder.js';
import { tagChunk, tagDocument } from './tagger.js';
import { upsertChunks, collectionName, type CollectionType } from '../db/tenant.js';
import { getQdrantClient, type ChunkMetadata } from '../db/qdrant.js';

export interface IngestResult {
    filePath: string;
    title: string;
    format: string;
    framework: string;
    totalChunks: number;
    totalTokens: number;
    newChunks: number;
    updatedChunks: number;
    skippedChunks: number;
    collection: string;
    durationMs: number;
}

export interface IngestOptions {
    tenantId: string;
    collectionType: CollectionType;
    frameworkOverride?: string;    // Force a specific framework tag
    skillTagsOverride?: string[];  // Force specific skill tags
    dryRun?: boolean;              // Parse + chunk + tag but don't embed/store
}

/**
 * Ingest a single document into Qdrant.
 */
export async function ingestDocument(
    filePath: string,
    options: IngestOptions
): Promise<IngestResult> {
    const startTime = Date.now();
    const { tenantId, collectionType, frameworkOverride, skillTagsOverride, dryRun } = options;
    const collection = collectionName(tenantId, collectionType);

    // 1. Parse
    console.log(`  📄 Parsing ${basename(filePath)}...`);
    const doc = await parseDocument(filePath);

    // 2. Chunk
    console.log(`  ✂️  Chunking (${countTokens(doc.text)} tokens total)...`);
    const chunks = chunkText(doc.text);
    console.log(`  📦 ${chunks.length} chunks generated`);

    // 3. Tag document-level
    const docTags = tagDocument(doc.text, doc.title);
    const framework = frameworkOverride || docTags.framework;
    const baseTags = skillTagsOverride || docTags.skill_tags;

    // 4. Hash each chunk for idempotency
    const chunkData = chunks.map((chunk, i) => {
        const chunkTags = tagChunk(chunk.text, doc.title);
        const contentHash = createHash('sha256').update(chunk.text).digest('hex');
        const skillTags = [...new Set([...baseTags, ...chunkTags.skill_tags])];

        return {
            text: chunk.text,
            hash: contentHash,
            metadata: {
                source_doc: basename(filePath),
                framework: frameworkOverride || chunkTags.framework || framework,
                skill_tags: skillTags,
                chunk_index: chunk.index,
                last_updated: new Date().toISOString(),
                chunk_text: chunk.text,
                content_hash: contentHash,
                tenant_id: tenantId,
            } satisfies ChunkMetadata,
        };
    });

    if (dryRun) {
        return {
            filePath,
            title: doc.title,
            format: doc.format,
            framework,
            totalChunks: chunkData.length,
            totalTokens: chunks.reduce((sum, c) => sum + c.tokenCount, 0),
            newChunks: chunkData.length,
            updatedChunks: 0,
            skippedChunks: 0,
            collection,
            durationMs: Date.now() - startTime,
        };
    }

    // 5. Check existing hashes for idempotency
    console.log(`  🔍 Checking for existing chunks...`);
    const qdrant = getQdrantClient();
    const existingHashes = new Map<string, string | number>();

    try {
        // Scroll through existing points with matching source_doc
        const scrollResult = await qdrant.scroll(collection, {
            filter: {
                must: [{ key: 'source_doc', match: { value: basename(filePath) } }],
            },
            with_payload: true,
            limit: 10000,
        });

        for (const point of scrollResult.points) {
            const payload = point.payload as Record<string, unknown>;
            if (payload?.content_hash) {
                existingHashes.set(payload.content_hash as string, point.id);
            }
        }
    } catch {
        // Collection may be empty — that's fine
    }

    // 6. Determine what to upsert (new or changed chunks)
    let newCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;

    const toUpsert: Array<{
        id: string | number;
        text: string;
        metadata: ChunkMetadata;
    }> = [];

    for (const chunk of chunkData) {
        const existingId = existingHashes.get(chunk.hash);
        if (existingId) {
            skippedCount++;
            continue; // Identical content — skip
        }

        // Check if this chunk_index already has a point (content changed)
        const existingByIndex = [...existingHashes.entries()]
            .find(([_, id]) => {
                // We'd need to check chunk_index in payload, but for simplicity
                // treat all non-hash-matching as new  
                return false;
            });

        toUpsert.push({
            id: randomUUID(),
            text: chunk.text,
            metadata: chunk.metadata,
        });
        newCount++;
    }

    // 7. Delete stale chunks (from previous ingest that no longer exist)
    const currentHashes = new Set(chunkData.map(c => c.hash));
    const staleIds: (string | number)[] = [];
    for (const [hash, id] of existingHashes) {
        if (!currentHashes.has(hash)) {
            staleIds.push(id);
        }
    }
    if (staleIds.length > 0) {
        console.log(`  🗑️  Removing ${staleIds.length} stale chunks...`);
        await qdrant.delete(collection, {
            points: staleIds,
        });
        updatedCount = staleIds.length;
    }

    // 8. Embed and upsert new chunks
    if (toUpsert.length > 0) {
        console.log(`  🧠 Embedding ${toUpsert.length} chunks...`);
        const embedder = getEmbeddingProvider();
        const texts = toUpsert.map(c => c.text);
        const vectors = await embedder.embed(texts);

        console.log(`  💾 Upserting to ${collection}...`);
        await upsertChunks(
            tenantId,
            collectionType,
            toUpsert.map((chunk, i) => ({
                id: chunk.id,
                vector: vectors[i],
                payload: chunk.metadata,
            }))
        );
    }

    const result: IngestResult = {
        filePath,
        title: doc.title,
        format: doc.format,
        framework,
        totalChunks: chunkData.length,
        totalTokens: chunks.reduce((sum, c) => sum + c.tokenCount, 0),
        newChunks: newCount,
        updatedChunks: updatedCount,
        skippedChunks: skippedCount,
        collection,
        durationMs: Date.now() - startTime,
    };

    console.log(`  ✅ Done: ${newCount} new, ${updatedCount} updated, ${skippedCount} unchanged`);
    return result;
}

/**
 * Ingest multiple documents in sequence.
 */
export async function ingestBatch(
    filePaths: string[],
    options: IngestOptions
): Promise<IngestResult[]> {
    const results: IngestResult[] = [];
    for (const filePath of filePaths) {
        try {
            const result = await ingestDocument(filePath, options);
            results.push(result);
        } catch (err) {
            console.error(`  ❌ Failed to ingest ${basename(filePath)}: ${err}`);
        }
    }
    return results;
}
